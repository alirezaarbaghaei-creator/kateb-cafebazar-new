/**
 * Converts ASCII (0-9) and Arabic-Indic (٠-٩) digits into Persian digits (۰-۹)
 * while preserving digits inside URLs, emails, and Latin identifiers (e.g. A4, PDF2).
 */

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const;

function mapDigits(str: string): string {
  return str
    .replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)])
    .replace(/[٠-٩]/g, (d) => PERSIAN_DIGITS[d.charCodeAt(0) - 0x0660]);
}

// Match URLs, emails, or Latin-letter-attached tokens (e.g. A4, UTF-8, ISO9001) so we don't mangle them
const PRESERVE_TOKEN_RE = /(?:https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|[A-Za-z][A-Za-z0-9._-]*|[A-Za-z0-9._-]*[A-Za-z])/g;

export function toPersianDigits(input: string): string {
  if (!input || !/[0-9٠-٩]/.test(input)) return input;
  let result = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  PRESERVE_TOKEN_RE.lastIndex = 0;
  while ((match = PRESERVE_TOKEN_RE.exec(input)) !== null) {
    if (match.index > lastIdx) {
      result += mapDigits(input.slice(lastIdx, match.index));
    }
    result += match[0];
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < input.length) {
    result += mapDigits(input.slice(lastIdx));
  }
  return result;
}

/**
 * Converts Latin digits to Persian digits inside HTML text nodes only,
 * leaving HTML attributes, styles, URLs, <a>, <code>, <pre>, signatures,
 * and letterhead metadata completely untouched.
 */
export function convertHtmlDigitsToPersian(html: string): string {
  if (!html || !/[0-9٠-٩]/.test(html) || typeof document === 'undefined') return html;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return html;

    const SKIP_TAGS = new Set(['A', 'CODE', 'PRE', 'SCRIPT', 'STYLE']);

    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const txt = node.textContent ?? '';
        if (/[0-9٠-٩]/.test(txt)) {
          node.textContent = toPersianDigits(txt);
        }
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (
          SKIP_TAGS.has(el.tagName) ||
          el.classList.contains('kateb-signature-block') ||
          el.classList.contains('kateb-letterhead-data')
        ) {
          return;
        }
        el.childNodes.forEach(walk);
      }
    };

    root.childNodes.forEach(walk);
    return root.innerHTML;
  } catch {
    return html;
  }
}
