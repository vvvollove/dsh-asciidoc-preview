/**
 * Build client.js from the template and the vendored browser dependencies.
 *
 * The browser builds of @asciidoctor/core and DOMPurify are single ES modules
 * whose only export statement is at the end of the file. Wrapping a body in an
 * IIFE and turning that export into a returned object keeps the bundle a classic
 * script, which is what the DSH module loader serves. Run with:
 *
 *   ELECTRON_RUN_AS_NODE=1 <electron> scripts/build-client.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const templatePath = join(root, 'src', 'client.template.js');
const vendorPath = join(root, 'vendor', 'asciidoctor-browser.esm.js');
const domPurifyPath = join(root, 'vendor', 'dompurify', 'purify.es.mjs');
const outputPath = join(root, 'client.js');
const MARKER = '/*__ASCIIDOCTOR_CORE__*/';
const DOMPURIFY_MARKER = '/*__DOMPURIFY__*/';

/**
 * Turn an ESM browser build into one self-contained IIFE expression.
 * @param {string} source - the vendored ESM source.
 * @param {string} label - source label for build errors.
 * @returns {string} the IIFE expression, already parenthesized and called.
 */
export function vendorIife(source, label = 'vendored module') {
  // Source-map comments sit after the export statement and would otherwise hide
  // it from the trailing-export match. The bundle is one file, so a per-module
  // map would not apply to it anyway.
  const withoutMap = source.replace(/\/\/# sourceMappingURL=[^\r\n]*/g, '');
  const match = /\nexport \{([\s\S]*?)\};\s*$/.exec(withoutMap);
  if (match === null) {
    throw new Error(label + ': no trailing export statement');
  }
  const fields = match[1]
    .split(',')
    .map((spec) => spec.trim())
    .filter((spec) => spec.length > 0)
    .map((spec) => {
      const parts = spec.split(/\s+as\s+/);
      const local = parts[0].trim();
      const exported = parts.length === 2 ? parts[1].trim() : local;
      return exported + ': ' + local;
    });
  const body = withoutMap.slice(0, match.index);
  return '(function () {\n\'use strict\';\n' + body + '\nreturn {\n  ' + fields.join(',\n  ') + '\n};\n})()';
}

/**
 * Fill the generated client template with the vendored browser modules.
 * @param {string} template - src/client.template.js text.
 * @param {string} asciidoctorSource - vendored Asciidoctor ESM source.
 * @param {string} domPurifySource - vendored DOMPurify ESM source.
 * @returns {string} the complete client bundle.
 */
export function renderClient(template, asciidoctorSource, domPurifySource) {
  if (!template.includes(MARKER)) {
    throw new Error('src/client.template.js: missing ' + MARKER);
  }
  if (!template.includes(DOMPURIFY_MARKER)) {
    throw new Error('src/client.template.js: missing ' + DOMPURIFY_MARKER);
  }
  return template
    .split(MARKER).join(vendorIife(asciidoctorSource, 'vendor/asciidoctor-browser.esm.js'))
    .split(DOMPURIFY_MARKER).join(vendorIife(domPurifySource, 'vendor/dompurify/purify.es.mjs'));
}

/**
 * Write client.js next to the manifest.
 * @returns {{ bytes: number }} the generated bundle size.
 */
export function buildClient() {
  const template = readFileSync(templatePath, 'utf8');
  const output = renderClient(
    template,
    readFileSync(vendorPath, 'utf8'),
    readFileSync(domPurifyPath, 'utf8'),
  );
  writeFileSync(outputPath, output);
  return { bytes: Buffer.byteLength(output, 'utf8') };
}

const invoked = process.argv[1] !== undefined
  && pathToFileURL(process.argv[1]).href === import.meta.url;
if (invoked) {
  const result = buildClient();
  console.log('client.js written: ' + result.bytes + ' bytes');
}
