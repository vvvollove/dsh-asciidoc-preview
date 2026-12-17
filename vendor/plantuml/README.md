# PlantUML browser engine

Vendored unmodified from [`@plantuml/core`](https://www.npmjs.com/package/@plantuml/core)
version `1.2026.10` (MIT):

- `plantuml.js` — the TeaVM-compiled PlantUML engine.
- `viz-global.js` — Viz.js 3.24.0, the Graphviz layout engine.
- `themes.js` — bundled `!theme` definitions.
- `openiconic.js` — OpenIconic sprites.
- `emoji.js` — emoji sprites.

`LICENSE` is the upstream license file. `viz-global.js` carries its own Viz.js,
Graphviz, and Expat notice at the top.

To update, download the npm tarball for the new version, copy the same five
files and `LICENSE` here, and rerun the client and browser smoke tests. The
preview's static asset route serves these files from `src/plantuml` and this
directory through a fixed whitelist.
