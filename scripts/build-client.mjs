/**
 * Build client.js from the template and the vendored Asciidoctor browser build.
 *
 * The browser build of @asciidoctor/core is a single ES module whose only
 * export statement is at the end of the file. Wrapping the body in an IIFE and
 * turning that export into a returned object keeps the bundle a classic script,
 * which is what the DSH module loader serves. Run with:
 *
 *   ELECTRON_RUN_AS_NODE=1 <electron> scripts/build-client.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const templatePath = join(root, 'src', 'client.template.js');
const vendorPath = join(root, 'vendor', 'asciidoctor-browser.esm.js');
const outputPath = join(root, 'client.js');
const MARKER = '/*__ASCIIDOCTOR_CORE__*/';

/**
 * Turn the ESM browser build into one self-contained IIFE expression.
 * @param {string} source - the vendored ESM source.
 * @returns {string} the IIFE expression, already parenthesized and called.
 */
export function vendorIife(source) {
  const match = /\nexport \{([\s\S]*?)\};\s*$/.exec(source);
  if (match === null) {
    throw new Error('vendor/asciidoctor-browser.esm.js: no trailing export statement');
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
  const body = source.slice(0, match.index);
  return '(function () {\n\'use strict\';\n' + body + '\nreturn {\n  ' + fields.join(',\n  ') + '\n};\n})()';
}

/**
 * Write client.js next to the manifest.
 * @returns {{ bytes: number }} the generated bundle size.
 */
export function buildClient() {
  const template = readFileSync(templatePath, 'utf8');
  if (!template.includes(MARKER)) {
    throw new Error('src/client.template.js: missing ' + MARKER);
  }
  const iife = vendorIife(readFileSync(vendorPath, 'utf8'));
  const output = template.split(MARKER).join(iife);
  writeFileSync(outputPath, output);
  return { bytes: Buffer.byteLength(output, 'utf8') };
}

const invoked = process.argv[1] !== undefined
  && pathToFileURL(process.argv[1]).href === import.meta.url;
if (invoked) {
  const result = buildClient();
  console.log('client.js written: ' + result.bytes + ' bytes');
}
