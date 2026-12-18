/**
 * Offline smoke test for the generated client bundle.
 *
 * It runs the vendored Asciidoctor core and the plugin factory in a VM with no
 * browser, checks the conversion and the registration shape, and prints what the
 * plugin would register. Run with:
 *
 *   ELECTRON_RUN_AS_NODE=1 <electron> scripts/smoke-test.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const { renderClient, vendorIife } = await import('./build-client.mjs');

const vendorSource = readFileSync(join(root, 'vendor', 'asciidoctor-browser.esm.js'), 'utf8');
const domPurifySource = readFileSync(join(root, 'vendor', 'dompurify', 'purify.es.mjs'), 'utf8');

// Guard against a stale generated bundle: client.js must be the template plus
// the vendored Asciidoctor and DOMPurify builds, byte for byte.
const template = readFileSync(join(root, 'src/client.template.js'), 'utf8');
const expectedBundle = renderClient(template, vendorSource, domPurifySource);
assert.equal(
  readFileSync(join(root, 'client.js'), 'utf8'),
  expectedBundle,
  'client.js is stale: run scripts/build-client.mjs',
);

const asciidoctor = vm.runInNewContext(vendorIife(vendorSource), {
  console,
  setTimeout,
  clearTimeout,
});

assert.equal(typeof asciidoctor.convert, 'function', 'convert export is missing');

const sample = [
  '= Smoke test',
  '',
  'A *bold* paragraph.',
  '',
  'NOTE: A note.',
  '',
  '[source,js]',
  '----',
  'const x = 1',
  '----',
].join('\n');
const html = await asciidoctor.convert(sample, {
  safe: 'secure',
  standalone: false,
  header_footer: false,
  attributes: { showtitle: true, icons: 'text', nofooter: true },
});
assert.match(html, /<h1>Smoke test<\/h1>/, 'document title is missing');
assert.match(html, /<strong>bold<\/strong>/, 'bold text is missing');
assert.match(html, /class="admonitionblock note"/, 'admonition is missing');
assert.match(html, /icon\/note\.text|\/note\.text/, 'text icon image is missing');

// The click-to-source feature relies on the Asciidoctor source map: a converter
// subclass must see each block's line and annotate its first tag.
class TestSourceLineConverter extends asciidoctor.Html5Converter {
  convert(node, transform = null, opts = null) {
    const annotate = (value) => {
      if (typeof value !== 'string' || !/^<(div|p|ul|ol|dl|dt|dd|table|thead|tbody|tr|td|th|pre|blockquote|figure|hr|h[1-6])\b/.test(value)) return value;
      if (typeof node.getSourceLocation !== 'function') return value;
      const location = node.getSourceLocation();
      const line = location !== null && location !== undefined && typeof location.getLineNumber === 'function'
        ? location.getLineNumber()
        : undefined;
      if (typeof line !== 'number' || !Number.isFinite(line)) return value;
      const end = value.indexOf('>');
      if (end < 0) return value;
      return value.slice(0, end) + ' data-source-line="' + line + '"' + value.slice(end);
    };
    const result = super.convert(node, transform, opts);
    if (result !== null && result !== undefined && typeof result.then === 'function') return result.then(annotate);
    return annotate(result);
  }
}
const mapped = await asciidoctor.convert('= Title\n\nFirst.\n\n== Section\n\nSecond.', {
  safe: 'secure',
  standalone: false,
  header_footer: false,
  sourcemap: true,
  converter: TestSourceLineConverter,
});
assert.match(mapped, /data-source-line="3"/, 'source-map annotation is missing');

let definition = null;
let plantumlDefinition = null;
const loaded = [];
const sandbox = {
  console,
  window: {
    __ModuleLoader__: {
      load(value) {
        loaded.push(value);
      },
    },
  },
  document: {},
  setTimeout,
  clearTimeout,
  TextEncoder,
  TextDecoder,
  AbortController,
  btoa,
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
vm.runInNewContext(readFileSync(join(root, 'client.js'), 'utf8'), sandbox);

assert.equal(loaded.length, 1, 'client.js must register exactly one module');
assert.equal(loaded[0].id, 'dsh-asciidoc-preview', 'module id differs from the package name');

const reactStub = {
  createElement() { return null; },
  memo(component) { return component; },
  useRef() { return { current: null }; },
  useState(initial) { return [initial, () => {}]; },
  useEffect() {},
};
const plugin = loaded[0].factory((request) => {
  if (request === 'react') return reactStub;
  throw new Error('unexpected require: ' + request);
});
assert.equal(plugin.inject.join(','), 'slots,locale,documentPreviews,remote,remote.workspaceFiles,theme');
assert.equal(typeof plugin.apply, 'function');
// This VM has no DOM, so DOMPurify reports itself unsupported. The sanitizer
// must refuse the document rather than return unsanitized output.
assert.equal(plugin.__test.sanitize('<b>unsafe without a DOM</b>'), null, 'sanitizer must fail closed without a DOM');
assert.equal(
  plugin.__test.sessionFileAddress('session/1', 'D:\\ws\\part#1.adoc?x'),
  'dsh-resource://file/session/session%2F1/D:/ws/part%231.adoc%3Fx',
  'resource addresses must encode ids and path segments',
);

const effects = [];
const registrations = [];
plugin.apply({
  locale: {
    bind: () => (key) => key,
    register: (...args) => {
      registrations.push(['locale.register', args[0]]);
      return () => {};
    },
  },
  documentPreviews: {
    register: (value) => {
      if (value.extensions.includes('puml')) plantumlDefinition = value;
      else definition = value;
      registrations.push(['documentPreviews.register', value.id]);
      return () => {};
    },
  },
  slots: {
    inject: (name, callback) => {
      registrations.push(['slots.inject', name]);
      callback();
      return () => {};
    },
    register: (options, component) => {
      registrations.push(['slots.register', options.name, options.key, options.locale, typeof component]);
      return () => {};
    },
  },
  effect: (callback, label) => {
    effects.push(label);
    return callback();
  },
});

assert.ok(definition !== null, 'document renderer was not registered');
assert.equal(definition.id, 'dsh-asciidoc-preview');
assert.deepEqual([...definition.extensions], ['adoc', 'asciidoc', 'ad']);
assert.equal(definition.loading, 'text-pages');
assert.equal(definition.priority, 'extension');
assert.equal(definition.title(), 'viewer');

assert.ok(plantumlDefinition !== null, 'the direct PlantUML document renderer was not registered');
assert.equal(plantumlDefinition.id, 'dsh-asciidoc-preview/plantuml');
assert.deepEqual([...plantumlDefinition.extensions], ['puml', 'plantuml', 'iuml', 'pu']);
assert.equal(plantumlDefinition.loading, 'bytes-complete');
assert.equal(plantumlDefinition.priority, 'extension');
assert.equal(plantumlDefinition.wrap, false);
assert.equal(plantumlDefinition.title(), 'plantumlViewer');

assert.deepEqual(effects, [
  'asciidoc-preview: dictionaries',
  'asciidoc-preview: document renderer',
  'asciidoc-preview: document body',
  'asciidoc-preview: edit action',
  'asciidoc-preview: PlantUML document renderer',
  'asciidoc-preview: PlantUML document body',
  'asciidoc-preview: PlantUML edit action',
  'asciidoc-preview: PlantUML renderer',
]);

const slotRegistrations = registrations.filter((entry) => entry[0] === 'slots.register');
assert.equal(slotRegistrations.length, 4);
assert.equal(slotRegistrations[0][1], 'sidebar.right.tab.document');
assert.equal(slotRegistrations[1][1], 'sidebar.right.tab.document.action');
assert.equal(slotRegistrations[1][2], 'dsh-asciidoc-preview');
assert.equal(slotRegistrations[1][4], 'function');
assert.equal(slotRegistrations[2][1], 'sidebar.right.tab.document');
assert.equal(slotRegistrations[2][2], 'dsh-asciidoc-preview/plantuml');
assert.equal(slotRegistrations[2][4], 'function');
assert.equal(slotRegistrations[3][1], 'sidebar.right.tab.document.action');
assert.equal(slotRegistrations[3][2], 'dsh-asciidoc-preview/plantuml');
assert.equal(slotRegistrations[3][4], 'function');

// Include expansion through the real Client conversion path, with the Host
// include route replaced by an in-memory fetch.
const MAIN = 'D:\\ws\\main.adoc';
const PART = 'D:\\ws\\part.adoc';
const PUMLEXT = 'D:\\ws\\extra.puml';
const GETFAQ = 'D:\\ws\\getFaq.puml';
const MISSING = 'D:\\ws\\missing.adoc';
const MISSING_PUML = 'D:\\ws\\missing.puml';
const includeMap = new Map();
const pumlMap = new Map();
const requests = [];
const pumlRequests = [];
function resolveIncludePath(from, target) {
  const index = Math.max(from.lastIndexOf('\\'), from.lastIndexOf('/'));
  return from.slice(0, index + 1) + target;
}
sandbox.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  if (url === '/asciidoc-preview/plantuml/source') {
    pumlRequests.push({ url, ...body });
    const path = resolveIncludePath(body.from, body.target);
    if (!/\.(?:puml|iuml|plantuml|pu)$/i.test(path)) {
      return { ok: false, status: 400, json: async () => ({ code: 'unsupported-file', message: 'Only PlantUML files.' }) };
    }
    if (!pumlMap.has(path)) {
      return {
        ok: false,
        status: 404,
        json: async () => ({ code: 'not-found', message: 'Missing PlantUML source.', path }),
      };
    }
    const entry = pumlMap.get(path);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        path,
        version: entry.version,
        text: entry.text,
      }),
    };
  }
  requests.push({ url, ...body });
  const path = resolveIncludePath(body.from, body.target);
  if (!/\.(?:adoc|asciidoc|ad|puml|iuml|plantuml|pu)$/i.test(path)) {
    return { ok: false, status: 400, json: async () => ({ code: 'unsupported-file', message: 'Only source files.' }) };
  }
  if (!includeMap.has(path)) {
    return {
      ok: false,
      status: 404,
      json: async () => ({ code: 'not-found', message: 'Missing include.', path }),
    };
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({ ok: true, path, version: 'v1', text: includeMap.get(path) }),
  };
};

const includeT = (key, params) => key + (params !== undefined && params !== null && typeof params.target === 'string'
  ? ':' + params.target
  : '');
const includeSignal = new AbortController().signal;
async function convertInclude(source, withSourceMap = true, overrides = {}) {
  return plugin.__test.convertSource(source, withSourceMap, {
    sessionId: 'session-1',
    mainPath: MAIN,
    t: includeT,
    signal: includeSignal,
    ...overrides,
  });
}

const SIMPLE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>OK</text></svg>';
function fakeRenderer(calls, files = []) {
  return async (input) => {
    calls.push(input);
    return { svg: SIMPLE_SVG, files };
  };
}

// 1. A basic include renders in place and records the include directive line.
{
  includeMap.clear();
  requests.length = 0;
  includeMap.set(PART, '== Part\n\nIncluded paragraph.\n\nLast paragraph.\n');
  const result = await convertInclude('= Main\n\nBefore.\n\ninclude::part.adoc[]\n\nAfter.\n');
  assert.equal(result.html.includes('Included paragraph.'), true);
  assert.equal(result.html.includes('Last paragraph.'), true);
  assert.equal(result.html.includes('include::part.adoc'), false);
  assert.equal(result.includeFiles.length, 1);
  assert.equal(result.includeFiles[0].path, PART);
  assert.equal(result.includeFiles[0].version, 'v1');
  const rootKey = Object.keys(result.includeRoots).find((key) => key.startsWith(PART));
  assert.ok(rootKey !== undefined);
  assert.equal(result.includeRoots[rootKey], 5);
  const last = result.html.indexOf('<p>Last paragraph.</p>');
  assert.ok(last > 0);
  const wrapper = result.html.slice(result.html.lastIndexOf('<div class="paragraph"', last), last);
  assert.ok(wrapper.includes('data-source-file="' + rootKey + '"'));
  assert.ok(wrapper.includes('data-source-line="5"'));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/asciidoc-preview/include');
  assert.equal(requests[0].sessionId, 'session-1');
  assert.equal(requests[0].from, MAIN);
  assert.equal(requests[0].target, 'part.adoc');
  const mainBefore = result.html.indexOf('<p>Before.</p>');
  assert.ok(mainBefore > 0);
  const mainWrapper = result.html.slice(result.html.lastIndexOf('<div class="paragraph"', mainBefore), mainBefore);
  assert.equal(mainWrapper.includes('data-source-file='), false);
  assert.ok(mainWrapper.includes('data-source-line="3"'));
}

// 2. tags= filtering keeps only the tagged lines.
{
  includeMap.clear();
  requests.length = 0;
  includeMap.set(PART, [
    '== Part',
    '',
    '// tag::tagged[]',
    'Tagged paragraph.',
    '// end::tagged[]',
    '',
    'Not tagged.',
    '',
    '// tag::second[]',
    'Second tagged.',
    '// end::second[]',
    '',
  ].join('\n'));
  const result = await convertInclude('= Main\n\ninclude::part.adoc[tag=tagged]\n\nAfter.\n');
  assert.ok(result.html.includes('Tagged paragraph.'));
  assert.equal(result.html.includes('Not tagged.'), false);
  assert.equal(result.html.includes('Second tagged.'), false);
  const rootKey = Object.keys(result.includeRoots).find((key) => key.startsWith(PART));
  assert.ok(rootKey !== undefined);
  assert.equal(result.includeRoots[rootKey], 3);
  assert.ok(result.html.includes('data-source-file="' + rootKey + '"'));
}

// 3. lines= filtering keeps only the selected line range.
{
  includeMap.clear();
  includeMap.set(PART, '== Part\n\nLine three.\nLine four.\nLine five.\n');
  const result = await convertInclude('= Main\n\ninclude::part.adoc[lines=3..4]\n\nAfter.\n');
  assert.ok(result.html.includes('Line three.'));
  assert.ok(result.html.includes('Line four.'));
  assert.equal(result.html.includes('Line five.'), false);
}

// 4. opts=optional drops a missing include; a plain missing include leaves a placeholder.
{
  includeMap.clear();
  const optional = await convertInclude('= Main\n\ninclude::missing.adoc[opts=optional]\n\nAfter.\n');
  assert.equal(optional.html.includes('After.'), true);
  assert.equal(optional.html.includes('include-missing'), false);
  // A missing target stays watched with an empty version token so creating it
  // refreshes the preview (optional includes included).
  assert.equal(JSON.stringify(optional.includeFiles), JSON.stringify([{ path: MISSING, version: '' }]));
  const missing = await convertInclude('= Main\n\ninclude::missing.adoc[]\n\nAfter.\n');
  assert.ok(missing.html.includes('include-missing'));
  assert.ok(missing.html.includes('includeMissing'));
  assert.ok(missing.html.includes('missing.adoc'));
  assert.equal(JSON.stringify(missing.includeFiles), JSON.stringify([{ path: MISSING, version: '' }]));
}

// 5. Nested includes resolve relative to the including file and keep the root line.
{
  const A = 'D:\\ws\\a.adoc';
  const B = 'D:\\ws\\b.adoc';
  includeMap.clear();
  requests.length = 0;
  includeMap.set(A, '== A\n\ninclude::b.adoc[]\n\nEnd of A.\n');
  includeMap.set(B, '=== B\n\nDeep paragraph.\n');
  const result = await convertInclude('= Main\n\ninclude::a.adoc[]\n\nAfter.\n');
  assert.ok(result.html.includes('Deep paragraph.'));
  assert.equal(result.includeFiles.length, 2);
  const rootA = Object.keys(result.includeRoots).find((key) => key.startsWith(A));
  const rootB = Object.keys(result.includeRoots).find((key) => key.startsWith(B));
  assert.ok(rootA !== undefined);
  assert.ok(rootB !== undefined);
  assert.equal(result.includeRoots[rootA], 3);
  assert.equal(result.includeRoots[rootB], 3);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].from, A);
  assert.equal(requests[1].target, 'b.adoc');
}

// 6. A cycle becomes a placeholder instead of recursing forever.
{
  includeMap.clear();
  includeMap.set(PART, '== Part\n\ninclude::part.adoc[]\n\nAfter self.\n');
  const result = await convertInclude('= Main\n\ninclude::part.adoc[]\n\nDone.\n');
  assert.ok(result.html.includes('includeCycle'));
  assert.ok(result.html.includes('After self.'));
  assert.ok(result.html.includes('Done.'));
}

// 7. Remote and non-AsciiDoc includes have distinct placeholders.
{
  includeMap.clear();
  requests.length = 0;
  const remote = await convertInclude('= Main\n\ninclude::https://example.com/part.adoc[]\n\nAfter.\n');
  assert.ok(remote.html.includes('includeRemote'));
  assert.equal(requests.length, 0);
  const suffix = await convertInclude('= Main\n\ninclude::part.txt[]\n\nAfter.\n');
  assert.ok(suffix.html.includes('includeUnsupported'));
  assert.equal(requests.length, 1);
}

// 8. leveloffset is passed to the reader and changes the included heading level.
{
  includeMap.clear();
  includeMap.set(PART, '== Part\n\nBody.\n');
  const result = await convertInclude('= Main\n\n== Before\n\ninclude::part.adoc[leveloffset=+1]\n\nAfter.\n');
  assert.ok(result.html.includes('<h3'));
  assert.ok(result.html.includes('Body.'));
}

// 9. The filter helpers match the built-in include semantics.
{
  assert.equal(plugin.__test.parseIncludeFilters({ lines: '1;2;5..7' }).incLinenos.join(','), '1,2,5,6,7');
  const tagFilter = plugin.__test.parseIncludeFilters({ tags: 'a;!b' }).incTags;
  assert.equal(tagFilter.a, true);
  assert.equal(tagFilter.b, false);
  const lineSelection = plugin.__test.filterLinesByLinenos(['one', 'two', 'three'], [2, 3]);
  assert.equal(lineSelection.incLines.length, 2);
  assert.equal(lineSelection.incLines[0], 'two\n');
  assert.equal(lineSelection.incLines[1], 'three');
  assert.equal(lineSelection.incOffset, 2);
  const tagAttributes = {};
  const tagSelection = plugin.__test.filterLinesByTags(
    ['// tag::x[]', 'hello', '// end::x[]'],
    { x: true },
    tagAttributes,
  );
  assert.equal(tagSelection.incLines.length, 1);
  assert.equal(tagSelection.incLines[0], 'hello\n');
  assert.equal(tagSelection.incOffset, 2);
  assert.equal(tagAttributes['partial-option'], '');
}

// 10. An inline plantuml block renders through the diagram renderer and records
// every file the renderer read as an include dependency.
{
  includeMap.clear();
  pumlMap.clear();
  includeMap.set(PART, 'Unused.\n');
  const calls = [];
  const result = await convertInclude([
    '= Main',
    '',
    '[plantuml, inline-demo, svg]',
    '----',
    '@startuml',
    'Alice -> Bob: Hi',
    '@enduml',
    '----',
    '',
    'After.',
    '',
  ].join('\n'), true, {
    plantumlRenderer: fakeRenderer(calls, [{ path: PUMLEXT, version: 'v1' }]),
  });
  assert.ok(result.html.includes('class="imageblock plantuml-diagram"'));
  assert.ok(result.html.includes('<img src="data:image/svg+xml;base64,'));
  assert.ok(result.html.includes('After.'));
  assert.equal(result.html.includes('@startuml'), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].dark, false);
  assert.equal(calls[0].basePath, MAIN);
  assert.equal(calls[0].sessionId, 'session-1');
  assert.ok(calls[0].source.includes('Alice -> Bob: Hi'));
  assert.ok(result.includeFiles.some((file) => file.path === PUMLEXT && file.version === 'v1'));
  // Source maps point at the block delimiter line, matching other delimited blocks.
  assert.ok(result.html.includes('class="imageblock plantuml-diagram" data-source-line="4"'));
}

// 11. The dark flag reaches the engine and identical diagrams in one conversion
// share one render, while both positions keep their own image block.
{
  const calls = [];
  const source = [
    '= Main',
    '',
    '[plantuml]',
    '----',
    '@startuml',
    'A -> B',
    '@enduml',
    '----',
    '',
    '[plantuml]',
    '----',
    '@startuml',
    'A -> B',
    '@enduml',
    '----',
    '',
  ].join('\n');
  const result = await convertInclude(source, true, {
    dark: true,
    plantumlRenderer: fakeRenderer(calls),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].dark, true);
  assert.equal((result.html.match(/class="imageblock plantuml-diagram"/g) || []).length, 2);
}

// 12. plantuml:: reads the source relative to the document and renders it.
{
  includeMap.clear();
  pumlMap.clear();
  requests.length = 0;
  pumlRequests.length = 0;
  pumlMap.set(PUMLEXT, {
    text: '@startuml\nA -> B\n@enduml\n',
    version: 'puml-v1',
  });
  const calls = [];
  const result = await convertInclude('= Main\n\nplantuml::extra.puml[format=svg]\n\nAfter.\n', true, {
    plantumlRenderer: fakeRenderer(calls),
  });
  assert.equal(pumlRequests.length, 1);
  assert.equal(pumlRequests[0].url, '/asciidoc-preview/plantuml/source');
  assert.equal(pumlRequests[0].sessionId, 'session-1');
  assert.equal(pumlRequests[0].from, MAIN);
  assert.equal(pumlRequests[0].target, 'extra.puml');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].basePath, PUMLEXT);
  assert.ok(result.html.includes('imageblock plantuml-diagram'));
  assert.ok(result.html.includes('After.'));
  assert.ok(result.includeFiles.some((file) => file.path === PUMLEXT && file.version === 'puml-v1'));
  assert.ok(result.html.includes('class="imageblock plantuml-diagram" data-source-line="3"'));
}

// 13. A plantuml:: macro inside an included AsciiDoc file resolves relative to
// that included file and keeps its virtual source location.
{
  includeMap.clear();
  pumlMap.clear();
  requests.length = 0;
  pumlRequests.length = 0;
  includeMap.set(PART, '== Part\n\nplantuml::extra.puml[]\n');
  pumlMap.set(PUMLEXT, {
    text: '@startuml\nA -> B\n@enduml\n',
    version: 'puml-v1',
  });
  const calls = [];
  const result = await convertInclude('= Main\n\ninclude::part.adoc[]\n', true, {
    plantumlRenderer: fakeRenderer(calls),
  });
  assert.equal(pumlRequests.length, 1);
  assert.equal(pumlRequests[0].from, PART);
  assert.equal(pumlRequests[0].target, 'extra.puml');
  assert.equal(calls.length, 1);
  const marker = 'class="imageblock plantuml-diagram"';
  const position = result.html.indexOf(marker);
  assert.ok(position > 0);
  const open = result.html.lastIndexOf('<div', position);
  const close = result.html.indexOf('>', position);
  const tag = result.html.slice(open, close + 1);
  const rootKey = Object.keys(result.includeRoots).find((key) => key.startsWith(PART));
  assert.ok(rootKey !== undefined);
  assert.ok(tag.includes('data-source-file="' + rootKey + '"'));
  assert.ok(tag.includes('data-source-line="3"'));
  assert.ok(result.includeFiles.some((file) => file.path === PART));
  assert.ok(result.includeFiles.some((file) => file.path === PUMLEXT));
}

// 14. Missing and remote plantuml:: sources become localized error blocks
// without a network request or a renderer call.
{
  includeMap.clear();
  pumlMap.clear();
  pumlRequests.length = 0;
  const calls = [];
  const missing = await convertInclude('= Main\n\nplantuml::missing.puml[]\n\nAfter.\n', true, {
    plantumlRenderer: fakeRenderer(calls),
  });
  assert.ok(missing.html.includes('class="plantuml-error"'));
  assert.ok(missing.html.includes('role="alert"'));
  assert.ok(missing.html.includes('plantumlMissing:missing.puml'));
  assert.equal(calls.length, 0);
  assert.equal(JSON.stringify(missing.includeFiles), JSON.stringify([{ path: MISSING_PUML, version: '' }]));
  assert.ok(missing.html.includes('After.'));

  pumlRequests.length = 0;
  const remote = await convertInclude('= Main\n\nplantuml::https://example.com/a.puml[]\n', true, {
    plantumlRenderer: fakeRenderer(calls),
  });
  assert.ok(remote.html.includes('plantumlRemote:https://example.com/a.puml'));
  assert.equal(pumlRequests.length, 0);
  assert.equal(calls.length, 0);
}

// 15. A `[plantuml]` block may outsource its source with an AsciiDoc include
// directive inside the block, as in Asciidoctor Diagram examples.
{
  includeMap.clear();
  pumlMap.clear();
  requests.length = 0;
  pumlRequests.length = 0;
  includeMap.set(GETFAQ, '@startuml\nAlice -> Bob: FAQ_OK\n@enduml\n');
  const calls = [];
  const result = await convertInclude([
    '= Main',
    '',
    '== Схема работы',
    '',
    '[plantuml, "getFaq", "png"]',
    '----',
    'include::getFaq.puml[]',
    '----',
    '',
    '== Алгоритм работы',
    '',
  ].join('\n'), true, {
    plantumlRenderer: fakeRenderer(calls),
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/asciidoc-preview/include');
  assert.equal(requests[0].from, MAIN);
  assert.equal(requests[0].target, 'getFaq.puml');
  assert.equal(calls.length, 1);
  // The block content came from getFaq.puml, so PlantUML's own !include paths
  // now resolve relative to that file as well.
  assert.equal(calls[0].basePath, GETFAQ);
  assert.ok(calls[0].source.includes('FAQ_OK'));
  assert.equal(calls[0].source.includes('include::getFaq.puml'), false);
  assert.ok(result.html.includes('class="imageblock plantuml-diagram"'));
  assert.equal(result.html.includes('include-missing'), false);
  assert.ok(result.html.includes('Алгоритм работы'));
  assert.ok(result.includeFiles.some((file) => file.path === GETFAQ && file.version === 'v1'));
  const rootKey = Object.keys(result.includeRoots).find((key) => key.startsWith(GETFAQ));
  assert.ok(rootKey !== undefined);
  assert.equal(result.includeRoots[rootKey], 7);
  assert.ok(result.html.includes('data-source-file="' + rootKey + '"'));
}

// 16. Engine diagnostics are escaped, never passed through as markup.
{
  const tWithMessage = (key, params) => key + (params !== undefined && params !== null && typeof params.message === 'string'
    ? ':' + params.message
    : '');
  const result = await convertInclude('= Main\n\n[plantuml]\n----\n@startuml\nboom\n@enduml\n----\n', true, {
    t: tWithMessage,
    plantumlRenderer: async () => {
      throw new Error('<script>alert(1)</script>');
    },
  });
  assert.ok(result.html.includes('class="plantuml-error"'));
  assert.ok(result.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(result.html.includes('<script>alert(1)</script>'), false);
}

// 16. Successful diagrams are reused across conversions through the shared
// cache, while failures are retried so a missing local !include can resolve.
{
  includeMap.clear();
  pumlMap.clear();
  const source = [
    '= Main',
    '',
    '[plantuml]',
    '----',
    '@startuml',
    'Cache -> Body',
    '@enduml',
    '----',
    '',
  ].join('\n');
  const cache = new Map();
  const calls = [];
  const files = [{ path: PUMLEXT, version: 'puml-v9' }];
  const renderer = fakeRenderer(calls, files);
  const first = await convertInclude(source, true, { plantumlCache: cache, plantumlRenderer: renderer });
  const second = await convertInclude(source, true, { plantumlCache: cache, plantumlRenderer: renderer });
  assert.equal(calls.length, 1);
  assert.ok(first.html.includes('class="imageblock plantuml-diagram"'));
  assert.ok(second.html.includes('class="imageblock plantuml-diagram"'));
  assert.ok(second.includeFiles.some((file) => file.path === PUMLEXT && file.version === 'puml-v9'));

  const failSource = source.replace('Cache -> Body', 'Broken -> Body');
  let failures = 0;
  const failing = async (input) => {
    failures += 1;
    throw new Error('missing local include');
  };
  await convertInclude(failSource, true, { plantumlCache: cache, plantumlRenderer: failing });
  await convertInclude(failSource, true, { plantumlCache: cache, plantumlRenderer: failing });
  assert.equal(failures, 2, 'failed diagrams must not be cached');
}

// 17. A directly opened PlantUML source uses the shared engine path, honors the
// theme, and keeps the local files it read available to the preview watcher.
{
  const calls = [];
  const result = await plugin.__test.renderPlantUmlDocument({
    source: '@startuml\nAlice -> Bob: DIRECT_OK\n@enduml\n',
    sessionId: 'session-1',
    mainPath: GETFAQ,
    t: includeT,
    signal: includeSignal,
    dark: true,
    plantumlRenderer: fakeRenderer(calls, [{ path: PUMLEXT, version: 'puml-v1' }]),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].sessionId, 'session-1');
  assert.equal(calls[0].basePath, GETFAQ);
  assert.equal(calls[0].dark, true);
  assert.ok(result.html.includes('class="imageblock plantuml-diagram"'));
  assert.ok(result.html.includes('<img src="data:image/svg+xml;base64,'));
  assert.ok(result.files.some((file) => file.path === PUMLEXT && file.version === 'puml-v1'));
}

console.log('smoke test passed');
console.log(JSON.stringify({ definition: { ...definition, title: definition.title() }, registrations }, null, 2));
