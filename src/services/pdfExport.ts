import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { looksLikeHtml, sanitizeLetterHtml, htmlToPlainText, normalizeRichHtml } from '@/lib/richtext';
import { persianFonts, type PersianFont, type PersianFontId } from '@/data/fonts';
import { parseSignaturesFromHtml, type LetterSignature } from '@/components/SignatureModal';
import {
  paginateLetterHtml,
  stripSignatureBlockHtml,
  stripPageOptionsHtml,
  parseShowPageNumbers,
  hasLetterheadOnPage,
  getPageBodyPaddingTop,
  getPageBodyPaddingBottom,
  A4_PAGE_WIDTH,
  A4_PAGE_HEIGHT,
  A4_PADDING_X,
  A4_FONT_SIZE,
  A4_LINE_HEIGHT,
} from '@/lib/a4Pagination';
import {
  parseLetterheadFromHtml,
  stripLetterheadBlockHtml,
  renderLetterheadHeaderHtml,
  renderLetterheadFooterHtml,
  getLetterheadFontFamily,
} from '@/lib/letterhead';
import { ensureFontStylesheet } from '@/lib/fontLoader';

export { persianFonts, type PersianFont, type PersianFontId };

function getFontFamily(fontId: PersianFontId): string {
  const font = persianFonts.find((f) => f.id === fontId);
  return font?.cssFamily ?? 'Vazirmatn';
}

interface PdfExportOptions {
  fontId?: PersianFontId;
  content: string;
  watermark?: string;
}

const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = 1123;
const PADDING_X = 64;
const PADDING_Y = 72;
const FONT_SIZE = 17;
const LINE_HEIGHT = 2.0;
const SCALE = 2;

export async function exportToPDFBlob(
  _element: HTMLElement | null,
  options?: PdfExportOptions,
): Promise<Blob | null> {
  if (!options?.content) return null;

  // Always try the discrete A4 WYSIWYG HTML renderer first (normalizing plain text
  // into HTML too) so every exported PDF matches the Word-like A4 preview 1:1
  // with exact signature coordinates, page numbers, and zero sliced text lines.
  try {
    const richBlob = await exportRichHtmlToPdfBlob(options);
    if (richBlob) return richBlob;
    console.warn('[pdf] Rich renderer returned no output; falling back to plain text.');
  } catch (err) {
    console.error('[pdf] Rich renderer failed; falling back to plain text.', err);
  }
  if (looksLikeHtml(options.content)) {
    options = { ...options, content: htmlToPlainText(options.content) };
  }

  const fontId = options?.fontId ?? 'vazirmatn';
  const fontFamily = getFontFamily(fontId);
  const content = options.content;
  const hasWatermark = !!options?.watermark;

  await ensureFontsLoaded(fontFamily);

  const usableWidth = PAGE_WIDTH_PX - PADDING_X * 2;
  const lineHeightPx = FONT_SIZE * LINE_HEIGHT;
  const usableHeight = PAGE_HEIGHT_PX - PADDING_Y * 2;
  const linesPerPage = Math.floor(usableHeight / lineHeightPx);

  const allLines = wrapText(content, usableWidth, fontFamily, FONT_SIZE);

  const pageCount = Math.max(1, Math.ceil(allLines.length / linesPerPage));

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const imgW = pdfW;
  const imgH = (PAGE_HEIGHT_PX * imgW) / PAGE_WIDTH_PX;

  for (let p = 0; p < pageCount; p++) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_WIDTH_PX * SCALE;
    canvas.height = PAGE_HEIGHT_PX * SCALE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_WIDTH_PX, PAGE_HEIGHT_PX);

    if (hasWatermark) {
      drawWatermark(ctx, fontFamily);
    }

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#1e293b';
    ctx.font = `${FONT_SIZE}px ${fontFamily}, Tahoma, sans-serif`;

    const startX = PAGE_WIDTH_PX - PADDING_X;
    let y = PADDING_Y;

    const start = p * linesPerPage;
    const end = Math.min(start + linesPerPage, allLines.length);

    for (let i = start; i < end; i++) {
      ctx.fillText(allLines[i], startX, y);
      y += lineHeightPx;
    }

    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    if (p > 0) pdf.addPage();
    pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH);
  }

  return pdf.output('blob');
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'مکتوب';
}

/**
 * Exports the letter to a PDF and hands it to the user.
 *
 * Android: the file is written straight into the public Download folder through
 * the native MediaStore plugin (see lib/capacitor.ts for why @capacitor/filesystem
 * cannot do this), then opened with ACTION_VIEW. No dialog, no share sheet, no
 * stranded private file.
 *
 * If the native write fails for any reason — an old APK that predates the plugin,
 * a denied legacy permission, a full disk — we fall back to the share sheet, which
 * has worked since 1.6.4, and only then to a silent private save.
 *
 * Web: a plain browser download into the download directory.
 */
export async function exportToPDF(
  element: HTMLElement | null,
  fileName: string,
  options?: PdfExportOptions,
): Promise<{ shared: boolean; downloaded: boolean; opened?: boolean }> {
  const blob = await exportToPDFBlob(element, options);
  if (!blob) throw new Error('PDF generation failed: no content');

  const { saveBlobToDownloads } = await import('@/lib/capacitor');
  const safeName = `${sanitizeFileName(fileName)}.pdf`;

  try {
    const result = await saveBlobToDownloads(blob, safeName);

    // A saved-but-unopenable file is still a successful download; the message
    // just tells the user where it went.
    if (result.downloaded) {
      return { shared: false, downloaded: true, opened: result.opened };
    }

    console.warn('[pdf] direct download unavailable, using the share sheet', result.fallbackReason);
  } catch (err) {
    console.warn('[pdf] direct download threw, using the share sheet', err);
  }

  // ── Fallback 1: private write + share sheet (always available) ──────────
  try {
    const { saveAndShareBlob } = await import('@/lib/capacitor');
    return await saveAndShareBlob(blob, safeName);
  } catch (shareErr) {
    console.warn('[pdf] share failed, retrying with a silent save', shareErr);
  }

  // ── Fallback 2: private write only, so the bytes are never lost ─────────
  const { saveBlob } = await import('@/lib/capacitor');
  const { downloaded } = await saveBlob(blob, safeName);
  return { shared: false, downloaded };
}

function drawWatermark(ctx: CanvasRenderingContext2D, fontFamily: string) {
  ctx.save();
  ctx.translate(PAGE_WIDTH_PX / 2, PAGE_HEIGHT_PX / 2);
  ctx.rotate(-0.5);
  ctx.font = `900 80px ${fontFamily}, Tahoma, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(99, 102, 241, 0.06)';
  ctx.direction = 'ltr';
  ctx.fillText('kateb.site', 0, 0);
  ctx.restore();
}

function wrapText(
  content: string,
  maxWidth: number,
  fontFamily: string,
  fontSize: number,
): string[] {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return content.split('\n');

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.font = `${fontSize}px ${fontFamily}, Tahoma, sans-serif`;

  const lines: string[] = [];
  const paragraphs = content.split('\n');

  for (const para of paragraphs) {
    if (para.trim() === '') {
      lines.push('');
      continue;
    }

    const words = para.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const w = ctx.measureText(testLine).width;

      if (w > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);
  }

  return lines;
}

async function ensureFontsLoaded(_fontFamily: string) {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }
}

/**
 * Computes safe vertical slice ranges `[startY, endY]` on the rasterized canvas
 * so page breaks ALWAYS land on blank whitespace between lines/paragraphs
 * instead of slicing a line of Persian text horizontally in half.
 */
function computeSmartPageSlices(
  src: HTMLCanvasElement,
  usableDevice: number,
): { sy: number; sh: number }[] {
  const srcW = src.width;
  const srcH = src.height;
  if (srcH <= usableDevice) {
    return [{ sy: 0, sh: srcH }];
  }

  const ctx = src.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    // Fallback to fixed slices if 2D context unavailable
    const out: { sy: number; sh: number }[] = [];
    for (let y = 0; y < srcH; y += usableDevice) {
      out.push({ sy: y, sh: Math.min(usableDevice, srcH - y) });
    }
    return out;
  }

  const imgData = ctx.getImageData(0, 0, srcW, srcH).data;
  const stride = srcW * 4;

  // Count non-white pixels on row y (sample every 2px horizontally for speed)
  const rowInkCount = (y: number, strictThreshold = 246): number => {
    let ink = 0;
    const rowStart = y * stride;
    for (let x = 0; x < srcW; x += 2) {
      const idx = rowStart + x * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      if (r < strictThreshold || g < strictThreshold || b < strictThreshold) {
        ink++;
      }
    }
    return ink;
  };

  const slices: { sy: number; sh: number }[] = [];
  let currentY = 0;
  const maxSearchUp = Math.min(Math.round(usableDevice * 0.35), 240 * SCALE);
  const minSliceH = Math.round(usableDevice * 0.4);

  while (currentY < srcH) {
    const remaining = srcH - currentY;
    if (remaining <= usableDevice) {
      // Skip trailing pure-white remainder if it's just empty A4 min-height padding after page 1
      if (slices.length > 0) {
        let hasContent = false;
        for (let y = currentY; y < srcH; y += 3) {
          if (rowInkCount(y) > 0) {
            hasContent = true;
            break;
          }
        }
        if (!hasContent) break;
      }
      slices.push({ sy: currentY, sh: remaining });
      break;
    }

    const idealEnd = currentY + usableDevice;
    const minEnd = Math.max(currentY + minSliceH, idealEnd - maxSearchUp);

    // Pass 1: find the lowest clean white gap (at least 4 consecutive blank rows)
    // scanning upward from idealEnd so we never slice through a text glyph.
    let cutY: number | null = null;
    let consecutiveWhite = 0;
    for (let y = idealEnd; y >= minEnd; y--) {
      if (rowInkCount(y, 246) === 0) {
        consecutiveWhite++;
        if (consecutiveWhite >= 4 * SCALE) {
          // Cut in the middle of the detected blank gap
          cutY = y + Math.floor(consecutiveWhite / 2);
          break;
        }
      } else {
        consecutiveWhite = 0;
      }
    }

    // Pass 2 (e.g., inside a bordered table): find a row with zero dark text pixels
    // (ignoring light gray table borders > 170) or minimum ink.
    if (cutY === null) {
      let bestY = idealEnd;
      let bestInk = Number.POSITIVE_INFINITY;
      for (let y = idealEnd; y >= minEnd; y--) {
        const darkInk = rowInkCount(y, 175);
        if (darkInk === 0) {
          bestY = y;
          bestInk = 0;
          break;
        }
        if (darkInk < bestInk) {
          bestInk = darkInk;
          bestY = y;
        }
      }
      cutY = bestY;
    }

    const sh = Math.max(1, cutY - currentY);
    slices.push({ sy: currentY, sh });
    currentY = cutY;
  }

  return slices;
}

function escapeHtmlText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderPageSignaturesDom(sigs: LetterSignature[]): string {
  return sigs
    .map((sig) => {
      const h = Math.max(36, Math.min(180, Math.round(sig.height || 76)));
      const x = Math.max(0, Math.min(88, sig.xPct));
      const y = Math.max(0, Math.min(92, sig.yPct));
      const align = x < 33 ? 'left' : x > 60 ? 'right' : 'center';
      const labelHtml = sig.label.trim()
        ? `<div style="font-size:11px;color:#475569;margin-top:3px;white-space:nowrap;text-align:center;">${escapeHtmlText(sig.label.trim())}</div>`
        : '';
      return `<div style="position:absolute;left:${x}%;top:${y}%;z-index:20;text-align:${align};pointer-events:none;">
        <img src="${sig.dataUrl}" alt="امضا" style="height:${h}px;width:auto;max-width:${Math.round(h * 3.2)}px;display:block;margin:0 auto;" />
        ${labelHtml}
      </div>`;
    })
    .join('');
}

/**
 * html2canvas has a known RTL bug where native <ol>/<ul> list markers
 * (`list-style-position: outside`) render on the far LEFT edge and collide
 * with Persian text. Replacing native markers with explicit RTL inline Persian
 * numbers/bullets and enforcing `direction: rtl` guarantees 100% accurate RTL
 * alignment in exported PDFs.
 */
function normalizeRtlDomForCanvas(root: HTMLElement): void {
  const body = root.querySelector('.kateb-letter-body') as HTMLElement | null;
  if (!body) return;

  body.style.direction = 'rtl';

  // Enforce explicit RTL direction on block text nodes without overriding intentional text-align
  body.querySelectorAll('p, h1, h2, h3, h4, blockquote, td, th').forEach((node) => {
    const el = node as HTMLElement;
    el.setAttribute('dir', 'rtl');
    el.style.direction = 'rtl';
    if (!el.style.textAlign) {
      el.style.textAlign = 'right';
    }
  });

  // Replace native list markers with explicit RTL inline markers
  body.querySelectorAll('ol, ul').forEach((listNode) => {
    const list = listNode as HTMLElement;
    const isOrdered = list.tagName.toLowerCase() === 'ol';
    const startNum = isOrdered ? parseInt(list.getAttribute('start') || '1', 10) || 1 : 1;

    list.setAttribute('dir', 'rtl');
    list.style.direction = 'rtl';
    list.style.listStyle = 'none';
    list.style.paddingRight = '1.2em';
    list.style.paddingLeft = '0';
    list.style.margin = '0.5em 0';

    const items = Array.from(list.children).filter((c) => c.tagName.toLowerCase() === 'li');
    items.forEach((itemNode, idx) => {
      const li = itemNode as HTMLElement;
      li.setAttribute('dir', 'rtl');
      li.style.direction = 'rtl';
      li.style.listStyle = 'none';
      if (!li.style.textAlign) {
        li.style.textAlign = 'right';
      }

      const marker = document.createElement('span');
      marker.textContent = isOrdered ? `${(startNum + idx).toLocaleString('fa-IR')}. ` : '• ';
      marker.style.cssText = 'display:inline;font-weight:700;color:#334155;margin-left:4px;';

      // TipTap wraps <li> contents in <p>; insert inside the first <p> so it stays on the same line
      const firstP = li.firstElementChild;
      if (firstP && firstP.tagName.toLowerCase() === 'p') {
        firstP.insertBefore(marker, firstP.firstChild);
      } else {
        li.insertBefore(marker, li.firstChild);
      }
    });
  });
}

/**
 * Renders each discrete A4 page (produced by the shared paginateLetterHtml engine)
 * at exact 794×1123px dimensions with its page-anchored signatures and page number
 * footer. Guarantees 100% WYSIWYG parity with Preview.tsx and zero sliced text.
 */
async function exportRichHtmlToPdfBlob(options: PdfExportOptions): Promise<Blob | null> {
  const fontId = options.fontId ?? 'vazirmatn';
  const fontFamily = getFontFamily(fontId);
  const hasWatermark = !!options.watermark;
  const watermarkLabel = (options.watermark ?? '').replace(/^\n+/g, '').trim();

  ensureFontStylesheet(fontFamily);
  await ensureFontsLoaded(fontFamily);

  const normalized = normalizeRichHtml(options.content);
  const allSignatures = parseSignaturesFromHtml(normalized);
  const letterhead = parseLetterheadFromHtml(normalized);
  const showPageNumbers = parseShowPageNumbers(normalized);
  if (letterhead) {
    const lhFont = getLetterheadFontFamily(letterhead);
    if (lhFont && lhFont !== fontFamily) {
      ensureFontStylesheet(lhFont);
      await ensureFontsLoaded(lhFont);
    }
  }
  const bodyHtml = sanitizeLetterHtml(
    stripPageOptionsHtml(stripLetterheadBlockHtml(stripSignatureBlockHtml(normalized))),
  );
  const pages = paginateLetterHtml(bodyHtml, fontFamily, letterhead);
  const totalPages = Math.max(1, pages.length);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  const stage = document.createElement('div');
  stage.style.cssText = 'position:fixed;left:-12000px;top:0;z-index:-1;pointer-events:none;';
  document.body.appendChild(stage);

  try {
    for (let p = 0; p < totalPages; p++) {
      const pageSigs = allSignatures.filter((s) => {
        const target =
          typeof s.pageIndex === 'number' && s.pageIndex >= 0
            ? Math.min(totalPages - 1, s.pageIndex)
            : totalPages - 1;
        return target === p;
      });

      const showLh = hasLetterheadOnPage(letterhead, p);
      const padTop = getPageBodyPaddingTop(letterhead, p);
      const padBottom = getPageBodyPaddingBottom(letterhead, p);

      const pageEl = document.createElement('div');
      pageEl.dir = 'rtl';
      pageEl.style.cssText = [
        'position:relative',
        `width:${A4_PAGE_WIDTH}px`,
        `height:${A4_PAGE_HEIGHT}px`,
        `padding:${padTop}px ${A4_PADDING_X}px ${padBottom}px ${A4_PADDING_X}px`,
        'box-sizing:border-box',
        'background:#ffffff',
        'color:#1e293b',
        `font-family:${fontFamily},Tahoma,sans-serif`,
        `font-size:${A4_FONT_SIZE}px`,
        `line-height:${A4_LINE_HEIGHT}`,
        'text-align:right',
        'overflow:hidden',
      ].join(';');

      const lhHeaderHtml = showLh && letterhead ? renderLetterheadHeaderHtml(letterhead) : '';
      const lhFooterHtml = showLh && letterhead ? renderLetterheadFooterHtml(letterhead) : '';

      const watermarkFooterHtml = watermarkLabel
        ? `<div style="position:absolute;right:${A4_PADDING_X}px;left:${A4_PADDING_X}px;bottom:${showLh && letterhead?.footerText?.trim() ? 76 : 44}px;border-top:1px solid #e2e8f0;padding-top:8px;color:#94a3b8;font-size:12px;text-align:right;">${escapeHtmlText(watermarkLabel)}</div>`
        : '';

      const pageNumberHtml = showPageNumbers
        ? `<div style="position:absolute;left:0;right:0;bottom:20px;text-align:center;color:#94a3b8;font-size:12px;font-weight:500;">صفحه ${(p + 1).toLocaleString('fa-IR')} از ${totalPages.toLocaleString('fa-IR')}</div>`
        : '';

      pageEl.innerHTML = `
        ${lhHeaderHtml}
        <div class="kateb-letter-body" dir="rtl" style="font-family:${fontFamily},Tahoma,sans-serif;font-size:${A4_FONT_SIZE}px;line-height:${A4_LINE_HEIGHT};color:#1e293b;text-align:right;overflow-wrap:anywhere;word-break:break-word;">
          ${pages[p] ?? ''}
        </div>
        ${watermarkFooterHtml}
        ${lhFooterHtml}
        ${pageNumberHtml}
        ${renderPageSignaturesDom(pageSigs)}
      `;

      stage.innerHTML = '';
      stage.appendChild(pageEl);
      normalizeRtlDomForCanvas(pageEl);

      // Ensure any embedded signature images are decoded before rasterizing
      const imgs = Array.from(pageEl.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.onload = () => res();
                img.onerror = () => res();
              }),
        ),
      );
      await new Promise((r) => setTimeout(r, 60));

      const canvas = await html2canvas(pageEl, {
        width: A4_PAGE_WIDTH,
        height: A4_PAGE_HEIGHT,
        scale: SCALE,
        backgroundColor: '#ffffff',
        logging: false,
        useCORS: true,
      });

      if (hasWatermark) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(SCALE, SCALE);
          drawWatermark(ctx, fontFamily);
          ctx.restore();
        }
      }

      const imgData = canvas.toDataURL('image/jpeg', 0.93);
      if (p > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
    }

    return pdf.output('blob');
  } catch (err) {
    console.error('[pdf] Rich HTML to PDF failed.', err);
    return null;
  } finally {
    stage.remove();
  }
}
