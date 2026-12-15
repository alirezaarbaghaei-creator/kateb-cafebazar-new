/**
 * Shared A4 Block-Level Pagination Engine.
 *
 * Used identically by BOTH Preview.tsx (Word-like paginated A4 viewer) and
 * pdfExport.ts (1:1 discrete A4 page PDF exporter) so that:
 *  - Every page is an exact 794×1123px A4 sheet (210mm×297mm @ 96dpi)
 *  - No text line is ever sliced horizontally across page breaks
 *  - Signature coordinates (pageIndex, xPct, yPct, height) match 100% between
 *    on-screen preview and exported PDF
 */

import {
  getLetterheadFooterReserve,
  getLetterheadHeaderReserve,
  stripLetterheadBlockHtml,
  type LetterheadConfig,
} from '@/lib/letterhead';

export const A4_PAGE_WIDTH = 794;
export const A4_PAGE_HEIGHT = 1123;
export const A4_PADDING_X = 64;
export const A4_PADDING_TOP = 68;
export const A4_PADDING_BOTTOM = 76; // Leaves clean room for the page number footer
export const A4_CONTENT_WIDTH = A4_PAGE_WIDTH - A4_PADDING_X * 2; // 666px
export const A4_CONTENT_HEIGHT = A4_PAGE_HEIGHT - A4_PADDING_TOP - A4_PADDING_BOTTOM; // 979px
export const A4_FONT_SIZE = 17;
export const A4_LINE_HEIGHT = 2.0;

/** True when the given page index should render the letterhead header/footer. */
export function hasLetterheadOnPage(lh: LetterheadConfig | null | undefined, pageIndex: number): boolean {
  if (!lh) return false;
  return pageIndex === 0 || Boolean(lh.applyToAllPages);
}

/** Exact top padding (px) for the body text on a given A4 page. */
export function getPageBodyPaddingTop(lh: LetterheadConfig | null | undefined, pageIndex: number): number {
  if (!hasLetterheadOnPage(lh, pageIndex)) return A4_PADDING_TOP;
  return Math.max(A4_PADDING_TOP, getLetterheadHeaderReserve(lh!) + 18);
}

/** Exact bottom padding (px) for the body text on a given A4 page. */
export function getPageBodyPaddingBottom(lh: LetterheadConfig | null | undefined, pageIndex: number): number {
  if (!hasLetterheadOnPage(lh, pageIndex)) return A4_PADDING_BOTTOM;
  return A4_PADDING_BOTTOM + getLetterheadFooterReserve(lh!);
}

/** Exact usable vertical text height (px) for a given A4 page. */
export function getPageContentHeight(lh: LetterheadConfig | null | undefined, pageIndex: number): number {
  return A4_PAGE_HEIGHT - getPageBodyPaddingTop(lh, pageIndex) - getPageBodyPaddingBottom(lh, pageIndex);
}

/** Removes any embedded `.kateb-page-options` marker from letter HTML. */
export function stripPageOptionsHtml(html: string): string {
  if (!html || !/kateb-page-options/i.test(html)) return html;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return html;
    root.querySelectorAll('.kateb-page-options').forEach((el) => el.remove());
    return root.innerHTML.trim();
  } catch {
    return html.replace(/<div[^>]*class="kateb-page-options"[^>]*>[\s\S]*?<\/div>/gi, '').trim();
  }
}

/** Reads whether page numbers should be shown (true by default). */
export function parseShowPageNumbers(html: string): boolean {
  if (!html || !/kateb-page-options/i.test(html)) return true;
  return !/hide-page-numbers/i.test(html);
}

/** Emits a DOMPurify-safe hidden marker when page numbers are disabled. */
export function renderPageOptionsMarkerHtml(showPageNumbers: boolean): string {
  if (showPageNumbers) return '';
  return '<div class="kateb-page-options" title="hide-page-numbers" style="display:none;"></div>';
}

/** Removes any embedded `.kateb-signature-block` from letter HTML so pagination only measures text/tables. */
export function stripSignatureBlockHtml(html: string): string {
  if (!html || !/kateb-signature-block/i.test(html)) return html;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return html;
    root.querySelectorAll('.kateb-signature-block').forEach((el) => el.remove());
    return root.innerHTML.trim();
  } catch {
    return html.replace(/<div[^>]*class="kateb-signature-block"[^>]*>[\s\S]*<\/div>/gi, '').trim();
  }
}

function createMeasurementSandbox(fontFamily: string): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'kateb-letter-body';
  box.dir = 'rtl';
  box.style.cssText = [
    'position:fixed',
    'left:-12000px',
    'top:0',
    `width:${A4_CONTENT_WIDTH}px`,
    'box-sizing:border-box',
    'padding:0',
    'margin:0',
    'visibility:hidden',
    'pointer-events:none',
    `font-family:${fontFamily},Tahoma,sans-serif`,
    `font-size:${A4_FONT_SIZE}px`,
    `line-height:${A4_LINE_HEIGHT}`,
    'text-align:right',
    'overflow-wrap:anywhere',
    'word-break:break-word',
  ].join(';');
  document.body.appendChild(box);
  return box;
}

/**
 * Splits a single oversized text block (<p> / <div>) by words when it alone
 * exceeds a full A4 page height, ensuring no line is ever sliced in half.
 */
function splitOversizedParagraph(
  el: HTMLElement,
  sandbox: HTMLDivElement,
  maxHeight: number,
  pages: string[],
) {
  const tag = el.tagName.toLowerCase() === 'div' ? 'div' : 'p';
  const styleAttr = el.getAttribute('style') || '';
  const classAttr = el.getAttribute('class') || '';
  const text = (el.textContent || '').trim();
  const words = text.split(/\s+/).filter(Boolean);

  if (words.length <= 1) {
    sandbox.appendChild(el.cloneNode(true));
    pages.push(sandbox.innerHTML);
    sandbox.innerHTML = '';
    return;
  }

  let idx = 0;
  while (idx < words.length) {
    const chunkEl = document.createElement(tag);
    if (styleAttr) chunkEl.setAttribute('style', styleAttr);
    if (classAttr) chunkEl.setAttribute('class', classAttr);
    sandbox.appendChild(chunkEl);

    // Binary search the maximum number of words that fit in the remaining space
    let lo = 1;
    let hi = words.length - idx;
    let best = 0;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      chunkEl.textContent = words.slice(idx, idx + mid).join(' ');
      if (sandbox.scrollHeight <= maxHeight) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (best === 0) {
      // Nothing fits on the current page; push current page and retry on a fresh page
      sandbox.removeChild(chunkEl);
      if (sandbox.childNodes.length > 0) {
        pages.push(sandbox.innerHTML);
        sandbox.innerHTML = '';
        continue;
      }
      // Fresh page still couldn't fit even 1 word -> force 1 word to avoid infinite loop
      chunkEl.textContent = words[idx];
      sandbox.appendChild(chunkEl);
      idx += 1;
      pages.push(sandbox.innerHTML);
      sandbox.innerHTML = '';
      continue;
    }

    chunkEl.textContent = words.slice(idx, idx + best).join(' ');
    idx += best;

    if (idx < words.length) {
      pages.push(sandbox.innerHTML);
      sandbox.innerHTML = '';
    }
  }
}

/**
 * Splits a <ul> or <ol> cleanly item-by-item across A4 pages.
 */
function paginateListElement(
  listEl: HTMLElement,
  sandbox: HTMLDivElement,
  maxHeight: number,
  pages: string[],
) {
  const tag = listEl.tagName.toLowerCase();
  const items = Array.from(listEl.children).filter((c) => c.tagName.toLowerCase() === 'li');
  if (items.length === 0) return;

  const baseStart = tag === 'ol' ? parseInt(listEl.getAttribute('start') || '1', 10) || 1 : 1;
  let itemOffset = 0;

  const makeListShell = (startNum: number) => {
    const shell = document.createElement(tag);
    for (const attr of Array.from(listEl.attributes)) {
      if (attr.name !== 'start') shell.setAttribute(attr.name, attr.value);
    }
    if (tag === 'ol' && startNum > 1) {
      shell.setAttribute('start', String(startNum));
    }
    return shell;
  };

  let currentList = makeListShell(baseStart);
  sandbox.appendChild(currentList);

  for (let i = 0; i < items.length; i++) {
    const clonedLi = items[i].cloneNode(true);
    currentList.appendChild(clonedLi);

    if (sandbox.scrollHeight > maxHeight) {
      currentList.removeChild(clonedLi);

      // If this list had no items yet on this page, remove the empty shell before flushing
      if (currentList.children.length === 0) {
        sandbox.removeChild(currentList);
      }

      if (sandbox.childNodes.length > 0) {
        pages.push(sandbox.innerHTML);
        sandbox.innerHTML = '';
      }

      currentList = makeListShell(baseStart + itemOffset);
      sandbox.appendChild(currentList);
      currentList.appendChild(clonedLi);
    }
    itemOffset++;
  }
}

/**
 * Splits a <table> cleanly row-by-row across A4 pages, repeating <thead> on continuation pages.
 */
function paginateTableElement(
  tableEl: HTMLTableElement,
  sandbox: HTMLDivElement,
  maxHeight: number,
  pages: string[],
) {
  const thead = tableEl.querySelector('thead');
  const tbody = tableEl.querySelector('tbody');
  const rows = tbody
    ? Array.from(tbody.querySelectorAll(':scope > tr'))
    : Array.from(tableEl.querySelectorAll(':scope > tr')).filter((r) => !thead || !thead.contains(r));

  if (rows.length === 0) {
    sandbox.appendChild(tableEl.cloneNode(true));
    return;
  }

  const makeTableShell = () => {
    const t = document.createElement('table');
    for (const attr of Array.from(tableEl.attributes)) {
      t.setAttribute(attr.name, attr.value);
    }
    if (thead) t.appendChild(thead.cloneNode(true));
    const tb = document.createElement('tbody');
    t.appendChild(tb);
    return { t, tb };
  };

  let { t: currentTable, tb: currentBody } = makeTableShell();
  sandbox.appendChild(currentTable);

  for (let i = 0; i < rows.length; i++) {
    const clonedRow = rows[i].cloneNode(true);
    currentBody.appendChild(clonedRow);

    if (sandbox.scrollHeight > maxHeight) {
      currentBody.removeChild(clonedRow);

      if (currentBody.children.length === 0) {
        sandbox.removeChild(currentTable);
      }

      if (sandbox.childNodes.length > 0) {
        pages.push(sandbox.innerHTML);
        sandbox.innerHTML = '';
      }

      const next = makeTableShell();
      currentTable = next.t;
      currentBody = next.tb;
      sandbox.appendChild(currentTable);
      currentBody.appendChild(clonedRow);
    }
  }
}

/**
 * Paginates normalized letter HTML into an array of discrete A4 page HTML strings.
 * Guaranteed to never slice text lines in half across page boundaries.
 * Automatically accounts for custom letterhead top/bottom reservations per page.
 */
export function paginateLetterHtml(
  rawHtml: string,
  fontFamily = 'Vazirmatn',
  letterhead?: LetterheadConfig | null,
): string[] {
  const cleanHtml = stripPageOptionsHtml(stripLetterheadBlockHtml(stripSignatureBlockHtml(rawHtml)));
  if (!cleanHtml || typeof document === 'undefined') {
    return [cleanHtml || ''];
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${cleanHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return [cleanHtml];

  // Flatten top-level nodes (wrap stray text nodes in <p>)
  const blocks: HTMLElement[] = [];
  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) {
        const p = document.createElement('p');
        p.textContent = txt;
        blocks.push(p);
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.classList.contains('kateb-signature-block') || el.classList.contains('kateb-letterhead-data')) continue;
      blocks.push(el);
    }
  }

  if (blocks.length === 0) return [cleanHtml];

  const sandbox = createMeasurementSandbox(fontFamily);
  const pages: string[] = [];

  try {
    for (const block of blocks) {
      const currentMaxH = getPageContentHeight(letterhead, pages.length);
      const tag = block.tagName.toLowerCase();
      const clone = block.cloneNode(true) as HTMLElement;
      sandbox.appendChild(clone);

      if (sandbox.scrollHeight <= currentMaxH) {
        continue;
      }

      // Exceeded current page height -> remove clone and handle cleanly
      sandbox.removeChild(clone);

      if (tag === 'ul' || tag === 'ol') {
        paginateListElement(block, sandbox, currentMaxH, pages);
        continue;
      }

      if (tag === 'table') {
        paginateTableElement(block as HTMLTableElement, sandbox, currentMaxH, pages);
        continue;
      }

      // If current page already has blocks, flush it and test on a fresh page
      if (sandbox.childNodes.length > 0) {
        pages.push(sandbox.innerHTML);
        sandbox.innerHTML = '';
      }

      const nextMaxH = getPageContentHeight(letterhead, pages.length);
      const freshClone = block.cloneNode(true) as HTMLElement;
      sandbox.appendChild(freshClone);

      if (sandbox.scrollHeight > nextMaxH) {
        // Single block alone is taller than a full A4 page -> split cleanly by words
        sandbox.removeChild(freshClone);
        splitOversizedParagraph(block, sandbox, nextMaxH, pages);
      }
    }

    if (sandbox.childNodes.length > 0 || pages.length === 0) {
      pages.push(sandbox.innerHTML);
    }
  } finally {
    sandbox.remove();
  }

  return pages.length > 0 ? pages : [cleanHtml];
}
