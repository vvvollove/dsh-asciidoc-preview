/**
 * Browser half of the AsciiDoc preview plugin.
 *
 * Registers a document renderer for .adoc/.asciidoc/.ad files in the right
 * Sidebar's document preview. The bytes are read and observed by the preview
 * owner (ui-sidebar-documentpreview), so this module only turns the accumulated
 * source into HTML with the vendored @asciidoctor/core browser build and paints
 * it inside a shadow root. Styles live in that shadow root and use DSH theme
 * tokens, so the result follows the light and dark themes and nothing leaks into
 * the Host page.
 */
window.__ModuleLoader__.load({
  id: 'dsh-asciidoc-preview',
  factory(require) {
    'use strict';

    const React = require('react');
    const h = React.createElement;

    /** This implementation's identity: the document-slot key and registry id. */
    const ID = 'dsh-asciidoc-preview';
    /** Locale namespace for the small amount of surrounding copy. */
    const NS = 'asciidocPreview';
    /** File suffixes this renderer claims. */
    const EXTENSIONS = ['adoc', 'asciidoc', 'ad'];

    // The browser build of @asciidoctor/core is an ES module with a single
    // trailing export statement; scripts/build-client.mjs turns it into this
    // self-contained IIFE namespace.
    const AsciidoctorCore = /*__ASCIIDOCTOR_CORE__*/;

    const EN = {
      viewer: 'AsciiDoc',
      rendering: 'Rendering AsciiDoc…',
      empty: 'This file has no AsciiDoc content yet.',
      failed: 'Could not render this AsciiDoc file. Choose “Plain text” in the viewer menu to read the source.',
      edit: 'Edit AsciiDoc',
      backToPreview: 'Back to preview',
      editorTitle: 'AsciiDoc editor',
      discard: 'Discard unsaved changes?',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      unsaved: 'Unsaved changes',
      reading: 'Reading file…',
      fileChanged: 'The file changed on disk.',
      fileGone: 'The file was removed from disk.',
      reload: 'Reload',
      overwrite: 'Overwrite',
      retry: 'Retry',
      dismiss: 'Dismiss',
      lines: '{count} lines',
      cursor: 'L{line}:{col}',
      loadFailedTitle: 'Could not read this file.',
      saveFailed: 'Could not save the file.',
      tooLarge: 'This file is too large to edit here.',
      permissionDenied: 'Permission denied for this file.',
      overwriteConfirm: 'Overwrite the version on disk with your changes?',
      splitRatio: 'Resize editor and preview',
      readOnly: 'The session is read-only. Switch the permission mode to save.',
      conflict: 'The file changed on disk before saving.',
      modeSplit: 'Split',
      modeEdit: 'Edit',
      modePreview: 'Preview',
      reloadDiscard: 'Reload from disk and discard your changes?',
      clickToSource: 'Click text to jump to its source line',
      includeMissing: 'Include not found: `{target}`',
      includeOutside: 'Include is outside the session workspace: `{target}`',
      includeUnsupported: 'Only .adoc, .asciidoc, and .ad files can be included: `{target}`',
      includeRemote: 'Remote includes are not supported: `{target}`',
      includeCycle: 'Include cycle: `{target}`',
      includeDepth: 'Include depth limit exceeded: `{target}`',
      includeTooLarge: 'Include is too large: `{target}`',
      includeEmpty: 'Include matched no lines: `{target}`',
      includeFailed: 'Could not include `{target}`: {message}',
    };
    const RU = {
      viewer: 'AsciiDoc',
      rendering: 'Отрисовка AsciiDoc…',
      empty: 'В файле пока нет содержимого AsciiDoc.',
      failed: 'Не удалось отрисовать файл AsciiDoc. Выберите «Обычный текст» в меню просмотра, чтобы прочитать исходник.',
      edit: 'Редактировать AsciiDoc',
      backToPreview: 'Вернуться к просмотру',
      editorTitle: 'Редактор AsciiDoc',
      discard: 'Отменить несохранённые изменения?',
      save: 'Сохранить',
      saving: 'Сохранение…',
      saved: 'Сохранено',
      unsaved: 'Есть изменения',
      reading: 'Чтение файла…',
      fileChanged: 'Файл изменился на диске.',
      fileGone: 'Файл удалён с диска.',
      reload: 'Перечитать',
      overwrite: 'Перезаписать',
      retry: 'Повторить',
      dismiss: 'Скрыть',
      lines: 'Строк: {count}',
      cursor: 'Стр {line}, стлб {col}',
      loadFailedTitle: 'Не удалось прочитать файл.',
      saveFailed: 'Не удалось сохранить файл.',
      tooLarge: 'Этот файл слишком большой для редактирования здесь.',
      permissionDenied: 'Нет прав на запись в этот файл.',
      overwriteConfirm: 'Перезаписать версию на диске своими изменениями?',
      splitRatio: 'Изменить размер редактора и просмотра',
      readOnly: 'Сессия в режиме только чтения. Переключите режим разрешений, чтобы сохранять.',
      conflict: 'Файл изменился на диске до сохранения.',
      modeSplit: 'Сплит',
      modeEdit: 'Редактор',
      modePreview: 'Просмотр',
      reloadDiscard: 'Перечитать с диска и отменить изменения?',
      clickToSource: 'Клик по тексту — переход к строке исходника',
      includeMissing: 'Не удалось включить файл: `{target}` не найден.',
      includeOutside: 'Файл include вне рабочей области сессии: `{target}`.',
      includeUnsupported: 'Включать можно только `.adoc`, `.asciidoc` и `.ad`: `{target}`.',
      includeRemote: 'Удалённые include не поддерживаются: `{target}`.',
      includeCycle: 'Циклический include: `{target}`.',
      includeDepth: 'Превышена глубина вложенности include: `{target}`.',
      includeTooLarge: 'Файл include слишком большой: `{target}`.',
      includeEmpty: 'Include не выбрал ни одной строки: `{target}`.',
      includeFailed: 'Не удалось включить `{target}`: {message}',
    };
    const ZH = {
      viewer: 'AsciiDoc',
      rendering: '正在渲染 AsciiDoc…',
      empty: '此文件还没有 AsciiDoc 内容。',
      failed: '无法渲染此 AsciiDoc 文件。请在查看器菜单中选择“纯文本”以阅读源文件。',
      edit: '编辑 AsciiDoc',
      backToPreview: '返回预览',
      editorTitle: 'AsciiDoc 编辑器',
      discard: '放弃未保存的更改？',
      save: '保存',
      saving: '正在保存…',
      saved: '已保存',
      unsaved: '有未保存的更改',
      reading: '正在读取文件…',
      fileChanged: '文件已在磁盘上更改。',
      fileGone: '文件已从磁盘删除。',
      reload: '重新加载',
      overwrite: '覆盖',
      retry: '重试',
      dismiss: '关闭',
      lines: '{count} 行',
      cursor: '第 {line} 行，第 {col} 列',
      loadFailedTitle: '无法读取此文件。',
      saveFailed: '无法保存此文件。',
      tooLarge: '此文件太大，无法在此编辑。',
      permissionDenied: '没有写入此文件的权限。',
      overwriteConfirm: '用你的更改覆盖磁盘上的版本？',
      splitRatio: '调整编辑器和预览大小',
      readOnly: '会话处于只读模式。请切换权限模式后再保存。',
      conflict: '保存前文件已在磁盘上更改。',
      modeSplit: '分栏',
      modeEdit: '编辑',
      modePreview: '预览',
      reloadDiscard: '从磁盘重新加载并放弃更改？',
      clickToSource: '点击文本跳转到源文件行',
      includeMissing: '找不到要包含的文件：`{target}`',
      includeOutside: '包含文件在会话工作区之外：`{target}`',
      includeUnsupported: '只能包含 .adoc、.asciidoc 和 .ad 文件：`{target}`',
      includeRemote: '不支持远程包含：`{target}`',
      includeCycle: '包含循环：`{target}`',
      includeDepth: '包含深度超出限制：`{target}`',
      includeTooLarge: '包含文件过大：`{target}`',
      includeEmpty: '包含未匹配任何行：`{target}`',
      includeFailed: '无法包含 `{target}`：{message}',
    };

    // A fragment, not a standalone page: the preview pane already supplies the
    // frame. Secure mode refuses built-in includes and any file access from the
    // source; the explicit include processor reads files only through the Host
    // route and its workspace containment checks.
    const CONVERT_OPTIONS = {
      safe: 'secure',
      standalone: false,
      header_footer: false,
      attributes: {
        showtitle: true,
        icons: 'text',
        nofooter: true,
      },
    };
    /** Route the browser include processor posts to. Keep in sync with the Host. */
    const INCLUDE_PATH = '/asciidoc-preview/include';
    /** Deepest include nesting the browser will follow. */
    const MAX_INCLUDE_DEPTH = 16;
    /** Total included text ceiling across one conversion, in UTF-16 code units. */
    const MAX_INCLUDE_TOTAL_CHARS = 8 * 1024 * 1024;
    /** Asciidoctor tag marker directive. */
    const INCLUDE_TAG_DIRECTIVE = /\b(?:tag|(e)nd)::(\S+?)\[\](?=$|[ \r])/m;

    /** First-tag shapes a source line can be attached to without changing output. */
    const SOURCE_TAGS = /^<(div|p|ul|ol|dl|dt|dd|table|thead|tbody|tr|td|th|pre|blockquote|figure|hr|h[1-6])\b/;

    /**
     * Escape one value for a double-quoted HTML attribute.
     * @param {string} value - raw attribute value.
     * @returns {string} the escaped value.
     */
    function escapeHtmlAttribute(value) {
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    /**
     * Add `data-source-line` and, when known, `data-source-file` to a block's
     * first opening tag.
     * @param {string} html - the converter output.
     * @param {object} node - the Asciidoctor node.
     * @returns {string} the annotated HTML.
     */
    function annotateSourceLine(html, node) {
      if (typeof html !== 'string' || !SOURCE_TAGS.test(html)) return html;
      if (typeof node.getSourceLocation !== 'function') return html;
      const location = node.getSourceLocation();
      const line = location !== null && location !== undefined
        && typeof location.getLineNumber === 'function'
        ? location.getLineNumber()
        : undefined;
      if (typeof line !== 'number' || !Number.isFinite(line)) return html;
      const end = html.indexOf('>');
      if (end < 0) return html;
      if (html.slice(0, end + 1).includes('data-source-line=')) return html;
      const file = location !== null && location !== undefined && typeof location.getFile === 'function'
        ? location.getFile()
        : undefined;
      let attributes = '';
      if (typeof file === 'string' && file.length > 0) {
        attributes += ' data-source-file="' + escapeHtmlAttribute(file) + '"';
      }
      return html.slice(0, end) + attributes + ' data-source-line="' + line + '"' + html.slice(end);
    }

    /**
     * HTML5 converter that annotates block wrappers with their source line. The
     * document must be converted with `sourcemap: true` for locations to exist.
     */
    class SourceLineConverter extends AsciidoctorCore.Html5Converter {
      convert(node, transform = null, opts = null) {
        const result = super.convert(node, transform, opts);
        if (result === null || result === undefined) return result;
        if (typeof result === 'string') return annotateSourceLine(result, node);
        if (typeof result.then === 'function') {
          return result.then((html) => annotateSourceLine(html, node));
        }
        return result;
      }
    }

    const WRAPPER_STYLE = {
      boxSizing: 'border-box',
      whiteSpace: 'normal',
      wordWrap: 'break-word',
      fontFamily: 'var(--dsw-font-family, system-ui, -apple-system, "Segoe UI", sans-serif)',
      fontSize: 'var(--dsh-content-font-size, 14px)',
      lineHeight: 1.7,
      color: 'var(--dsw-alias-label-primary)',
      padding: '16px 20px 48px',
    };

    const MESSAGE_STYLE = {
      margin: '0 0 12px',
      color: 'var(--dsw-alias-label-secondary)',
      fontFamily: 'inherit',
      fontSize: 'var(--dsh-content-font-size-secondary, 13px)',
      lineHeight: 1.5,
      whiteSpace: 'normal',
    };

    // Every color is a DSH theme token, so the document follows the app theme
    // (light and dark) without a second stylesheet. Only the two glyph colors in
    // the admonition icons use the same state tokens.
    const DOCUMENT_CSS = `
:host {
  display: block;
  color: inherit;
  font-family: inherit;
  white-space: normal;
}

*, *::before, *::after { box-sizing: border-box; }

.adoc {
  max-width: 900px;
  margin: 0 auto;
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-markdown-base, 14px/1.7 var(--dsw-font-family, system-ui, sans-serif));
  white-space: normal;
  overflow-wrap: break-word;
}

.adoc > :first-child { margin-top: 0; }
.adoc > :last-child { margin-bottom: 0; }
.adoc p, .adoc ul, .adoc ol, .adoc dl, .adoc table, .adoc pre, .adoc blockquote { margin: 0 0 1.15em; }

.adoc h1, .adoc h2, .adoc h3, .adoc h4, .adoc h5, .adoc h6 {
  color: var(--dsw-alias-label-primary);
}
.adoc h1 { margin: 28px 0 14px; padding-bottom: 0.3em; border-bottom: 1px solid var(--dsw-alias-border-l2); font: var(--dsw-font-markdown-h1, 700 21px/30px var(--dsw-font-family, system-ui, sans-serif)); }
.adoc h2 { margin: 26px 0 12px; font: var(--dsw-font-markdown-h2, 700 19px/28px var(--dsw-font-family, system-ui, sans-serif)); }
.adoc h3 { margin: 22px 0 10px; font: var(--dsw-font-markdown-h3, 700 18px/26px var(--dsw-font-family, system-ui, sans-serif)); }
.adoc h4 { margin: 18px 0 8px; font: var(--dsw-font-markdown-h4, 600 14px/24px var(--dsw-font-family, system-ui, sans-serif)); }
.adoc h5, .adoc h6 { margin: 16px 0 8px; color: var(--dsw-alias-label-secondary); font: var(--dsw-font-markdown-small-strong, 600 12px/20px var(--dsw-font-family, system-ui, sans-serif)); letter-spacing: 0.04em; text-transform: uppercase; }

.adoc a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
.adoc a:hover { text-decoration: underline; }
.adoc strong { font-weight: 600; }
.adoc code, .adoc kbd, .adoc pre {
  font-family: var(--ds-font-family-code, Consolas, "PingFang SC", "Microsoft YaHei", monospace);
}
.adoc :not(pre) > code {
  padding: 0.1em 0.36em;
  background: var(--dsw-alias-markdown-inline-code, var(--dsw-alias-bg-layer-2));
  border-radius: var(--dsw-radius-xs, 4px);
  font: var(--dsw-font-markdown-code, 12px/19px var(--ds-font-family-code, Consolas, monospace));
  white-space: normal;
}
.adoc pre {
  padding: 12px 14px;
  overflow: auto;
  background: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-layer-2));
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  font: var(--dsw-font-markdown-code-block, 11px/19px var(--ds-font-family-code, Consolas, monospace));
  white-space: pre;
}
.adoc pre code { padding: 0; background: none; border: 0; font: inherit; }
.adoc kbd {
  padding: 1px 5px;
  background: var(--dsw-alias-markdown-inline-code, var(--dsw-alias-bg-layer-2));
  border: 1px solid var(--dsw-alias-border-l2);
  border-bottom-width: 2px;
  border-radius: var(--dsw-radius-xs, 4px);
  font: var(--dsw-font-markdown-code, 12px/19px var(--ds-font-family-code, Consolas, monospace));
}

.adoc .listingblock .title,
.adoc .imageblock .title,
.adoc .tableblock caption {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-markdown-small, 12px/20px var(--dsw-font-family, system-ui, sans-serif));
  font-style: normal;
  text-align: left;
}

.adoc .quoteblock {
  margin: 0 0 1.15em;
  padding: 0.1em 0 0.1em 14px;
  color: var(--dsw-alias-label-secondary);
  border-left: 3px solid var(--dsw-alias-border-l2);
}
.adoc .quoteblock blockquote { margin: 0; padding: 0; border: 0; color: inherit; }
.adoc .quoteblock .attribution { color: var(--dsw-alias-label-secondary); font: var(--dsw-font-markdown-small, 12px/20px var(--dsw-font-family, system-ui, sans-serif)); text-align: right; }

.adoc ul, .adoc ol { padding-left: 1.6em; }
.adoc li > p { margin-bottom: 0.25em; }
.adoc .ulist > ul, .adoc .olist > ol { margin-bottom: 0.4em; }
.adoc .dlist dt { margin-top: 0.6em; font-weight: 600; }
.adoc .dlist dd { margin-left: 1.6em; margin-bottom: 0.4em; }

.adoc table.tableblock {
  width: 100%;
  border: 1px solid var(--dsw-alias-border-l2);
  border-collapse: collapse;
  font: var(--dsw-font-markdown-table, 13px/22px var(--dsw-font-family, system-ui, sans-serif));
}
.adoc table.tableblock td, .adoc table.tableblock th {
  padding: 6px 10px;
  vertical-align: top;
  border: 1px solid var(--dsw-alias-border-l2);
}
.adoc table.tableblock th, .adoc table.tableblock thead td {
  background: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-layer-2));
  font: var(--dsw-font-markdown-table-head, 500 13px/22px var(--dsw-font-family, system-ui, sans-serif));
  text-align: left;
}
.adoc table.tableblock p { margin: 0; }

.adoc .admonitionblock {
  margin: 0 0 1.15em;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  border-left-width: 4px;
  border-radius: var(--dsw-radius-md, 12px);
}
.adoc .admonitionblock > table { width: 100%; margin: 0; border-collapse: collapse; }
.adoc .admonitionblock td.icon { width: 1%; padding: 11px 0 11px 12px; vertical-align: top; }
.adoc .admonitionblock td.content { padding: 11px 12px; }
.adoc .admonitionblock td.content > :first-child { margin-top: 0; }
.adoc .admonitionblock td.content > :last-child { margin-bottom: 0; }
.adoc .admonitionblock.note { border-left-color: var(--dsw-alias-brand-primary); }
.adoc .admonitionblock.tip { border-left-color: var(--dsw-alias-state-success-primary); }
.adoc .admonitionblock.important, .adoc .admonitionblock.warning, .adoc .admonitionblock.caution { border-left-color: var(--dsw-alias-state-warn-primary); }

.dsh-adoc-admonition-icon { display: inline-block; font-size: 15px; line-height: 1.4; }
.dsh-adoc-admonition-icon::before { font-family: "Segoe UI Symbol", "Apple Symbols", system-ui, sans-serif; }
.dsh-adoc-admonition-icon-note::before { content: "\\2139"; color: var(--dsw-alias-brand-primary); }
.dsh-adoc-admonition-icon-tip::before { content: "\\2714"; color: var(--dsw-alias-state-success-primary); }
.dsh-adoc-admonition-icon-important::before { content: "\\2757"; color: var(--dsw-alias-state-warn-primary); }
.dsh-adoc-admonition-icon-warning::before, .dsh-adoc-admonition-icon-caution::before { content: "\\26A0"; color: var(--dsw-alias-state-warn-primary); }

.dsh-adoc-inline-icon {
  display: inline-block;
  margin: 0 2px;
  color: var(--dsw-alias-label-secondary);
  font-family: "Segoe UI Symbol", "Apple Symbols", system-ui, sans-serif;
  font-style: normal;
}

.dsh-adoc-image-placeholder {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 6px 10px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm, 8px);
  font: var(--dsw-font-markdown-small, 12px/20px var(--dsw-font-family, system-ui, sans-serif));
  overflow-wrap: anywhere;
}

.adoc #toc {
  margin: 0 0 1.6em;
  padding: 12px 16px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  font: var(--dsw-font-markdown-small, 12px/20px var(--dsw-font-family, system-ui, sans-serif));
}
.adoc #toc #toctitle { margin-bottom: 6px; font-weight: 600; }
.adoc #toc ul { margin: 0; padding-left: 0; list-style: none; }
.adoc #toc ul ul { padding-left: 1.1em; }
.adoc #toc li { margin: 2px 0; }
.adoc #toc a { color: var(--dsw-alias-label-secondary); }
.adoc #toc a:hover { color: var(--dsw-alias-brand-primary); }

.adoc .imageblock { margin-bottom: 1.15em; }
.adoc .imageblock .content { text-align: center; }
.adoc .imageblock img, .adoc .imageblock object, .adoc .imageblock svg { max-width: 100%; height: auto; }

.adoc hr { margin: 2em 0; border: 0; border-top: 1px solid var(--dsw-alias-border-l2); }

.adoc .sidebarblock {
  padding: 14px 16px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
}
.adoc .exampleblock > .content {
  padding: 14px 16px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
}
.adoc .exampleblock > .content > :last-child { margin-bottom: 0; }

.adoc .conum[data-value] {
  display: inline-block;
  width: 1.4em;
  height: 1.4em;
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  font-size: 0.78em;
  line-height: 1.4em;
  text-align: center;
}
.adoc .colist table { width: auto; border-collapse: collapse; }
.adoc .colist td { padding: 2px 8px 2px 0; vertical-align: top; }
.adoc .colist td:first-child { width: 1%; white-space: nowrap; }

.adoc .footnote, .adoc #footnotes { color: var(--dsw-alias-label-secondary); font: var(--dsw-font-markdown-small, 12px/20px var(--dsw-font-family, system-ui, sans-serif)); }
.adoc #footnotes { margin-top: 2em; padding-top: 1em; border-top: 1px solid var(--dsw-alias-border-l2); }
.adoc #footnotes .footnote > a { margin-right: 0.4em; }

.adoc .include-missing {
  padding: 8px 12px;
  color: var(--dsw-alias-label-secondary);
  border: 1px dashed currentColor;
  border-radius: var(--dsw-radius-sm, 4px);
  background: var(--dsw-alias-bg-layer-1, transparent);
}
`;

    /** Glyphs for Asciidoctor text-icon names, used by inline icon macros. */
    const ICON_GLYPHS = {
      check: '\u2713',
      times: '\u2715',
      star: '\u2605',
      heart: '\u2665',
      note: '\u2139',
      tip: '\u2714',
      important: '\u2757',
      warning: '\u26A0',
      caution: '\u26A0',
    };

    /**
     * Whether an image source needs a workspace reader this renderer does not
     * have. Absolute, data, and protocol-relative sources are left to the browser.
     * @param {string} source - the image's `src`.
     * @returns {boolean} true for a workspace-relative path.
     */
    function isUnresolvedSource(source) {
      return source.length > 0 && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(source);
    }

    /**
     * Turn text-icon images and callouts into CSS glyphs, replace unresolvable
     * workspace images with a labelled placeholder, mark external links, and
     * make the remaining images lazy. Runs after each shadow commit.
     * @param {HTMLElement} article - the shadow article holding the rendered HTML.
     */
    function decorate(article) {
      const images = article.querySelectorAll('img');
      for (let index = 0; index < images.length; index += 1) {
        const image = images[index];
        const source = image.getAttribute('src') || '';
        const alt = image.getAttribute('alt') || '';
        const callout = /\/images\/icons\/callouts\/(\d+)\.text(?:[?#].*)?$/.exec(source);
        if (callout !== null) {
          const badge = document.createElement('span');
          badge.className = 'conum';
          badge.setAttribute('data-value', callout[1]);
          badge.textContent = callout[1];
          image.replaceWith(badge);
          continue;
        }
        const icon = /\/images\/icons\/([A-Za-z0-9_-]+)\.text(?:[?#].*)?$/.exec(source);
        if (icon !== null) {
          const kind = icon[1].toLowerCase();
          const glyph = document.createElement('span');
          glyph.setAttribute('role', 'img');
          glyph.setAttribute('aria-label', alt || kind);
          if (image.closest('td.icon') !== null) {
            glyph.className = 'dsh-adoc-admonition-icon dsh-adoc-admonition-icon-' + kind;
          } else {
            glyph.className = 'dsh-adoc-inline-icon';
            glyph.textContent = ICON_GLYPHS[kind] || alt || kind;
          }
          image.replaceWith(glyph);
          continue;
        }
        if (isUnresolvedSource(source)) {
          const placeholder = document.createElement('span');
          placeholder.className = 'dsh-adoc-image-placeholder';
          placeholder.textContent = alt || source;
          placeholder.title = source;
          image.replaceWith(placeholder);
          continue;
        }
        image.setAttribute('loading', 'lazy');
        image.setAttribute('decoding', 'async');
      }
      const links = article.querySelectorAll('a[href]');
      for (let index = 0; index < links.length; index += 1) {
        const link = links[index];
        const href = link.getAttribute('href') || '';
        if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
          link.setAttribute('target', '_blank');
          link.setAttribute('rel', 'noreferrer noopener');
        }
      }
    }

    /** Elements that never enter the shadow document, whatever the source says. */
    const BLOCKED_TAGS = 'script, iframe, frame, frameset, object, embed, link, meta, base, form, input, button, textarea, select, style, template';

    /**
     * Parse the converted fragment in an inert document and remove active
     * content before it reaches the shadow tree. Asciidoctor passes raw HTML
     * blocks through even in secure mode, so event handlers and script-bearing
     * elements are dropped instead of trusted.
     * @param {string} html - the Asciidoctor HTML fragment.
     * @returns {HTMLBodyElement | null} the cleaned inert body, or null when parsing failed.
     */
    function sanitize(html) {
      const parsed = new DOMParser().parseFromString(
        '<!doctype html><html><body>' + html + '</body></html>',
        'text/html',
      );
      const body = parsed.body;
      if (body === null) return null;
      const blocked = body.querySelectorAll(BLOCKED_TAGS);
      for (let index = 0; index < blocked.length; index += 1) blocked[index].remove();
      const elements = body.querySelectorAll('*');
      for (let index = 0; index < elements.length; index += 1) {
        const element = elements[index];
        const attributes = Array.from(element.attributes);
        for (let position = 0; position < attributes.length; position += 1) {
          const attribute = attributes[position];
          const name = attribute.name.toLowerCase();
          const value = attribute.value || '';
          if (name.slice(0, 2) === 'on' || name === 'srcdoc' || name === 'formaction') {
            element.removeAttribute(attribute.name);
            continue;
          }
          if (name === 'style' && /(?:^|;)\s*(?:position|z-index|behavior)\s*:/i.test(value)) {
            element.removeAttribute(attribute.name);
            continue;
          }
          if ((name === 'href' || name === 'xlink:href') && /^\s*(javascript|vbscript|data):/i.test(value)) {
            element.removeAttribute(attribute.name);
            continue;
          }
          if (name === 'src' && /^\s*(javascript|vbscript|data:text\/html)/i.test(value)) {
            element.removeAttribute(attribute.name);
          }
        }
      }
      return body;
    }

    /** Host route the editor saves through; keep in sync with index.js. */
    const SAVE_PATH = '/asciidoc-preview/save';
    /** Matches the Host route's content cap so the editor refuses unsavable files up front. */
    const MAX_EDIT_BYTES = 8 * 1024 * 1024;

    /** Client context captured by apply; components reach the workspace Remote through it. */
    let runtimeCtx = null;

    /**
     * Split include content into lines without a trailing empty line.
     * @param {string} content - include text.
     * @returns {string[]} lines.
     */
    function splitIncludeLines(content) {
      const lines = content.split('\n');
      if (lines[lines.length - 1] === '') lines.pop();
      return lines;
    }

    /**
     * Ruby-style String#split without trailing empty fields.
     * @param {string} value - text to split.
     * @param {string} separator - separator.
     * @returns {string[]} fields.
     */
    function rubySplit(value, separator) {
      const fields = value.split(separator);
      while (fields.length > 0 && fields[fields.length - 1] === '') fields.pop();
      return fields;
    }

    /**
     * Ruby-style String#to_i.
     * @param {string} value - text.
     * @returns {number} integer.
     */
    function includeToInt(value) {
      const parsed = parseInt(value, 10);
      return Number.isNaN(parsed) ? 0 : parsed;
    }

    /**
     * Split an include attribute value on comma when present, else semicolon.
     * @param {string} value - attribute value.
     * @returns {string[]} values.
     */
    function splitIncludeDelimited(value) {
      const text = String(value);
      return text.includes(',') ? rubySplit(text, ',') : rubySplit(text, ';');
    }

    /**
     * Parse the `lines`, `tag`, and `tags` include attributes the same way the
     * built-in preprocessor does.
     * @param {object} attributes - parsed include attributes.
     * @returns {{ incLinenos: Array<number> | null, incTags: Record<string, boolean> | null }} filters.
     */
    function parseIncludeFilters(attributes) {
      let incLinenos = null;
      let incTags = null;
      if ('lines' in attributes) {
        incLinenos = [];
        for (const entry of splitIncludeDelimited(attributes.lines)) {
          if (entry.includes('..')) {
            const separator = entry.indexOf('..');
            const from = includeToInt(entry.slice(0, separator));
            const toText = entry.slice(separator + 2);
            const to = includeToInt(toText);
            if (toText === '' || to < 0) incLinenos.push(from, Infinity);
            else for (let line = from; line <= to; line += 1) incLinenos.push(line);
          } else {
            incLinenos.push(includeToInt(entry));
          }
        }
        incLinenos = incLinenos.length > 0
          ? [...new Set(incLinenos)].sort((a, b) => a - b)
          : null;
      } else if ('tag' in attributes) {
        const tag = attributes.tag;
        if (tag && tag !== '!') {
          incTags = tag.startsWith('!') ? { [tag.slice(1)]: false } : { [tag]: true };
        }
      } else if ('tags' in attributes) {
        incTags = Object.create(null);
        for (const entry of splitIncludeDelimited(attributes.tags)) {
          if (entry && entry !== '!') {
            incTags[entry.startsWith('!') ? entry.slice(1) : entry] = !entry.startsWith('!');
          }
        }
        if (Object.keys(incTags).length === 0) incTags = null;
      }
      return { incLinenos, incTags };
    }

    /**
     * Port of the built-in `lines=...` include filter.
     * @param {string[]} fileLines - included file lines.
     * @param {Array<number>} incLinenos - sorted line selectors.
     * @returns {{ incLines: string[], incOffset: number | null }} selection.
     */
    function filterLinesByLinenos(fileLines, incLinenos) {
      const remaining = [...incLinenos];
      const incLines = [];
      let incOffset = null;
      let selectRemaining = false;
      for (let index = 0; index < fileLines.length; index += 1) {
        const incLineno = index + 1;
        const line = fileLines[index] + (index < fileLines.length - 1 ? '\n' : '');
        if (selectRemaining || (remaining[0] === Infinity && (selectRemaining = true))) {
          incOffset ??= incLineno;
          incLines.push(line);
        } else if (remaining[0] === incLineno) {
          incOffset ??= incLineno;
          incLines.push(line);
          remaining.shift();
          if (remaining.length === 0) break;
        }
      }
      return { incLines, incOffset };
    }

    /**
     * Port of the built-in `tag`/`tags` include filter.
     * @param {string[]} fileLines - included file lines.
     * @param {Record<string, boolean>} incTagsIn - tag selectors.
     * @param {object} attributes - parsed include attributes, updated with `partial-option`.
     * @returns {{ incLines: string[], incOffset: number | null }} selection.
     */
    function filterLinesByTags(fileLines, incTagsIn, attributes) {
      const tags = { ...incTagsIn };
      let select;
      let baseSelect;
      let wildcard;
      if ('**' in tags) {
        select = baseSelect = tags['**'];
        delete tags['**'];
        if ('*' in tags) {
          wildcard = tags['*'];
          delete tags['*'];
        } else if (!select && Object.values(tags)[0] === false) {
          wildcard = true;
        }
      } else if ('*' in tags) {
        if (Object.keys(tags)[0] === '*') {
          select = baseSelect = !(wildcard = tags['*']);
        } else {
          select = baseSelect = false;
          wildcard = tags['*'];
        }
        delete tags['*'];
      } else {
        select = baseSelect = !Object.values(tags).includes(true);
      }
      const incLines = [];
      let incOffset = null;
      const tagStack = [];
      const tagsSelected = new Set();
      let activeTag = null;
      for (let index = 0; index < fileLines.length; index += 1) {
        const incLineno = index + 1;
        const line = fileLines[index] + (index < fileLines.length - 1 ? '\n' : '');
        if (line.includes('::') && line.includes('[]')) {
          const match = INCLUDE_TAG_DIRECTIVE.exec(line);
          if (match) {
            const [, isEnd, thisTag] = match;
            if (isEnd) {
              if (thisTag === activeTag) {
                tagStack.pop();
                [activeTag, select] = tagStack.length === 0
                  ? [null, baseSelect]
                  : tagStack[tagStack.length - 1];
              } else if (Object.hasOwn(tags, thisTag)) {
                const stackIndex = tagStack.findLastIndex(([name]) => name === thisTag);
                if (stackIndex >= 0) tagStack.splice(stackIndex, 1);
              }
            } else if (Object.hasOwn(tags, thisTag)) {
              if ((select = tags[thisTag])) tagsSelected.add(thisTag);
              tagStack.push([(activeTag = thisTag), select, incLineno]);
            } else if (wildcard !== undefined) {
              select = activeTag && !select ? false : wildcard;
              tagStack.push([(activeTag = thisTag), select, incLineno]);
            }
            continue;
          }
        }
        if (select) {
          incOffset ??= incLineno;
          incLines.push(line);
        }
      }
      if (!baseSelect || wildcard === false || Object.keys(tags).length > 0) {
        attributes['partial-option'] = '';
      }
      return { incLines, incOffset };
    }

    /**
     * Create per-conversion include state.
     * @param {string} sessionId - authorizing session.
     * @param {string} mainPath - absolute path of the main document.
     * @param {Function | undefined} t - locale lookup.
     * @param {AbortSignal | undefined} signal - cancellation.
     * @returns {object} include context.
     */
    function createIncludeContext(sessionId, mainPath, t, signal) {
      const fallback = (key, params) => {
        let text = EN[key] || key;
        if (params !== undefined && params !== null) {
          for (const name of Object.keys(params)) {
            text = text.split('{' + name + '}').join(String(params[name]));
          }
        }
        return text;
      };
      return {
        sessionId,
        mainPath,
        t: typeof t === 'function' ? t : fallback,
        signal,
        roots: new Map(),
        files: new Map(),
        realPaths: new Map(),
        nextInclude: 0,
        totalChars: 0,
      };
    }

    /**
     * Register the async include processor for one conversion.
     * @param {object} context - include state.
     * @returns {object} Asciidoctor extension registry.
     */
    function createIncludeRegistry(context) {
      return AsciidoctorCore.Extensions.create('asciidoc-preview-includes', function () {
        this.includeProcessor(function () {
          this.handles(() => true);
          this.process(async (doc, reader, target, attributes) => {
            await processInclude(reader, target, attributes, context);
          });
        });
      });
    }

    /**
     * Read one include through the Host route.
     * @param {object} context - include state.
     * @param {string} from - absolute path of the including file.
     * @param {string} target - include target as written.
     * @returns {Promise<{ path: string, version: string, text: string }>} include content.
     */
    async function fetchInclude(context, from, target) {
      const response = await fetch(INCLUDE_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: context.sessionId, from, target }),
        signal: context.signal,
        credentials: 'same-origin',
      });
      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }
      if (!response.ok) {
        const failure = new Error(
          data !== null && typeof data === 'object' && typeof data.message === 'string'
            ? data.message
            : 'Include failed (' + response.status + ')',
        );
        failure.code = data !== null && typeof data === 'object' && typeof data.code === 'string'
          ? data.code
          : 'http-' + response.status;
        failure.status = response.status;
        throw failure;
      }
      if (data === null || typeof data !== 'object' || data.ok !== true
        || typeof data.path !== 'string' || typeof data.text !== 'string') {
        throw new Error('The include read returned no content.');
      }
      return {
        path: data.path,
        version: typeof data.version === 'string' ? data.version : '',
        text: data.text,
      };
    }

    /**
     * Render an inline placeholder where an include could not be expanded.
     * @param {object} reader - Asciidoctor preprocessor reader.
     * @param {object} context - include state.
     * @param {string} message - placeholder text.
     */
    function pushIncludePlaceholder(reader, context, message) {
      const file = typeof reader.file === 'string' && reader.file.length > 0
        ? reader.file
        : context.mainPath;
      const path = typeof reader.path === 'string' && reader.path.length > 0 ? reader.path : file;
      const line = Number.isFinite(reader.lineno) ? reader.lineno : 1;
      const text = '[.include-missing]\n' + String(message).replace(/\r?\n/g, ' ') + '\n';
      reader.pushInclude(text, file, path, line, {});
    }

    /**
     * Handle one include directive asynchronously.
     * @param {object} reader - Asciidoctor preprocessor reader.
     * @param {string} target - include target.
     * @param {object} attributes - parsed include attributes.
     * @param {object} context - include state.
     */
    async function processInclude(reader, target, attributes, context) {
      const cleanTarget = String(target).replace(/`/g, "'").replace(/\r?\n/g, ' ');
      const t = context.t;
      const placeholder = (key, params) => pushIncludePlaceholder(reader, context, t(key, params));
      const readerFile = typeof reader.file === 'string' && reader.file.length > 0 ? reader.file : null;
      const readerReal = readerFile !== null ? (context.realPaths.get(readerFile) || readerFile) : context.mainPath;
      const from = readerReal;
      const isMain = readerFile === null || readerReal === context.mainPath;
      const currentLine = Number.isFinite(reader.lineno) ? reader.lineno - 1 : null;
      const rootLine = isMain ? currentLine : context.roots.get(readerFile);
      if (cleanTarget.length === 0) {
        placeholder('includeFailed', { target: cleanTarget, message: 'empty target' });
        return;
      }
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^data:/i.test(target)) {
        placeholder('includeRemote', { target: cleanTarget });
        return;
      }
      const depth = Array.isArray(reader.includeStack) ? reader.includeStack.length : 0;
      if (depth >= MAX_INCLUDE_DEPTH) {
        placeholder('includeDepth', { target: cleanTarget });
        return;
      }
      const optional = Object.prototype.hasOwnProperty.call(attributes, 'optional-option');
      let result;
      try {
        result = await fetchInclude(context, from, target);
      } catch (error) {
        if (context.signal !== undefined && context.signal !== null && context.signal.aborted) throw error;
        const code = error !== null && typeof error === 'object' && typeof error.code === 'string'
          ? error.code
          : '';
        if (code === 'not-found' && optional) return;
        if (code === 'not-found') placeholder('includeMissing', { target: cleanTarget });
        else if (code === 'outside-workspace') placeholder('includeOutside', { target: cleanTarget });
        else if (code === 'unsupported-file') placeholder('includeUnsupported', { target: cleanTarget });
        else if (code === 'too-large') placeholder('includeTooLarge', { target: cleanTarget });
        else placeholder('includeFailed', { target: cleanTarget, message: messageOf(error) });
        return;
      }
      const chain = [];
      if (readerFile !== null) chain.push(readerReal);
      chain.push(context.mainPath);
      if (Array.isArray(reader.includeStack)) {
        for (const entry of reader.includeStack) {
          const file = Array.isArray(entry) ? entry[1] : null;
          if (typeof file === 'string' && file.length > 0) {
            chain.push(context.realPaths.get(file) || file);
          }
        }
      }
      if (result.path === context.mainPath || chain.includes(result.path)) {
        placeholder('includeCycle', { target: cleanTarget });
        return;
      }
      const size = result.text.length;
      if (context.totalChars + size > MAX_INCLUDE_TOTAL_CHARS) {
        placeholder('includeTooLarge', { target: cleanTarget });
        return;
      }
      context.totalChars += size;
      context.files.set(result.path, result.version);
      context.nextInclude += 1;
      const extensionIndex = result.path.lastIndexOf('.');
      const extension = extensionIndex >= 0 ? result.path.slice(extensionIndex) : '.adoc';
      // Keep each include occurrence distinct for click-to-source while ending in
      // an AsciiDoc extension, so the reader still processes nested includes.
      const virtualFile = result.path + '#include-' + context.nextInclude + extension;
      context.realPaths.set(virtualFile, result.path);
      if (rootLine !== null && rootLine !== undefined && Number.isFinite(rootLine)) {
        context.roots.set(virtualFile, rootLine);
      }
      const attrs = { ...attributes };
      const filters = parseIncludeFilters(attributes);
      let data = result.text;
      let lineno = 1;
      let filtered = false;
      if (filters.incLinenos !== null) {
        const slice = filterLinesByLinenos(splitIncludeLines(result.text), filters.incLinenos);
        if (slice.incOffset === null || slice.incLines.length === 0) {
          placeholder('includeEmpty', { target: cleanTarget });
          return;
        }
        data = slice.incLines;
        lineno = slice.incOffset;
        attrs['partial-option'] = '';
        filtered = true;
      } else if (filters.incTags !== null) {
        const slice = filterLinesByTags(splitIncludeLines(result.text), filters.incTags, attrs);
        if (slice.incOffset === null || slice.incLines.length === 0) {
          placeholder('includeEmpty', { target: cleanTarget });
          return;
        }
        data = slice.incLines;
        lineno = slice.incOffset;
        filtered = true;
      }
      if (filtered && Array.isArray(data) && data.length > 0) {
        data[data.length - 1] += '\n';
        data.push('\n');
      } else if (!filtered) {
        data = data + '\n';
      }
      reader.pushInclude(data, virtualFile, virtualFile, lineno, attrs);
    }

    /**
     * Convert AsciiDoc source to HTML with the vendored core.
     * @param {string} text - source text.
     * @param {boolean} withSourceMap - annotate blocks with `data-source-line`.
     * @param {{ sessionId: string, mainPath: string, t: Function, signal?: AbortSignal } | null} include - include context.
     * @returns {Promise<{ html: string, includeFiles: Array<{ path: string, version: string }>, includeRoots: Record<string, number> }>} result.
     */
    async function convertSource(text, withSourceMap, include) {
      const options = Object.assign({}, CONVERT_OPTIONS);
      if (withSourceMap) {
        options.sourcemap = true;
        options.converter = SourceLineConverter;
      }
      let context = null;
      if (include !== null && include !== undefined
        && typeof include.sessionId === 'string' && include.sessionId.length > 0
        && typeof include.mainPath === 'string' && include.mainPath.length > 0) {
        context = createIncludeContext(include.sessionId, include.mainPath, include.t, include.signal);
        options.extension_registry = createIncludeRegistry(context);
      }
      const html = await AsciidoctorCore.convert(text, options);
      return {
        html: typeof html === 'string' ? html : String(html === undefined ? '' : html),
        includeFiles: context === null ? [] : Array.from(context.files, ([path, version]) => ({ path, version })),
        includeRoots: context === null ? {} : Object.fromEntries(context.roots),
      };
    }

    /**
     * Debounced conversion hook shared by the read-only view and the editor.
     * @param {string} text - source text.
     * @param {boolean} enabled - whether conversion should run.
     * @param {number} delayMs - debounce delay in milliseconds.
     * @param {boolean} withSourceMap - annotate block source lines for click-to-source.
     * @param {string | undefined} includeSession - session authorizing include reads.
     * @param {string | undefined} includeMain - absolute path of the main document.
     * @param {Function | undefined} includeT - locale lookup for include diagnostics.
     * @param {number} includeRevision - changes when an included file version changes.
     * @returns {{ html: string, error: Error | null, source: string | null, includeFiles: Array<{ path: string, version: string }>, includeRoots: Record<string, number>, pending: boolean }} state.
     */
    function useConvertedHtml(text, enabled, delayMs, withSourceMap, includeSession, includeMain, includeT, includeRevision) {
      const [state, setState] = React.useState({
        html: '',
        error: null,
        source: null,
        includeFiles: [],
        includeRoots: {},
      });
      React.useEffect(() => {
        if (!enabled) return undefined;
        let cancelled = false;
        let timer = null;
        const controller = new AbortController();
        const run = () => {
          if (text.length === 0) {
            setState({ html: '', error: null, source: text, includeFiles: [], includeRoots: {} });
            return;
          }
          const include = typeof includeSession === 'string' && includeSession.length > 0
            && typeof includeMain === 'string' && includeMain.length > 0
            ? { sessionId: includeSession, mainPath: includeMain, t: includeT, signal: controller.signal }
            : null;
          convertSource(text, withSourceMap, include).then(
            (result) => {
              if (!cancelled) {
                setState({
                  html: result.html,
                  error: null,
                  source: text,
                  includeFiles: result.includeFiles,
                  includeRoots: result.includeRoots,
                });
              }
            },
            (error) => {
              if (cancelled) return;
              console.error('[asciidoc-preview] could not convert the document', error);
              setState({ html: '', error, source: text, includeFiles: [], includeRoots: {} });
            },
          );
        };
        if (delayMs > 0) timer = setTimeout(run, delayMs);
        else run();
        return () => {
          cancelled = true;
          if (timer !== null) clearTimeout(timer);
          controller.abort();
        };
      }, [text, enabled, delayMs, withSourceMap, includeSession, includeMain, includeT, includeRevision]);
      return {
        ...state,
        pending: state.source !== text,
      };
    }

    /**
     * The isolated rendered document: a shadow root painting sanitized HTML.
     * @param {object} props - the HTML fragment to paint.
     * @returns {React.ReactElement} the shadow host element.
     */
    function ShadowDocument({ html, onSource }) {
      const hostRef = React.useRef(null);
      const articleRef = React.useRef(null);
      const sourceRef = React.useRef(onSource);
      sourceRef.current = onSource;

      // Create the shadow root once, then keep its click handling current.
      React.useEffect(() => {
        const host = hostRef.current;
        if (host === null) return undefined;
        let root = host.shadowRoot;
        if (!root) {
          if (typeof host.attachShadow !== 'function') return undefined;
          root = host.attachShadow({ mode: 'open' });
          const style = document.createElement('style');
          style.textContent = DOCUMENT_CSS;
          root.appendChild(style);
          const article = document.createElement('article');
          article.className = 'adoc';
          root.appendChild(article);
          articleRef.current = article;
        } else {
          articleRef.current = root.querySelector('article.adoc');
        }
        const onClick = (event) => {
          const composed = typeof event.composedPath === 'function' ? event.composedPath() : [];
          let anchor = null;
          let annotated = null;
          for (let index = 0; index < composed.length; index += 1) {
            const node = composed[index];
            if (node === null || typeof node !== 'object') continue;
            if (anchor === null && node.tagName === 'A') anchor = node;
            if (annotated === null && typeof node.getAttribute === 'function') {
              const sourceLine = node.getAttribute('data-source-line');
              if (sourceLine !== null) annotated = node;
            }
          }
          if (anchor !== null) {
            const href = anchor.getAttribute('href') || '';
            if (href.charAt(0) === '#') {
              event.preventDefault();
              const id = href.slice(1);
              const article = articleRef.current;
              if (article === null) return;
              let target = null;
              try {
                const escape = typeof window.CSS === 'object' && window.CSS !== null && typeof window.CSS.escape === 'function'
                  ? window.CSS.escape(id)
                  : id;
                target = article.querySelector('#' + escape);
              } catch (error) {
                target = null;
              }
              if (target !== null) {
                const reduce = typeof window.matchMedia === 'function'
                  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
              }
              return;
            }
            // Never navigate the single-page app away from the preview. External
            // targets open beside it; relative targets stay inert.
            event.preventDefault();
            if (/^(https?:|mailto:)/i.test(href)) {
              window.open(href, '_blank', 'noopener,noreferrer');
            }
            return;
          }
          // Plain clicks on annotated content move the source caret in the editor.
          if (annotated === null || typeof sourceRef.current !== 'function') return;
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          const selection = typeof window.getSelection === 'function' ? window.getSelection() : null;
          if (selection !== null && selection.isCollapsed === false && selection.toString().length > 0) return;
          const line = Number(annotated.getAttribute('data-source-line'));
          if (!Number.isFinite(line)) return;
          const fileValue = annotated.getAttribute('data-source-file');
          sourceRef.current({
            file: typeof fileValue === 'string' && fileValue.length > 0 ? fileValue : null,
            line,
          });
        };
        root.addEventListener('click', onClick);
        return () => {
          root.removeEventListener('click', onClick);
        };
      }, []);

      // Paint the converted fragment into the isolated article.
      React.useEffect(() => {
        const article = articleRef.current;
        if (article === null) return;
        if (html.length === 0) {
          article.replaceChildren();
          return;
        }
        const clean = sanitize(html);
        if (clean === null) {
          article.replaceChildren();
          return;
        }
        article.replaceChildren(...Array.from(clean.childNodes));
        decorate(article);
      }, [html]);

      return h('div', { ref: hostRef, 'data-asciidoc-document': '' });
    }

    /**
     * Observe one included file's resource version so the preview re-renders when
     * the file changes. Renders nothing.
     * @param {object} props - session, included file, the resource hook, and version callback.
     * @returns {null} no DOM.
     */
    function IncludeWatch({ session, file, useResource, onVersion }) {
      const address = 'dsh-resource://file/session/' + session + '/' + file.path;
      const meta = useResource(address);
      const value = meta !== null && meta !== undefined ? meta.value : undefined;
      const version = value !== undefined && value !== null && typeof value.version === 'string'
        ? value.version
        : '';
      const onVersionRef = React.useRef(onVersion);
      onVersionRef.current = onVersion;
      React.useEffect(() => {
        if (version.length === 0) return;
        onVersionRef.current(file.path, version);
      }, [file.path, version]);
      return null;
    }

    /**
     * Watch every file an include expansion read.
     * @param {object} props - session, included files, the resource hook, and version callback.
     * @returns {React.ReactElement | null} hidden watchers.
     */
    function IncludeWatchers({ session, files, useResource, onVersion }) {
      if (typeof session !== 'string' || session.length === 0) return null;
      if (files.length === 0) return null;
      return h(React.Fragment, null, files.map((file) => h(IncludeWatch, {
        key: file.path,
        session,
        file,
        useResource,
        onVersion,
      })));
    }

    /**
     * Read-only preview: the converted source plus its status lines.
     * @param {object} props - accumulated source text, the locale `t`, and the file resource identity.
     * @returns {React.ReactElement} the preview wrapper.
     */
    function ReadOnlyDocument({ text, t, sessionId, resourceAddress, useResource }) {
      const meta = useResource(resourceAddress);
      const value = meta !== null && meta !== undefined ? meta.value : undefined;
      const mainPath = value !== undefined && value !== null && typeof value.absolutePath === 'string'
        ? value.absolutePath
        : undefined;
      const session = sessionOfAddress(resourceAddress) || sessionId;
      const [includeRevision, setIncludeRevision] = React.useState(0);
      const knownIncludes = React.useRef(new Map());
      const rendered = useConvertedHtml(
        text,
        true,
        0,
        false,
        session,
        mainPath,
        t,
        includeRevision,
      );
      React.useEffect(() => {
        for (const file of rendered.includeFiles) knownIncludes.current.set(file.path, file.version);
      }, [rendered.includeFiles]);
      const onIncludeVersion = React.useCallback((path, version) => {
        if (knownIncludes.current.get(path) === version) return;
        knownIncludes.current.set(path, version);
        setIncludeRevision((current) => current + 1);
      }, []);
      const hasText = text.trim().length > 0;
      const failed = rendered.error !== null;
      const empty = !failed && !hasText && !rendered.pending;
      const showRendering = rendered.pending && hasText && rendered.html.length === 0;
      return h('div', {
        style: WRAPPER_STYLE,
        'data-asciidoc-preview': '',
        'aria-busy': rendered.pending ? 'true' : 'false',
      },
        h(IncludeWatchers, {
          session,
          files: rendered.includeFiles,
          useResource,
          onVersion: onIncludeVersion,
        }),
        failed ? h('p', { style: MESSAGE_STYLE, role: 'alert' }, t('failed')) : null,
        empty ? h('p', { style: MESSAGE_STYLE }, t('empty')) : null,
        showRendering ? h('p', { style: MESSAGE_STYLE }, t('rendering')) : null,
        h('div', { style: { display: failed || empty ? 'none' : 'block' } },
          h(ShadowDocument, { html: failed ? '' : rendered.html }),
        ),
      );
    }

    /** One tab's editing state; the header action and the body share it. */
    const IDLE_EDIT = Object.freeze({
      active: false,
      phase: 'idle',
      text: '',
      original: '',
      version: '',
      observed: '',
      path: '',
      eol: '\n',
      bom: false,
      saving: false,
      dirty: false,
      external: false,
      absent: false,
      error: '',
      errorKind: '',
    });
    const editStates = new Map();
    const editListeners = new Set();

    /**
     * @param {string} tabId - tab identity.
     * @returns {object} that tab's editing state, or the shared idle state.
     */
    function editStateOf(tabId) {
      return editStates.get(tabId) || IDLE_EDIT;
    }

    /** Notify every mounted editor/action. */
    function publishEdit() {
      for (const listener of Array.from(editListeners)) {
        try {
          listener();
        } catch (error) {
          console.error('[asciidoc-preview] edit listener failed', error);
        }
      }
    }

    /**
     * @param {string} tabId - tab identity.
     * @param {object} patch - fields to replace.
     */
    function updateEdit(tabId, patch) {
      editStates.set(tabId, Object.assign({}, editStateOf(tabId), patch));
      publishEdit();
    }

    /** @param {string} tabId - tab identity. Enter edit mode and request a read. */
    function beginEdit(tabId) {
      editStates.set(tabId, Object.assign({}, IDLE_EDIT, { active: true, phase: 'loading' }));
      publishEdit();
    }

    /** @param {string} tabId - tab identity. Leave edit mode and discard the draft. */
    function clearEdit(tabId) {
      if (editStates.delete(tabId)) publishEdit();
    }

    /**
     * Subscribe a component to its tab's editing state.
     * @param {string} tabId - tab identity.
     * @returns {object} the current state.
     */
    function useEditState(tabId) {
      const [state, setState] = React.useState(() => editStateOf(tabId));
      React.useEffect(() => {
        const update = () => setState(editStateOf(tabId));
        editListeners.add(update);
        update();
        return () => {
          editListeners.delete(update);
        };
      }, [tabId]);
      return state;
    }

    /**
     * The session an AsciiDoc file address names, which is the read/save authority.
     * @param {string} address - `dsh-resource://file/session/<id>/<path>`.
     * @returns {string | undefined} the decoded session id.
     */
    function sessionOfAddress(address) {
      if (typeof address !== 'string') return undefined;
      const match = /^dsh-resource:\/\/file\/session\/([^/]+)\//.exec(address);
      if (match === null) return undefined;
      try {
        return decodeURIComponent(match[1]);
      } catch (error) {
        return match[1];
      }
    }

    /**
     * Read a whole file through the workspace Remote as exact UTF-8 text.
     *
     * Complete bytes, not pages: the paged text reader joins lines with `\n`
     * and drops the final terminator, so saving a paged read would rewrite the
     * file's line endings and trailing newline. The byte read preserves both.
     * @param {string} sessionId - authorizing session.
     * @param {string} path - absolute or workspace-relative file path.
     * @param {AbortSignal} signal - cancellation.
     * @returns {Promise<{ text: string, version: string, absolutePath?: string }>} full text and source version.
     */
    async function readWholeFile(sessionId, path, signal) {
      const result = await runtimeCtx.remote.workspaceFiles.readBytes(sessionId, path, {}, signal);
      if (result === null || typeof result !== 'object' || result.ok !== true) {
        const failure = result !== null && typeof result === 'object' ? result.error : undefined;
        throw new Error(
          failure !== null && typeof failure === 'object' && typeof failure.message === 'string'
            ? failure.message
            : 'The file could not be read.',
        );
      }
      const file = result.value;
      const data = file !== null && typeof file === 'object' ? file.data : undefined;
      if (data === null || data === undefined || typeof data !== 'object' || typeof data.byteLength !== 'number') {
        throw new Error('The file read returned no bytes.');
      }
      if (data.byteLength > MAX_EDIT_BYTES) {
        const failure = new Error('This file is too large to edit here.');
        failure.code = 'too-large';
        throw failure;
      }
      let text;
      try {
        text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
      } catch (error) {
        throw new Error('This file is not valid UTF-8 text.');
      }
      return {
        text,
        version: String(file.version === undefined ? '' : file.version),
        absolutePath: typeof file.absolutePath === 'string' ? file.absolutePath : undefined,
      };
    }

    /**
     * Post one save to the Host route.
     * @param {object} payload - session, path, content, version, or force.
     * @param {AbortSignal} signal - cancellation.
     * @returns {Promise<{ version?: string }>} the Host answer.
     */
    async function postSave(payload, signal) {
      const response = await fetch(SAVE_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
        credentials: 'same-origin',
      });
      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }
      if (!response.ok) {
        const failure = new Error(
          data !== null && typeof data === 'object' && typeof data.message === 'string'
            ? data.message
            : 'Save failed (' + response.status + ')',
        );
        failure.code = data !== null && typeof data === 'object' && typeof data.code === 'string'
          ? data.code
          : 'http-' + response.status;
        failure.status = response.status;
        throw failure;
      }
      return data !== null && typeof data === 'object' ? data : { version: '' };
    }

    /**
     * @param {unknown} error - thrown value.
     * @returns {string} a printable message.
     */
    function messageOf(error) {
      if (error === null || error === undefined) return '';
      if (typeof error === 'object' && typeof error.message === 'string' && error.message.length > 0) return error.message;
      return String(error);
    }

    /**
     * Put the source caret on a 1-based line and scroll it into view.
     * @param {HTMLTextAreaElement} textarea - source editor.
     * @param {number} line - 1-based source line.
     */
    function jumpTextareaToLine(textarea, line) {
      const text = textarea.value;
      let offset = 0;
      let current = 1;
      while (current < line) {
        const next = text.indexOf('\n', offset);
        if (next < 0) {
          offset = text.length;
          break;
        }
        offset = next + 1;
        current += 1;
      }
      textarea.focus();
      textarea.setSelectionRange(offset, offset);
      const style = typeof window.getComputedStyle === 'function' ? window.getComputedStyle(textarea) : null;
      const parsed = style === null ? Number.NaN : Number.parseFloat(style.lineHeight);
      const lineHeight = Number.isFinite(parsed) && parsed > 0 ? parsed : 18;
      textarea.scrollTop = Math.max(0, (line - 1) * lineHeight - textarea.clientHeight / 2);
    }

    /** Light-DOM chrome for the action button, editor, split, and status line. */
    const UI_CSS = `
.dsh-adoc-tool {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 6px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1;
  background: transparent;
  border: none;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsh-adoc-tool svg { width: 15px; height: 15px; }
@media (hover: hover) {
  .dsh-adoc-tool:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
}
.dsh-adoc-tool[aria-pressed="true"] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }

.dsh-adoc-editor {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  white-space: normal;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}
.dsh-adoc-editor-toolbar {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  min-height: 38px;
  padding: 4px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  white-space: nowrap;
}
.dsh-adoc-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); }
.dsh-adoc-dot[data-dirty] { background: var(--dsw-alias-state-warn-primary); }
.dsh-adoc-spacer { flex: 1 1 auto; min-width: 0; }
.dsh-adoc-btn {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 10px;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 12px;
  white-space: nowrap;
  background: transparent;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsh-adoc-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.dsh-adoc-btn:disabled { color: var(--dsw-alias-label-secondary); cursor: default; opacity: 0.6; }
.dsh-adoc-btn-primary {
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-brand-primary);
  border-color: transparent;
}
.dsh-adoc-btn-primary:hover:not(:disabled) { color: var(--dsw-alias-bg-base); background: var(--dsw-alias-brand-primary); opacity: 0.9; }
.dsh-adoc-seg {
  display: inline-flex;
  flex: none;
  gap: 2px;
  padding: 2px;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
}
.dsh-adoc-seg button {
  height: 22px;
  padding: 0 8px;
  color: var(--dsw-alias-label-secondary);
  font-family: inherit;
  font-size: 11px;
  white-space: nowrap;
  background: transparent;
  border: 0;
  border-radius: calc(var(--dsw-radius-sm) - 2px);
  cursor: pointer;
}
.dsh-adoc-seg button[aria-pressed="true"] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.dsh-adoc-split { display: flex; flex: 1 1 auto; min-width: 0; min-height: 0; }
.dsh-adoc-pane { display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; min-height: 0; overflow: hidden; }
.dsh-adoc-textarea {
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  box-sizing: border-box;
  margin: 0;
  padding: 12px 14px;
  resize: none;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  border: 0;
  outline: none;
  font-family: var(--ds-font-family-code, Consolas, "PingFang SC", "Microsoft YaHei", monospace);
  font-size: var(--dsh-code-font-size, 11px);
  line-height: 1.65;
  tab-size: 2;
  white-space: pre-wrap;
  overflow: auto;
  overflow-wrap: break-word;
}
.dsh-adoc-textarea:focus-visible { outline: 1px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
.dsh-adoc-preview {
  flex: 1 1 auto;
  overflow: auto;
  padding: 16px 18px;
  background: var(--dsw-alias-bg-base);
  white-space: normal;
}
.dsh-adoc-divider { flex: none; background: var(--dsw-alias-border-l2); touch-action: none; }
.dsh-adoc-divider:focus-visible { outline: 1px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
.dsh-adoc-divider[data-orientation="vertical"] { width: 4px; cursor: col-resize; }
.dsh-adoc-divider[data-orientation="horizontal"] { height: 4px; cursor: row-resize; }
.dsh-adoc-divider:hover { background: var(--dsw-alias-border-l2); }
.dsh-adoc-banner {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  white-space: normal;
  background: var(--dsw-alias-bg-layer-2);
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-adoc-banner-error { color: var(--dsw-alias-state-error-primary); }
.dsh-adoc-banner span { flex: 1 1 auto; min-width: 0; }
.dsh-adoc-status {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  height: 28px;
  padding: 0 12px;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  white-space: nowrap;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-adoc-center {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  text-align: center;
  white-space: normal;
}
`;

    /** Mounted once per preview body; memoized so typing does not reparse the stylesheet. */
    const EditorStyles = React.memo(function EditorStyles() {
      return h('style', { dangerouslySetInnerHTML: { __html: UI_CSS } });
    });

    /**
     * The split editor: a source textarea beside (or above) the live preview.
     * @param {object} props - tab, edit state, session, path, observed version, locale `t`.
     * @returns {React.ReactElement} the editor surface.
     */
    function AsciiDocEditor(props) {
      const { tab, edit, sessionId, resourceAddress, useResource, t } = props;
      const meta = useResource(resourceAddress);
      const value = meta !== null && meta !== undefined ? meta.value : undefined;
      const absolutePath = value !== undefined && value !== null && typeof value.absolutePath === 'string'
        ? value.absolutePath
        : undefined;
      const observedVersion = value !== undefined && value !== null && typeof value.version === 'string'
        ? value.version
        : undefined;
      const session = sessionOfAddress(resourceAddress) || sessionId;
      const [mode, setMode] = React.useState('split');
      const [ratio, setRatio] = React.useState(0.5);
      const [wide, setWide] = React.useState(false);
      const [cursor, setCursor] = React.useState({ line: 1, column: 1 });
      const containerRef = React.useRef(null);
      const textareaRef = React.useRef(null);
      const saveAbort = React.useRef(null);
      const observedRef = React.useRef(observedVersion);
      observedRef.current = observedVersion;
      const pendingJump = React.useRef(null);
      const [includeRevision, setIncludeRevision] = React.useState(0);
      const knownIncludes = React.useRef(new Map());
      const mainPath = absolutePath !== undefined
        ? absolutePath
        : (edit.phase === 'ready' ? edit.path : undefined);
      const converted = useConvertedHtml(
        edit.phase === 'ready' ? edit.text : '',
        edit.phase === 'ready' && mode !== 'edit',
        220,
        true,
        session,
        mainPath,
        t,
        includeRevision,
      );
      React.useEffect(() => {
        for (const file of converted.includeFiles) knownIncludes.current.set(file.path, file.version);
      }, [converted.includeFiles]);
      const onIncludeVersion = React.useCallback((path, version) => {
        if (knownIncludes.current.get(path) === version) return;
        knownIncludes.current.set(path, version);
        setIncludeRevision((current) => current + 1);
      }, []);
      const lineCount = React.useMemo(
        () => (edit.text.length === 0 ? 0 : edit.text.split('\n').length),
        [edit.text],
      );

      // Read the whole file when the action enters edit mode.
      React.useEffect(() => {
        if (edit.phase !== 'loading' || absolutePath === undefined) return undefined;
        const controller = new AbortController();
        readWholeFile(session, absolutePath, controller.signal).then(
          (result) => {
            if (controller.signal.aborted) return;
            // Textarea values are LF-only; keep the file's BOM and uniform EOL for save.
            const hasBom = result.text.charCodeAt(0) === 0xFEFF;
            const source = hasBom ? result.text.slice(1) : result.text;
            const eol = source.includes('\r\n') ? '\r\n' : '\n';
            const text = eol === '\n' ? source : source.replace(/\r\n/g, '\n');
            updateEdit(tab.id, {
              phase: 'ready',
              text,
              original: text,
              version: result.version,
              path: result.absolutePath || absolutePath,
              observed: result.version,
              eol,
              bom: hasBom,
              saving: false,
              dirty: false,
              external: false,
              absent: false,
              error: '',
              errorKind: '',
            });
          },
          (error) => {
            if (controller.signal.aborted) return;
            const tooLarge = error !== null && typeof error === 'object' && error.code === 'too-large';
            updateEdit(tab.id, {
              phase: 'error',
              saving: false,
              error: tooLarge ? t('tooLarge') : messageOf(error),
              errorKind: 'load',
            });
          },
        );
        return () => controller.abort();
      }, [edit.phase, absolutePath, session, sessionId, tab.id]);

      // If the file metadata never arrives, do not leave the pane on "Reading…".
      React.useEffect(() => {
        if (edit.phase !== 'loading' || absolutePath !== undefined) return undefined;
        const timer = setTimeout(() => {
          updateEdit(tab.id, { phase: 'error', error: t('loadFailedTitle'), errorKind: 'load' });
        }, 5000);
        return () => clearTimeout(timer);
      }, [edit.phase, absolutePath, tab.id, t]);

      // The preview owner already observes the file; its metadata version is the
      // external-change signal, with no second watcher. Read the live store so a
      // keystroke between commit and effect cannot be treated as clean.
      React.useEffect(() => {
        if (typeof observedVersion !== 'string' || observedVersion.length === 0) return;
        const current = editStateOf(tab.id);
        if (current.phase !== 'ready' || observedVersion === current.observed) return;
        updateEdit(tab.id, { observed: observedVersion });
        if (observedVersion === current.version) return;
        if (current.dirty) updateEdit(tab.id, { external: true, absent: false });
        else updateEdit(tab.id, { phase: 'loading' });
      }, [observedVersion, tab.id]);

      // A resource failure for a removed file marks the banner as deletion, not
      // just a version change.
      const failureCode = meta !== null && meta !== undefined
        && meta.failure !== null && meta.failure !== undefined
        && typeof meta.failure.code === 'string'
        ? meta.failure.code
        : '';
      React.useEffect(() => {
        if (failureCode !== 'workspace-file/not-found') return;
        if (editStateOf(tab.id).phase === 'ready') {
          updateEdit(tab.id, { external: true, absent: true });
        }
      }, [failureCode, tab.id]);

      // Track the pane width so a narrow Sidebar stacks instead of squeezing.
      React.useEffect(() => {
        const container = containerRef.current;
        if (container === null) return undefined;
        if (typeof ResizeObserver !== 'function') {
          setWide(container.clientWidth >= 700);
          return undefined;
        }
        const observer = new ResizeObserver((entries) => {
          const entry = entries[0];
          setWide((entry === undefined ? container.clientWidth : entry.contentRect.width) >= 700);
        });
        observer.observe(container);
        return () => observer.disconnect();
      }, [edit.phase, mode]);

      // Focus the source once it is ready; apply a click-to-source jump queued
      // while only the preview was visible.
      React.useEffect(() => {
        if (edit.phase !== 'ready') return;
        const textarea = textareaRef.current;
        if (textarea === null) return;
        textarea.focus();
        const pending = pendingJump.current;
        if (pending !== null) {
          pendingJump.current = null;
          jumpTextareaToLine(textarea, pending);
        }
      }, [edit.phase, mode]);

      // The preview owner may unmount this editor when its content resets after
      // our own save; only tab disposal aborts an in-flight save.
      React.useEffect(() => {
        const signal = tab.signal;
        if (signal === undefined || signal === null) return undefined;
        const onAbort = () => {
          if (saveAbort.current !== null) saveAbort.current.abort();
        };
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
        return () => signal.removeEventListener('abort', onAbort);
      }, [tab.signal]);

      const save = React.useCallback(async (force) => {
        const current = editStateOf(tab.id);
        if (current.phase !== 'ready' || current.saving || current.path.length === 0) return;
        updateEdit(tab.id, { saving: true });
        const controller = new AbortController();
        saveAbort.current = controller;
        const dead = () => controller.signal.aborted
          || (tab.signal !== undefined && tab.signal !== null && tab.signal.aborted);
        try {
          let content = current.eol === '\n' ? current.text : current.text.replace(/\n/g, current.eol);
          if (current.bom) content = '\uFEFF' + content;
          const result = await postSave({
            sessionId: session,
            path: current.path,
            content,
            version: force === true ? undefined : current.version,
            force: force === true,
          }, controller.signal);
          if (dead()) return;
          const version = typeof result.version === 'string' && result.version.length > 0
            ? result.version
            : current.version;
          const live = editStateOf(tab.id);
          updateEdit(tab.id, {
            original: current.text,
            version,
            observed: observedRef.current === undefined ? version : observedRef.current,
            dirty: live.text !== current.text,
            saving: false,
            external: false,
            absent: false,
            error: '',
            errorKind: '',
          });
        } catch (error) {
          if (dead()) return;
          const code = error !== null && typeof error === 'object' && typeof error.code === 'string' ? error.code : '';
          if (code === 'stale') {
            updateEdit(tab.id, { saving: false, external: true, error: t('conflict'), errorKind: 'save' });
          } else if (code === 'denied') {
            updateEdit(tab.id, { saving: false, error: t('readOnly'), errorKind: 'save' });
          } else if (code === 'permission') {
            updateEdit(tab.id, { saving: false, error: t('permissionDenied'), errorKind: 'save' });
          } else if (code === 'not-found') {
            updateEdit(tab.id, {
              saving: false, external: true, absent: true, error: t('fileGone'), errorKind: 'save',
            });
          } else {
            updateEdit(tab.id, { saving: false, error: messageOf(error) || t('saveFailed'), errorKind: 'save' });
          }
        } finally {
          if (saveAbort.current === controller) saveAbort.current = null;
        }
      }, [session, tab.id, tab.signal, t]);

      // Ctrl/Cmd+S is handled by the editor surface's own keydown below, so it
      // cannot swallow the shortcut in another pane or the rest of the app.
      const onChange = (event) => {
        const value = event.target.value;
        const current = editStateOf(tab.id);
        updateEdit(tab.id, { text: value, dirty: value !== current.original, error: '', errorKind: '' });
      };

      const onSourceKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.currentTarget.blur();
          return;
        }
        if (event.key !== 'Tab') return;
        event.preventDefault();
        const textarea = event.currentTarget;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const current = editStateOf(tab.id);
        const next = current.text.slice(0, start) + '  ' + current.text.slice(end);
        updateEdit(tab.id, { text: next, dirty: next !== current.original, error: '', errorKind: '' });
        window.requestAnimationFrame(() => {
          const element = textareaRef.current;
          if (element !== null) element.setSelectionRange(start + 2, start + 2);
        });
      };

      const updateCursor = () => {
        const textarea = textareaRef.current;
        if (textarea === null) return;
        const before = textarea.value.slice(0, textarea.selectionStart);
        const lines = before.split('\n');
        setCursor({ line: lines.length, column: lines[lines.length - 1].length + 1 });
      };

      // A plain click on the live preview places the source caret on that block.
      // Blocks from an include jump to the top-level include:: line in the main
      // document, because the textarea always edits the main file.
      const onSource = ({ file, line }) => {
        let target = line;
        if (typeof file === 'string' && file.length > 0 && file !== mainPath) {
          const root = converted.includeRoots[file];
          if (typeof root !== 'number' || !Number.isFinite(root)) return;
          target = root;
        }
        if (!Number.isFinite(target)) return;
        const textarea = textareaRef.current;
        if (textarea === null) {
          pendingJump.current = target;
          setMode('split');
          return;
        }
        jumpTextareaToLine(textarea, target);
      };

      const reload = () => {
        const current = editStateOf(tab.id);
        if (current.dirty && !window.confirm(t('reloadDiscard'))) return;
        updateEdit(tab.id, { phase: 'loading', external: false, absent: false, error: '', errorKind: '' });
      };

      const startDrag = (event) => {
        event.preventDefault();
        const container = containerRef.current;
        if (container === null) return;
        const rect = container.getBoundingClientRect();
        const horizontal = !wide;
        const move = (pointer) => {
          const value = horizontal
            ? (pointer.clientY - rect.top) / Math.max(1, rect.height)
            : (pointer.clientX - rect.left) / Math.max(1, rect.width);
          setRatio(Math.min(0.8, Math.max(0.2, value)));
        };
        const stop = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', stop);
          window.removeEventListener('pointercancel', stop);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', stop, { once: true });
        window.addEventListener('pointercancel', stop, { once: true });
      };

      const ready = edit.phase === 'ready';
      const split = mode === 'split';
      const editorFlex = split ? ratio + ' 1 0' : '1 1 0';
      const previewFlex = split ? (1 - ratio) + ' 1 0' : '1 1 0';
      const segments = [
        ['split', t('modeSplit')],
        ['edit', t('modeEdit')],
        ['preview', t('modePreview')],
      ];

      return h('div', {
        className: 'dsh-adoc-editor',
        'data-asciidoc-editor': '',
        onKeyDown: (event) => {
          if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 's') {
            event.preventDefault();
            void save(false);
          }
        },
      },
        h('div', { className: 'dsh-adoc-editor-toolbar' },
          h('span', {
            className: 'dsh-adoc-dot',
            'data-dirty': edit.dirty ? '' : undefined,
            title: edit.dirty ? t('unsaved') : t('saved'),
          }),
          h('span', { className: 'dsh-adoc-spacer' }),
          h('div', { className: 'dsh-adoc-seg', role: 'group', 'aria-label': t('editorTitle') },
            segments.map(([id, label]) => h('button', {
              key: id,
              type: 'button',
              'aria-pressed': mode === id ? 'true' : 'false',
              onClick: () => setMode(id),
            }, label)),
          ),
          h('button', {
            type: 'button',
            className: 'dsh-adoc-btn dsh-adoc-btn-primary',
            disabled: !ready || !edit.dirty || edit.saving,
            'aria-keyshortcuts': 'Control+S',
            onClick: () => { void save(false); },
          }, edit.saving ? t('saving') : t('save')),
        ),
        edit.external ? h('div', { className: 'dsh-adoc-banner' },
          h('span', null, edit.absent ? t('fileGone') : t('fileChanged')),
          h('button', { type: 'button', className: 'dsh-adoc-btn', onClick: reload }, t('reload')),
          edit.dirty && !edit.absent
            ? h('button', {
              type: 'button',
              className: 'dsh-adoc-btn',
              onClick: () => {
                if (!window.confirm(t('overwriteConfirm'))) return;
                void save(true);
              },
            }, t('overwrite'))
            : null,
        ) : null,
        edit.errorKind === 'save' && edit.error
          ? h('div', { className: 'dsh-adoc-banner dsh-adoc-banner-error' },
            h('span', null, edit.error),
            h('button', {
              type: 'button',
              className: 'dsh-adoc-btn',
              onClick: () => updateEdit(tab.id, { error: '', errorKind: '' }),
            }, t('dismiss')),
          )
          : null,
        edit.phase === 'loading'
          ? h('div', { className: 'dsh-adoc-center' }, t('reading'))
          : null,
        edit.phase === 'error'
          ? h('div', { className: 'dsh-adoc-center' },
            h('p', { style: { margin: 0 } }, t('loadFailedTitle')),
            edit.error ? h('p', { style: { margin: 0 } }, edit.error) : null,
            h('button', {
              type: 'button',
              className: 'dsh-adoc-btn',
              onClick: () => updateEdit(tab.id, { phase: 'loading', error: '', errorKind: '' }),
            }, t('retry')),
          )
          : null,
        ready
          ? h('div', {
            ref: containerRef,
            className: 'dsh-adoc-split',
            style: { flexDirection: wide ? 'row' : 'column' },
          },
            mode !== 'preview'
              ? h('div', { className: 'dsh-adoc-pane', style: { flex: editorFlex } },
                h('textarea', {
                  ref: textareaRef,
                  className: 'dsh-adoc-textarea',
                  value: edit.text,
                  onChange,
                  onKeyDown: onSourceKeyDown,
                  onSelect: updateCursor,
                  onClick: updateCursor,
                  onKeyUp: updateCursor,
                  spellCheck: false,
                  autoCapitalize: 'off',
                  autoCorrect: 'off',
                  'aria-label': t('editorTitle'),
                }),
              )
              : null,
            split
              ? h('div', {
                className: 'dsh-adoc-divider',
                'data-orientation': wide ? 'vertical' : 'horizontal',
                role: 'separator',
                tabIndex: 0,
                'aria-orientation': wide ? 'vertical' : 'horizontal',
                'aria-label': t('splitRatio'),
                'aria-valuenow': Math.round(ratio * 100),
                'aria-valuemin': 20,
                'aria-valuemax': 80,
                onPointerDown: startDrag,
                onKeyDown: (event) => {
                  const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                    ? -0.02
                    : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 0.02 : 0;
                  if (step === 0) return;
                  event.preventDefault();
                  setRatio((current) => Math.min(0.8, Math.max(0.2, current + step)));
                },
              })
              : null,
            mode !== 'edit'
              ? h('div', {
                className: 'dsh-adoc-pane dsh-adoc-preview',
                style: { flex: previewFlex },
                title: t('clickToSource'),
              },
                converted.error !== null
                  ? h('p', { style: MESSAGE_STYLE }, t('failed'))
                  : h(ShadowDocument, { html: converted.html, onSource }),
              )
              : null,
          )
          : null,
        ready
          ? h(IncludeWatchers, {
            session,
            files: converted.includeFiles,
            useResource,
            onVersion: onIncludeVersion,
          })
          : null,
        ready
          ? h('div', { className: 'dsh-adoc-status', role: 'status', 'aria-live': 'polite' },
            h('span', null, t('lines', { count: lineCount })),
            h('span', null, t('cursor', { line: cursor.line, col: cursor.column })),
            h('span', { className: 'dsh-adoc-spacer' }),
            h('span', null, edit.dirty ? t('unsaved') : t('saved')),
          )
          : null,
      );
    }

    /**
     * The preview header's Edit toggle.
     * @param {object} props - the slot's locale `t` and tab hook.
     * @returns {React.ReactElement} one compact toolbar button.
     */
    function EditAction(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => EN[key] || key;
      const { tab } = props.useTabInfo();
      const edit = useEditState(tab.id);
      const onClick = () => {
        if (!edit.active) {
          beginEdit(tab.id);
          return;
        }
        if (edit.saving) return;
        if (edit.dirty && !window.confirm(t('discard'))) return;
        clearEdit(tab.id);
      };
      const label = edit.active ? t('backToPreview') : t('edit');
      return h('button', {
        type: 'button',
        className: 'dsh-adoc-tool',
        title: label,
        'aria-label': label,
        'aria-pressed': edit.active ? 'true' : 'false',
        onClick,
      }, edit.active
        ? h('svg', {
          viewBox: '0 0 16 16',
          width: 15,
          height: 15,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4S1.5 8 1.5 8z' }),
        h('circle', { cx: 8, cy: 8, r: 2 }),
        )
        : h('svg', {
          viewBox: '0 0 16 16',
          width: 15,
          height: 15,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M10.5 2.5l3 3L6 13H3v-3z' }),
        h('path', { d: 'M9 4l3 3' }),
        ));
    }

    /**
     * The document body for one previewed AsciiDoc file: read-only by default,
     * the split editor when the header toggle is active.
     * @param {object} props - the preview owner's content, hooks, and the slot's locale `t`.
     * @returns {React.ReactElement} the preview or editor surface.
     */
    function AsciiDocBody(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => EN[key] || key;
      const text = props.content !== undefined && props.content.kind === 'text' ? props.content.text : '';
      const { tab } = props.useTabInfo();
      const edit = useEditState(tab.id);

      // Clear the draft when the tab itself is disposed, not on a tab switch.
      React.useEffect(() => {
        const signal = tab.signal;
        if (signal === undefined || signal === null) return undefined;
        const onAbort = () => clearEdit(tab.id);
        if (signal.aborted) {
          clearEdit(tab.id);
          return undefined;
        }
        signal.addEventListener('abort', onAbort, { once: true });
        return () => {
          signal.removeEventListener('abort', onAbort);
          if (signal.aborted) clearEdit(tab.id);
        };
      }, [tab.id, tab.signal]);

      return h(React.Fragment, null,
        h(EditorStyles),
        edit.active
          ? h(AsciiDocEditor, {
            tab,
            edit,
            sessionId: props.sessionId,
            resourceAddress: props.resourceAddress,
            useResource: props.useResource,
            t,
          })
          : h(ReadOnlyDocument, {
            text,
            t,
            sessionId: props.sessionId,
            resourceAddress: props.resourceAddress,
            useResource: props.useResource,
          }),
      );
    }

    /**
     * Register the dictionaries, the .adoc renderer, its keyed body, and the
     * header Edit toggle.
     * @param {object} ctx - the plugin's client context.
     */
    function apply(ctx) {
      runtimeCtx = ctx;
      const t = ctx.locale.bind(NS);
      ctx.effect(
        () => ctx.locale.register(NS, { en: EN, ru: RU, zh: ZH }),
        'asciidoc-preview: dictionaries',
      );
      ctx.effect(
        () => ctx.documentPreviews.register({
          id: ID,
          extensions: EXTENSIONS,
          priority: 'extension',
          title: () => t('viewer'),
          loading: 'text-pages',
          wrap: false,
        }),
        'asciidoc-preview: document renderer',
      );
      ctx.effect(
        () => ctx.slots.inject('sidebar.right.tab.document', () => ctx.slots.register(
          { name: 'sidebar.right.tab.document', key: ID, locale: NS },
          AsciiDocBody,
        )),
        'asciidoc-preview: document body',
      );
      ctx.effect(
        () => ctx.slots.inject('sidebar.right.tab.document.action', () => ctx.slots.register(
          { name: 'sidebar.right.tab.document.action', key: ID, locale: NS },
          EditAction,
        )),
        'asciidoc-preview: edit action',
      );
    }

    return {
      inject: ['slots', 'locale', 'documentPreviews', 'remote', 'remote.workspaceFiles'],
      apply,
      __test: {
        convertSource,
        parseIncludeFilters,
        splitIncludeLines,
        filterLinesByLinenos,
        filterLinesByTags,
      },
    };
  },
});
