/**
 * Isolated PlantUML renderer document.
 *
 * The AsciiDoc preview creates one hidden same-origin iframe with this page,
 * sends it diagram sources, and receives SVG strings back. The page owns the
 * PlantUML engine so a heavy diagram never blocks the Host page, and the
 * vendored engine never needs a server, Java, or the network.
 *
 * Messages (parent <-> this frame):
 *   { type: 'dsh-plantuml-ready' }
 *   { type: 'dsh-plantuml-boot-error', message }
 *   { type: 'dsh-plantuml-render', id, source, dark, sessionId, basePath }
 *   { type: 'dsh-plantuml-result', id, ok, svg?, error?, files? }
 *
 * `files` lists every workspace file read or attempted through
 * PLANTUML_FILE_LOADER during the render, so the Host preview can watch them
 * for changes or creation.
 */
import { renderToString } from './plantuml.js';

/** Host route that reads PlantUML source files inside the session workspace. */
const SOURCE_PATH = '/asciidoc-preview/plantuml/source';
/** Bundled themes/sprites; the engine resolves relative library files against this. */
window.PLANTUML_STDLIB_BASE = new URL('./', import.meta.url).href;

/** @type {{ id: string, sessionId: string, basePath: string, files: Map<string, string> } | null} */
let active = null;

/**
 * Post one protocol message to the embedding preview page.
 * @param {object} message - JSON-serializable message.
 */
function post(message) {
  window.parent.postMessage(message, window.location.origin);
}

/**
 * Turn an unknown thrown value into a short printable message.
 * @param {unknown} error - thrown value.
 * @returns {string} a message.
 */
function messageOf(error) {
  if (error !== null && error !== undefined && typeof error === 'object' && typeof error.message === 'string') {
    return error.message;
  }
  return String(error === undefined ? '' : error);
}

/**
 * Begin a render: send the source to the engine and report the resulting SVG or
 * error. The parent serializes renders, so the file-loader context cannot be
 * shared by two jobs.
 * @param {{ id: string, source: string, dark?: boolean, sessionId: string, basePath: string }} job - render request.
 */
function render(job) {
  const loaded = new Map();
  active = { id: job.id, sessionId: job.sessionId, basePath: job.basePath, files: loaded };
  const finish = (message) => {
    const files = Array.from(loaded, ([path, version]) => ({ path, version }));
    active = null;
    post({ ...message, id: job.id, files });
  };
  const lines = String(job.source).split(/\r\n|\r|\n/);
  try {
    renderToString(
      lines,
      (svg) => finish({ type: 'dsh-plantuml-result', ok: true, svg }),
      (error) => finish({
        type: 'dsh-plantuml-result',
        ok: false,
        error: messageOf(error) || 'PlantUML rendering failed.',
      }),
      { dark: job.dark === true },
    );
  } catch (error) {
    finish({
      type: 'dsh-plantuml-result',
      ok: false,
      error: messageOf(error) || 'PlantUML rendering failed.',
    });
  }
}

/**
 * Local `!include` / `!includesub` / local theme loader. Remote URLs and the
 * PlantUML standard library never reach this callback; the Host route refuses
 * paths outside the workspace.
 */
window.PLANTUML_FILE_LOADER = function plantUmlFileLoader(path, from, ok, err) {
  const job = active;
  if (job === null) {
    err('PlantUML requested a file outside an active render.');
    return;
  }
  fetch(SOURCE_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sessionId: job.sessionId,
      from: typeof from === 'string' && from.length > 0 ? from : job.basePath,
      target: String(path),
    }),
    credentials: 'same-origin',
  }).then(async (response) => {
    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }
    if (!response.ok) {
      if (data !== null && typeof data === 'object' && typeof data.path === 'string' && data.path.length > 0) {
        job.files.set(data.path, typeof data.version === 'string' ? data.version : '');
      }
      throw new Error(
        data !== null && typeof data === 'object' && typeof data.message === 'string'
          ? data.message
          : 'Could not read the PlantUML file (' + response.status + ').',
      );
    }
    if (data === null || typeof data !== 'object' || data.ok !== true
      || typeof data.path !== 'string' || typeof data.text !== 'string') {
      throw new Error('The PlantUML source read returned no content.');
    }
    job.files.set(data.path, typeof data.version === 'string' ? data.version : '');
    ok(data.path, data.text);
  }).catch((error) => {
    err(messageOf(error) || 'Could not read the PlantUML file.');
  });
};

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== window.location.origin) return;
  const message = event.data;
  if (message === null || typeof message !== 'object' || message.type !== 'dsh-plantuml-render') return;
  if (active !== null) {
    post({ type: 'dsh-plantuml-result', id: String(message.id), ok: false, error: 'The PlantUML renderer is busy.' });
    return;
  }
  render({
    id: String(message.id),
    source: typeof message.source === 'string' ? message.source : '',
    dark: message.dark === true,
    sessionId: typeof message.sessionId === 'string' ? message.sessionId : '',
    basePath: typeof message.basePath === 'string' ? message.basePath : '',
  });
});

post({ type: 'dsh-plantuml-ready' });
