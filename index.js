import { dirname } from 'node:path'
import { readFile } from 'node:fs/promises'

/**
 * Host half of the AsciiDoc preview bundle.
 *
 * The browser side renders the document; this half owns the operations the
 * browser cannot do itself: saving the edited source, reading the files named
 * by `include::` and `plantuml::` directives, and serving the vendored PlantUML
 * engine to the hidden renderer iframe. The data routes are deliberately narrow:
 *
 * - `connection.requestRejection` applies the Web carrier's Host/Origin fence
 *   and browser-cookie authentication before anything else.
 * - The body is bounded JSON; include targets may be AsciiDoc or PlantUML
 *   sources and PlantUML diagram targets must be PlantUML sources, all inside
 *   the session workspace. Source reads never write and work in read-only
 *   sessions.
 * - The session must own a live Agent, and the target must resolve inside that
 *   session's current working directory. A symlink or `..` escape therefore
 *   fails the same containment check as a direct path outside the workspace.
 * - The write is atomic and guarded by the source version the editor read, so
 *   a concurrent external edit surfaces as `409 stale` instead of being lost.
 *   The editor can explicitly overwrite after the user confirms.
 * - The session's sandbox policy for this call fences the write. A `read-only`
 *   session is refused; the browser shows the reason.
 * - The PlantUML asset route serves only the fixed vendored file list. The
 *   renderer document carries a CSP that confines the engine to this origin.
 */

/** Route the browser editor posts to. Keep in sync with the client bundle. */
const SAVE_PATH = '/asciidoc-preview/save'
/** Route the browser include processor posts to. Keep in sync with the client bundle. */
const INCLUDE_PATH = '/asciidoc-preview/include'
/** Prefix for the hidden PlantUML renderer and its vendored engine. Keep in sync with the client bundle. */
const PLANTUML_ASSET_PREFIX = '/asciidoc-preview/plantuml'
/** Route the browser PlantUML extension posts to for diagram sources. Keep in sync with the client bundle. */
const PLANTUML_SOURCE_PATH = '/asciidoc-preview/plantuml/source'
/** UTF-8 content ceiling, before JSON escaping. */
const MAX_CONTENT_BYTES = 8 * 1024 * 1024
/**
 * Complete JSON request ceiling for save. JSON can escape one content byte as
 * six bytes of text (`\u0000`), so the body ceiling must cover that worst case
 * or a valid file below MAX_CONTENT_BYTES would be refused before parsing.
 */
const MAX_BODY_BYTES = MAX_CONTENT_BYTES * 6 + 256 * 1024
/** Small request ceiling for one include or PlantUML source lookup. */
const MAX_INCLUDE_BODY_BYTES = 64 * 1024
/** Inclusive byte ceiling for one included or PlantUML source file. */
const MAX_INCLUDE_BYTES = 2 * 1024 * 1024
/** PlantUML source files a diagram or a local PlantUML include may read. */
const PLANTUML_SOURCE_SUFFIX = /\.(?:puml|iuml|plantuml|pu)$/i
/**
 * Files the editor may save and AsciiDoc include directives may pull in:
 * AsciiDoc documents and PlantUML sources. The latter is how a `[plantuml]`
 * block uses `include::diagram.puml[]` and how a `.puml` file is edited.
 */
const SOURCE_SUFFIX = /\.(?:adoc|asciidoc|ad|puml|iuml|plantuml|pu)$/i
/** Files whose directory can anchor a `plantuml::` or local `!include` read. */
const PLANTUML_BASE_SUFFIX = /\.(?:adoc|asciidoc|ad|puml|iuml|plantuml|pu)$/i
/** A Windows rooted path (`\\server\share`, `\\?\`, `//server/share`) can leave the local namespace. */
const WINDOWS_ROOTED_PATH = /^[\\/]{2}/

/**
 * Whether a raw client path starts with a Windows UNC or device prefix that is
 * not itself inside the workspace root. Calling `fs.resolve` on such a path can
 * make `realpath` contact a remote SMB host before the canonical containment
 * check gets a chance to reject it. A workspace legitimately rooted on a UNC
 * share keeps working because paths below that trusted root are allowed.
 * @param {string} root - the session's workspace root.
 * @param {string} value - the raw path from a request or a document directive.
 * @returns {boolean} true when resolving the path could touch a foreign host/device.
 */
function isForeignWindowsRootedPath(root, value) {
  if (!WINDOWS_ROOTED_PATH.test(value)) return false
  const normalize = (input) => input.replace(/\//g, '\\').toLowerCase()
  const candidate = normalize(value)
  const base = normalize(root).replace(/\\+$/, '')
  if (base.length === 0) return true
  return candidate !== base && !candidate.startsWith(base + '\\')
}

/**
 * Build an error payload that also names the resolved target the client may
 * keep watching. Only call this after containment has passed; paths outside
 * the workspace must never become a watch address.
 * @param {string} code - stable error code.
 * @param {string} message - printable error.
 * @param {string | undefined} path - resolved in-workspace target path.
 * @param {string | undefined} version - target version when already known.
 * @returns {{ code: string, message: string, path?: string, version?: string }} wire payload.
 */
function targetFailure(code, message, path, version) {
  return {
    code,
    message,
    ...(typeof path === 'string' && path.length > 0 ? { path } : {}),
    ...(typeof version === 'string' && version.length > 0 ? { version } : {}),
  }
}

/**
 * The fixed files the hidden PlantUML renderer may request. The CSP applies to
 * the renderer document only: the engine may use eval/WebAssembly and blob
 * workers, but it may not load remote scripts, styles, images, or make remote
 * requests. Local file includes go through `PLANTUML_SOURCE_PATH` instead.
 */
const PLANTUML_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:",
  "worker-src 'self' blob: data:",
  "connect-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ')

/** Fixed renderer assets, resolved next to this package rather than the workspace. */
const PLANTUML_ASSETS = new Map([
  ['renderer.html', { file: new URL('./src/plantuml/renderer.html', import.meta.url), type: 'text/html; charset=utf-8', document: true }],
  ['renderer.js', { file: new URL('./src/plantuml/renderer.js', import.meta.url), type: 'text/javascript; charset=utf-8' }],
  ['plantuml.js', { file: new URL('./vendor/plantuml/plantuml.js', import.meta.url), type: 'text/javascript; charset=utf-8' }],
  ['viz-global.js', { file: new URL('./vendor/plantuml/viz-global.js', import.meta.url), type: 'text/javascript; charset=utf-8' }],
  ['themes.js', { file: new URL('./vendor/plantuml/themes.js', import.meta.url), type: 'text/javascript; charset=utf-8' }],
  ['openiconic.js', { file: new URL('./vendor/plantuml/openiconic.js', import.meta.url), type: 'text/javascript; charset=utf-8' }],
  ['emoji.js', { file: new URL('./vendor/plantuml/emoji.js', import.meta.url), type: 'text/javascript; charset=utf-8' }],
])
/** Bytes read once per asset name; the files are immutable for this module generation. */
const plantUmlAssetCache = new Map()

/** Services this Host half needs; a missing one keeps the plugin inactive. */
export const inject = ['webServer', 'connection', 'fs', 'sandboxPolicy', 'agents', 'workingDirectory']

/**
 * Send one JSON response with caching disabled.
 * @param {import('node:http').ServerResponse} res - response.
 * @param {number} status - HTTP status.
 * @param {unknown} payload - JSON-serializable body.
 */
function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

/**
 * Read one fixed PlantUML renderer asset once per module generation.
 * @param {string} name - asset file name below the PlantUML prefix.
 * @returns {Promise<Buffer | undefined>} the bytes, or undefined for a missing asset.
 */
async function loadPlantUmlAsset(name) {
  const asset = PLANTUML_ASSETS.get(name)
  if (asset === undefined) return undefined
  let pending = plantUmlAssetCache.get(name)
  if (pending === undefined) {
    pending = readFile(asset.file)
    plantUmlAssetCache.set(name, pending)
  }
  try {
    return await pending
  } catch {
    // A failed read is not cached, so a repaired package can serve the file.
    plantUmlAssetCache.delete(name)
    return undefined
  }
}

/**
 * Collect a bounded request body as UTF-8 text.
 * @param {import('node:http').IncomingMessage} req - request.
 * @param {number} limit - inclusive byte ceiling.
 * @returns {Promise<string | null>} the text, or null past the ceiling.
 */
async function readBoundedBody(req, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > limit) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size).toString('utf8')
}

/**
 * Validate the save payload at the wire.
 * @param {string} text - request body text.
 * @returns {{
 *   sessionId: string, path: string, content: string, version: string, force: boolean,
 * } | null} the parsed payload, or null when malformed.
 */
function parseSaveBody(text) {
  let body
  try {
    body = JSON.parse(text)
  } catch {
    // A non-JSON body is exactly the null case.
    return null
  }
  if (typeof body !== 'object' || body === null) return null
  const { sessionId, path, content, version, force } = body
  if (typeof sessionId !== 'string' || sessionId.length === 0) return null
  if (typeof path !== 'string' || path.length === 0) return null
  if (typeof content !== 'string') return null
  if (force !== undefined && typeof force !== 'boolean') return null
  if (version !== undefined && typeof version !== 'string') return null
  if (force !== true && (typeof version !== 'string' || version.length === 0)) return null
  return { sessionId, path, content, version: version ?? '', force: force === true }
}

/**
 * Validate one include read request at the wire.
 * @param {string} text - request body text.
 * @returns {{ sessionId: string, from: string, target: string } | null} the parsed payload, or null when malformed.
 */
function parseIncludeBody(text) {
  let body
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null) return null
  const { sessionId, from, target } = body
  if (typeof sessionId !== 'string' || sessionId.length === 0) return null
  if (typeof from !== 'string' || from.length === 0 || from.length > 4096) return null
  if (typeof target !== 'string' || target.length === 0 || target.length > 4096) return null
  return { sessionId, from, target }
}

/**
 * Map one filesystem/policy failure to a response code and status.
 * @param {unknown} error - thrown failure.
 * @returns {{ status: number, code: string, message: string }} the wire answer.
 */
function includeFailure(error) {
  const code = typeof error === 'object' && error !== null && typeof error.code === 'string' ? error.code : ''
  if (code === 'FS_NOT_FOUND') {
    return { status: 404, code: 'not-found', message: 'The included file does not exist.' }
  }
  if (code === 'FS_TOO_LARGE') {
    return { status: 413, code: 'too-large', message: 'The included file is too large.' }
  }
  if (code === 'FS_NOT_REGULAR_FILE') {
    return { status: 400, code: 'not-a-file', message: 'The include target is not a regular file.' }
  }
  if (code === 'FS_PERMISSION_DENIED') {
    return { status: 403, code: 'permission', message: 'Permission denied for this include.' }
  }
  if (code === 'FS_SANDBOX_DENIED') {
    return { status: 403, code: 'denied', message: 'The session sandbox denies this include.' }
  }
  if (code === 'SANDBOX_INVALID_ROOT') {
    return { status: 400, code: 'invalid-root', message: 'The session workspace root is invalid.' }
  }
  return { status: 500, code: 'server-error', message: 'The include read failed.' }
}

/**
 * Map one filesystem/policy failure to a response code and status.
 * @param {unknown} error - thrown failure.
 * @returns {{ status: number, code: string, message: string }} the wire answer.
 */
function saveFailure(error) {
  const code = typeof error === 'object' && error !== null && typeof error.code === 'string' ? error.code : ''
  if (code === 'FS_STALE_VERSION') {
    return { status: 409, code: 'stale', message: 'The file changed on disk before this save.' }
  }
  if (code === 'FS_SANDBOX_DENIED') {
    return { status: 403, code: 'denied', message: 'The session sandbox denies this write.' }
  }
  if (code === 'FS_PERMISSION_DENIED') {
    return { status: 403, code: 'permission', message: 'Permission denied for this file.' }
  }
  if (code === 'SANDBOX_INVALID_ROOT') {
    return { status: 400, code: 'invalid-root', message: 'The session workspace root is invalid.' }
  }
  if (code === 'FS_NOT_FOUND') {
    return { status: 404, code: 'not-found', message: 'The file no longer exists.' }
  }
  if (code === 'FS_NOT_REGULAR_FILE') {
    return { status: 400, code: 'not-a-file', message: 'The target is not a regular file.' }
  }
  if (code === 'FS_TOO_LARGE') {
    return { status: 413, code: 'too-large', message: 'The file is too large to save.' }
  }
  return { status: 500, code: 'server-error', message: 'The file write failed.' }
}

/**
 * Register the save route for this plugin's lifetime.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SAVE_PATH,
    handler: async (req, res) => {
      const rejection = ctx.connection.requestRejection(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      const essence = String(req.headers['content-type']).split(';', 1)[0].trim().toLowerCase()
      if (essence !== 'application/json') {
        sendJson(res, 415, { code: 'unsupported-media-type', message: 'content-type must be application/json' })
        return
      }
      let text
      try {
        text = await readBoundedBody(req, MAX_BODY_BYTES)
      } catch {
        sendJson(res, 400, { code: 'bad-request', message: 'The request body could not be read.' })
        return
      }
      if (text === null) {
        sendJson(res, 413, { code: 'payload-too-large', message: 'The request body is too large.' })
        return
      }
      const body = parseSaveBody(text)
      if (body === null) {
        sendJson(res, 400, { code: 'bad-request', message: 'The save payload is incomplete.' })
        return
      }
      if (!SOURCE_SUFFIX.test(body.path)) {
        sendJson(res, 400, {
          code: 'unsupported-file',
          message: 'Only .adoc, .asciidoc, .ad, .puml, .iuml, .plantuml, and .pu files are editable.',
        })
        return
      }
      if (Buffer.byteLength(body.content, 'utf8') > MAX_CONTENT_BYTES) {
        sendJson(res, 413, { code: 'too-large', message: 'The document is too large to save.' })
        return
      }
      if (body.content.includes('\0')) {
        sendJson(res, 400, { code: 'bad-request', message: 'The content contains a NUL byte.' })
        return
      }

      const agent = ctx.agents.get(body.sessionId)
      if (agent === undefined) {
        sendJson(res, 404, { code: 'session-not-found', message: 'The session is not active.' })
        return
      }
      const session = agent.session
      const root = ctx.workingDirectory.get(session)
      if (isForeignWindowsRootedPath(root, body.path)) {
        sendJson(res, 403, {
          code: 'outside-workspace',
          message: 'This file is outside the session workspace and cannot be edited here.',
        })
        return
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 30_000)
      try {
        const policy = ctx.sandboxPolicy.resolve({ session })
        const rootTarget = await ctx.fs.resolve(root, { signal: controller.signal })
        const target = await ctx.fs.resolve(body.path, { cwd: root, signal: controller.signal })
        if (!SOURCE_SUFFIX.test(target.displayPath)) {
          sendJson(res, 400, {
            code: 'unsupported-file',
            message: 'Only .adoc, .asciidoc, .ad, .puml, .iuml, .plantuml, and .pu files are editable.',
          })
          return
        }
        if (!ctx.fs.contains(rootTarget, target)) {
          sendJson(res, 403, {
            code: 'outside-workspace',
            message: 'This file is outside the session workspace and cannot be edited here.',
          })
          return
        }
        const info = await ctx.fs.stat(target, controller.signal)
        if (info === undefined) {
          sendJson(res, 404, { code: 'not-found', message: 'The file no longer exists.' })
          return
        }
        if (info.type !== 'file') {
          sendJson(res, 400, { code: 'not-a-file', message: 'The target is not a regular file.' })
          return
        }
        const expected = body.force
          ? undefined
          : { kind: 'replaceIfVersion', version: body.version }
        const outcome = await ctx.fs.writeText(target, body.content, expected, controller.signal, policy)
        sendJson(res, 200, { ok: true, version: String(outcome.version) })
      } catch (error) {
        if (controller.signal.aborted) {
          sendJson(res, 504, { code: 'timeout', message: 'The file write timed out.' })
          return
        }
        const failure = saveFailure(error)
        if (failure.status >= 500) {
          console.warn('[asciidoc-preview] save failed:', error instanceof Error ? error.message : String(error))
        }
        sendJson(res, failure.status, { code: failure.code, message: failure.message })
      } finally {
        clearTimeout(timer)
      }
    },
  }), `asciidoc-preview: POST ${SAVE_PATH}`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: INCLUDE_PATH,
    handler: async (req, res) => {
      const rejection = ctx.connection.requestRejection(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      const essence = String(req.headers['content-type']).split(';', 1)[0].trim().toLowerCase()
      if (essence !== 'application/json') {
        sendJson(res, 415, { code: 'unsupported-media-type', message: 'content-type must be application/json' })
        return
      }
      let text
      try {
        text = await readBoundedBody(req, MAX_INCLUDE_BODY_BYTES)
      } catch {
        sendJson(res, 400, { code: 'bad-request', message: 'The request body could not be read.' })
        return
      }
      if (text === null) {
        sendJson(res, 413, { code: 'payload-too-large', message: 'The request body is too large.' })
        return
      }
      const body = parseIncludeBody(text)
      if (body === null) {
        sendJson(res, 400, { code: 'bad-request', message: 'The include payload is incomplete.' })
        return
      }

      const agent = ctx.agents.get(body.sessionId)
      if (agent === undefined) {
        sendJson(res, 404, { code: 'session-not-found', message: 'The session is not active.' })
        return
      }
      const session = agent.session
      const root = ctx.workingDirectory.get(session)
      if (isForeignWindowsRootedPath(root, body.from)) {
        sendJson(res, 403, {
          code: 'outside-workspace',
          message: 'The including file is outside the session workspace.',
        })
        return
      }
      if (isForeignWindowsRootedPath(root, body.target)) {
        sendJson(res, 403, {
          code: 'outside-workspace',
          message: 'The included file is outside the session workspace.',
        })
        return
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 30_000)
      let watchableTarget
      let watchableVersion
      try {
        const rootTarget = await ctx.fs.resolve(root, { signal: controller.signal })
        const fromTarget = await ctx.fs.resolve(body.from, { cwd: root, signal: controller.signal })
        if (!SOURCE_SUFFIX.test(fromTarget.displayPath)) {
          sendJson(res, 400, {
            code: 'unsupported-file',
            message: 'Only AsciiDoc and PlantUML source files can include or be included.',
          })
          return
        }
        if (!ctx.fs.contains(rootTarget, fromTarget)) {
          sendJson(res, 403, {
            code: 'outside-workspace',
            message: 'The including file is outside the session workspace.',
          })
          return
        }
        const fromInfo = await ctx.fs.stat(fromTarget, controller.signal)
        if (fromInfo === undefined) {
          sendJson(res, 404, { code: 'not-found', message: 'The including file does not exist.' })
          return
        }
        if (fromInfo.type !== 'file') {
          sendJson(res, 400, { code: 'not-a-file', message: 'The including file is not a regular file.' })
          return
        }
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(body.target) || /^data:/i.test(body.target)) {
          sendJson(res, 400, { code: 'unsupported-target', message: 'Remote includes are not supported.' })
          return
        }
        const target = await ctx.fs.resolve(body.target, {
          cwd: dirname(fromTarget.displayPath),
          signal: controller.signal,
        })
        if (!SOURCE_SUFFIX.test(target.displayPath)) {
          sendJson(res, 400, {
            code: 'unsupported-file',
            message: 'Only .adoc, .asciidoc, .ad, .puml, .iuml, .plantuml, and .pu files can be included.',
          })
          return
        }
        if (!ctx.fs.contains(rootTarget, target)) {
          sendJson(res, 403, {
            code: 'outside-workspace',
            message: 'The included file is outside the session workspace.',
          })
          return
        }
        // From here on the target is inside the workspace, so the client may
        // keep watching it even when the read itself fails.
        watchableTarget = target.displayPath
        const info = await ctx.fs.stat(target, controller.signal)
        if (info === undefined) {
          sendJson(res, 404, targetFailure('not-found', 'The included file does not exist.', watchableTarget))
          return
        }
        watchableVersion = String(info.version)
        if (info.type !== 'file') {
          sendJson(res, 400, targetFailure('not-a-file', 'The include target is not a regular file.', watchableTarget, watchableVersion))
          return
        }
        if (typeof info.size === 'number' && info.size > MAX_INCLUDE_BYTES) {
          sendJson(res, 413, targetFailure('too-large', 'The included file is too large.', watchableTarget, watchableVersion))
          return
        }
        const bytes = await ctx.fs.readBytes(target, controller.signal, MAX_INCLUDE_BYTES)
        let content
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        } catch {
          sendJson(res, 400, targetFailure('not-text', 'The included file is not valid UTF-8 text.', watchableTarget, watchableVersion))
          return
        }
        if (content.includes('\0')) {
          sendJson(res, 400, targetFailure('not-text', 'The included file is not text.', watchableTarget, watchableVersion))
          return
        }
        sendJson(res, 200, { ok: true, path: target.displayPath, version: String(info.version), text: content })
      } catch (error) {
        if (controller.signal.aborted) {
          sendJson(res, 504, { code: 'timeout', message: 'The include read timed out.' })
          return
        }
        const failure = includeFailure(error)
        if (failure.status >= 500) {
          console.warn('[asciidoc-preview] include failed:', error instanceof Error ? error.message : String(error))
        }
        sendJson(res, failure.status, targetFailure(failure.code, failure.message, watchableTarget, watchableVersion))
      } finally {
        clearTimeout(timer)
      }
    },
  }), `asciidoc-preview: POST ${INCLUDE_PATH}`)

  // Fixed renderer assets. These are not workspace data, so the route serves
  // only the whitelist above and needs no session admission.
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PLANTUML_ASSET_PREFIX,
    handler: async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.statusCode = 405
        res.setHeader('allow', 'GET, HEAD')
        res.end()
        return
      }
      let name = ''
      try {
        const pathname = new URL(req.url, 'http://asciidoc-preview.local').pathname
        if (pathname.startsWith(PLANTUML_ASSET_PREFIX + '/')) {
          name = pathname.slice(PLANTUML_ASSET_PREFIX.length + 1)
        }
      } catch {
        name = ''
      }
      const asset = PLANTUML_ASSETS.get(name)
      const bytes = asset === undefined ? undefined : await loadPlantUmlAsset(name)
      if (asset === undefined || bytes === undefined) {
        res.statusCode = 404
        res.end()
        return
      }
      res.statusCode = 200
      res.setHeader('content-type', asset.type)
      // Versions are pinned and the Host reloads when the package changes, but
      // no-store keeps a rebuilt local plugin from serving a stale 3 MB engine.
      res.setHeader('cache-control', 'no-store')
      res.setHeader('x-content-type-options', 'nosniff')
      res.setHeader('cross-origin-resource-policy', 'same-origin')
      if (asset.document === true) res.setHeader('content-security-policy', PLANTUML_CSP)
      if (req.method === 'HEAD') res.end()
      else res.end(bytes)
    },
  }), `asciidoc-preview: GET ${PLANTUML_ASSET_PREFIX}/*`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: PLANTUML_SOURCE_PATH,
    handler: async (req, res) => {
      const rejection = ctx.connection.requestRejection(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      const essence = String(req.headers['content-type']).split(';', 1)[0].trim().toLowerCase()
      if (essence !== 'application/json') {
        sendJson(res, 415, { code: 'unsupported-media-type', message: 'content-type must be application/json' })
        return
      }
      let text
      try {
        text = await readBoundedBody(req, MAX_INCLUDE_BODY_BYTES)
      } catch {
        sendJson(res, 400, { code: 'bad-request', message: 'The request body could not be read.' })
        return
      }
      if (text === null) {
        sendJson(res, 413, { code: 'payload-too-large', message: 'The request body is too large.' })
        return
      }
      const body = parseIncludeBody(text)
      if (body === null) {
        sendJson(res, 400, { code: 'bad-request', message: 'The PlantUML source payload is incomplete.' })
        return
      }

      const agent = ctx.agents.get(body.sessionId)
      if (agent === undefined) {
        sendJson(res, 404, { code: 'session-not-found', message: 'The session is not active.' })
        return
      }
      const session = agent.session
      const root = ctx.workingDirectory.get(session)
      if (isForeignWindowsRootedPath(root, body.from)) {
        sendJson(res, 403, {
          code: 'outside-workspace',
          message: 'The PlantUML base file is outside the session workspace.',
        })
        return
      }
      if (isForeignWindowsRootedPath(root, body.target)) {
        sendJson(res, 403, {
          code: 'outside-workspace',
          message: 'The PlantUML source is outside the session workspace.',
        })
        return
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 30_000)
      let watchableTarget
      let watchableVersion
      try {
        const rootTarget = await ctx.fs.resolve(root, { signal: controller.signal })
        const fromTarget = await ctx.fs.resolve(body.from, { cwd: root, signal: controller.signal })
        if (!PLANTUML_BASE_SUFFIX.test(fromTarget.displayPath)) {
          sendJson(res, 400, {
            code: 'unsupported-file',
            message: 'PlantUML sources must be anchored in an AsciiDoc or PlantUML file.',
          })
          return
        }
        if (!ctx.fs.contains(rootTarget, fromTarget)) {
          sendJson(res, 403, {
            code: 'outside-workspace',
            message: 'The PlantUML base file is outside the session workspace.',
          })
          return
        }
        const fromInfo = await ctx.fs.stat(fromTarget, controller.signal)
        if (fromInfo === undefined) {
          sendJson(res, 404, { code: 'not-found', message: 'The PlantUML base file does not exist.' })
          return
        }
        if (fromInfo.type !== 'file') {
          sendJson(res, 400, { code: 'not-a-file', message: 'The PlantUML base file is not a regular file.' })
          return
        }
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(body.target) || /^data:/i.test(body.target)) {
          sendJson(res, 400, { code: 'unsupported-target', message: 'Remote PlantUML sources are not supported.' })
          return
        }
        const target = await ctx.fs.resolve(body.target, {
          cwd: dirname(fromTarget.displayPath),
          signal: controller.signal,
        })
        if (!PLANTUML_SOURCE_SUFFIX.test(target.displayPath)) {
          sendJson(res, 400, {
            code: 'unsupported-file',
            message: 'Only .puml, .iuml, .plantuml, and .pu files can be loaded for PlantUML.',
          })
          return
        }
        if (!ctx.fs.contains(rootTarget, target)) {
          sendJson(res, 403, {
            code: 'outside-workspace',
            message: 'The PlantUML source is outside the session workspace.',
          })
          return
        }
        // From here on the target is inside the workspace, so the client may
        // keep watching it even when the read itself fails.
        watchableTarget = target.displayPath
        const info = await ctx.fs.stat(target, controller.signal)
        if (info === undefined) {
          sendJson(res, 404, targetFailure('not-found', 'The PlantUML source does not exist.', watchableTarget))
          return
        }
        watchableVersion = String(info.version)
        if (info.type !== 'file') {
          sendJson(res, 400, targetFailure('not-a-file', 'The PlantUML source is not a regular file.', watchableTarget, watchableVersion))
          return
        }
        if (typeof info.size === 'number' && info.size > MAX_INCLUDE_BYTES) {
          sendJson(res, 413, targetFailure('too-large', 'The PlantUML source is too large.', watchableTarget, watchableVersion))
          return
        }
        const bytes = await ctx.fs.readBytes(target, controller.signal, MAX_INCLUDE_BYTES)
        let content
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        } catch {
          sendJson(res, 400, targetFailure('not-text', 'The PlantUML source is not valid UTF-8 text.', watchableTarget, watchableVersion))
          return
        }
        if (content.includes('\0')) {
          sendJson(res, 400, targetFailure('not-text', 'The PlantUML source is not text.', watchableTarget, watchableVersion))
          return
        }
        sendJson(res, 200, { ok: true, path: target.displayPath, version: String(info.version), text: content })
      } catch (error) {
        if (controller.signal.aborted) {
          sendJson(res, 504, { code: 'timeout', message: 'The PlantUML source read timed out.' })
          return
        }
        const failure = includeFailure(error)
        if (failure.status >= 500) {
          console.warn('[asciidoc-preview] PlantUML source read failed:', error instanceof Error ? error.message : String(error))
        }
        sendJson(res, failure.status, targetFailure(failure.code, failure.message, watchableTarget, watchableVersion))
      } finally {
        clearTimeout(timer)
      }
    },
  }), `asciidoc-preview: POST ${PLANTUML_SOURCE_PATH}`)
}
