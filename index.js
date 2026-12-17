import { dirname } from 'node:path'

/**
 * Host half of the AsciiDoc preview bundle.
 *
 * The browser side renders the document; this half owns the two operations the
 * browser cannot do itself: saving the edited source and reading the files named
 * by `include::` directives. Both routes are deliberately narrow:
 *
 * - `connection.requestRejection` applies the Web carrier's Host/Origin fence
 *   and browser-cookie authentication before anything else.
 * - The body is bounded JSON; include targets must be AsciiDoc files inside the
 *   session workspace. Include reads never write and work in read-only sessions.
 * - The session must own a live Agent, and the target must resolve inside that
 *   session's current working directory. A symlink or `..` escape therefore
 *   fails the same containment check as a direct path outside the workspace.
 * - The write is atomic and guarded by the source version the editor read, so
 *   a concurrent external edit surfaces as `409 stale` instead of being lost.
 *   The editor can explicitly overwrite after the user confirms.
 * - The session's sandbox policy for this call fences the write. A `read-only`
 *   session is refused; the browser shows the reason.
 */

/** Route the browser editor posts to. Keep in sync with the client bundle. */
const SAVE_PATH = '/asciidoc-preview/save'
/** Route the browser include processor posts to. Keep in sync with the client bundle. */
const INCLUDE_PATH = '/asciidoc-preview/include'
/** Complete JSON request ceiling for save; content itself has a smaller ceiling. */
const MAX_BODY_BYTES = 9 * 1024 * 1024
/** UTF-8 content ceiling, before JSON escaping. */
const MAX_CONTENT_BYTES = 8 * 1024 * 1024
/** Small request ceiling for one include lookup. */
const MAX_INCLUDE_BODY_BYTES = 64 * 1024
/** Inclusive byte ceiling for one included file. */
const MAX_INCLUDE_BYTES = 2 * 1024 * 1024
/** Only documents this plugin renders are editable or includable. */
const ASCII_DOC_SUFFIX = /\.(?:adoc|asciidoc|ad)$/i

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
      if (!ASCII_DOC_SUFFIX.test(body.path)) {
        sendJson(res, 400, { code: 'unsupported-file', message: 'Only .adoc, .asciidoc, and .ad files are editable.' })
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
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 30_000)
      try {
        const policy = ctx.sandboxPolicy.resolve({ session })
        const rootTarget = await ctx.fs.resolve(root, { signal: controller.signal })
        const target = await ctx.fs.resolve(body.path, { cwd: root, signal: controller.signal })
        if (!ASCII_DOC_SUFFIX.test(target.displayPath)) {
          sendJson(res, 400, { code: 'unsupported-file', message: 'Only .adoc, .asciidoc, and .ad files are editable.' })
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
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 30_000)
      try {
        const rootTarget = await ctx.fs.resolve(root, { signal: controller.signal })
        const fromTarget = await ctx.fs.resolve(body.from, { cwd: root, signal: controller.signal })
        if (!ASCII_DOC_SUFFIX.test(fromTarget.displayPath)) {
          sendJson(res, 400, { code: 'unsupported-file', message: 'Only .adoc, .asciidoc, and .ad files can include or be included.' })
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
        if (!ASCII_DOC_SUFFIX.test(target.displayPath)) {
          sendJson(res, 400, { code: 'unsupported-file', message: 'Only .adoc, .asciidoc, and .ad files can be included.' })
          return
        }
        if (!ctx.fs.contains(rootTarget, target)) {
          sendJson(res, 403, {
            code: 'outside-workspace',
            message: 'The included file is outside the session workspace.',
          })
          return
        }
        const info = await ctx.fs.stat(target, controller.signal)
        if (info === undefined) {
          sendJson(res, 404, { code: 'not-found', message: 'The included file does not exist.' })
          return
        }
        if (info.type !== 'file') {
          sendJson(res, 400, { code: 'not-a-file', message: 'The include target is not a regular file.' })
          return
        }
        if (typeof info.size === 'number' && info.size > MAX_INCLUDE_BYTES) {
          sendJson(res, 413, { code: 'too-large', message: 'The included file is too large.' })
          return
        }
        const bytes = await ctx.fs.readBytes(target, controller.signal, MAX_INCLUDE_BYTES)
        let content
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        } catch {
          sendJson(res, 400, { code: 'not-text', message: 'The included file is not valid UTF-8 text.' })
          return
        }
        if (content.includes('\0')) {
          sendJson(res, 400, { code: 'not-text', message: 'The included file is not text.' })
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
        sendJson(res, failure.status, { code: failure.code, message: failure.message })
      } finally {
        clearTimeout(timer)
      }
    },
  }), `asciidoc-preview: POST ${INCLUDE_PATH}`)
}
