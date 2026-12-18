English | [Русский](README.ru.md)

# AsciiDoc preview

Renders AsciiDoc files in the DeepSeek Harness Web GUI. Open an `.adoc`,
`.asciidoc`, or `.ad` file in the right Sidebar's document preview and read it as
formatted HTML instead of source text. Includes are expanded from the same
workspace, so the rendered document reads as one continuous text, and PlantUML
blocks and `plantuml::` directives render to SVG locally. A `.puml`,
`.plantuml`, `.iuml`, or `.pu` source can also be opened directly, rendered as a
diagram, and edited in the same split surface. The pencil action in the preview
header opens a split editor with a live preview, so the source and its rendering
stay side by side.

## Install

The repository root is the plugin package. Install it with the DSH CLI:

```sh
dsh plugin --profile <profile> add github:vvvollove/dsh-asciidoc-preview
```

Replace `<profile>` with the profile your host runs (`web`, `desktop`, or a
custom profile name). You can also install it from the **Plugins** page when your
host accepts a GitHub or npm source. After installation, enable the plugin row if
it is not already active.

Once the package is published to npm, the shorter form will work:

```sh
dsh plugin --profile <profile> add dsh-asciidoc-preview
```

Repository: <https://github.com/vvvollove/dsh-asciidoc-preview>

Examples: [examples/preview-demo.adoc](examples/preview-demo.adoc),
[examples/include-demo.adoc](examples/include-demo.adoc),
[examples/include-tags-demo.adoc](examples/include-tags-demo.adoc),
[examples/plantuml-inline-demo.adoc](examples/plantuml-inline-demo.adoc),
[examples/plantuml-include-demo.adoc](examples/plantuml-include-demo.adoc), and
[examples/plantuml-block-include-demo.adoc](examples/plantuml-block-include-demo.adoc)
(with [examples/getFaq.puml](examples/getFaq.puml)).

## What it adds

The plugin registers document renderers for the three AsciiDoc suffixes and for
PlantUML sources with the right Sidebar's document preview. The preview's
existing workspace file list and its in-pane navigator choose the file; the
preview's file observation reloads the content and this renderer re-converts it
when the file changes on disk. Included files are watched too, so a change,
removal, or later creation of an included document refreshes the preview.

- Viewer menu: the preview header shows **AsciiDoc** for documents and
  **PlantUML** for a directly opened source, with **Plain text** still offered for
  the source.
- Edit mode: the pencil action in the preview header switches the body to a split
  surface — source on the left, live preview on the right (stacked when the pane is
  narrow, with Split / Edit / Preview controls and a draggable divider). **Save**
  or **Ctrl+S** writes the file; the eye action returns to the read-only preview.
- Saving: the Host route checks the Web carrier's trust fence, restricts the path
  to the session workspace and the editable AsciiDoc or PlantUML source suffixes,
  writes atomically with a source-version guard, and applies the session's sandbox
  policy. A stale save
  offers **Reload** or an explicit **Overwrite**; an external change while the
  editor is clean reloads it, while unsaved changes show a banner. The editor
  keeps the file's BOM and uniform line ending (LF or CRLF) on save.
- Editor surface: **Ctrl+S** works inside the editor surface only, not globally;
  the header pencil appears next to the viewer menu, and the split can be resized
  with the divider or the arrow keys on its focused separator. Files above the
  8 MiB save cap are refused before the editor opens.
- Click-to-source: while editing, a plain click on a rendered block moves the
  source caret to that block's first line and scrolls it into view. A block
  rendered from an included file jumps to the top-level `include::` line in the
  main document, so the editor stays on the main file. Clicking in **Preview**
  mode switches to Split first. Links and cross-references keep their normal
  behavior; the read-only preview outside Edit does not map clicks. This mapping
  is AsciiDoc-specific: the directly opened PlantUML split editor shows the live
  diagram without click-to-line mapping.
- Includes: `include::path[]` directives are expanded in the rendered document —
  both in the read-only preview and in the live split preview. Nested includes,
  `tags`/`lines` filtering, `leveloffset`, `indent`, and `opts=optional` follow
  Asciidoctor's include semantics. Include targets must be `.adoc`, `.asciidoc`,
  `.ad`, `.puml`, `.iuml`, `.plantuml`, or `.pu` files inside the session
  workspace. PlantUML sources are how a `[plantuml]` block uses
  `include::diagram.puml[]` for its body. The source editor is unchanged: it still
  shows the `include::` directive, and saving writes only the main file. A missing
  include without `opts=optional`, an include outside the workspace, a cycle, an
  over-deep include, a remote URL, or a target with another suffix renders an
  inline dashed placeholder; `opts=optional` drops a missing include. Missing
  include targets and PlantUML sources stay watched, so creating or restoring a
  file refreshes the preview; removing a file replaces its included content with
  the corresponding placeholder or error.
- PlantUML: `[plantuml, ...]` blocks and `plantuml::file.puml[...]` directives
  render as SVG in the read-only preview and in the live split preview. A block
  can hold its PlantUML source inline or take it from a file with
  `include::diagram.puml[]` inside the block. The engine is the vendored MIT
  `@plantuml/core` 1.2026.10 running in a hidden
  same-origin iframe; no server, Java, or network is used. Diagrams follow the
  active light/dark theme. `.puml`, `.iuml`, `.plantuml`, and `.pu` sources are
  read through a workspace-confined Host route; local `!include`, `!includesub`,
  and local-folder `!theme` paths resolve relative to the document or diagram
  file and are watched for changes. The renderer document carries a CSP that
  limits it to this origin, so remote URL includes never leave the browser. The
  PlantUML standard library (C4, AWS, Kubernetes, ...) is not vendored; the
  bundled themes, OpenIconic, and emoji sprites are served locally. Only SVG is
  produced for the preview; no image files are written.
- Direct PlantUML files: opening a `.puml`, `.plantuml`, `.iuml`, or `.pu` file
  from the workspace list renders its diagram in the same preview without an
  AsciiDoc wrapper. The viewer reads the whole UTF-8 source, uses the local
  PlantUML engine and the active light/dark theme, and keeps **Plain text** in the
  viewer menu for reading or copying the source. The same pencil action opens the
  AsciiDoc-style split editor: source on the left, a live PlantUML diagram on the
  right, Split / Edit / Preview modes, a draggable divider, **Save** / **Ctrl+S**,
  dirty and cursor status, reload and overwrite handling for external changes,
  read-only-session refusal, and BOM/line-ending preservation. Local `!include`
  files used by the diagram are watched, so editing them refreshes the preview.
- Shadow DOM: the converted document is painted into a shadow root with its own
  stylesheet, so Asciidoctor markup, tables, and code blocks cannot restyle the
  Harness UI.
- Themes: every color comes from `--dsw-alias-*` theme tokens, so the document
  follows the app's light and dark themes. The admonition glyphs use the state
  tokens for note, tip, warning, caution, and important. Typography uses the
  host's `--dsw-font-markdown-*`, `--dsh-content-font-size`, and
  `--dsh-code-font-size` tokens, so the document follows the user's font family
  and size settings.
- Callouts and icons: code callouts become numbered badges and `icon:name[]`
  macros render as glyphs instead of missing images.
- Local conversion with explicit includes and diagrams: rendering happens in the
  browser with a vendored copy of `@asciidoctor/core` 4.3.0 and the vendored
  PlantUML engine. The conversion and diagram renderer make no network request.
  `safe: 'secure'` remains; includes are read only through the plugin's Host
  routes, which confine reads to the session workspace and refuse remote URLs.
  Remote or absolute images referenced by the document may still be loaded by
  the browser.
- Sanitized output: raw HTML passthrough blocks pass through the vendored
  DOMPurify 3.5.1 before they enter the shadow tree. Scripts, frames, styles,
  form controls, event handlers, `javascript:` and other unsafe URLs, SVG
  animation elements, and inline positioning are removed. The vendored build
  also covers malformed SVG links and encoded URL schemes; if DOMPurify cannot
  initialize, the preview paints nothing rather than unsanitized markup.
- Localized copy: English, Russian, and Chinese; other locales fall back to
  English.

## Use it

1. Install the plugin (see **Install**) and enable it in **Settings → Plugins**
   if it is not already active.
2. Open the right Sidebar (the panel toggle in the conversation header).
3. Pick a `.adoc`, `.asciidoc`, or `.ad` file from the workspace file list, or
   use the preview's navigator toggle to choose another file. A `.puml`,
   `.plantuml`, `.iuml`, or `.pu` source opens the same way as a rendered
   PlantUML diagram and can be edited with the same pencil and split surface.
4. Includes are expanded and PlantUML blocks render locally in the preview. To
   edit an included file, open it from the workspace list as its own document.
5. Edit and save the file; the preview re-renders automatically. Use the reload
   control to force a read, and **Plain text** in the viewer menu to see the
   source.
6. Click the pencil button in the preview header to edit. The split surface reads
   the whole file, shows a live preview after a short pause, and can be switched
   between **Split**, **Edit**, and **Preview**.
7. Save with **Ctrl+S** or the **Save** button. The preview inside the split
   updates after a short pause; the host preview and any other tab watching the
   file update through the normal file observation.
8. In an AsciiDoc document, click a rendered block in the split preview to place
   the caret on its source line. A block from an included file moves the caret to
   the top-level `include::` line in the main document. In **Preview** mode the
   click switches to Split first. The direct PlantUML split preview does not map
   clicks to source lines.
9. Click the eye button in the header to return to the read-only preview. If the
   source has unsaved changes, a confirmation asks before discarding them.

The split editor edits the main AsciiDoc file or a directly opened PlantUML
source; files pulled in by `include::` or `!include` remain watched but are not
edited from that surface.

Editing only works inside the session workspace. A `read-only` session refuses
the save and explains why; switch the permission mode to write. Read-only sessions
can still preview includes and PlantUML diagrams.

## Build

`client.js` is generated from `src/client.template.js`,
`vendor/asciidoctor-browser.esm.js`, and `vendor/dompurify/purify.es.mjs`:

```sh
node scripts/build-client.mjs
node scripts/smoke-test.mjs
node scripts/host-smoke-test.mjs
```

Node.js 20 or newer is the only requirement for the offline checks; the scripts
use Node built-ins and the vendored engines, so there are no dependency installs.
Run the smoke tests before the build to check the committed `client.js` against
the template, then build and confirm the bundle is current.

The optional browser smoke test boots the real hidden PlantUML renderer in
headless Chrome or Edge. It renders an inline diagram, a `plantuml::` file with a
local `!include`, and a `[plantuml]` block that pulls its source with
`include::getFaq.puml[]`; it checks light and dark SVGs, watched dependencies,
the DOMPurify sanitizer, and that a remote include never reaches another origin:

```sh
node scripts/plantuml-browser-test.mjs
```

This optional test also needs Node.js 22 or newer for its built-in WebSocket
client. Set `PLANTUML_TEST_BROWSER` to choose a browser executable when discovery
does not find one. On Windows the browser needs access to its named pipes, so this
one test may need to run outside a restrictive sandbox.

## Limitations

- **Editing is workspace-only.** The save route refuses a target outside the
  session's current working directory, follows symlinks through `fs.resolve`, and
  accepts only `.adoc`, `.asciidoc`, `.ad`, `.puml`, `.iuml`, `.plantuml`, and
  `.pu` files. File selection still uses the existing workspace list and preview
  navigator.
- **Read-only sessions cannot save.** The write uses the session's sandbox policy;
  a `read-only` session shows the refusal and asks the user to switch the
  permission mode.
- **Version conflicts are explicit.** A save guarded by the version the editor
  read returns `409 stale` if the file changed; the banner offers Reload or an
  explicit Overwrite. A clean editor reloads automatically when the file changes.
- **The draft is page-local.** Closing the preview tab, reloading the page, or
  switching away from the plugin loses an unsaved draft; there is no server-side
  draft store.
- **Click-to-source is block-level.** Sections map to the heading line, paragraphs
  to their first line, lists and tables and code blocks to their block start. It
  does not resolve the exact word or code line, and the read-only preview outside
  Edit does not map clicks. Links keep their link behavior. Blocks from an
  included file jump to the include directive in the main document; the editor
  text itself never expands includes. The directly opened PlantUML split editor
  shows the live diagram but does not map diagram clicks to source lines.
- **Plain textarea.** The split editor is a monospace `<textarea>` without syntax
  highlighting or line numbers; the read-only renderer remains unchanged.
- **Not a full IDE.** There is no search, multi-cursor, or formatting.
- **Workspace-relative images become a labelled placeholder.** Images with
  `http(s):`, `data:`, or root-relative URLs render; a workspace-relative path
  cannot be resolved by this renderer, so a dashed placeholder shows its alt
  text instead of a broken image.
- **Includes are workspace-confined to AsciiDoc and PlantUML sources.** Include
  targets must end in `.adoc`, `.asciidoc`, `.ad`, `.puml`, `.iuml`, `.plantuml`,
  or `.pu` and resolve inside the session workspace. A `.puml` include inside a
  `[plantuml]` block supplies the diagram source. Nested includes are limited to
  depth 16 and 8 MiB of included text; cycles, missing files without
  `opts=optional`, remote URLs, and paths outside the workspace render
  placeholders. The source editor always keeps the `include::` directive; editing
  an included file means opening it as its own document. `include::` inside a
  listing block is processed like a real include — escape it as
  `\include::...[]` to show the directive literally.
- **Included-file watching depends on the file provider.** The preview refetches
  an included file when its resource version changes. A missing or removed
  target keeps its resource address, so the provider's creation and absence
  notices also refresh the preview. A backend without watch support (for example
  SSH) does not refresh included files automatically.
- **Duplicate includes render separately.** The same file included twice appears
  twice and each occurrence maps clicks to its own include line.
- **PlantUML is local and limited to the bundled engine.** Diagrams render on the
  vendored `@plantuml/core` 1.2026.10 in a hidden iframe. Only SVG is produced for
  the preview; `format` and target names do not create image files. Remote URL
  includes are blocked by the renderer CSP, and the PlantUML standard library
  (`<C4/...>`, AWS, Kubernetes, ...) is not included, so diagrams that need it
  cannot render locally. Local `!include`, `!includesub`, and local-folder
  `!theme` files resolve inside the session workspace, must be `.puml`, `.iuml`,
  `.plantuml`, or `.pu`, and are read up to 2 MiB each. Those source files are
  watched like AsciiDoc includes. A directly opened PlantUML source has the same
  split editor and save guards as an AsciiDoc file; as with `include::`, the editor
  writes only the root file, not its local `!include` files. Rendering is serialized
  through one hidden iframe, so very large diagrams use CPU and memory in that
  frame.
- **No docinfo or general Asciidoctor extensions.** The plugin's include processor
  and its PlantUML block/macro processors are the only extensions; `safe: 'secure'`
  still refuses all built-in file access.
- **Paged read-only view, bounded editor.** The read-only preview reads text in
  bounded pages; very large documents show what has been read so far. The split
  editor reads the complete file and refuses files above 8 MiB using the
  provider's reported size, matching the Host save cap; providers that omit the
  size get a post-read check as a fallback. Each included file is read whole up
  to 2 MiB; the total included text is limited to 8 MiB.
- **A metadata failure can still race.** External-change detection rides the
  preview owner's file observation. A deleted file is reported when the resource
  fails or the save returns `not-found`; a transient watch failure may delay that
  notice, but the version guard still prevents a silent overwrite.
- **No syntax highlighting.** Code blocks keep their language class and
  monospace styling but are not tokenized.
- **No source-line navigation.** A file link with a `:line` parameter opens at the
  top of the rendered document.

## Security

The Host save route, the read-only include route, the PlantUML source route, the
fixed PlantUML asset route, and their constraints are described in
[SECURITY.md](SECURITY.md). The plugin does not fetch remote includes or diagram
sources and does not read credentials; the browser may still load remote images
or styles referenced by a document.

## License

Plugin code: MIT (see [LICENSE](LICENSE)). Vendored `@asciidoctor/core` browser
build: MIT, see `vendor/asciidoctor-LICENSE.txt`. Vendored PlantUML engine
(`@plantuml/core` 1.2026.10, with its bundled layout, theme, and sprite files):
MIT, see `vendor/plantuml/LICENSE`. Vendored DOMPurify 3.5.1: Apache-2.0 or
MPL-2.0, see `vendor/dompurify/LICENSE`.
