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

console.log('smoke test passed');
console.log(JSON.stringify({ definition: { ...definition, title: definition.title() }, registrations }, null, 2));
