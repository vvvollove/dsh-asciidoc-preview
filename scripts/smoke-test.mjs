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
const { vendorIife } = await import('./build-client.mjs');

const vendorSource = readFileSync(join(root, 'vendor', 'asciidoctor-browser.esm.js'), 'utf8');

// Guard against a stale generated bundle: client.js must be the template plus
// the vendored core, byte for byte.
const template = readFileSync(join(root, 'src/client.template.js'), 'utf8');
const expectedBundle = template.split('/*__ASCIIDOCTOR_CORE__*/').join(vendorIife(vendorSource));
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
assert.equal(plugin.inject.join(','), 'slots,locale,documentPreviews,remote,remote.workspaceFiles');
assert.equal(typeof plugin.apply, 'function');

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
      definition = value;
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
assert.deepEqual(effects, [
  'asciidoc-preview: dictionaries',
  'asciidoc-preview: document renderer',
  'asciidoc-preview: document body',
  'asciidoc-preview: edit action',
]);

const slotRegistrations = registrations.filter((entry) => entry[0] === 'slots.register');
assert.equal(slotRegistrations.length, 2);
assert.equal(slotRegistrations[0][1], 'sidebar.right.tab.document');
assert.equal(slotRegistrations[1][1], 'sidebar.right.tab.document.action');
assert.equal(slotRegistrations[1][2], 'dsh-asciidoc-preview');
assert.equal(slotRegistrations[1][4], 'function');

// Include expansion through the real Client conversion path, with the Host
// include route replaced by an in-memory fetch.
const MAIN = 'D:\\ws\\main.adoc';
const PART = 'D:\\ws\\part.adoc';
const includeMap = new Map();
const requests = [];
function resolveIncludePath(from, target) {
  const index = Math.max(from.lastIndexOf('\\'), from.lastIndexOf('/'));
  return from.slice(0, index + 1) + target;
}
sandbox.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  requests.push({ url, ...body });
  const path = resolveIncludePath(body.from, body.target);
  if (!/\.(?:adoc|asciidoc|ad)$/i.test(path)) {
    return { ok: false, status: 400, json: async () => ({ code: 'unsupported-file', message: 'Only AsciiDoc files.' }) };
  }
  if (!includeMap.has(path)) {
    return { ok: false, status: 404, json: async () => ({ code: 'not-found', message: 'Missing include.' }) };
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
async function convertInclude(source, withSourceMap = true) {
  return plugin.__test.convertSource(source, withSourceMap, {
    sessionId: 'session-1',
    mainPath: MAIN,
    t: includeT,
    signal: includeSignal,
  });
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
  assert.equal(optional.includeFiles.length, 0);
  const missing = await convertInclude('= Main\n\ninclude::missing.adoc[]\n\nAfter.\n');
  assert.ok(missing.html.includes('include-missing'));
  assert.ok(missing.html.includes('includeMissing'));
  assert.ok(missing.html.includes('missing.adoc'));
  assert.equal(missing.includeFiles.length, 0);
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

console.log('smoke test passed');
console.log(JSON.stringify({ definition: { ...definition, title: definition.title() }, registrations }, null, 2));
