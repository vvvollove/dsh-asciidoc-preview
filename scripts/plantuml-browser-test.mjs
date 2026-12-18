/**
 * Real-browser smoke test for local PlantUML rendering.
 *
 * It builds a throwaway workspace with an inline diagram, a `plantuml::` file
 * diagram, and a local `!include` inside that diagram, then loads the generated
 * client bundle in headless Chrome/Edge. The test page runs the real client
 * conversion, which boots the hidden renderer iframe, the vendored PlantUML
 * engine, the Host source route, and the Host static routes. It checks both the
 * light and dark SVGs and every source file returned for watching.
 *
 * The browser is driven through the DevTools protocol; no npm dependency is
 * needed. Set PLANTUML_TEST_BROWSER to an executable to override discovery.
 *
 *   node scripts/plantuml-browser-test.mjs
 *
 * Headless Chromium needs access to named pipes on Windows; if the ambient
 * sandbox denies them, run this one test outside that sandbox.
 */
import { createServer } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readFile, stat as readStat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../index.js'

const here = dirname(fileURLToPath(import.meta.url))
const packageRoot = dirname(here)
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

/**
 * Find one Chromium-family browser executable.
 * @returns {string | null} executable path.
 */
function findBrowser() {
  if (process.env.PLANTUML_TEST_BROWSER) return process.env.PLANTUML_TEST_BROWSER
  if (process.platform === 'win32') {
    const candidates = [
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ]
    return candidates.find((candidate) => existsSync(candidate)) || null
  }
  const commands = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']
  for (const command of commands) {
    if (isAbsolute(command)) {
      if (existsSync(command)) return command
      continue
    }
    const found = spawnSync('which', [command], { encoding: 'utf8' })
    if (found.status === 0 && found.stdout.trim().length > 0) return found.stdout.trim()
  }
  return null
}

/** Minimal DevTools-protocol client over the built-in WebSocket. */
class Cdp {
  constructor(url) {
    this.url = url
    this.socket = null
    this.sequence = 0
    this.pending = new Map()
    this.events = []
    this.onEvent = null
  }

  async open() {
    const socket = new WebSocket(this.url)
    this.socket = socket
    await new Promise((resolvePromise, reject) => {
      socket.addEventListener('open', () => resolvePromise(), { once: true })
      socket.addEventListener('error', () => reject(new Error('Could not open the DevTools socket.')), { once: true })
    })
    socket.addEventListener('message', (event) => {
      let message
      try {
        message = JSON.parse(String(event.data))
      } catch {
        return
      }
      if (typeof message.id === 'number' && this.pending.has(message.id)) {
        const waiter = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) waiter.reject(new Error(message.error.message || 'DevTools error'))
        else waiter.resolve(message.result)
        return
      }
      if (typeof message.method === 'string') {
        this.events.push(message)
        if (this.events.length > 100) this.events.shift()
        if (typeof this.onEvent === 'function') this.onEvent(message)
      }
    })
    socket.addEventListener('close', () => {
      for (const waiter of this.pending.values()) waiter.reject(new Error('DevTools socket closed.'))
      this.pending.clear()
    })
  }

  send(method, params = {}) {
    const id = ++this.sequence
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  close() {
    if (this.socket !== null) this.socket.close()
  }
}

/**
 * Wait for the DevTools endpoint of a freshly launched browser.
 * @param {string} profileDir - browser profile directory.
 * @param {Function} isAlive - whether the browser process is still running.
 * @returns {Promise<number>} the debugging port.
 */
async function waitForDevToolsPort(profileDir, isAlive) {
  const portFile = join(profileDir, 'DevToolsActivePort')
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (!isAlive()) throw new Error('The browser exited before opening its DevTools endpoint.')
    if (existsSync(portFile)) {
      const lines = readFileSync(portFile, 'utf8').trim().split(/\r?\n/)
      const port = Number(lines[0])
      if (Number.isInteger(port) && port > 0) return port
    }
    await sleep(100)
  }
  throw new Error('Timed out waiting for the browser DevTools port.')
}

/**
 * Find the page target created by a launched browser.
 * @param {number} port - DevTools port.
 * @returns {Promise<object>} the target descriptor.
 */
async function findPageTarget(port) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/list')
      const targets = await response.json()
      const page = targets.find((target) => target.type === 'page')
      if (page !== undefined) return page
    } catch {
      // The endpoint may not be ready for the first few attempts.
    }
    await sleep(100)
  }
  throw new Error('Timed out waiting for a browser page target.')
}

/**
 * Build the fixture workspace. The returned paths are absolute.
 * @param {string} root - throwaway directory.
 * @returns {{ workspace: string, mainPath: string, diagramPath: string, detailPath: string }} fixture paths.
 */
function createFixture(root) {
  const workspace = join(root, 'workspace')
  const shared = join(workspace, 'shared')
  mkdirSync(shared, { recursive: true })
  const mainPath = join(workspace, 'main.adoc')
  const diagramPath = join(workspace, 'diagram.puml')
  const detailPath = join(shared, 'detail.puml')
  const getFaqPath = join(workspace, 'getFaq.puml')
  writeFileSync(mainPath, [
    '= PlantUML browser smoke',
    '',
    '[plantuml, inline-demo, svg]',
    '----',
    '@startuml',
    'Alice -> Bob: Inline marker INLINE_OK',
    '@enduml',
    '----',
    '',
    'plantuml::diagram.puml[format=svg]',
    '',
    '[plantuml, "getFaq", "png"]',
    '----',
    'include::getFaq.puml[]',
    '----',
    '',
    'After diagrams.',
    '',
  ].join('\n'), 'utf8')
  writeFileSync(diagramPath, [
    '@startuml',
    '!include shared/detail.puml',
    'Bob -> Carol: File marker FILE_OK',
    '@enduml',
    '',
  ].join('\n'), 'utf8')
  writeFileSync(getFaqPath, [
    '@startuml',
    'Alice -> Bob: Included block marker FAQ_OK',
    '@enduml',
    '',
  ].join('\n'), 'utf8')
  writeFileSync(detailPath, 'Alice -> Bob: Include marker INCLUDE_OK\n', 'utf8')
  return { workspace, mainPath, diagramPath, detailPath, getFaqPath }
}

/**
 * Create the host context the plugin expects, backed by the real fixture files.
 * @param {string} workspace - absolute fixture workspace.
 * @param {object} routes - receives the registered routes.
 * @returns {object} fake Cordis context.
 */
function createHostContext(workspace, routes) {
  const root = resolve(workspace)
  const resolveTarget = (value, options = {}) => {
    const base = typeof options.cwd === 'string' && options.cwd.length > 0 ? options.cwd : root
    return { targetKey: resolve(base, value), displayPath: resolve(base, value) }
  }
  const allowed = (rootTarget, child) => {
    const rel = relative(rootTarget.displayPath, child.displayPath)
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
  }
  return {
    effect(callback) {
      callback()
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    connection: {
      requestRejection: () => undefined,
    },
    agents: {
      get: (id) => (id === 'session-1' ? { session: { id } } : undefined),
    },
    workingDirectory: {
      get: () => root,
    },
    sandboxPolicy: {
      resolve: () => ({ mode: 'workspace-write', workspaceRoot: root }),
    },
    fs: {
      resolve: async (value, options) => resolveTarget(value, options),
      contains: (rootTarget, child) => allowed(rootTarget, child),
      stat: async (target) => {
        try {
          const info = await readStat(target.displayPath)
          return {
            type: info.isFile() ? 'file' : info.isDirectory() ? 'directory' : 'other',
            version: String(info.mtimeMs),
          }
        } catch (error) {
          if (error !== null && error !== undefined && error.code === 'ENOENT') return undefined
          throw error
        }
      },
      readBytes: async (target, signal, maxBytes) => {
        const bytes = new Uint8Array(await readFile(target.displayPath))
        if (bytes.byteLength > maxBytes) {
          throw Object.assign(new Error('too large'), { code: 'FS_TOO_LARGE' })
        }
        return bytes
      },
      writeText: async () => {
        throw new Error('The browser smoke test must not write files.')
      },
    },
  }
}

/**
 * Choose the route that the Host web server would choose.
 * @param {Array<object>} routes - registered routes.
 * @param {string} pathname - request pathname.
 * @returns {object | undefined} the matching route.
 */
function matchRoute(routes, pathname) {
  const exact = routes.find((route) => route.kind === 'exact' && route.path === pathname)
  if (exact !== undefined) return exact
  let best
  for (const route of routes) {
    if (route.kind !== 'prefix') continue
    if (pathname !== route.path && !pathname.startsWith(route.path + '/')) continue
    if (best === undefined || route.path.length > best.path.length) best = route
  }
  return best
}

/**
 * Build the HTML harness that calls the real client factory.
 * @param {{ mainSource: string, mainPath: string, diagramPath: string, detailPath: string, getFaqPath: string, remoteUrl: string }} fixture - page data.
 * @returns {string} HTML document.
 */
function testPage(fixture) {
  const data = JSON.stringify({
    source: fixture.mainSource,
    mainPath: fixture.mainPath,
    diagramPath: fixture.diagramPath,
    detailPath: fixture.detailPath,
    getFaqPath: fixture.getFaqPath,
    remoteUrl: fixture.remoteUrl,
  }).replace(/</g, '\\u003c')
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>PlantUML browser smoke</title></head>
<body>
<p id="status">running</p>
<script>
window.__TEST_STATE__ = { status: 'running' };
window.__MODULE_DEF__ = null;
window.__ModuleLoader__ = {
  load(definition) { window.__MODULE_DEF__ = definition; },
};
window.__REACT_STUB__ = {
  createElement() { return null; },
  memo(component) { return component; },
  useRef() { return { current: null }; },
  useState(initial) { return [initial, function () {}]; },
  useEffect() {},
};
window.__FIXTURE__ = ${data};
</script>
<script src="/client.js"></script>
<script>
(async function () {
  try {
    const definition = window.__MODULE_DEF__;
    if (definition === null) throw new Error('client.js did not register its module');
    const plugin = definition.factory(function (request) {
      if (request === 'react') return window.__REACT_STUB__;
      throw new Error('unexpected client require: ' + request);
    });
    const fixture = window.__FIXTURE__;
    const t = function (key, params) {
      let text = key;
      if (params !== null && params !== undefined) {
        for (const name of Object.keys(params)) {
          text = text.split('{' + name + '}').join(String(params[name]));
        }
      }
      return text;
    };
    const signal = new AbortController().signal;
    const inspectSanitized = (dirty) => {
      if (typeof plugin.__test.sanitize !== 'function') throw new Error('sanitizer test hook is missing');
      const fragment = plugin.__test.sanitize(dirty);
      if (fragment === null) throw new Error('the sanitizer unexpectedly refused a supported DOM');
      const holder = document.createElement('div');
      holder.appendChild(fragment);
      return holder;
    };
    const attack = inspectSanitized([
      '<svg xmlns="http://www.w3.org/2000/svg">',
      '<a href="java&#10;script:alert(1)"><text>click</text></a>',
      '<set attributeName="href" to="javascript:alert(1)"></set>',
      '<animate attributeName="href" values="javascript:alert(1)"></animate>',
      '</svg>',
      '<p onclick="alert(1)">text</p>',
    ].join(''));
    if (/javascript:|onclick|<\s*(set|animate)\b/i.test(attack.innerHTML)) {
      throw new Error('sanitizer left active SVG or event content: ' + attack.innerHTML);
    }
    const attackAnchor = attack.querySelector('a');
    if (attackAnchor !== null && (attackAnchor.hasAttribute('href') || attackAnchor.hasAttribute('xlink:href'))) {
      throw new Error('sanitizer left an encoded javascript link: ' + attack.innerHTML);
    }
    const styles = inspectSanitized('<div id="title" style="position:fixed; color:red; z-index:9">x</div>');
    const styled = styles.querySelector('div');
    if (styled === null || styled.id !== 'title') throw new Error('sanitizer removed a legitimate id');
    if ((styled.getAttribute('style') || '').includes('position')
      || (styled.getAttribute('style') || '').includes('z-index')) {
      throw new Error('sanitizer kept an active positioning declaration');
    }
    if (!(styled.getAttribute('style') || '').includes('color')) throw new Error('sanitizer removed a safe style');
    const convert = (dark) => plugin.__test.convertSource(fixture.source, true, {
      sessionId: 'session-1',
      mainPath: fixture.mainPath,
      t,
      signal,
      dark,
    });
    const normalize = (value) => value.replace(/\\\\/g, '/').toLowerCase();
    const inspect = (result) => {
      const doc = new DOMParser().parseFromString(result.html, 'text/html');
      const images = Array.from(doc.querySelectorAll('.plantuml-diagram img'));
      const errors = Array.from(doc.querySelectorAll('.plantuml-error')).map((node) => node.textContent || '');
      const svgs = images.map((image) => {
        const source = image.getAttribute('src') || '';
        const marker = 'data:image/svg+xml;base64,';
        if (!source.startsWith(marker)) throw new Error('unexpected diagram image: ' + source.slice(0, 80));
        return atob(source.slice(marker.length));
      });
      return { doc, images, errors, svgs };
    };
    const light = await convert(false);
    const lightView = inspect(light);
    if (lightView.errors.length > 0) throw new Error('light render errors: ' + lightView.errors.join(' | '));
    if (lightView.images.length !== 3) throw new Error('expected 3 light diagrams, got ' + lightView.images.length);
    if (!lightView.svgs[0].includes('INLINE_OK')) throw new Error('inline diagram did not render its message');
    if (!lightView.svgs[1].includes('FILE_OK')) throw new Error('file diagram did not render its message');
    if (!lightView.svgs[1].includes('INCLUDE_OK')) throw new Error('local !include inside the diagram was not rendered');
    if (!lightView.svgs[2].includes('FAQ_OK')) throw new Error('include::getFaq.puml[] inside the [plantuml] block was not rendered');
    if (light.html.includes('include::getFaq.puml')) throw new Error('the block include directive leaked into the preview');
    if (!light.html.includes('After diagrams.')) throw new Error('content after the diagrams was lost');
    const sanitizedLight = inspectSanitized(light.html);
    if (sanitizedLight.querySelectorAll('.plantuml-diagram img').length !== 3) {
      throw new Error('sanitizer removed the PlantUML data images');
    }
    if (sanitizedLight.querySelector('[data-source-line]') === null) {
      throw new Error('sanitizer removed the click-to-source annotations');
    }
    const watched = light.includeFiles.map((file) => normalize(file.path));
    const expectedWatched = [normalize(fixture.diagramPath), normalize(fixture.detailPath), normalize(fixture.getFaqPath)];
    for (const expected of expectedWatched) {
      if (!watched.includes(expected)) throw new Error('missing watched PlantUML source: ' + expected + ' (got ' + watched.join(', ') + ')');
    }
    const dark = await convert(true);
    const darkView = inspect(dark);
    if (darkView.errors.length > 0) throw new Error('dark render errors: ' + darkView.errors.join(' | '));
    if (darkView.images.length !== 3) throw new Error('expected 3 dark diagrams, got ' + darkView.images.length);
    if (darkView.svgs[0] === lightView.svgs[0]) throw new Error('dark mode did not change the inline SVG');
    if (darkView.svgs[1] === lightView.svgs[1]) throw new Error('dark mode did not change the file SVG');
    if (darkView.svgs[2] === lightView.svgs[2]) throw new Error('dark mode did not change the included-block SVG');
    const remoteSource = [
      '= Remote include',
      '',
      '[plantuml]',
      '----',
      '@startuml',
      '!include ' + fixture.remoteUrl,
      'Alice -> Bob: REMOTE_ATTEMPT',
      '@enduml',
      '----',
      '',
    ].join('\\n');
    const remoteResult = await plugin.__test.convertSource(remoteSource, true, {
      sessionId: 'session-1',
      mainPath: fixture.mainPath,
      t,
      signal,
      dark: false,
    });
    const remoteView = inspect(remoteResult);
    const state = {
      status: 'done',
      summary: {
        images: lightView.images.length,
        lightInlineBytes: lightView.svgs[0].length,
        lightFileBytes: lightView.svgs[1].length,
        lightIncludedBlockBytes: lightView.svgs[2].length,
        darkDiffers: true,
        watched: light.includeFiles.map((file) => file.path),
        remoteBlocks: remoteView.images.length + remoteView.errors.length,
      },
    };
    document.getElementById('status').textContent = 'done';
    window.__TEST_STATE__ = state;
  } catch (error) {
    document.getElementById('status').textContent = 'error';
    window.__TEST_STATE__ = {
      status: 'error',
      message: error !== null && error !== undefined && typeof error.stack === 'string' ? error.stack : String(error),
    };
  }
})();
</script>
</body>
</html>
`
}

/**
 * Serve one test page plus plugin and Host routes.
 * @param {Array<object>} routes - registered plugin routes.
 * @param {string} pageHtml - test page HTML.
 * @param {string} clientBundle - built client.js text.
 * @returns {Promise<{ url: string, close: Function }>} server info.
 */
async function startServer(routes, pageHtml, clientBundle) {
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname
      if (pathname === '/') {
        res.statusCode = 200
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end(pageHtml)
        return
      }
      if (pathname === '/client.js') {
        res.statusCode = 200
        res.setHeader('content-type', 'text/javascript; charset=utf-8')
        res.end(clientBundle)
        return
      }
      if (pathname === '/favicon.ico') {
        res.statusCode = 204
        res.end()
        return
      }
      const route = matchRoute(routes, pathname)
      if (route === undefined) {
        res.statusCode = 404
        res.end()
        return
      }
      await route.handler(req, res)
    } catch (error) {
      if (!res.headersSent) res.statusCode = 500
      if (!res.writableEnded) res.end('test server error: ' + (error instanceof Error ? error.message : String(error)))
    }
  })
  await new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolvePromise())
  })
  const address = server.address()
  return {
    url: 'http://127.0.0.1:' + address.port + '/',
    close: () => new Promise((resolvePromise) => server.close(() => resolvePromise())),
  }
}

/**
 * A second origin whose only job is to report whether the renderer ever makes a
 * remote request. The renderer CSP must keep it untouched.
 * @returns {Promise<{ url: string, hits: string[], close: Function }>} leak probe.
 */
async function startLeakServer() {
  const hits = []
  const server = createServer((req, res) => {
    hits.push(req.url || '')
    res.statusCode = 200
    res.setHeader('content-type', 'text/plain; charset=utf-8')
    res.end('Alice -> Bob: LEAKED\n')
  })
  await new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolvePromise())
  })
  const address = server.address()
  return {
    url: 'http://127.0.0.1:' + address.port + '/remote.puml',
    hits,
    close: () => new Promise((resolvePromise) => server.close(() => resolvePromise())),
  }
}

const browser = findBrowser()
if (browser === null) {
  console.error('plantuml browser test: no Chrome/Edge found; set PLANTUML_TEST_BROWSER to an executable.')
  process.exit(1)
}
if (typeof WebSocket !== 'function') {
  console.error('plantuml browser test: Node.js 22 or newer is required for the built-in WebSocket client.')
  process.exit(1)
}
const tempRoot = mkdtempSync(join(tmpdir(), 'dsh-plantuml-browser-'))
const profileDir = join(tempRoot, 'profile')
let chrome
let cdp
let serverInfo
let leakServer
let failed = false
try {
  const routes = []
  const fixture = createFixture(tempRoot)
  leakServer = await startLeakServer()
  const fixtureForPage = {
    ...fixture,
    mainSource: readFileSync(fixture.mainPath, 'utf8'),
    remoteUrl: leakServer.url,
  }
  const hostContext = createHostContext(fixture.workspace, routes)
  apply(hostContext)
  const clientBundle = readFileSync(join(packageRoot, 'client.js'), 'utf8')
  serverInfo = await startServer(routes, testPage(fixtureForPage), clientBundle)

  chrome = spawn(browser, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-crash-reporter',
    '--no-first-run',
    '--no-default-browser-check',
    '--no-proxy-server',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profileDir,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  let chromeStderr = ''
  chrome.stderr.on('data', (chunk) => {
    chromeStderr = (chromeStderr + String(chunk)).slice(-4000)
  })
  let chromeAlive = true
  chrome.once('exit', () => { chromeAlive = false })
  const port = await waitForDevToolsPort(profileDir, () => chromeAlive)
  const target = await findPageTarget(port)
  cdp = new Cdp(target.webSocketDebuggerUrl)
  await cdp.open()
  const diagnostics = []
  cdp.onEvent = (event) => {
    if (event.method === 'Runtime.exceptionThrown') {
      diagnostics.push('exception: ' + (event.params.exceptionDetails.text || 'unknown'))
    } else if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') {
      const text = event.params.args.map((arg) => String(arg.value === undefined ? arg.description || arg.type : arg.value)).join(' ')
      diagnostics.push('console.error: ' + text)
    } else if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') {
      diagnostics.push('log: ' + event.params.entry.text)
    }
  }
  await cdp.send('Runtime.enable')
  await cdp.send('Log.enable')
  await cdp.send('Page.enable')
  await cdp.send('Page.navigate', { url: serverInfo.url })

  const deadline = Date.now() + 180_000
  let state
  while (Date.now() < deadline) {
    const evaluated = await cdp.send('Runtime.evaluate', {
      expression: 'window.__TEST_STATE__ === undefined ? null : JSON.stringify(window.__TEST_STATE__)',
      returnByValue: true,
    })
    const value = evaluated.result === undefined ? null : evaluated.result.value
    if (typeof value === 'string' && value.length > 0) {
      state = JSON.parse(value)
      if (state.status !== 'running') break
    }
    await sleep(250)
  }
  if (state === undefined) {
    throw new Error('Timed out waiting for the browser test page. Diagnostics: ' + diagnostics.join(' | ') + '\nChrome: ' + chromeStderr)
  }
  if (state.status !== 'done') {
    throw new Error(state.message + '\nDiagnostics: ' + diagnostics.join(' | '))
  }
  if (state.summary === undefined || state.summary.images !== 3 || state.summary.darkDiffers !== true
    || state.summary.watched.length < 3 || state.summary.remoteBlocks < 1) {
    throw new Error('Unexpected browser smoke summary: ' + JSON.stringify(state))
  }
  if (leakServer.hits.length > 0) {
    throw new Error('The renderer reached a remote origin despite its CSP: ' + leakServer.hits.join(', '))
  }
  console.log('plantuml browser test passed')
  console.log(JSON.stringify(state.summary))
} catch (error) {
  failed = true
  console.error(error instanceof Error ? error.message : String(error))
} finally {
  if (cdp !== undefined) {
    try {
      await cdp.send('Browser.close')
    } catch {
      // The page connection may not expose Browser.close; the kill below is the fallback.
    }
    cdp.close()
  }
  if (chrome !== undefined) {
    if (chrome.exitCode === null) {
      chrome.kill()
      await sleep(200)
    }
  }
  if (leakServer !== undefined) await leakServer.close()
  if (serverInfo !== undefined) await serverInfo.close()
  await sleep(200)
  try {
    rmSync(tempRoot, { recursive: true, force: true })
  } catch {
    // Chrome may still hold a profile file on Windows; nothing else depends on it.
  }
}
process.exit(failed ? 1 : 0)
