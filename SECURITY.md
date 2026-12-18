# Security

## What the plugin does

The browser half renders AsciiDoc into a shadow root with a vendored
`@asciidoctor/core` browser build, and renders PlantUML diagrams with a vendored
`@plantuml/core` engine in a hidden same-origin iframe. Rendering is local: it
fetches no remote includes or diagram sources and does not read credentials,
environment variables, or files other than the previewed file and files reached
through the host-confined source routes described below. The browser may still
load remote images or styles referenced by the document itself.

Raw HTML passthrough blocks pass through the vendored DOMPurify 3.5.1 before
they enter the shadow tree. Scripts, frames, styles, form controls, event
handlers, unsafe URLs, SVG animation elements, and inline positioning are
removed. DOMPurify also rejects malformed/encoded SVG link schemes; if it cannot
initialize, the preview paints nothing rather than unsanitized markup. Rendered
PlantUML SVG is returned to the preview as a base64 image data URL inside an
`<img>`; it is never inserted as live HTML.

## The include route

The Host half also serves a read-only route:

```text
POST /asciidoc-preview/include
```

- `connection.requestRejection` applies the same Host/Origin fence and
  browser-cookie authentication before the body is read.
- Only `POST` with `application/json` and a small bounded body is accepted. The
  payload names a live session, the including file, and one include target.
- Both files must resolve inside that session's current working directory, be
  regular files, and end in `.adoc`, `.asciidoc`, `.ad`, `.puml`, `.iuml`,
  `.plantuml`, or `.pu`. PlantUML sources are accepted because a `[plantuml]`
  block may pull its diagram text through `include::diagram.puml[]`. Paths are
  resolved through `fs.resolve`, so symlink and `..` escapes fail the same
  containment check.
- Raw paths with a Windows UNC/device prefix (`\\server\share`, `//server/share`,
  `\\?\`, `\\.\`) are refused before `fs.resolve` unless the path lies under a
  workspace that is itself rooted on that trusted prefix. This prevents a raw
  request target from reaching `realpath` as an arbitrary SMB host or device
  before containment can reject it. The same guard covers the including/base
  path, the save path, and PlantUML sources. A symlink or junction already
  present inside the trusted workspace can still be followed during resolution;
  reading its outside target remains rejected by containment, but this lexical
  guard does not prevent the resolution step itself from touching it.
- Remote URLs and non-UTF-8 or NUL-bearing content are refused. One included file
  is capped at 2 MiB.
- The route never writes. A `read-only` session can still preview includes.
- The browser follows nested includes through the same route. It limits nesting
  depth to 16, total included text to 8 MiB, and turns cycles, missing files,
  outside-workspace targets, and unsupported targets into inline placeholders.
  A resolved target that fails after containment (missing, too large, not a
  regular file, or non-text) is named in the error so the browser can keep
  watching it; creating or restoring such a file triggers another render.
- The explicit include processor runs while the vendored Asciidoctor remains in
  `safe: 'secure'`; built-in file access and URL includes stay disabled. The
  rendered result passes through the same sanitizer as direct document HTML.

## The PlantUML renderer and source route

The renderer is a hidden same-origin iframe served from the plugin's fixed asset
route. It serves both diagrams embedded in AsciiDoc and PlantUML files opened
directly; the preview owner reads a directly opened file's bytes through its
normal document reader. `plantuml::` targets and local `!include` / `!includesub`
/ local-folder `!theme` files from either path are read through:

```text
POST /asciidoc-preview/plantuml/source
```

- `connection.requestRejection` applies the same Host/Origin fence and
  browser-cookie authentication before the body is read.
- Only `POST` with `application/json` and a small bounded body is accepted. The
  payload names a live session, a base file, and one target.
- The base file must be an AsciiDoc document or a PlantUML source inside that
  session's current working directory. The target must be a `.puml`, `.iuml`,
  `.plantuml`, or `.pu` file inside the same workspace. Paths resolve through
  `fs.resolve`, so symlink and `..` escapes fail the same containment check. The
  same UNC/device pre-check as the include route applies to both paths.
- Remote URLs, non-UTF-8 content, and NUL-bearing content are refused. One source
  file is capped at 2 MiB. The route never writes and works in read-only sessions.
  Errors that occur after containment name the resolved target so the browser can
  keep watching it.
- The renderer calls this route only through the plugin's local file-loader hook.
  Remote URL includes and PlantUML standard-library loads never use this route.
- The browser returns the files that the renderer read or tried to read as watched
  dependencies, so a changed, removed, or newly created `.puml` source refreshes
  the preview, including when a render is served from the cross-conversion
  diagram cache.

```text
GET /asciidoc-preview/plantuml/<file>
```

- This route serves only the fixed renderer document, renderer script, and
  vendored engine/theme/sprite assets; it never serves workspace files. It accepts
  only `GET` and `HEAD`, ignores query strings, and returns 404 for every other
  path.
- The renderer document carries a CSP that sets `default-src 'none'`,
  `connect-src 'self'`, and same-origin scripts, workers, images, fonts, and
  styles. The engine needs `'unsafe-eval'`/`'wasm-unsafe-eval'` and blob/data
  workers; those permissions stay inside this iframe and do not allow a remote
  origin. Remote URL includes and themes therefore never reach the network, and
  the PlantUML standard library is not vendored.
- The renderer and the page exchange same-origin `postMessage` requests only after
  checking both origin and source window. JavaScript local file-loader requests
  carry the authorizing session id and still pass the source route's full checks.
- The fixed asset route does not require session admission because it serves only
  package files and no workspace data.

## The save route

The Host half adds this route:

```text
POST /asciidoc-preview/save
```

It is intentionally narrow:

- `connection.requestRejection` applies the Web carrier's Host/Origin fence and
  browser-cookie authentication before the body is read.
- Only `POST` with `application/json`, under a bounded body size, is accepted.
- The payload names a live session, a path, the source text, and the source
  version. `force: true` is an explicit user-chosen overwrite and still passes
  the checks below.
- The path must resolve inside that session's current working directory, be a
  regular file, and end in `.adoc`, `.asciidoc`, `.ad`, `.puml`, `.iuml`,
  `.plantuml`, or `.pu`. The same route saves directly opened PlantUML sources.
  The UNC/device pre-check runs before resolution here too.
- The write is atomic (`fs.writeText`) and guarded by the source version; a
  concurrent edit returns `409 stale` instead of being lost.
- The session's sandbox policy is applied to the write. A `read-only` session is
  refused with a coded error; the editor shows the reason.

The route does not execute the document, resolve network URLs, or copy
credentials anywhere. The plugin has no telemetry.

## Reporting

Please open a private GitHub security advisory or a regular issue on
<https://github.com/vvvollove/dsh-asciidoc-preview>. Do not include secrets in a
public issue.
