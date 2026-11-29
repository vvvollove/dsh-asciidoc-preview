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
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const SESSION = 'session-1'
const WORKSPACE = 'D:\\workspace'
const FILE = WORKSPACE + '\\demo.adoc'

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
  let route
  const writes = []
  const ctx = {
    effect(callback) {
      callback()
    },
    webServer: {
      register(value) {
        route = value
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
      writeText: async (...args) => {
        writes.push(args)
        return { operation: 'update', version: 'v2', before: null, after: '' }
      },
    },
    ...overrides,
  }
  apply(ctx)
  assert.ok(route !== undefined, 'the save route was not registered')
  return {
    route,
    writes,
    async call(body, headers, method) {
      const res = makeResponse()
      const text = typeof body === 'string' ? body : JSON.stringify(body)
      await route.handler(makeRequest(text, headers, method), res)
      return {
        status: res.statusCode,
        json: res.body.length > 0 ? JSON.parse(res.body) : null,
      }
    },
  }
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

// 6. Non-AsciiDoc targets are refused.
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

// 17. The resolved target itself must still be an AsciiDoc file.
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

console.log('host save-route smoke test passed')
