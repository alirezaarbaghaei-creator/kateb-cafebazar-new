import DOMPurify from 'dompurify';

/**
 * Shared helpers for letter bodies.
 *
 * Letters historically stored plain text (paragraphs separated by \n). With the
 * rich-text editor, bodies are stored as HTML. These helpers keep every consumer
 * (view, copy/share, PDF, Word, print) working with both formats.
 */

/** Tags the rich editor may produce / that are safe to render and export. */
const ALLOWED_TAGS = [
  'p', 'br', 'span', 'div', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
  'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'hr', 'a',
  'pre', 'code', 'mark', 'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col',
];

const ALLOWED_ATTR = ['style', 'class', 'title', 'href', 'target', 'rel', 'colspan', 'rowspan', 'dir', 'data-color', 'data-sigs', 'data-lh', 'src', 'alt', 'width', 'height'];

/** True when the content contains HTML tags (new rich format). */
export function looksLikeHtml(value: string): boolean {
  return /<(?:p|br|span|div|strong|b|em|i|u|s|h[1-4]|ul|ol|li|blockquote|hr|a|mark|table|thead|tbody|tr|th|td)\b[^>]*>/i.test(value);
}

/** True when the content contains entity-encoded HTML tags (e.g. &lt;p&gt;). */
function looksLikeEscapedHtml(value: string): boolean {
  return /&lt;(?:p|br|span|div|strong|b|em|i|u|h[1-4]|ul|ol|li|table|thead|tbody|tr|th|td)\b/i.test(value);
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

/** Strip markdown fences, full-document wrappers, and decode escaped HTML if needed. */
export function normalizeRichHtml(raw: string): string {
  if (!raw?.trim()) return '';

  let cleaned = raw.trim();

  // Strip surrounding markdown code fences like ```html ... ``` or ``` ... ```
  cleaned = cleaned
    .replace(/^```(?:html|htm|xml)?\s*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();

  // Strip standalone "html" language label if LLM emitted it on the first line
  if (/^html\s*\r?\n\s*</i.test(cleaned)) {
    cleaned = cleaned.replace(/^html\s*\r?\n/i, '').trim();
  }

  // Unescape entity-encoded HTML (e.g. &lt;p&gt;...&lt;/p&gt;)
  if (!looksLikeHtml(cleaned) && looksLikeEscapedHtml(cleaned)) {
    cleaned = decodeHtmlEntities(cleaned);
  }

  // If LLM wrapped HTML inside <pre><code>...</code></pre>, unwrap it
  const preCodeMatch = cleaned.match(/^<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>$/i);
  if (preCodeMatch) {
    const inner = decodeHtmlEntities(preCodeMatch[1]).trim();
    if (looksLikeHtml(inner)) {
      cleaned = inner;
    }
  }

  // If LLM returned a full HTML document, extract only <body> content and strip <style>/<script>
  cleaned = cleaned
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '');
  const bodyMatch = cleaned.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    cleaned = bodyMatch[1].trim();
  } else {
    cleaned = cleaned
      .replace(/<!DOCTYPE[^>]*>/gi, '')
      .replace(/<\/?(?:html|head|meta|title|body)[^>]*>/gi, '')
      .trim();
  }

  return sanitizeLetterHtml(looksLikeHtml(cleaned) ? cleaned : plainTextToHtml(cleaned));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Converts a legacy plain-text body into simple HTML paragraphs. */
export function plainTextToHtml(text: string): string {
  const paragraphs = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  if (paragraphs.length === 1 && !paragraphs[0].includes('\n')) {
    return `<p>${escapeHtml(text)}</p>`;
  }
  return paragraphs
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/** Sanitizes letter HTML before rendering / exporting it. */
export function sanitizeLetterHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|data:image\/(?:png|jpeg|jpg|webp);base64,)/i,
  });
}

/** Returns the letter body as plain text (for copy / share / legacy PDF). */
export function htmlToPlainText(content: string): string {
  if (!looksLikeHtml(content)) return content;

  const withBreaks = content
    .replace(/<\/(th|td)>\s*<(th|td)\b/gi, ' | <$2')
    .replace(/<\/(p|h1|h2|h3|h4|li|blockquote|div|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n');

  const holder = document.createElement('div');
  holder.innerHTML = sanitizeLetterHtml(withBreaks);
  const text = holder.textContent ?? '';
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Renders an anonymized template preview as rich HTML (tables, bold, colors,
 * alignment preserved) while styling `{{field}}` placeholders as inline pills.
 */
export function renderTemplatePreviewHtml(sampleContent: string): string {
  if (!sampleContent?.trim()) {
    return '<p>پیش‌نمایشی موجود نیست</p>';
  }
  const baseHtml = normalizeRichHtml(sampleContent);

  // Replace {{...}} tokens only in text segments outside HTML tags
  const highlighted = baseHtml
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (segment.startsWith('<')) return segment;
      return segment.replace(
        /\{\{([^}]+)\}\}/g,
        '<span class="kateb-field-placeholder">$1</span>',
      );
    })
    .join('');

  return sanitizeLetterHtml(highlighted);
}
