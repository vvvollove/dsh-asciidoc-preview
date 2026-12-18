/**
 * Browser half of the AsciiDoc preview plugin.
 *
 * Registers document renderers for AsciiDoc files (.adoc/.asciidoc/.ad) and
 * directly opened PlantUML sources (.puml/.plantuml/.iuml/.pu) in the right
 * Sidebar's document preview. The bytes are read and observed by the preview
 * owner (ui-sidebar-documentpreview), so this module turns AsciiDoc source into
 * HTML with the vendored @asciidoctor/core browser build and PlantUML sources
 * into diagrams with the vendored local engine. Results are painted inside a
 * shadow root. Styles use DSH theme tokens, so they follow the light and dark
 * themes and nothing leaks into the Host page.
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
    /** File suffixes previewed directly as PlantUML diagrams. */
    const PLANTUML_EXTENSIONS = ['puml', 'plantuml', 'iuml', 'pu'];
    /** Renderer metadata id and body slot key for a directly opened PlantUML source. */
    const PLANTUML_ID = ID + '/plantuml';

    // The browser builds of @asciidoctor/core and DOMPurify are ES modules with
    // single trailing export statements; scripts/build-client.mjs turns them into
    // self-contained IIFE namespaces.
    const AsciidoctorCore = /*__ASCIIDOCTOR_CORE__*/;
    /** Vendored DOMPurify default export. */
    const DOMPurify = /*__DOMPURIFY__*/.default;

    const EN = {
      viewer: 'AsciiDoc',
      plantumlViewer: 'PlantUML',
      plantumlEdit: 'Edit PlantUML',
      plantumlEditorTitle: 'PlantUML editor',
      plantumlRendering: 'Rendering PlantUML…',
      plantumlEmpty: 'This PlantUML file has no diagram source yet.',
      plantumlNotText: 'This PlantUML file is not valid UTF-8 text.',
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
      includeUnsupported: 'Only .adoc, .asciidoc, .ad, .puml, .iuml, .plantuml, and .pu files can be included: `{target}`',
      includeRemote: 'Remote includes are not supported: `{target}`',
      includeCycle: 'Include cycle: `{target}`',
      includeDepth: 'Include depth limit exceeded: `{target}`',
      includeTooLarge: 'Include is too large: `{target}`',
      includeEmpty: 'Include matched no lines: `{target}`',
      includeFailed: 'Could not include `{target}`: {message}',
      plantumlUnavailable: 'The PlantUML renderer is unavailable.',
      plantumlNoSource: 'The PlantUML diagram has no source.',
      plantumlAlt: 'PlantUML diagram',
      plantumlMissing: 'PlantUML source not found: {target}',
      plantumlOutside: 'PlantUML source is outside the session workspace: {target}',
      plantumlUnsupported: 'Only .puml, .iuml, .plantuml, and .pu files can be read for PlantUML: {target}',
      plantumlRemote: 'Remote PlantUML includes are not supported: {target}',
      plantumlTooLarge: 'PlantUML source is too large: {target}',
      plantumlReadFailed: 'Could not read PlantUML source {target}: {message}',
      plantumlFailed: 'Could not render PlantUML. Check the source, or choose “Plain text” in the viewer menu to read it. Details: {message}',
    };
    const RU = {
      viewer: 'AsciiDoc',
      plantumlViewer: 'PlantUML',
      plantumlEdit: 'Редактировать PlantUML',
      plantumlEditorTitle: 'Редактор PlantUML',
      plantumlRendering: 'Отрисовка PlantUML…',
      plantumlEmpty: 'В файле PlantUML пока нет исходника диаграммы.',
      plantumlNotText: 'Файл PlantUML не является корректным текстом UTF-8.',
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
      includeUnsupported: 'Включать можно только `.adoc`, `.asciidoc`, `.ad`, `.puml`, `.iuml`, `.plantuml` и `.pu`: `{target}`.',
      includeRemote: 'Удалённые include не поддерживаются: `{target}`.',
      includeCycle: 'Циклический include: `{target}`.',
      includeDepth: 'Превышена глубина вложенности include: `{target}`.',
      includeTooLarge: 'Файл include слишком большой: `{target}`.',
      includeEmpty: 'Include не выбрал ни одной строки: `{target}`.',
      includeFailed: 'Не удалось включить `{target}`: {message}',
      plantumlUnavailable: 'Рендерер PlantUML недоступен.',
      plantumlNoSource: 'У диаграммы PlantUML нет исходника.',
      plantumlAlt: 'Диаграмма PlantUML',
      plantumlMissing: 'Исходник PlantUML не найден: {target}',
      plantumlOutside: 'Исходник PlantUML вне рабочей области сессии: {target}',
      plantumlUnsupported: 'Для PlantUML можно читать только .puml, .iuml, .plantuml и .pu: {target}',
      plantumlRemote: 'Удалённые include внутри PlantUML не поддерживаются: {target}',
      plantumlTooLarge: 'Исходник PlantUML слишком большой: {target}',
      plantumlReadFailed: 'Не удалось прочитать исходник PlantUML {target}: {message}',
      plantumlFailed: 'Не удалось отрисовать PlantUML. Проверьте исходник или выберите «Обычный текст» в меню просмотра, чтобы прочитать его. Подробности: {message}',
    };
    const ZH = {
      viewer: 'AsciiDoc',
      plantumlViewer: 'PlantUML',
      plantumlEdit: '编辑 PlantUML',
      plantumlEditorTitle: 'PlantUML 编辑器',
      plantumlRendering: '正在渲染 PlantUML…',
      plantumlEmpty: '此 PlantUML 文件还没有图表源内容。',
      plantumlNotText: '此 PlantUML 文件不是有效的 UTF-8 文本。',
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
      includeUnsupported: '只能包含 .adoc、.asciidoc、.ad、.puml、.iuml、.plantuml 和 .pu 文件：`{target}`',
      includeRemote: '不支持远程包含：`{target}`',
      includeCycle: '包含循环：`{target}`',
      includeDepth: '包含深度超出限制：`{target}`',
      includeTooLarge: '包含文件过大：`{target}`',
      includeEmpty: '包含未匹配任何行：`{target}`',
      includeFailed: '无法包含 `{target}`：{message}',
      plantumlUnavailable: 'PlantUML 渲染器不可用。',
      plantumlNoSource: 'PlantUML 图表没有源内容。',
      plantumlAlt: 'PlantUML 图表',
      plantumlMissing: '找不到 PlantUML 源文件：{target}',
      plantumlOutside: 'PlantUML 源文件在会话工作区之外：{target}',
      plantumlUnsupported: 'PlantUML 只能读取 .puml、.iuml、.plantuml 和 .pu 文件：{target}',
      plantumlRemote: '不支持 PlantUML 中的远程 include：{target}',
      plantumlTooLarge: 'PlantUML 源文件过大：{target}',
      plantumlReadFailed: '无法读取 PlantUML 源文件 {target}：{message}',
      plantumlFailed: '无法渲染 PlantUML。请检查源内容，或在查看器菜单中选择“纯文本”阅读源文件。详细信息：{message}',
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
    /** Route the PlantUML renderer and extension use to read diagram sources. Keep in sync with the Host. */
    const PLANTUML_SOURCE_PATH = '/asciidoc-preview/plantuml/source';
    /** Hidden same-origin document that owns the vendored PlantUML engine. */
    const PLANTUML_RENDERER_PATH = '/asciidoc-preview/plantuml/renderer.html';
    /** Timeout for one PlantUML render. */
    const PLANTUML_RENDER_TIMEOUT_MS = 60 * 1000;
    /** Timeout for booting the hidden renderer document and its engine. */
    const PLANTUML_BOOT_TIMEOUT_MS = 30 * 1000;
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
     * Escape one value for HTML text content.
     * @param {string} value - raw value.
     * @returns {string} the escaped text.
     */
    function escapeHtmlText(value) {
      return String(value)
        .replace(/&/g, '&amp;')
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

.adoc .plantuml-diagram {
  margin-bottom: 1.15em;
}
.adoc .plantuml-diagram img {
  max-width: 100%;
  height: auto;
}
.adoc .plantuml-error {
  margin: 0 0 1.15em;
  padding: 8px 12px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-1, transparent);
  border: 1px dashed var(--dsw-alias-state-warn-primary, currentColor);
  border-radius: var(--dsw-radius-sm, 8px);
  font: var(--dsw-font-markdown-small, 12px/20px var(--dsw-font-family, system-ui, sans-serif));
  white-space: pre-wrap;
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

    /**
     * Elements that never enter the shadow document. DOMPurify already excludes
     * script-bearing and active SVG elements, but keeping the explicit list makes
     * this policy independent of future sanitizer defaults.
     */
    const BLOCKED_TAGS = Object.freeze([
      'script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'link', 'meta', 'base',
      'form', 'input', 'button', 'textarea', 'select', 'style', 'template',
      'animate', 'animatemotion', 'animatetransform', 'set', 'discard', 'foreignobject', 'use',
    ]);

    /**
     * DOMPurify options. Returning a fragment lets the shadow article adopt clean
     * nodes directly. DOM named-property protection is disabled because the nodes
     * live in a shadow root and stripping ids such as `body` or `title` would
     * break legitimate cross-references; the click handler uses querySelector,
     * never named properties.
     */
    const SANITIZE_OPTIONS = Object.freeze({
      RETURN_DOM_FRAGMENT: true,
      FORBID_TAGS: BLOCKED_TAGS,
      SANITIZE_DOM: false,
    });

    /** Inline style properties removed after DOMPurify; the browser's CSS parser resolves comments and escapes first. */
    const BLOCKED_STYLE_PROPERTIES = Object.freeze(['position', 'z-index', 'behavior']);

    /**
     * Remove positioning declarations from sanitized elements. DOMPurify owns
     * the HTML/SVG safety policy and does not parse CSS, while raw HTML still
     * must not be able to cover the Harness UI with a fixed-position element.
     * @param {DocumentFragment} fragment - sanitized fragment.
     * @returns {DocumentFragment} the same fragment.
     */
    function stripBlockedStyles(fragment) {
      const styled = fragment.querySelectorAll('[style]');
      for (let index = 0; index < styled.length; index += 1) {
        const element = styled[index];
        const style = element.style;
        if (style === null || style === undefined) continue;
        let changed = false;
        for (const property of BLOCKED_STYLE_PROPERTIES) {
          if (style.getPropertyValue(property) !== '') {
            style.removeProperty(property);
            changed = true;
          }
        }
        if (changed && style.length === 0) element.removeAttribute('style');
      }
      return fragment;
    }

    /**
     * Sanitize the converted fragment with the vendored DOMPurify build before it
     * reaches the shadow tree. Asciidoctor passes raw HTML blocks through even in
     * secure mode, so this is the only route from converter output into the page.
     * If the sanitizer is unavailable, paint nothing instead of trusting the input.
     * @param {string} html - the Asciidoctor HTML fragment.
     * @returns {DocumentFragment | null} clean nodes, or null when sanitizing is unavailable.
     */
    function sanitize(html) {
      if (DOMPurify.isSupported !== true) return null;
      const clean = DOMPurify.sanitize(html, SANITIZE_OPTIONS);
      if (clean === null || typeof clean.querySelectorAll !== 'function') return null;
      return stripBlockedStyles(clean);
    }

    /**
     * Create the lazily booted hidden-iframe PlantUML renderer.
     *
     * Only one job is sent to the engine at a time because PlantUML's local file
     * loader is a page-global callback whose base path belongs to the active
     * render. Callers may abort queued or active jobs; an active engine render
     * finishes off the critical path before the next job is dispatched.
     * @returns {{ render: Function, dispose: Function }} the renderer service.
     */
    function createPlantUmlRenderer() {
      const state = {
        frame: null,
        ready: false,
        listener: null,
        waiters: [],
        queue: [],
        pumping: false,
        active: null,
        bootTimer: null,
        seq: 0,
      };

      /** @param {string} code - stable error code. @param {string} message - printable message. @returns {Error} */
      function failure(code, message) {
        const error = new Error(message);
        error.code = code;
        return error;
      }

      /** @returns {Error} an abort error with the browser-compatible name. */
      function abortFailure() {
        const error = failure('aborted', 'The PlantUML render was cancelled.');
        error.name = 'AbortError';
        return error;
      }

      /** @returns {{ promise: Promise, resolve: Function, reject: Function }} a settle-once deferred. */
      function deferred() {
        let resolvePromise;
        let rejectPromise;
        let settled = false;
        const promise = new Promise((resolve, reject) => {
          resolvePromise = resolve;
          rejectPromise = reject;
        });
        return {
          promise,
          resolve(value) {
            if (settled) return;
            settled = true;
            resolvePromise(value);
          },
          reject(error) {
            if (settled) return;
            settled = true;
            rejectPromise(error);
          },
          get settled() {
            return settled;
          },
        };
      }

      function clearBootTimer() {
        if (state.bootTimer !== null) {
          clearTimeout(state.bootTimer);
          state.bootTimer = null;
        }
      }

      /** @param {Error | undefined} error - rejection, or undefined for success. */
      function settleWaiters(error) {
        const waiters = state.waiters.splice(0);
        for (let index = 0; index < waiters.length; index += 1) {
          if (error === undefined) waiters[index].resolve();
          else waiters[index].reject(error);
        }
      }

      /**
       * Settle one job's public promise at most once and detach its abort listener.
       * @param {object} job - render job.
       * @param {boolean} ok - whether the render succeeded.
       * @param {unknown} value - render result or error.
       */
      function finishJob(job, ok, value) {
        if (job.public.settled) return;
        if (ok) job.public.resolve(value);
        else job.public.reject(value);
        if (typeof job.cleanup === 'function') job.cleanup();
      }

      /** @param {object} outcome - result handed to the pumping loop. */
      function settleActive(outcome) {
        const job = state.active;
        if (job === null) return;
        state.active = null;
        if (job.timer !== null) {
          clearTimeout(job.timer);
          job.timer = null;
        }
        job.result.resolve(outcome);
      }

      /** @param {MessageEvent} event - a window message from the renderer frame. */
      function handleMessage(event) {
        if (typeof window === 'undefined' || event.origin !== window.location.origin) return;
        if (state.frame === null || event.source !== state.frame.contentWindow) return;
        const data = event.data;
        if (data === null || typeof data !== 'object') return;
        if (data.type === 'dsh-plantuml-ready') {
          clearBootTimer();
          state.ready = true;
          settleWaiters();
          return;
        }
        if (data.type === 'dsh-plantuml-boot-error') {
          resetFrame(typeof data.message === 'string' && data.message.length > 0
            ? data.message
            : 'The PlantUML renderer failed to start.');
          return;
        }
        if (data.type !== 'dsh-plantuml-result') return;
        const job = state.active;
        if (job === null || data.id !== job.id) return;
        const files = [];
        if (Array.isArray(data.files)) {
          for (let index = 0; index < data.files.length; index += 1) {
            const file = data.files[index];
            if (file !== null && typeof file === 'object' && typeof file.path === 'string' && file.path.length > 0) {
              files.push({ path: file.path, version: typeof file.version === 'string' ? file.version : '' });
            }
          }
        }
        if (data.ok === true && typeof data.svg === 'string' && data.svg.length > 0) {
          settleActive({ ok: true, svg: data.svg, files });
          return;
        }
        const error = failure(
          'plantuml-render-failed',
          typeof data.error === 'string' && data.error.length > 0 ? data.error : 'PlantUML rendering failed.',
        );
        // A failed render still reports every file it tried to read, so a missing
        // local !include stays watched and creating it can refresh the diagram.
        error.files = files;
        settleActive({ ok: false, error });
      }

      function attachListener() {
        if (state.listener !== null || typeof window === 'undefined') return;
        state.listener = handleMessage;
        window.addEventListener('message', handleMessage);
      }

      function detachListener() {
        if (state.listener === null || typeof window === 'undefined') return;
        window.removeEventListener('message', state.listener);
        state.listener = null;
      }

      /**
       * Drop the current frame and fail everything waiting on it so the next job
       * boots a fresh engine.
       * @param {string} message - printable failure.
       */
      function resetFrame(message) {
        clearBootTimer();
        const frame = state.frame;
        state.frame = null;
        state.ready = false;
        if (frame !== null) frame.remove();
        settleWaiters(failure('plantuml-unavailable', message));
        if (state.active !== null) {
          settleActive({ ok: false, error: failure('plantuml-unavailable', message) });
        }
      }

      function createFrame() {
        if (typeof document === 'undefined') {
          throw failure('plantuml-unavailable', 'The PlantUML renderer cannot be created without a document.');
        }
        attachListener();
        const frame = document.createElement('iframe');
        frame.setAttribute('data-dsh-asciidoc-plantuml', '');
        frame.setAttribute('aria-hidden', 'true');
        frame.setAttribute('tabindex', '-1');
        frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
        frame.src = PLANTUML_RENDERER_PATH;
        state.frame = frame;
        state.ready = false;
        state.bootTimer = setTimeout(() => {
          if (state.frame === frame && !state.ready) {
            resetFrame('The PlantUML renderer did not start in time.');
          }
        }, PLANTUML_BOOT_TIMEOUT_MS);
        const parent = document.body || document.documentElement;
        if (parent === null) {
          throw failure('plantuml-unavailable', 'The page has no container for the PlantUML renderer.');
        }
        parent.appendChild(frame);
      }

      /** @returns {Promise<void>} resolves once the renderer frame is ready. */
      function ensureFrame() {
        if (state.ready && state.frame !== null) return Promise.resolve();
        if (typeof document === 'undefined' || typeof window === 'undefined') {
          return Promise.reject(failure('plantuml-unavailable', 'The PlantUML renderer is unavailable.'));
        }
        const wait = new Promise((resolve, reject) => {
          state.waiters.push({ resolve, reject });
        });
        if (state.frame === null) {
          try {
            createFrame();
          } catch (error) {
            resetFrame(error instanceof Error ? error.message : 'The PlantUML renderer failed to start.');
          }
        }
        return wait;
      }

      /** Dispatch queued renders one at a time. */
      function pump() {
        if (state.pumping) return;
        state.pumping = true;
        (async () => {
          try {
            while (state.queue.length > 0) {
              const job = state.queue.shift();
              if (job.cancelled) continue;
              try {
                await ensureFrame();
              } catch (error) {
                finishJob(job, false, error);
                continue;
              }
              if (job.cancelled) continue;
              state.active = job;
              job.timer = setTimeout(() => {
                if (state.active === job) resetFrame('The PlantUML render timed out.');
              }, PLANTUML_RENDER_TIMEOUT_MS);
              job.result.promise.then((outcome) => {
                if (outcome.ok) finishJob(job, true, { svg: outcome.svg, files: outcome.files });
                else finishJob(job, false, outcome.error);
              });
              try {
                state.frame.contentWindow.postMessage({
                  type: 'dsh-plantuml-render',
                  id: job.id,
                  source: job.source,
                  dark: job.dark,
                  sessionId: job.sessionId,
                  basePath: job.basePath,
                }, window.location.origin);
              } catch (error) {
                resetFrame('The PlantUML renderer could not be reached.');
              }
              await job.result.promise;
            }
          } finally {
            state.pumping = false;
            if (state.queue.length > 0) pump();
          }
        })();
      }

      /**
       * Render one PlantUML source.
       * @param {{ source: string, dark?: boolean, sessionId?: string, basePath?: string, signal?: AbortSignal }} input - render input.
       * @returns {Promise<{ svg: string, files: Array<{ path: string, version: string }> }>} the SVG and read files.
       */
      function render(input) {
        return new Promise((resolve, reject) => {
          const signal = input.signal;
          state.seq += 1;
          const job = {
            id: 'puml-' + state.seq,
            source: typeof input.source === 'string' ? input.source : '',
            dark: input.dark === true,
            sessionId: typeof input.sessionId === 'string' ? input.sessionId : '',
            basePath: typeof input.basePath === 'string' ? input.basePath : '',
            cancelled: false,
            public: deferred(),
            result: deferred(),
            timer: null,
            cleanup: null,
          };
          if (signal !== undefined && signal !== null) {
            if (signal.aborted) {
              reject(abortFailure());
              return;
            }
            if (typeof signal.addEventListener === 'function') {
              const onAbort = () => {
                if (job.cancelled) return;
                job.cancelled = true;
                finishJob(job, false, abortFailure());
              };
              signal.addEventListener('abort', onAbort, { once: true });
              job.cleanup = () => {
                if (typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onAbort);
              };
            }
          }
          job.public.promise.then(resolve, reject);
          state.queue.push(job);
          pump();
        });
      }

      /** Remove the hidden frame and fail every pending render. The service can be reused. */
      function dispose() {
        detachListener();
        clearBootTimer();
        state.ready = false;
        const frame = state.frame;
        state.frame = null;
        if (frame !== null) frame.remove();
        const gone = failure('plantuml-unavailable', 'The PlantUML renderer was disposed.');
        const pending = state.queue.splice(0);
        for (let index = 0; index < pending.length; index += 1) {
          pending[index].cancelled = true;
          finishJob(pending[index], false, gone);
        }
        if (state.active !== null) {
          settleActive({ ok: false, error: gone });
        }
        settleWaiters(gone);
      }

      return { render, dispose };
    }

    const plantUmlRenderer = createPlantUmlRenderer();

    /**
     * Successful diagram HTML shared across conversions. The live editor
     * recreates its include context after every debounce, so a per-conversion
     * cache would rerun every PlantUML diagram while the user types. Each entry
     * also keeps the PlantUML files it read, because a cache hit must keep their
     * watchers registered. Entries are FIFO-bounded because SVG data URLs can be
     * large.
     * @type {Map<string, { html: string, files: Array<{ path: string, version: string }> }>}
     */
    const plantUmlHtmlCache = new Map();
    /** Maximum diagram entries kept across conversions. */
    const PLANTUML_CACHE_MAX_ENTRIES = 64;
    /** Maximum total cached HTML length; one oversized entry is still kept for the next render. */
    const PLANTUML_CACHE_MAX_CHARS = 16 * 1024 * 1024;

    /** Drop cached diagrams after a watched dependency changed; locale and theme use distinct keys. */
    function clearPlantUmlHtmlCache() {
      plantUmlHtmlCache.clear();
    }

    /**
     * Store one rendered diagram and evict the oldest entries past either bound.
     * A hit is moved to the end so the most recently used diagrams survive.
     * @param {Map<string, { html: string, files: Array<{ path: string, version: string }> }>} cache - diagram HTML cache.
     * @param {string} key - cache key.
     * @param {{ html: string, files: Array<{ path: string, version: string }> }} entry - rendered diagram and read files.
     */
    function rememberPlantUmlHtml(cache, key, entry) {
      if (cache.has(key)) cache.delete(key);
      cache.set(key, entry);
      let chars = 0;
      for (const value of cache.values()) {
        if (value !== null && value !== undefined && typeof value.html === 'string') chars += value.html.length;
      }
      while (cache.size > 1 && (cache.size > PLANTUML_CACHE_MAX_ENTRIES || chars > PLANTUML_CACHE_MAX_CHARS)) {
        const oldest = cache.keys().next().value;
        const value = cache.get(oldest);
        cache.delete(oldest);
        if (value !== null && value !== undefined && typeof value.html === 'string') chars -= value.html.length;
      }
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
     * Throw when the conversion was cancelled. Processors are awaited by
     * Asciidoctor, so an abort must surface as a rejection instead of returning
     * stale HTML.
     * @param {AbortSignal | undefined} signal - conversion cancellation.
     */
    function throwIfAborted(signal) {
      if (signal !== undefined && signal !== null && signal.aborted) {
        const error = new Error('The PlantUML conversion was cancelled.');
        error.name = 'AbortError';
        error.code = 'aborted';
        throw error;
      }
    }

    /**
     * Encode SVG text for an `<img>` data URL. Base64 keeps PlantUML's many
     * quotes and angle brackets compact; the text fallback covers environments
     * without btoa.
     * @param {string} svg - SVG document text.
     * @returns {string} a data URL.
     */
    function plantUmlImageUrl(svg) {
      if (typeof btoa === 'function' && typeof TextEncoder !== 'undefined') {
        const bytes = new TextEncoder().encode(svg);
        let binary = '';
        const chunk = 0x8000;
        for (let offset = 0; offset < bytes.length; offset += chunk) {
          binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunk));
        }
        return 'data:image/svg+xml;base64,' + btoa(binary);
      }
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    /**
     * Wrap rendered SVG in the same image block the preview already styles.
     * @param {object} context - conversion context with the locale lookup.
     * @param {string} svg - SVG document text.
     * @returns {string} the image block HTML.
     */
    function plantUmlImageHtml(context, svg) {
      return '<div class="imageblock plantuml-diagram"><div class="content"><img src="'
        + escapeHtmlAttribute(plantUmlImageUrl(svg))
        + '" alt="' + escapeHtmlAttribute(context.t('plantumlAlt'))
        + '" loading="lazy" decoding="async"></div></div>';
    }

    /**
     * @param {string} message - localized diagnostic.
     * @returns {string} an inline diagram error block.
     */
    function plantUmlErrorHtml(message) {
      return '<div class="plantuml-error" role="alert">' + escapeHtmlText(message) + '</div>';
    }

    /**
     * Resolve the real file that owns the current reader position. Included
     * AsciiDoc files use a virtual reader path that the include context maps
     * back to the resolved workspace file.
     * @param {object} context - include context.
     * @param {string | null | undefined} file - reader file, or null for the main document.
     * @returns {string} absolute path used as the PlantUML base.
     */
    function sourceFileFor(context, file) {
      if (typeof file === 'string' && file.length > 0) return context.realPaths.get(file) || file;
      return context.mainPath;
    }

    /**
     * Read one PlantUML source through the Host route.
     * @param {object} context - conversion context.
     * @param {string} from - absolute path of the including AsciiDoc/PlantUML file.
     * @param {string} target - source target as written.
     * @returns {Promise<{ path: string, version: string, text: string }>} source content.
     */
    async function fetchPlantUmlSource(context, from, target) {
      const response = await fetch(PLANTUML_SOURCE_PATH, {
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
            : 'The PlantUML source read failed (' + response.status + ').',
        );
        failure.code = data !== null && typeof data === 'object' && typeof data.code === 'string'
          ? data.code
          : 'http-' + response.status;
        failure.status = response.status;
        if (data !== null && typeof data === 'object') {
          if (typeof data.path === 'string' && data.path.length > 0) failure.path = data.path;
          if (typeof data.version === 'string') failure.version = data.version;
        }
        throw failure;
      }
      if (data === null || typeof data !== 'object' || data.ok !== true
        || typeof data.path !== 'string' || typeof data.text !== 'string') {
        throw new Error('The PlantUML source read returned no content.');
      }
      return {
        path: data.path,
        version: typeof data.version === 'string' ? data.version : '',
        text: data.text,
      };
    }

    /**
     * Map a PlantUML source read failure to localized wording.
     * @param {object} context - conversion context.
     * @param {string} target - target as written.
     * @param {unknown} error - thrown failure.
     * @returns {string} the diagnostic for the diagram placeholder.
     */
    function plantUmlSourceFailure(context, target, error) {
      const code = error !== null && error !== undefined && typeof error === 'object' && typeof error.code === 'string'
        ? error.code
        : '';
      if (code === 'not-found') return context.t('plantumlMissing', { target });
      if (code === 'outside-workspace') return context.t('plantumlOutside', { target });
      if (code === 'unsupported-file') return context.t('plantumlUnsupported', { target });
      if (code === 'too-large') return context.t('plantumlTooLarge', { target });
      if (code === 'unsupported-target') return context.t('plantumlRemote', { target });
      return context.t('plantumlReadFailed', { target, message: messageOf(error) });
    }

    /**
     * Record one file the conversion should keep watched, including a missing
     * one whose current state is represented by the empty version token.
     * @param {object} context - conversion context.
     * @param {unknown} path - resolved path reported by the Host.
     * @param {unknown} version - current version, when known.
     */
    function watchFile(context, path, version) {
      if (typeof path !== 'string' || path.length === 0) return;
      context.files.set(path, typeof version === 'string' ? version : '');
    }

    /**
     * Normalize the watched files carried by a renderer result or failure object.
     * @param {unknown} files - candidate `{ path, version }` array.
     * @returns {Array<{ path: string, version: string }>} normalized watched files.
     */
    function watchedFileList(files) {
      const out = [];
      if (!Array.isArray(files)) return out;
      for (const file of files) {
        if (file !== null && file !== undefined && typeof file === 'object'
          && typeof file.path === 'string' && file.path.length > 0) {
          out.push({ path: file.path, version: typeof file.version === 'string' ? file.version : '' });
        }
      }
      return out;
    }

    /**
     * Record the watched files carried by a renderer result or failure object.
     * @param {object} context - conversion context.
     * @param {unknown} files - candidate `{ path, version }` array.
     */
    function watchFileList(context, files) {
      for (const file of watchedFileList(files)) watchFile(context, file.path, file.version);
    }

    /**
     * Keep a failed include or PlantUML source on the watch list when the Host
     * could still name its resolved target. A later creation or replacement then
     * triggers another conversion instead of leaving a stale placeholder.
     * @param {object} context - conversion context.
     * @param {unknown} error - thrown Host failure.
     */
    function watchFailedFile(context, error) {
      if (error === null || error === undefined || typeof error !== 'object') return;
      watchFile(context, error.path, typeof error.version === 'string' ? error.version : '');
    }

    /**
     * Render one diagram through the per-conversion renderer (normally the
     * hidden iframe, or a test double) and return the finished block HTML.
     * Successful source/theme/base entries are reused across conversions while
     * the shared cache survives, and identical diagrams deduplicate inside one
     * conversion too. Failures are not cached because a missing local include can
     * appear at any time.
     * @param {object} context - conversion context.
     * @param {string} source - PlantUML source.
     * @param {string} basePath - absolute path local `!include` paths resolve from.
     * @returns {Promise<string>} the image or error block HTML.
     */
    async function renderPlantUmlDiagram(context, source, basePath) {
      throwIfAborted(context.signal);
      const text = typeof source === 'string' ? source : '';
      if (text.trim().length === 0) return plantUmlErrorHtml(context.t('plantumlNoSource'));
      const cacheKey = [
        context.sessionId,
        context.dark ? 'dark' : 'light',
        context.t('plantumlAlt'),
        basePath,
        text,
      ].join('\n');
      const cached = context.plantumlCache.get(cacheKey);
      if (cached !== undefined && cached !== null && typeof cached.html === 'string') {
        // A cache hit skips the renderer, so re-register the files the original
        // render read or their watchers would silently disappear.
        for (const file of Array.isArray(cached.files) ? cached.files : []) {
          watchFile(context, file.path, file.version);
        }
        rememberPlantUmlHtml(context.plantumlCache, cacheKey, cached);
        return cached.html;
      }
      let html;
      let cacheEntry = null;
      try {
        const result = await context.plantumlRenderer({
          source: text,
          dark: context.dark === true,
          sessionId: context.sessionId,
          basePath,
          signal: context.signal,
        });
        throwIfAborted(context.signal);
        const readFiles = watchedFileList(result !== null && typeof result === 'object' ? result.files : undefined);
        for (const file of readFiles) watchFile(context, file.path, file.version);
        if (result === null || typeof result !== 'object' || typeof result.svg !== 'string' || result.svg.length === 0) {
          throw new Error(context.t('plantumlUnavailable'));
        }
        html = plantUmlImageHtml(context, result.svg);
        cacheEntry = { html, files: readFiles };
      } catch (error) {
        if (context.signal !== undefined && context.signal !== null && context.signal.aborted) throw error;
        watchFileList(context, error !== null && typeof error === 'object' ? error.files : undefined);
        const message = messageOf(error) || context.t('plantumlUnavailable');
        html = plantUmlErrorHtml(context.t('plantumlFailed', { message }));
      }
      if (cacheEntry !== null) rememberPlantUmlHtml(context.plantumlCache, cacheKey, cacheEntry);
      return html;
    }

    /**
     * Create per-conversion include and diagram state.
     * @param {string} sessionId - authorizing session.
     * @param {string} mainPath - absolute path of the main document.
     * @param {Function | undefined} t - locale lookup.
     * @param {AbortSignal | undefined} signal - cancellation.
     * @param {{ dark?: boolean, plantumlRenderer?: Function, plantumlCache?: Map<string, object> } | undefined} options - theme, renderer, and cache overrides.
     * @returns {object} conversion context.
     */
    function createIncludeContext(sessionId, mainPath, t, signal, options) {
      const fallback = (key, params) => {
        let text = EN[key] || key;
        if (params !== undefined && params !== null) {
          for (const name of Object.keys(params)) {
            text = text.split('{' + name + '}').join(String(params[name]));
          }
        }
        return text;
      };
      const settings = options !== null && options !== undefined && typeof options === 'object' ? options : {};
      const renderer = typeof settings.plantumlRenderer === 'function'
        ? settings.plantumlRenderer
        : (input) => plantUmlRenderer.render(input);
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
        dark: settings.dark === true,
        plantumlRenderer: renderer,
        plantumlCache: settings.plantumlCache !== null && settings.plantumlCache !== undefined
          && typeof settings.plantumlCache.get === 'function' && typeof settings.plantumlCache.set === 'function'
          ? settings.plantumlCache
          : new Map(),
      };
    }

    /**
     * Register the async include, PlantUML block, and PlantUML block-macro
     * processors for one conversion.
     * @param {object} context - conversion state.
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

        // [plantuml, target, format] with ---- / .... / -- delimiters.
        this.block(function () {
          this.named('plantuml');
          this.onContext('listing', 'literal', 'open');
          this.positionalAttributes('target', 'format');
          this.process(async function (parent, reader, attributes) {
            const source = await reader.read();
            throwIfAborted(context.signal);
            const basePath = sourceFileFor(context, reader.file);
            const html = await renderPlantUmlDiagram(context, source, basePath);
            return this.createBlock(parent, 'pass', html);
          });
        });

        // plantuml::diagram.puml[format=svg]
        this.blockMacro(function () {
          this.named('plantuml');
          this.process(async function (parent, target, attributes) {
            const cleanTarget = String(target).replace(/`/g, "'").replace(/\r?\n/g, ' ');
            if (cleanTarget.length === 0) {
              return this.createBlock(parent, 'pass', plantUmlErrorHtml(context.t('plantumlNoSource')));
            }
            if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^data:/i.test(target)) {
              return this.createBlock(
                parent,
                'pass',
                plantUmlErrorHtml(context.t('plantumlRemote', { target: cleanTarget })),
              );
            }
            // At parse time the current reader cursor is the block macro line,
            // even when an AsciiDoc include put that line into a virtual file.
            const current = parent !== null && parent !== undefined && parent.document !== undefined
              ? parent.document.reader
              : null;
            const readerFile = current !== null && current !== undefined
              && typeof current.file === 'string' && current.file.length > 0
              ? current.file
              : null;
            const from = sourceFileFor(context, readerFile);
            let loaded;
            try {
              loaded = await fetchPlantUmlSource(context, from, target);
            } catch (error) {
              if (context.signal !== undefined && context.signal !== null && context.signal.aborted) throw error;
              watchFailedFile(context, error);
              return this.createBlock(
                parent,
                'pass',
                plantUmlErrorHtml(plantUmlSourceFailure(context, cleanTarget, error)),
              );
            }
            throwIfAborted(context.signal);
            watchFile(context, loaded.path, loaded.version);
            const html = await renderPlantUmlDiagram(context, loaded.text, loaded.path);
            return this.createBlock(parent, 'pass', html);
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
        if (data !== null && typeof data === 'object') {
          if (typeof data.path === 'string' && data.path.length > 0) failure.path = data.path;
          if (typeof data.version === 'string') failure.version = data.version;
        }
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
        watchFailedFile(context, error);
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
     * @param {{ sessionId: string, mainPath: string, t: Function, signal?: AbortSignal, dark?: boolean, plantumlRenderer?: Function, plantumlCache?: Map<string, object> } | null} include - include context.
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
        context = createIncludeContext(include.sessionId, include.mainPath, include.t, include.signal, {
          dark: include.dark === true,
          plantumlRenderer: include.plantumlRenderer,
          plantumlCache: include.plantumlCache,
        });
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
     * @param {number} includeRevision - changes when an included or PlantUML source file version changes.
     * @param {boolean} dark - whether the active DSH theme is dark.
     * @returns {{ html: string, error: Error | null, source: string | null, includeFiles: Array<{ path: string, version: string }>, includeRoots: Record<string, number>, pending: boolean }} state.
     */
    function useConvertedHtml(text, enabled, delayMs, withSourceMap, includeSession, includeMain, includeT, includeRevision, dark) {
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
            ? {
              sessionId: includeSession,
              mainPath: includeMain,
              t: includeT,
              signal: controller.signal,
              dark: dark === true,
              plantumlCache: plantUmlHtmlCache,
            }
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
      }, [text, enabled, delayMs, withSourceMap, includeSession, includeMain, includeT, includeRevision, dark]);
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
            if (anchor === null && typeof node.getAttribute === 'function'
              && typeof node.localName === 'string' && node.localName.toLowerCase() === 'a') {
              anchor = node;
            }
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
        article.replaceChildren(clean);
        decorate(article);
      }, [html]);

      return h('div', { ref: hostRef, 'data-asciidoc-document': '' });
    }

    /**
     * Component-encode one file address segment, matching DSH's file-address
     * grammar. A literal `#`, `?`, or `%` would otherwise truncate or corrupt
     * the address before the resource provider parses it.
     * @param {string} segment - one id or path segment.
     * @returns {string} the encoded segment.
     */
    function encodeFileAddressSegment(segment) {
      return encodeURIComponent(String(segment)).replace(/%3A/gi, ':');
    }

    /**
     * Build the resource address of a file read through one session.
     * @param {string} session - session id.
     * @param {string} path - absolute or workspace-relative file path.
     * @returns {string} the component-encoded `dsh-resource://file/session/...` address.
     */
    function sessionFileAddress(session, path) {
      const normalized = String(path).replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
      const encodedPath = normalized.split('/').map(encodeFileAddressSegment).join('/');
      return 'dsh-resource://file/session/' + encodeFileAddressSegment(session) + '/' + encodedPath;
    }

    /**
     * Observe one included file's resource version so the preview re-renders when
     * the file changes or disappears. A failed resource reports the empty state,
     * which distinguishes deletion from its retained last version. Renders nothing.
     * @param {object} props - session, included file, the resource hook, and version callback.
     * @returns {null} no DOM.
     */
    function IncludeWatch({ session, file, useResource, onVersion }) {
      const address = sessionFileAddress(session, file.path);
      const meta = useResource(address);
      const value = meta !== null && meta !== undefined ? meta.value : undefined;
      const failure = meta !== null && meta !== undefined ? meta.failure : undefined;
      const live = failure === undefined || failure === null
        ? value !== undefined && value !== null && typeof value.version === 'string' && value.version.length > 0
        : false;
      // null means the first frame has not arrived yet; '' means the resource is
      // currently unavailable (missing, failed stat, or outside its provider).
      const version = failure !== undefined && failure !== null ? '' : (live ? value.version : null);
      const onVersionRef = React.useRef(onVersion);
      onVersionRef.current = onVersion;
      React.useEffect(() => {
        if (version === null) return;
        onVersionRef.current(file.path, version);
      }, [file.path, version]);
      return null;
    }

    /**
     * Watch every file an include expansion read or tried to read.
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
    function ReadOnlyDocument({ text, t, sessionId, resourceAddress, useResource, dark }) {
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
        dark === true,
      );
      React.useEffect(() => {
        for (const file of rendered.includeFiles) knownIncludes.current.set(file.path, file.version);
      }, [rendered.includeFiles]);
      const onIncludeVersion = React.useCallback((path, version) => {
        if (knownIncludes.current.get(path) === version) return;
        knownIncludes.current.set(path, version);
        clearPlantUmlHtmlCache();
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
     * Decode the path carried by a session file address. This is the fallback
     * anchor for local PlantUML `!include` paths before metadata arrives, or
     * when the provider does not report an absolute path.
     * @param {string} address - `dsh-resource://file/session/<id>/<path>`.
     * @returns {string | undefined} the decoded path.
     */
    function pathOfAddress(address) {
      if (typeof address !== 'string') return undefined;
      const match = /^dsh-resource:\/\/file\/session\/[^/]+\/(.*)$/.exec(address);
      if (match === null || match[1].length === 0) return undefined;
      try {
        return match[1].split('/').map((segment) => decodeURIComponent(segment)).join('/');
      } catch (error) {
        return undefined;
      }
    }

    /**
     * Whether the current DSH theme resolves to the dark palette.
     * @returns {boolean} true in dark mode.
     */
    function readDarkTheme() {
      const theme = runtimeCtx !== null && typeof runtimeCtx === 'object' ? runtimeCtx.theme : undefined;
      if (theme !== undefined && theme !== null && typeof theme.getTheme === 'function') {
        try {
          const snapshot = theme.getTheme();
          if (snapshot !== null && snapshot !== undefined
            && snapshot.active !== null && snapshot.active !== undefined
            && typeof snapshot.active.colorScheme === 'string') {
            return snapshot.active.colorScheme === 'dark';
          }
        } catch (error) {
          // Fall through to the document marker.
        }
      }
      return typeof document !== 'undefined' && document.body !== null
        && typeof document.body.hasAttribute === 'function'
        && document.body.hasAttribute('data-ds-dark-theme');
    }

    /**
     * Subscribe a preview component to the DSH theme color scheme so PlantUML
     * diagrams re-render when the palette switches.
     * @returns {boolean} true in dark mode.
     */
    function useDarkTheme() {
      const [dark, setDark] = React.useState(readDarkTheme);
      React.useEffect(() => {
        const ctx = runtimeCtx;
        if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') {
          setDark(readDarkTheme());
          return undefined;
        }
        const update = () => setDark(readDarkTheme());
        const dispose = ctx.on('theme/change', update);
        update();
        return () => {
          if (typeof dispose === 'function') dispose();
        };
      }, []);
      return dark;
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
        if (data !== null && typeof data === 'object') {
          if (typeof data.path === 'string' && data.path.length > 0) failure.path = data.path;
          if (typeof data.version === 'string') failure.version = data.version;
        }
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
      const { tab, edit, sessionId, resourceAddress, useResource, t, dark } = props;
      const meta = useResource(resourceAddress);
      const value = meta !== null && meta !== undefined ? meta.value : undefined;
      const absolutePath = value !== undefined && value !== null && typeof value.absolutePath === 'string'
        ? value.absolutePath
        : undefined;
      const observedVersion = value !== undefined && value !== null && typeof value.version === 'string'
        ? value.version
        : undefined;
      // The workspace provider reports the complete file size when the backend
      // knows it. Refuse an oversize edit before downloading the bytes; the
      // read result still checks the size as a fallback for providers without it.
      const declaredBytes = value !== undefined && value !== null && typeof value.bytes === 'number'
        ? value.bytes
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
        dark === true,
      );
      React.useEffect(() => {
        for (const file of converted.includeFiles) knownIncludes.current.set(file.path, file.version);
      }, [converted.includeFiles]);
      const onIncludeVersion = React.useCallback((path, version) => {
        if (knownIncludes.current.get(path) === version) return;
        knownIncludes.current.set(path, version);
        clearPlantUmlHtmlCache();
        setIncludeRevision((current) => current + 1);
      }, []);
      const lineCount = React.useMemo(
        () => (edit.text.length === 0 ? 0 : edit.text.split('\n').length),
        [edit.text],
      );

      // Read the whole file when the action enters edit mode.
      React.useEffect(() => {
        if (edit.phase !== 'loading' || absolutePath === undefined) return undefined;
        if (declaredBytes !== undefined && declaredBytes > MAX_EDIT_BYTES) {
          updateEdit(tab.id, {
            phase: 'error',
            saving: false,
            error: t('tooLarge'),
            errorKind: 'load',
          });
          return undefined;
        }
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
      }, [edit.phase, absolutePath, session, sessionId, tab.id, declaredBytes]);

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
        // The Save button is disabled while clean, but Ctrl+S reaches this path
        // directly; do not rewrite the file and churn its version for no change.
        if (force !== true && !current.dirty) return;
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
                'aria-busy': converted.pending ? 'true' : 'false',
              },
                converted.error !== null
                  ? h('p', { style: MESSAGE_STYLE, role: 'alert' }, t('failed'))
                  : h('div', null,
                    converted.pending
                      ? h('p', { style: MESSAGE_STYLE, role: 'status' }, t('rendering'))
                      : null,
                    h(ShadowDocument, { html: converted.html, onSource }),
                  ),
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
      const label = edit.active
        ? t('backToPreview')
        : (typeof props.editLabel === 'string' && props.editLabel.length > 0 ? props.editLabel : t('edit'));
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
     * The PlantUML viewer's Edit toggle; it shares the edit state machinery and
     * only localizes the tooltip for the non-editing state.
     * @param {object} props - the slot's locale `t` and tab hook.
     * @returns {React.ReactElement} the same toolbar button with PlantUML wording.
     */
    function PlantUmlEditAction(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => EN[key] || key;
      return h(EditAction, { ...props, editLabel: t('plantumlEdit') });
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
      const dark = useDarkTheme();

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
            dark,
          })
          : h(ReadOnlyDocument, {
            text,
            t,
            sessionId: props.sessionId,
            resourceAddress: props.resourceAddress,
            useResource: props.useResource,
            dark,
          }),
      );
    }

    /**
     * Render one PlantUML source file through the shared hidden iframe and
     * return its image block together with the files it read.
     * @param {{ source: string, sessionId: string, mainPath: string, t: Function, signal?: AbortSignal, dark?: boolean, plantumlRenderer?: Function, plantumlCache?: Map<string, object> }} input - render input.
     * @returns {Promise<{ html: string, files: Array<{ path: string, version: string }> }>} image block HTML and watched files.
     */
    async function renderPlantUmlDocument(input) {
      const context = createIncludeContext(input.sessionId, input.mainPath, input.t, input.signal, {
        dark: input.dark === true,
        plantumlRenderer: input.plantumlRenderer,
        plantumlCache: input.plantumlCache,
      });
      const html = await renderPlantUmlDiagram(context, input.source, input.mainPath);
      return {
        html,
        files: Array.from(context.files, ([path, version]) => ({ path, version })),
      };
    }

    /**
     * Render a directly opened PlantUML source. The renderer becomes available
     * only after the preview owner supplies the file's bytes and Host path; a
     * revision bump re-renders after a watched local `!include` changes.
     * @param {string | null} source - decoded UTF-8 PlantUML source.
     * @param {string | undefined} sessionId - authorizing session.
     * @param {string | undefined} mainPath - absolute path of the PlantUML file.
     * @param {Function} t - locale lookup.
     * @param {boolean} dark - whether the active theme is dark.
     * @param {number} revision - changes after a watched dependency version changes.
     * @returns {{ html: string, files: Array<{ path: string, version: string }>, pending: boolean }} render state.
     */
    function usePlantUmlDocument(source, sessionId, mainPath, t, dark, revision) {
      const [state, setState] = React.useState({ html: '', files: [], pending: true });
      React.useEffect(() => {
        if (typeof source !== 'string' || source.trim().length === 0
          || typeof sessionId !== 'string' || sessionId.length === 0
          || typeof mainPath !== 'string' || mainPath.length === 0) {
          return undefined;
        }
        let cancelled = false;
        const controller = new AbortController();
        setState((current) => ({ html: current.html, files: current.files, pending: true }));
        renderPlantUmlDocument({
          source,
          sessionId,
          mainPath,
          t,
          signal: controller.signal,
          dark: dark === true,
          plantumlCache: plantUmlHtmlCache,
        }).then(
          (result) => {
            if (cancelled) return;
            setState({ html: result.html, files: result.files, pending: false });
          },
          (error) => {
            if (cancelled) return;
            setState({
              html: plantUmlErrorHtml(t('plantumlFailed', {
                message: messageOf(error) || t('plantumlUnavailable'),
              })),
              files: [],
              pending: false,
            });
          },
        );
        return () => {
          cancelled = true;
          controller.abort();
        };
      }, [source, sessionId, mainPath, t, dark, revision]);
      return state;
    }

    /**
     * The split editor for a directly opened PlantUML source: a textarea beside
     * the live diagram. File loading, saving, conflict handling, layout, and
     * status mirror AsciiDocEditor; only the preview renderer differs.
     * @param {object} props - tab, edit state, session, path, observed version, locale `t`.
     * @returns {React.ReactElement} the editor surface.
     */
    function PlantUmlEditor(props) {
      const { tab, edit, sessionId, resourceAddress, useResource, t, dark } = props;
      const meta = useResource(resourceAddress);
      const value = meta !== null && meta !== undefined ? meta.value : undefined;
      const absolutePath = value !== undefined && value !== null && typeof value.absolutePath === 'string'
        ? value.absolutePath
        : undefined;
      const observedVersion = value !== undefined && value !== null && typeof value.version === 'string'
        ? value.version
        : undefined;
      // The workspace provider reports the complete file size when the backend
      // knows it. Refuse an oversize edit before downloading the bytes; the
      // read result still checks the size as a fallback for providers without it.
      const declaredBytes = value !== undefined && value !== null && typeof value.bytes === 'number'
        ? value.bytes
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
      const [includeRevision, setIncludeRevision] = React.useState(0);
      const knownIncludes = React.useRef(new Map());
      const mainPath = absolutePath !== undefined
        ? absolutePath
        : (edit.phase === 'ready' && edit.path.length > 0 ? edit.path : pathOfAddress(resourceAddress));
      const [previewSource, setPreviewSource] = React.useState(edit.phase === 'ready' ? edit.text : '');
      const wasPreviewing = React.useRef(false);
      const livePreview = edit.phase === 'ready' && mode !== 'edit';
      React.useEffect(() => {
        if (!livePreview) {
          wasPreviewing.current = false;
          return undefined;
        }
        if (!wasPreviewing.current) {
          wasPreviewing.current = true;
          setPreviewSource(edit.text);
          return undefined;
        }
        const timer = setTimeout(() => setPreviewSource(edit.text), 220);
        return () => clearTimeout(timer);
      }, [edit.text, livePreview]);
      const rendered = usePlantUmlDocument(
        livePreview ? previewSource : null,
        session,
        mainPath,
        t,
        dark,
        includeRevision,
      );
      const previewEmpty = edit.text.trim().length === 0;
      const previewUpdating = livePreview
        && !previewEmpty
        && (rendered.pending || previewSource !== edit.text);
      React.useEffect(() => {
        for (const file of rendered.files) knownIncludes.current.set(file.path, file.version);
      }, [rendered.files]);
      const onIncludeVersion = React.useCallback((path, version) => {
        if (knownIncludes.current.get(path) === version) return;
        knownIncludes.current.set(path, version);
        clearPlantUmlHtmlCache();
        setIncludeRevision((current) => current + 1);
      }, []);
      const lineCount = React.useMemo(
        () => (edit.text.length === 0 ? 0 : edit.text.split('\n').length),
        [edit.text],
      );

      // Read the whole file when the action enters edit mode.
      React.useEffect(() => {
        if (edit.phase !== 'loading' || absolutePath === undefined) return undefined;
        if (declaredBytes !== undefined && declaredBytes > MAX_EDIT_BYTES) {
          updateEdit(tab.id, {
            phase: 'error',
            saving: false,
            error: t('tooLarge'),
            errorKind: 'load',
          });
          return undefined;
        }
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
      }, [edit.phase, absolutePath, session, sessionId, tab.id, declaredBytes]);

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

      // Focus the source once it is ready.
      React.useEffect(() => {
        if (edit.phase !== 'ready') return;
        const textarea = textareaRef.current;
        if (textarea !== null) textarea.focus();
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
        // The Save button is disabled while clean, but Ctrl+S reaches this path
        // directly; do not rewrite the file and churn its version for no change.
        if (force !== true && !current.dirty) return;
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
        'data-plantuml-editor': '',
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
          h('div', { className: 'dsh-adoc-seg', role: 'group', 'aria-label': t('plantumlEditorTitle') },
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
                  'aria-label': t('plantumlEditorTitle'),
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
                'aria-busy': previewUpdating ? 'true' : 'false',
              },
                previewEmpty
                  ? h('p', { style: MESSAGE_STYLE }, t('plantumlEmpty'))
                  : h('div', null,
                    previewUpdating
                      ? h('p', { style: MESSAGE_STYLE, role: 'status' }, t('plantumlRendering'))
                      : null,
                    h('div', { style: { display: rendered.html.length === 0 ? 'none' : 'block' } },
                      h(ShadowDocument, { html: rendered.html }),
                    ),
                  ),
              )
              : null,
          )
          : null,
        ready
          ? h(IncludeWatchers, {
            session,
            files: rendered.files,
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
     * Read-only direct view of a `.puml`/`.plantuml`/`.iuml`/`.pu` file. The
     * preview owner supplies complete UTF-8 bytes; the local PlantUML engine
     * renders them into the same sanitized shadow document used for diagrams
     * inside AsciiDoc. Plain text stays available in the viewer menu.
     * @param {object} props - document content, resource hooks, theme, and locale `t`.
     * @returns {React.ReactElement} the rendered diagram or its status message.
     */
    function PlantUmlViewer(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => EN[key] || key;
      const dark = props.dark === true;
      const meta = props.useResource(props.resourceAddress);
      const value = meta !== null && meta !== undefined ? meta.value : undefined;
      const absolutePath = value !== undefined && value !== null
        && typeof value.absolutePath === 'string' && value.absolutePath.length > 0
        ? value.absolutePath
        : undefined;
      const mainPath = absolutePath !== undefined ? absolutePath : pathOfAddress(props.resourceAddress);
      const session = sessionOfAddress(props.resourceAddress) || props.sessionId;
      const data = props.content !== undefined && props.content !== null && props.content.kind === 'bytes'
        ? props.content.data
        : undefined;
      const decoded = React.useMemo(() => {
        if (data === undefined) return { state: 'loading' };
        try {
          return { state: 'ready', text: new TextDecoder('utf-8', { fatal: true }).decode(data) };
        } catch (error) {
          return { state: 'error' };
        }
      }, [data]);
      const [revision, setRevision] = React.useState(0);
      const knownFiles = React.useRef(new Map());
      const rendered = usePlantUmlDocument(
        decoded.state === 'ready' ? decoded.text : null,
        session,
        mainPath,
        t,
        dark,
        revision,
      );
      React.useEffect(() => {
        for (const file of rendered.files) knownFiles.current.set(file.path, file.version);
      }, [rendered.files]);
      const onFileVersion = React.useCallback((path, version) => {
        if (knownFiles.current.get(path) === version) return;
        knownFiles.current.set(path, version);
        clearPlantUmlHtmlCache();
        setRevision((current) => current + 1);
      }, []);
      const wrapper = {
        style: WRAPPER_STYLE,
        'data-plantuml-preview': '',
      };
      if (decoded.state === 'error') {
        return h('div', { ...wrapper, role: 'alert' },
          h('p', { style: MESSAGE_STYLE }, t('plantumlNotText')));
      }
      if (decoded.state === 'loading') {
        return h('div', { ...wrapper, 'aria-busy': 'true' },
          h('p', { style: MESSAGE_STYLE }, t('plantumlRendering')));
      }
      if (decoded.text.trim().length === 0) {
        return h('div', wrapper,
          h('p', { style: MESSAGE_STYLE }, t('plantumlEmpty')));
      }
      const showRendering = rendered.pending && rendered.html.length === 0;
      return h('div', { ...wrapper, 'aria-busy': rendered.pending ? 'true' : 'false' },
        h(IncludeWatchers, {
          session,
          files: rendered.files,
          useResource: props.useResource,
          onVersion: onFileVersion,
        }),
        showRendering ? h('p', { style: MESSAGE_STYLE }, t('plantumlRendering')) : null,
        h('div', { style: { display: rendered.html.length === 0 ? 'none' : 'block' } },
          h(ShadowDocument, { html: rendered.html }),
        ),
      );
    }

    /**
     * The direct PlantUML document body: the read-only diagram view by default,
     * the split editor when the header toggle is active. Mirrors AsciiDocBody's
     * tab-disposal cleanup and dark-theme subscription.
     * @param {object} props - the preview owner's content, hooks, and locale `t`.
     * @returns {React.ReactElement} the viewer or split editor.
     */
    function PlantUmlDocument(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => EN[key] || key;
      const { tab } = props.useTabInfo();
      const edit = useEditState(tab.id);
      const dark = useDarkTheme();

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
          ? h(PlantUmlEditor, {
            tab,
            edit,
            sessionId: props.sessionId,
            resourceAddress: props.resourceAddress,
            useResource: props.useResource,
            t,
            dark,
          })
          : h(PlantUmlViewer, {
            content: props.content,
            t,
            sessionId: props.sessionId,
            resourceAddress: props.resourceAddress,
            useResource: props.useResource,
            dark,
          }),
      );
    }

    /**
     * Register the dictionaries, the AsciiDoc and PlantUML renderers, their keyed
     * bodies, and their header Edit toggles.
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
      ctx.effect(
        () => ctx.documentPreviews.register({
          id: PLANTUML_ID,
          extensions: PLANTUML_EXTENSIONS,
          priority: 'extension',
          title: () => t('plantumlViewer'),
          loading: 'bytes-complete',
          wrap: false,
        }),
        'asciidoc-preview: PlantUML document renderer',
      );
      ctx.effect(
        () => ctx.slots.inject('sidebar.right.tab.document', () => ctx.slots.register(
          { name: 'sidebar.right.tab.document', key: PLANTUML_ID, locale: NS },
          PlantUmlDocument,
        )),
        'asciidoc-preview: PlantUML document body',
      );
      ctx.effect(
        () => ctx.slots.inject('sidebar.right.tab.document.action', () => ctx.slots.register(
          { name: 'sidebar.right.tab.document.action', key: PLANTUML_ID, locale: NS },
          PlantUmlEditAction,
        )),
        'asciidoc-preview: PlantUML edit action',
      );
      ctx.effect(
        () => () => {
          plantUmlRenderer.dispose();
          clearPlantUmlHtmlCache();
        },
        'asciidoc-preview: PlantUML renderer',
      );
    }

    return {
      inject: ['slots', 'locale', 'documentPreviews', 'remote', 'remote.workspaceFiles', 'theme'],
      apply,
      __test: {
        convertSource,
        renderPlantUmlDocument,
        sanitize,
        sessionFileAddress,
        parseIncludeFilters,
        splitIncludeLines,
        filterLinesByLinenos,
        filterLinesByTags,
      },
    };
  },
});
