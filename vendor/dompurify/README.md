# DOMPurify 3.5.1

Vendored browser build of [DOMPurify](https://github.com/cure53/DOMPurify),
copied from `dompurify@3.5.1` (`dist/purify.es.mjs`). It is embedded into
`client.js` by `scripts/build-client.mjs`; the plugin does not load it from a
CDN and does not depend on the host's copy.

DOMPurify is dual-licensed under Apache-2.0 or MPL-2.0. The upstream license text
is included in `LICENSE`. The build preserves the license header in the vendored
module.

To update it, replace `purify.es.mjs` and `LICENSE` with the same files from a
new release, update this file and the version in the top-level README, then run
`node scripts/build-client.mjs`, `node scripts/smoke-test.mjs`, and
`node scripts/host-smoke-test.mjs`. The browser test
(`node scripts/plantuml-browser-test.mjs`) exercises the sanitizer's SVG and
inline-style cases.
