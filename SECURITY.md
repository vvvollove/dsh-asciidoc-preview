# Security

## What the plugin does

The browser half renders AsciiDoc into a shadow root with a vendored
`@asciidoctor/core` browser build. Rendering is local: it makes no network
request and does not read credentials, environment variables, or files other
than the previewed file and files reached through the host-confined include
route described below.

Raw HTML passthrough blocks are sanitized before they enter the shadow tree:
scripts, frames, styles, form controls, event handlers, `javascript:` URLs, and
inline positioning are removed.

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
  regular files, and end in `.adoc`, `.asciidoc`, or `.ad`. Paths are resolved
  through `fs.resolve`, so symlink and `..` escapes fail the same containment
  check.
- Remote URLs and non-UTF-8 or NUL-bearing content are refused. One included file
  is capped at 2 MiB.
- The route never writes. A `read-only` session can still preview includes.
- The browser follows nested includes through the same route. It limits nesting
  depth to 16, total included text to 8 MiB, and turns cycles, missing files,
  outside-workspace targets, and unsupported targets into inline placeholders.
- The explicit include processor runs while the vendored Asciidoctor remains in
  `safe: 'secure'`; built-in file access and URL includes stay disabled. The
  rendered result passes through the same sanitizer as direct document HTML.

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
  regular file, and end in `.adoc`, `.asciidoc`, or `.ad`.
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
