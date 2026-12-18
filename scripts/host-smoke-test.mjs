/**
 * Offline tests for the Host save route.
 *
 * The route is exercised through its registered handler with fake Cordis
 * services, so the test covers auth rejection, payload validation, workspace
 * containment, version guards, sandbox failures, and the exact `writeText`
 * arguments without starting a Harness or touching a real file.
 *
 * Run with:
 *   ELECTRON_RUN_AS_NODE=1 <electron> scripts/host-smoke-test.mjs
 */
import { Readable } from 'node:stream'
import { dirname } from 'node:path'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const SESSION = 'session-1'
const WORKSPACE = 'D:\\workspace'
const FILE = WORKSPACE + '\\demo.adoc'
const PART = WORKSPACE + '\\part.adoc'
const SAVE_PATH = '/asciidoc-preview/save'
const INCLUDE_PATH = '/asciidoc-preview/include'
const PLANTUML_SOURCE_PATH = '/asciidoc-preview/plantuml/source'
const PLANTUML_ASSET_PREFIX = '/asciidoc-preview/plantuml'
const MAX_INCLUDE_BYTES = 2 * 1024 * 1024
const PUML = WORKSPACE + '\\diagram.puml'

/** A fake HTTP response recorder. */
function makeResponse() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name] = value
    },
    end(chunk) {
      if (chunk !== undefined) this.body += String(chunk)
    },
  }
}

/** A fake request stream carrying one JSON body. */
function makeRequest(body, headers = {}, method = 'POST') {
  const req = Readable.from([Buffer.from(body, 'utf8')])
  req.method = method
  req.headers = { 'content-type': 'application/json', ...headers }
  req.resume = () => {}
  return req
}

/**
 * Register the route with fake services.
 * @param {object} overrides - per-test service behavior.
 * @returns {{ call: Function, writes: Array<unknown[]>, route: object }} the harness.
 */
function harness(overrides = {}) {
  const routes = {}
  const writes = []
  const ctx = {
    effect(callback) {
      callback()
    },
    webServer: {
      register(value) {
        routes[value.path] = value
        return () => {}
      },
    },
    connection: { requestRejection: () => undefined },
    agents: {
      get: (id) => (id === SESSION ? { session: { id } } : undefined),
    },
    workingDirectory: { get: () => WORKSPACE },
    sandboxPolicy: {
      resolve: () => ({ mode: 'workspace-write', workspaceRoot: WORKSPACE }),
    },
    fs: {
      resolve: async (path) => ({ targetKey: 'key:' + path, displayPath: path }),
      contains: () => true,
      stat: async () => ({ type: 'file', version: 'v1' }),
      readBytes: async () => new Uint8Array(),
      writeText: async (...args) => {
        writes.push(args)
        return { operation: 'update', version: 'v2', before: null, after: '' }
      },
    },
    ...overrides,
  }
  apply(ctx)
  assert.ok(routes[SAVE_PATH] !== undefined, 'the save route was not registered')
  assert.ok(routes[INCLUDE_PATH] !== undefined, 'the include route was not registered')
  assert.ok(routes[PLANTUML_SOURCE_PATH] !== undefined, 'the PlantUML source route was not registered')
  assert.ok(routes[PLANTUML_ASSET_PREFIX] !== undefined, 'the PlantUML asset route was not registered')
  async function callRoute(route, body, headers, method) {
    const res = makeResponse()
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    await route.handler(makeRequest(text, headers, method), res)
    return {
      status: res.statusCode,
      json: res.body.length > 0 ? JSON.parse(res.body) : null,
    }
  }
  return {
    routes,
    writes,
    async call(body, headers, method) {
      return callRoute(routes[SAVE_PATH], body, headers, method)
    },
    async callInclude(body, headers, method) {
      return callRoute(routes[INCLUDE_PATH], body, headers, method)
    },
    async callSource(body, headers, method) {
      return callRoute(routes[PLANTUML_SOURCE_PATH], body, headers, method)
    },
    async callAsset(name, method = 'GET') {
      const res = makeResponse()
      const req = makeRequest('', {}, method)
      req.url = PLANTUML_ASSET_PREFIX + '/' + name
      await routes[PLANTUML_ASSET_PREFIX].handler(req, res)
      return { status: res.statusCode, headers: res.headers, body: res.body }
    },
  }
}

/** A fake fs for PlantUML source reads: `diagram.puml` resolves to PUML. */
function sourceFs(overrides = {}) {
  return {
    resolve: async (path) => ({
      targetKey: 'key:' + path,
      displayPath: path === 'diagram.puml' ? PUML : path,
    }),
    contains: () => true,
    stat: async () => ({ type: 'file', version: 'puml-v1' }),
    readBytes: async () => new TextEncoder().encode('@startuml\nA -> B\n@enduml\n'),
    ...overrides,
  }
}

/** A fake fs for include reads: the target `part.adoc` resolves to PART. */
function includeFs(overrides = {}) {
  return {
    resolve: async (path) => ({
      targetKey: 'key:' + path,
      displayPath: path === 'part.adoc' ? PART : path,
    }),
    contains: () => true,
    stat: async () => ({ type: 'file', version: 'v1' }),
    readBytes: async () => new TextEncoder().encode('Included text\n'),
    ...overrides,
  }
}

const includeBody = {
  sessionId: SESSION,
  from: FILE,
  target: 'part.adoc',
}

const sourceBody = {
  sessionId: SESSION,
  from: FILE,
  target: 'diagram.puml',
}

const validBody = {
  sessionId: SESSION,
  path: FILE,
  content: '= Edited\n',
  version: 'v1',
}

// 1. A valid save writes the exact content under the session policy.
{
  const test = harness()
  const answer = await test.call(validBody)
  assert.equal(answer.status, 200)
  assert.equal(answer.json.version, 'v2')
  assert.equal(test.writes.length, 1)
  const [target, content, expected, , policy] = test.writes[0]
  assert.equal(target.displayPath, FILE)
  assert.equal(content, validBody.content)
  assert.deepEqual(expected, { kind: 'replaceIfVersion', version: 'v1' })
  assert.equal(policy.mode, 'workspace-write')
}

// 2. `force` omits the version guard.
{
  const test = harness()
  const answer = await test.call({ ...validBody, force: true })
  assert.equal(answer.status, 200)
  assert.equal(test.writes.length, 1)
  assert.equal(test.writes[0][2], undefined)
}

// 3. A stale version is reported as 409.
{
  const test = harness({
    fs: {
      resolve: async (path) => ({ targetKey: path, displayPath: path }),
      contains: () => true,
      stat: async () => ({ type: 'file', version: 'v2' }),
      writeText: async () => {
        throw Object.assign(new Error('stale'), { code: 'FS_STALE_VERSION' })
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 409)
  assert.equal(answer.json.code, 'stale')
}

// 4. A sandbox denial is reported as 403 without leaking the mode text.
{
  const test = harness({
    fs: {
      resolve: async (path) => ({ targetKey: path, displayPath: path }),
      contains: () => true,
      stat: async () => ({ type: 'file', version: 'v1' }),
      writeText: async () => {
        throw Object.assign(new Error('denied'), { code: 'FS_SANDBOX_DENIED' })
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 403)
  assert.equal(answer.json.code, 'denied')
}

// 5. A path outside the workspace is refused before any write.
{
  const test = harness({
    fs: {
      resolve: async (path) => ({ targetKey: path, displayPath: path }),
      contains: () => false,
      stat: async () => ({ type: 'file', version: 'v1' }),
      writeText: async () => {
        throw new Error('must not be called')
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 403)
  assert.equal(answer.json.code, 'outside-workspace')
  assert.equal(test.writes.length, 0)
}

// 6. Files outside the editable AsciiDoc and PlantUML source types are refused.
{
  const test = harness()
  const answer = await test.call({ ...validBody, path: WORKSPACE + '\\notes.txt' })
  assert.equal(answer.status, 400)
  assert.equal(answer.json.code, 'unsupported-file')
}

// 7. The connection trust fence runs before the body is read.
{
  const test = harness({
    connection: { requestRejection: () => 401 },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 401)
  assert.equal(answer.json, null)
}

// 8. Malformed JSON and a missing version are refused.
{
  const test = harness()
  const badJson = await test.call('{not json')
  assert.equal(badJson.status, 400)
  const noVersion = await test.call({ ...validBody, version: undefined })
  assert.equal(noVersion.status, 400)
}

// 9. Only POST is accepted.
{
  const test = harness()
  const answer = await test.call(validBody, {}, 'GET')
  assert.equal(answer.status, 405)
}

// 10. An unknown session is refused.
{
  const test = harness()
  const answer = await test.call({ ...validBody, sessionId: 'other' })
  assert.equal(answer.status, 404)
  assert.equal(answer.json.code, 'session-not-found')
}

// 11. A missing target is reported before any write.
{
  const test = harness({
    fs: {
      resolve: async (path) => ({ targetKey: path, displayPath: path }),
      contains: () => true,
      stat: async () => undefined,
      writeText: async () => {
        throw new Error('must not be called')
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 404)
  assert.equal(answer.json.code, 'not-found')
  assert.equal(test.writes.length, 0)
}

// 12. A directory target is refused.
{
  const test = harness({
    fs: {
      resolve: async (path) => ({ targetKey: path, displayPath: path }),
      contains: () => true,
      stat: async () => ({ type: 'directory', version: 'v1' }),
      writeText: async () => {
        throw new Error('must not be called')
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 400)
  assert.equal(answer.json.code, 'not-a-file')
}

// 13. A non-JSON media type is refused.
{
  const test = harness()
  const answer = await test.call(validBody, { 'content-type': 'text/plain' })
  assert.equal(answer.status, 415)
}

// 14. A NUL byte in the content is refused.
{
  const test = harness()
  const answer = await test.call({ ...validBody, content: 'a\u0000b' })
  assert.equal(answer.status, 400)
}

// 15. A sandbox-policy root failure becomes a coded 400.
{
  const test = harness({
    sandboxPolicy: {
      resolve: () => {
        throw Object.assign(new Error('invalid root'), { code: 'SANDBOX_INVALID_ROOT' })
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 400)
  assert.equal(answer.json.code, 'invalid-root')
}

// 16. A permission denial is distinct from a read-only sandbox denial.
{
  const test = harness({
    fs: {
      resolve: async (path) => ({ targetKey: path, displayPath: path }),
      contains: () => true,
      stat: async () => ({ type: 'file', version: 'v1' }),
      writeText: async () => {
        throw Object.assign(new Error('permission'), { code: 'FS_PERMISSION_DENIED' })
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 403)
  assert.equal(answer.json.code, 'permission')
}

// 17. The resolved target itself must still be an editable source type.
{
  const test = harness({
    fs: {
      resolve: async () => ({ targetKey: 'resolved', displayPath: WORKSPACE + '\\notes.txt' }),
      contains: () => true,
      stat: async () => ({ type: 'file', version: 'v1' }),
      writeText: async () => {
        throw new Error('must not be called')
      },
    },
  })
  const answer = await test.call(validBody)
  assert.equal(answer.status, 400)
  assert.equal(answer.json.code, 'unsupported-file')
}

// 18. A valid include read returns the resolved file, version, and content.
{
  const calls = []
  const test = harness({
    fs: includeFs({
      resolve: async (path, opts) => {
        calls.push({ path, cwd: opts === undefined ? undefined : opts.cwd })
        return { targetKey: 'key:' + path, displayPath: path === 'part.adoc' ? PART : path }
      },
      readBytes: async (target, signal, maxBytes) => {
        assert.equal(target.displayPath, PART)
        assert.equal(maxBytes, MAX_INCLUDE_BYTES)
        return new TextEncoder().encode('Included text\n')
      },
    }),
    sandboxPolicy: {
      resolve: () => {
        throw new Error('include reads must not resolve a write policy')
      },
    },
  })
  const answer = await test.callInclude(includeBody)
  assert.equal(answer.status, 200)
  assert.equal(answer.json.ok, true)
  assert.equal(answer.json.path, PART)
  assert.equal(answer.json.version, 'v1')
  assert.equal(answer.json.text, 'Included text\n')
  assert.equal(test.writes.length, 0)
  const targetCall = calls.find((call) => call.path === 'part.adoc')
  assert.ok(targetCall !== undefined, 'the target was not resolved relative to the including file')
  assert.equal(targetCall.cwd, dirname(FILE))
}

// 19. The connection trust fence runs before an include read.
{
  const test = harness({
    fs: includeFs({
      readBytes: async () => {
        throw new Error('must not be called')
      },
    }),
    connection: { requestRejection: () => 401 },
  })
  const answer = await test.callInclude(includeBody)
  assert.equal(answer.status, 401)
  assert.equal(answer.json, null)
}

// 20. Include reads accept only POST and JSON.
{
  const test = harness({ fs: includeFs() })
  assert.equal((await test.callInclude(includeBody, {}, 'GET')).status, 405)
  assert.equal((await test.callInclude(includeBody, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await test.callInclude('{not json')).status, 400)
  assert.equal((await test.callInclude({ sessionId: SESSION, from: FILE })).status, 400)
}

// 21. An unknown session is refused for include reads.
{
  const test = harness({ fs: includeFs() })
  const answer = await test.callInclude({ ...includeBody, sessionId: 'other' })
  assert.equal(answer.status, 404)
  assert.equal(answer.json.code, 'session-not-found')
}

// 22. Include reads are confined to the session workspace on both ends.
{
  const fromOutside = harness({
    fs: includeFs({ contains: (root, child) => child.displayPath !== FILE }),
  })
  const first = await fromOutside.callInclude(includeBody)
  assert.equal(first.status, 403)
  assert.equal(first.json.code, 'outside-workspace')

  const targetOutside = harness({
    fs: includeFs({ contains: (root, child) => child.displayPath !== PART }),
  })
  const second = await targetOutside.callInclude(includeBody)
  assert.equal(second.status, 403)
  assert.equal(second.json.code, 'outside-workspace')
}

// 23. Include targets and including files must be AsciiDoc or PlantUML sources.
{
  const targetSuffix = harness({
    fs: includeFs({
      resolve: async (path) => ({
        targetKey: 'key:' + path,
        displayPath: path === 'part.adoc' ? WORKSPACE + '\\notes.txt' : path,
      }),
    }),
  })
  const first = await targetSuffix.callInclude(includeBody)
  assert.equal(first.status, 400)
  assert.equal(first.json.code, 'unsupported-file')

  const fromSuffix = harness({ fs: includeFs() })
  const second = await fromSuffix.callInclude({ ...includeBody, from: WORKSPACE + '\\notes.txt' })
  assert.equal(second.status, 400)
  assert.equal(second.json.code, 'unsupported-file')
}

// 24. Missing, directory, URL, oversized, and non-text includes have coded failures.
{
  const missing = harness({
    fs: includeFs({
      stat: async (target) => (target.displayPath === PART ? undefined : { type: 'file', version: 'v1' }),
    }),
  })
  const missingAnswer = await missing.callInclude(includeBody)
  assert.equal(missingAnswer.status, 404)
  assert.equal(missingAnswer.json.code, 'not-found')
  assert.equal(missingAnswer.json.path, PART)

  const directory = harness({
    fs: includeFs({
      stat: async (target) => ({ type: target.displayPath === PART ? 'directory' : 'file', version: 'v1' }),
    }),
  })
  const directoryAnswer = await directory.callInclude(includeBody)
  assert.equal(directoryAnswer.status, 400)
  assert.equal(directoryAnswer.json.code, 'not-a-file')
  assert.equal(directoryAnswer.json.path, PART)
  assert.equal(directoryAnswer.json.version, 'v1')

  const remote = harness({ fs: includeFs() })
  const remoteAnswer = await remote.callInclude({ ...includeBody, target: 'https://example.com/part.adoc' })
  assert.equal(remoteAnswer.status, 400)
  assert.equal(remoteAnswer.json.code, 'unsupported-target')

  const tooLarge = harness({
    fs: includeFs({
      stat: async (target) => ({
        type: 'file',
        version: 'v1',
        size: target.displayPath === PART ? MAX_INCLUDE_BYTES + 1 : 10,
      }),
    }),
  })
  const tooLargeAnswer = await tooLarge.callInclude(includeBody)
  assert.equal(tooLargeAnswer.status, 413)
  assert.equal(tooLargeAnswer.json.code, 'too-large')
  assert.equal(tooLargeAnswer.json.path, PART)
  assert.equal(tooLargeAnswer.json.version, 'v1')

  const readTooLarge = harness({
    fs: includeFs({
      readBytes: async () => {
        throw Object.assign(new Error('too large'), { code: 'FS_TOO_LARGE' })
      },
    }),
  })
  const readTooLargeAnswer = await readTooLarge.callInclude(includeBody)
  assert.equal(readTooLargeAnswer.status, 413)
  assert.equal(readTooLargeAnswer.json.code, 'too-large')
  assert.equal(readTooLargeAnswer.json.path, PART)
  assert.equal(readTooLargeAnswer.json.version, 'v1')

  const binary = harness({
    fs: includeFs({
      readBytes: async () => new Uint8Array([0xff, 0xfe, 0xfd]),
    }),
  })
  const binaryAnswer = await binary.callInclude(includeBody)
  assert.equal(binaryAnswer.status, 400)
  assert.equal(binaryAnswer.json.code, 'not-text')
  assert.equal(binaryAnswer.json.path, PART)
  assert.equal(binaryAnswer.json.version, 'v1')

  const nul = harness({
    fs: includeFs({
      readBytes: async () => new TextEncoder().encode('a\u0000b'),
    }),
  })
  const nulAnswer = await nul.callInclude(includeBody)
  assert.equal(nulAnswer.status, 400)
  assert.equal(nulAnswer.json.code, 'not-text')
  assert.equal(nulAnswer.json.path, PART)
  assert.equal(nulAnswer.json.version, 'v1')
}

// 25. The include request body is bounded.
{
  const test = harness({ fs: includeFs() })
  const answer = await test.callInclude('x'.repeat(64 * 1024 + 1))
  assert.equal(answer.status, 413)
  assert.equal(answer.json.code, 'payload-too-large')
}

// 26. The PlantUML asset route serves only its fixed whitelist with the right
// types, and only the renderer document carries the CSP.
{
  const test = harness()
  const html = await test.callAsset('renderer.html')
  assert.equal(html.status, 200)
  assert.equal(html.headers['content-type'], 'text/html; charset=utf-8')
  assert.equal(html.headers['cache-control'], 'no-store')
  assert.equal(html.headers['x-content-type-options'], 'nosniff')
  assert.match(html.headers['content-security-policy'], /default-src 'none'/)
  assert.ok(html.body.includes('./renderer.js'))
  assert.ok(html.body.includes('./viz-global.js'))

  const renderer = await test.callAsset('renderer.js')
  assert.equal(renderer.status, 200)
  assert.equal(renderer.headers['content-type'], 'text/javascript; charset=utf-8')
  assert.ok(renderer.body.includes('PLANTUML_FILE_LOADER'))
  assert.equal(renderer.headers['content-security-policy'], undefined)

  for (const name of ['plantuml.js', 'viz-global.js', 'themes.js', 'openiconic.js', 'emoji.js']) {
    const head = await test.callAsset(name, 'HEAD')
    assert.equal(head.status, 200, name + ' should be served')
    assert.equal(head.headers['content-type'], 'text/javascript; charset=utf-8')
    assert.equal(head.body, '')
  }
  assert.equal((await test.callAsset('nope.js')).status, 404)
  assert.equal((await test.callAsset('../index.js')).status, 404)
  assert.equal((await test.callAsset('renderer.html', 'POST')).status, 405)
}

// 27. A valid PlantUML source read returns the resolved file, version, and text
// without touching the write sandbox policy.
{
  const calls = []
  const test = harness({
    fs: sourceFs({
      resolve: async (path, opts) => {
        calls.push({ path, cwd: opts === undefined ? undefined : opts.cwd })
        return { targetKey: 'key:' + path, displayPath: path === 'diagram.puml' ? PUML : path }
      },
      readBytes: async (target, signal, maxBytes) => {
        assert.equal(target.displayPath, PUML)
        assert.equal(maxBytes, MAX_INCLUDE_BYTES)
        return new TextEncoder().encode('@startuml\nA -> B\n@enduml\n')
      },
    }),
    sandboxPolicy: {
      resolve: () => {
        throw new Error('PlantUML source reads must not resolve a write policy')
      },
    },
  })
  const answer = await test.callSource(sourceBody)
  assert.equal(answer.status, 200)
  assert.deepEqual(answer.json, {
    ok: true,
    path: PUML,
    version: 'puml-v1',
    text: '@startuml\nA -> B\n@enduml\n',
  })
  const targetCall = calls.find((call) => call.path === 'diagram.puml')
  assert.ok(targetCall !== undefined, 'the target was not resolved relative to the base file')
  assert.equal(targetCall.cwd, dirname(FILE))
  assert.equal(test.writes.length, 0)
}

// 28. The source route keeps the trust fence, method, media type, session, and
// body-size checks of the include route.
{
  const fenced = harness({
    fs: sourceFs(),
    connection: { requestRejection: () => 401 },
  })
  const denied = await fenced.callSource(sourceBody)
  assert.equal(denied.status, 401)
  assert.equal(denied.json, null)

  const test = harness({ fs: sourceFs() })
  assert.equal((await test.callSource(sourceBody, {}, 'GET')).status, 405)
  assert.equal((await test.callSource(sourceBody, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await test.callSource('{not json')).status, 400)
  assert.equal((await test.callSource({ sessionId: SESSION, from: FILE })).status, 400)
  assert.equal((await test.callSource({ ...sourceBody, sessionId: 'other' })).status, 404)
  assert.equal((await test.callSource('x'.repeat(64 * 1024 + 1))).status, 413)
}

// 29. Source reads are confined to PlantUML suffixes and the workspace on both
// ends; remote targets are refused before any resolution.
{
  const targetSuffix = harness({
    fs: sourceFs({
      resolve: async (path) => ({
        targetKey: 'key:' + path,
        displayPath: path === 'diagram.puml' ? WORKSPACE + '\\diagram.txt' : path,
      }),
    }),
  })
  const badTarget = await targetSuffix.callSource(sourceBody)
  assert.equal(badTarget.status, 400)
  assert.equal(badTarget.json.code, 'unsupported-file')

  const fromSuffix = harness({ fs: sourceFs() })
  const badFrom = await fromSuffix.callSource({ ...sourceBody, from: WORKSPACE + '\\notes.txt' })
  assert.equal(badFrom.status, 400)
  assert.equal(badFrom.json.code, 'unsupported-file')

  const remote = harness({ fs: sourceFs() })
  const remoteAnswer = await remote.callSource({ ...sourceBody, target: 'https://example.com/diagram.puml' })
  assert.equal(remoteAnswer.status, 400)
  assert.equal(remoteAnswer.json.code, 'unsupported-target')

  const fromOutside = harness({
    fs: sourceFs({ contains: (root, child) => child.displayPath !== FILE }),
  })
  const first = await fromOutside.callSource(sourceBody)
  assert.equal(first.status, 403)
  assert.equal(first.json.code, 'outside-workspace')

  const targetOutside = harness({
    fs: sourceFs({ contains: (root, child) => child.displayPath !== PUML }),
  })
  const second = await targetOutside.callSource(sourceBody)
  assert.equal(second.status, 403)
  assert.equal(second.json.code, 'outside-workspace')

  const pumlBase = harness({
    fs: sourceFs({
      resolve: async (path) => ({
        targetKey: 'key:' + path,
        displayPath: path === 'diagram.puml' ? PUML : path,
      }),
    }),
  })
  const nested = await pumlBase.callSource({ ...sourceBody, from: PUML })
  assert.equal(nested.status, 200)
  assert.equal(nested.json.path, PUML)
}

// 30. Missing, directory, oversized, and non-text PlantUML sources use coded
// failures like AsciiDoc includes.
{
  const missing = harness({
    fs: sourceFs({
      stat: async (target) => (target.displayPath === PUML ? undefined : { type: 'file', version: 'puml-v1' }),
    }),
  })
  const missingAnswer = await missing.callSource(sourceBody)
  assert.equal(missingAnswer.status, 404)
  assert.equal(missingAnswer.json.code, 'not-found')
  assert.equal(missingAnswer.json.path, PUML)

  const directory = harness({
    fs: sourceFs({
      stat: async (target) => ({ type: target.displayPath === PUML ? 'directory' : 'file', version: 'puml-v1' }),
    }),
  })
  const directoryAnswer = await directory.callSource(sourceBody)
  assert.equal(directoryAnswer.status, 400)
  assert.equal(directoryAnswer.json.code, 'not-a-file')
  assert.equal(directoryAnswer.json.path, PUML)
  assert.equal(directoryAnswer.json.version, 'puml-v1')

  const tooLarge = harness({
    fs: sourceFs({
      stat: async (target) => ({
        type: 'file',
        version: 'puml-v1',
        size: target.displayPath === PUML ? MAX_INCLUDE_BYTES + 1 : 10,
      }),
    }),
  })
  const tooLargeAnswer = await tooLarge.callSource(sourceBody)
  assert.equal(tooLargeAnswer.status, 413)
  assert.equal(tooLargeAnswer.json.code, 'too-large')
  assert.equal(tooLargeAnswer.json.path, PUML)
  assert.equal(tooLargeAnswer.json.version, 'puml-v1')

  const readTooLarge = harness({
    fs: sourceFs({
      readBytes: async () => {
        throw Object.assign(new Error('too large'), { code: 'FS_TOO_LARGE' })
      },
    }),
  })
  const readTooLargeAnswer = await readTooLarge.callSource(sourceBody)
  assert.equal(readTooLargeAnswer.status, 413)
  assert.equal(readTooLargeAnswer.json.code, 'too-large')
  assert.equal(readTooLargeAnswer.json.path, PUML)
  assert.equal(readTooLargeAnswer.json.version, 'puml-v1')

  const binary = harness({
    fs: sourceFs({ readBytes: async () => new Uint8Array([0xff, 0xfe, 0xfd]) }),
  })
  const binaryAnswer = await binary.callSource(sourceBody)
  assert.equal(binaryAnswer.status, 400)
  assert.equal(binaryAnswer.json.code, 'not-text')
  assert.equal(binaryAnswer.json.path, PUML)
  assert.equal(binaryAnswer.json.version, 'puml-v1')

  const nul = harness({
    fs: sourceFs({ readBytes: async () => new TextEncoder().encode('a\u0000b') }),
  })
  const nulAnswer = await nul.callSource(sourceBody)
  assert.equal(nulAnswer.status, 400)
  assert.equal(nulAnswer.json.code, 'not-text')
  assert.equal(nulAnswer.json.path, PUML)
  assert.equal(nulAnswer.json.version, 'puml-v1')
}

// 31. Windows UNC/device paths are refused before any fs.resolve call, while a
// workspace rooted on a trusted UNC share still works.
{
  const routes = []
  const start = (root, overrides) => harness({
    workingDirectory: { get: () => root },
    fs: {
      resolve: async (path) => {
        routes.push(path)
        return { targetKey: 'key:' + path, displayPath: path }
      },
      contains: () => true,
      stat: async () => ({ type: 'file', version: 'v1' }),
      readBytes: async () => new TextEncoder().encode('= Included\n'),
      writeText: async () => ({ operation: 'update', version: 'v2', before: null, after: '' }),
      ...overrides,
    },
  })

  const foreign = '\\\\attacker\\share\\part.adoc'
  const uncInclude = start(WORKSPACE)
  const includeAnswer = await uncInclude.callInclude({ ...includeBody, target: foreign })
  assert.equal(includeAnswer.status, 403)
  assert.equal(includeAnswer.json.code, 'outside-workspace')
  assert.equal(routes.length, 0, 'UNC include targets must not reach fs.resolve')

  routes.length = 0
  const uncFrom = start(WORKSPACE)
  const fromAnswer = await uncFrom.callInclude({ ...includeBody, from: foreign })
  assert.equal(fromAnswer.status, 403)
  assert.equal(routes.length, 0, 'UNC include base files must not reach fs.resolve')

  routes.length = 0
  const uncSave = start(WORKSPACE)
  const saveAnswer = await uncSave.call({ ...validBody, path: foreign })
  assert.equal(saveAnswer.status, 403)
  assert.equal(saveAnswer.json.code, 'outside-workspace')
  assert.equal(routes.length, 0, 'UNC save paths must not reach fs.resolve')

  routes.length = 0
  const uncSource = start(WORKSPACE)
  const sourceAnswer = await uncSource.callSource({ ...sourceBody, target: '//attacker/share/diagram.puml' })
  assert.equal(sourceAnswer.status, 403)
  assert.equal(sourceAnswer.json.code, 'outside-workspace')
  assert.equal(routes.length, 0, 'UNC PlantUML targets must not reach fs.resolve')

  const uncRoot = '\\\\trusted\\share\\workspace'
  routes.length = 0
  const uncWorkspace = start(uncRoot)
  const allowed = await uncWorkspace.call({ ...validBody, path: uncRoot + '\\demo.adoc' })
  assert.equal(allowed.status, 200)
  assert.ok(routes.length > 0, 'a UNC-rooted workspace must still resolve paths inside its root')
}

// 32. A valid save whose JSON-escaping exceeds the old 9 MiB body ceiling is
// accepted; only the decoded content cap decides.
{
  const test = harness()
  const content = '\n'.repeat(5 * 1024 * 1024)
  const payload = { ...validBody, content }
  assert.ok(Buffer.byteLength(JSON.stringify(payload), 'utf8') > 9 * 1024 * 1024)
  const answer = await test.call(payload)
  assert.equal(answer.status, 200)
  assert.equal(test.writes.length, 1)
  assert.equal(test.writes[0][1], content)
}

// 31. The AsciiDoc include route also reads PlantUML sources, so a `[plantuml]`
// block can use `include::getFaq.puml[]`, and nested includes may be anchored in
// a `.puml` file. The editor saves a PlantUML source through the same guarded
// save route as an AsciiDoc document.
{
  const test = harness({
    fs: includeFs({
      resolve: async (path) => ({
        targetKey: 'key:' + path,
        displayPath: path === 'diagram.puml' ? PUML : path,
      }),
      readBytes: async (target) => {
        assert.equal(target.displayPath, PUML)
        return new TextEncoder().encode('@startuml\nA -> B\n@enduml\n')
      },
    }),
  })
  const answer = await test.callInclude({ sessionId: SESSION, from: FILE, target: 'diagram.puml' })
  assert.equal(answer.status, 200)
  assert.equal(answer.json.path, PUML)
  assert.equal(answer.json.text, '@startuml\nA -> B\n@enduml\n')

  const nested = harness({ fs: includeFs() })
  const nestedAnswer = await nested.callInclude({ sessionId: SESSION, from: PUML, target: 'part.adoc' })
  assert.equal(nestedAnswer.status, 200)
  assert.equal(nestedAnswer.json.path, PART)

  const saved = harness()
  const saveAnswer = await saved.call({ ...validBody, path: PUML })
  assert.equal(saveAnswer.status, 200)
  assert.equal(saveAnswer.json.ok, true)
  assert.equal(saved.writes.length, 1)
  const [saveTarget, saveContent, saveExpected] = saved.writes[0]
  assert.equal(saveTarget.displayPath, PUML)
  assert.equal(saveContent, validBody.content)
  assert.deepEqual(saveExpected, { kind: 'replaceIfVersion', version: 'v1' })
}

console.log('host save/include/PlantUML-route smoke test passed')
