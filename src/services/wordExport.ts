import { normalizeRichHtml } from '@/lib/richtext';
import {
  parseLetterheadFromHtml,
  stripLetterheadBlockHtml,
  getLetterheadFontFamily,
  type LetterheadConfig,
} from '@/lib/letterhead';

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// ─── Minimal ZIP (store method, dependency-free) ───────────────

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u16(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff];
}

function u32(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}

function enc(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function buildZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc(f.name);
    const crc = crc32(f.data);
    const size = f.data.length;

    const localHeader = new Uint8Array([
      0x50, 0x4b, 0x03, 0x04, // Local file header signature
      20, 0, // Version needed (2.0)
      0, 0, // General purpose bit flag
      0, 0, // Compression method (0 = store)
      0, 0, 0, 0, // Mod time & date
      ...u32(crc),
      ...u32(size),
      ...u32(size),
      ...u16(nameBytes.length),
      0, 0, // Extra field length
    ]);
    chunks.push(localHeader, nameBytes, f.data);

    const centralHeader = new Uint8Array([
      0x50, 0x4b, 0x01, 0x02, // Central directory header signature
      20, 0, // Version made by
      20, 0, // Version needed
      0, 0, // Flags
      0, 0, // Compression method (store)
      0, 0, 0, 0, // Mod time & date
      ...u32(crc),
      ...u32(size),
      ...u32(size),
      ...u16(nameBytes.length),
      0, 0, // Extra length
      0, 0, // Comment length
      0, 0, // Disk number
      0, 0, // Internal attrs
      0, 0, 0, 0, // External attrs
      ...u32(offset),
    ]);
    central.push(centralHeader, nameBytes);

    offset += localHeader.length + nameBytes.length + size;
  }

  const centralSize = central.reduce((s, b) => s + b.length, 0);
  const eocd = new Uint8Array([
    0x50, 0x4b, 0x05, 0x06, // End of central directory signature
    0, 0, // Disk number
    0, 0, // Start disk
    ...u16(files.length),
    ...u16(files.length),
    ...u32(centralSize),
    ...u32(offset),
    0, 0, // Comment length
  ]);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  for (const c of central) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

// ─── XML & HTML-to-OOXML Conversion ────────────────────────────

function escXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'مکتوب';
}

function parseHexColor(colorStr: string | null | undefined): string | null {
  if (!colorStr) return null;
  const s = colorStr.trim();
  const hex3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (hex3) {
    const [r, g, b] = hex3[1].split('');
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const hex6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (hex6) return hex6[1].toUpperCase();
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (rgb) {
    return [rgb[1], rgb[2], rgb[3]]
      .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }
  return null;
}

function parseAlign(el: Element): 'right' | 'center' | 'left' | 'both' {
  const style = (el.getAttribute('style') || '').toLowerCase();
  const alignAttr = (el.getAttribute('align') || '').toLowerCase();
  const m = /text-align\s*:\s*(left|right|center|justify)/i.exec(style);
  const val = m ? m[1].toLowerCase() : alignAttr;
  if (val === 'center') return 'center';
  if (val === 'left') return 'left';
  if (val === 'justify') return 'both';
  return 'right';
}

interface RunFormat {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string | null;
  sizeHalfPt?: number; // OOXML w:sz uses half-points (e.g. 26 = 13pt)
  fontName?: string;
}

interface EmbeddedImage {
  rId: string;
  fileName: string;
  ext: 'png' | 'jpeg';
  bytes: Uint8Array;
  cx: number; // width in EMUs
  cy: number; // height in EMUs
}

function decodeDataUrl(dataUrl: string): { ext: 'png' | 'jpeg'; bytes: Uint8Array } | null {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const ext = m[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { ext, bytes };
  } catch {
    return null;
  }
}

/**
 * Emits strict OOXML CT_RPr order:
 * rFonts -> b -> bCs -> i -> iCs -> color -> sz -> szCs -> u -> rtl
 */
function buildRunPropsXml(fmt: RunFormat): string {
  const font = escXml((fmt.fontName || 'B Nazanin').split(',')[0].trim());
  const parts: string[] = [
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`,
  ];
  if (fmt.bold) parts.push('<w:b/><w:bCs/>');
  if (fmt.italic) parts.push('<w:i/><w:iCs/>');
  if (fmt.color) parts.push(`<w:color w:val="${fmt.color}"/>`);
  if (fmt.sizeHalfPt) {
    parts.push(`<w:sz w:val="${fmt.sizeHalfPt}"/><w:szCs w:val="${fmt.sizeHalfPt}"/>`);
  }
  if (fmt.underline) parts.push('<w:u w:val="single"/>');
  parts.push('<w:rtl/>');
  return `<w:rPr>${parts.join('')}</w:rPr>`;
}

function buildTextRunXml(text: string, fmt: RunFormat): string {
  if (!text) return '';
  return `<w:r>${buildRunPropsXml(fmt)}<w:t xml:space="preserve">${escXml(text)}</w:t></w:r>`;
}

function buildDrawingRunXml(img: EmbeddedImage, docPrId: number): string {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${img.cx}" cy="${img.cy}"/><wp:docPr id="${docPrId}" name="Signature ${docPrId}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${img.fileName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${img.rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${img.cx}" cy="${img.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function collectInlineRuns(
  node: Node,
  fmt: RunFormat,
  images: EmbeddedImage[],
): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.textContent ?? '';
    const cleaned = raw.replace(/\r?\n/g, ' ');
    return cleaned ? buildTextRunXml(cleaned, fmt) : '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    return '<w:r><w:br/></w:r>';
  }

  if (tag === 'img') {
    const src = el.getAttribute('src') || '';
    const decoded = decodeDataUrl(src);
    if (!decoded) return '';
    const idx = images.length + 1;
    const rId = `rIdImg${idx}`;
    const fileName = `image${idx}.${decoded.ext === 'png' ? 'png' : 'jpg'}`;
    // Scale signature EMUs proportionally to the user's chosen height on the A4 paper
    const imgStyle = el.getAttribute('style') || '';
    const hMatch = /height\s*:\s*([0-9.]+)px/i.exec(imgStyle);
    const heightPx = hMatch ? Math.max(36, Math.min(180, parseFloat(hMatch[1]))) : 76;
    const cy = Math.round(heightPx * 9525);
    const cx = Math.round(cy * 2.4);
    const img: EmbeddedImage = {
      rId,
      fileName,
      ext: decoded.ext,
      bytes: decoded.bytes,
      cx,
      cy,
    };
    images.push(img);
    return buildDrawingRunXml(img, idx + 10);
  }

  const nextFmt: RunFormat = { ...fmt };
  if (tag === 'strong' || tag === 'b' || tag === 'th') nextFmt.bold = true;
  if (tag === 'em' || tag === 'i') nextFmt.italic = true;
  if (tag === 'u') nextFmt.underline = true;

  const style = el.getAttribute('style') || '';
  const colorMatch = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(style);
  if (colorMatch) {
    const parsed = parseHexColor(colorMatch[1]);
    if (parsed) nextFmt.color = parsed;
  }
  const weightMatch = /font-weight\s*:\s*(bold|[6-9]00)/i.exec(style);
  if (weightMatch) nextFmt.bold = true;

  let xml = '';
  el.childNodes.forEach((child) => {
    xml += collectInlineRuns(child, nextFmt, images);
  });
  return xml;
}

/**
 * Emits strict OOXML CT_PPr order:
 * pBdr -> shd -> bidi -> spacing -> ind -> jc
 *
 * NOTE on Word RTL `<w:jc>`: inside `<w:bidi/>`, Word treats omitted `<w:jc>`
 * (or `left` = logical start) as visually RIGHT-aligned, and `right` (= logical
 * end) as visually LEFT-aligned. Mapping visual alignment cleanly here ensures
 * Persian paragraphs, tables, and letterheads align properly in Word, WPS,
 * Google Docs, and LibreOffice.
 */
function buildParagraphXml(
  runsXml: string,
  opts?: {
    align?: 'right' | 'center' | 'left' | 'both';
    spaceBefore?: number;
    spaceAfter?: number;
    indentRight?: number;
    borderBottom?: boolean;
    borderTopColor?: string;
    shading?: string;
  },
): string {
  const align = opts?.align ?? 'right';
  const before = opts?.spaceBefore ?? 0;
  const after = opts?.spaceAfter ?? 140;
  const pPrParts: string[] = [];

  if (opts?.borderBottom || opts?.borderTopColor) {
    const bdr: string[] = [];
    if (opts.borderTopColor) {
      bdr.push(`<w:top w:val="single" w:sz="8" w:space="6" w:color="${opts.borderTopColor}"/>`);
    }
    if (opts.borderBottom) {
      bdr.push('<w:bottom w:val="single" w:sz="6" w:space="4" w:color="CBD5E1"/>');
    }
    pPrParts.push(`<w:pBdr>${bdr.join('')}</w:pBdr>`);
  }
  if (opts?.shading) {
    pPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shading}"/>`);
  }
  pPrParts.push('<w:bidi/>');
  pPrParts.push(`<w:spacing w:before="${before}" w:after="${after}" w:line="360" w:lineRule="auto"/>`);
  if (opts?.indentRight) {
    pPrParts.push(`<w:ind w:start="${opts.indentRight}"/>`);
  }
  if (align === 'center') {
    pPrParts.push('<w:jc w:val="center"/>');
  } else if (align === 'both') {
    pPrParts.push('<w:jc w:val="both"/>');
  } else if (align === 'left') {
    // Visual left in a <w:bidi/> paragraph = logical end ("right" in OOXML legacy)
    pPrParts.push('<w:jc w:val="right"/>');
  }
  // When align === 'right', omitting <w:jc> lets <w:bidi/> right-align cleanly everywhere.

  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr>${runsXml}</w:p>`;
}

function convertTableToXml(tableEl: Element, images: EmbeddedImage[]): string {
  const rows = Array.from(tableEl.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const maxCols = Math.max(1, ...rows.map((r) => r.querySelectorAll('th, td').length));
  const cellWidthTwips = Math.floor(9000 / maxCols);

  const tblPr = `<w:tblPr>
    <w:tblW w:w="9000" w:type="dxa"/>
    <w:bidiVisual/>
    <w:jc w:val="center"/>
    <w:tblBorders>
      <w:top w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:left w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:right w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
    </w:tblBorders>
    <w:tblCellMar>
      <w:top w:w="90" w:type="dxa"/>
      <w:left w:w="120" w:type="dxa"/>
      <w:bottom w:w="90" w:type="dxa"/>
      <w:right w:w="120" w:type="dxa"/>
    </w:tblCellMar>
  </w:tblPr>`;

  const gridXml = `<w:tblGrid>${Array.from({ length: maxCols }, () => `<w:gridCol w:w="${cellWidthTwips}"/>`).join('')}</w:tblGrid>`;

  const rowsXml = rows
    .map((tr) => {
      const cells = Array.from(tr.querySelectorAll('th, td'));
      const cellsXml = cells
        .map((cell) => {
          const isHeader = cell.tagName.toLowerCase() === 'th';
          const tcPrParts = [`<w:tcW w:w="${cellWidthTwips}" w:type="dxa"/>`];
          if (isHeader) {
            tcPrParts.push('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
          }
          const align = parseAlign(cell);
          const runs = collectInlineRuns(
            cell,
            { bold: isHeader, sizeHalfPt: 24 },
            images,
          );
          const pXml = buildParagraphXml(runs, { align, spaceBefore: 20, spaceAfter: 20 });
          return `<w:tc><w:tcPr>${tcPrParts.join('')}</w:tcPr>${pXml}</w:tc>`;
        })
        .join('');
      return `<w:tr>${cellsXml}</w:tr>`;
    })
    .join('');

  return `<w:tbl>${tblPr}${gridXml}${rowsXml}</w:tbl>${buildParagraphXml('', { spaceBefore: 0, spaceAfter: 80 })}`;
}

function convertBlockNodes(parent: Element, images: EmbeddedImage[]): string {
  let xml = '';
  parent.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent ?? '').trim();
      if (t) {
        xml += buildParagraphXml(buildTextRunXml(t, { sizeHalfPt: 26 }));
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === 'table') {
      xml += convertTableToXml(el, images);
      return;
    }
    if (tag === 'hr') {
      xml += buildParagraphXml('', { borderBottom: true, spaceBefore: 100, spaceAfter: 140 });
      return;
    }
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const sz = tag === 'h1' ? 34 : tag === 'h2' ? 30 : 28;
      const runs = collectInlineRuns(el, { bold: true, sizeHalfPt: sz, color: '0F172A' }, images);
      xml += buildParagraphXml(runs, { align: parseAlign(el), spaceBefore: 180, spaceAfter: 120 });
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
      items.forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${(idx + 1).toLocaleString('fa-IR')}. ` : '• ';
        const prefixRun = buildTextRunXml(prefix, { bold: true, sizeHalfPt: 26 });
        const runs = collectInlineRuns(li, { sizeHalfPt: 26 }, images);
        xml += buildParagraphXml(prefixRun + runs, {
          align: parseAlign(li),
          indentRight: 360,
          spaceBefore: 20,
          spaceAfter: 80,
        });
      });
      return;
    }
    if (tag === 'blockquote') {
      const runs = collectInlineRuns(el, { italic: true, sizeHalfPt: 26, color: '334155' }, images);
      xml += buildParagraphXml(runs, {
        align: parseAlign(el),
        indentRight: 360,
        shading: 'F8FAFC',
        spaceBefore: 80,
        spaceAfter: 120,
      });
      return;
    }
    if (tag === 'div' && el.classList.contains('kateb-signature-block')) {
      const sigItems = Array.from(el.querySelectorAll('.kateb-sig-item'));
      if (sigItems.length > 0) {
        sigItems.forEach((item) => {
          const runs = collectInlineRuns(item, { sizeHalfPt: 22 }, images);
          if (runs) {
            xml += buildParagraphXml(runs, { align: parseAlign(item), spaceBefore: 200, spaceAfter: 100 });
          }
        });
      } else {
        const runs = collectInlineRuns(el, { sizeHalfPt: 26 }, images);
        if (runs) {
          xml += buildParagraphXml(runs, { align: 'left', spaceBefore: 240, spaceAfter: 120 });
        }
      }
      return;
    }
    if (tag === 'div' || tag === 'section' || tag === 'article') {
      // Recurse if it contains nested block elements
      const hasBlocks = Array.from(el.children).some((c) =>
        ['p', 'div', 'table', 'ul', 'ol', 'h1', 'h2', 'h3', 'blockquote', 'hr'].includes(
          c.tagName.toLowerCase(),
        ),
      );
      if (hasBlocks) {
        xml += convertBlockNodes(el, images);
      } else {
        const runs = collectInlineRuns(el, { sizeHalfPt: 26 }, images);
        xml += buildParagraphXml(runs, { align: parseAlign(el) });
      }
      return;
    }

    // Default paragraph (<p> or inline element)
    const runs = collectInlineRuns(el, { sizeHalfPt: 26 }, images);
    xml += buildParagraphXml(runs, { align: parseAlign(el) });
  });
  return xml;
}

function cleanHex6(hex: string): string {
  const c = (hex || '#1e3a8a').replace('#', '').trim();
  if (c.length === 3) {
    return c.split('').map((ch) => ch + ch).join('').toUpperCase();
  }
  return /^[0-9a-fA-F]{6}$/.test(c) ? c.toUpperCase() : '1E3A8A';
}

function buildLetterheadWordHeaderXml(
  lh: LetterheadConfig,
  images: EmbeddedImage[],
): string {
  const hex = cleanHex6(lh.primaryColor);
  const lhFont = getLetterheadFontFamily(lh);
  const isModern = lh.style === 'modern';
  const isDouble = lh.style === 'royal' || lh.style === 'legal';
  const orgText = lh.orgName.trim() || 'نام سازمان یا شرکت';
  const subText = lh.subtitle.trim();

  const titleColor = isModern ? 'FFFFFF' : hex;
  const subColor = isModern ? 'E2E8F0' : '475569';
  const metaLabelColor = isModern ? 'CBD5E1' : '64748B';
  const metaValColor = isModern ? 'FFFFFF' : '0F172A';
  const cellFill = isModern ? hex : lh.style === 'royal' ? 'F8FAFC' : 'FFFFFF';

  let preXml = '';
  if (lh.style === 'classic' || lh.style === 'royal') {
    preXml = buildParagraphXml(
      buildTextRunXml('بسمه تعالی', { bold: true, sizeHalfPt: 22, color: hex, fontName: lhFont }),
      { align: 'center', spaceBefore: 0, spaceAfter: 80 },
    );
  }

  let logoRun = '';
  if (lh.logoDataUrl) {
    const decoded = decodeDataUrl(lh.logoDataUrl);
    if (decoded) {
      const idx = images.length + 1;
      const rId = `rIdImg${idx}`;
      const fileName = `image${idx}.${decoded.ext === 'png' ? 'png' : 'jpg'}`;
      const sideEmu = Math.round(48 * 9525);
      const img: EmbeddedImage = {
        rId,
        fileName,
        ext: decoded.ext,
        bytes: decoded.bytes,
        cx: sideEmu,
        cy: sideEmu,
      };
      images.push(img);
      logoRun = buildDrawingRunXml(img, idx + 10);
    }
  }

  const rightCellParagraphs: string[] = [];
  if (logoRun) {
    rightCellParagraphs.push(buildParagraphXml(logoRun, { align: 'right', spaceBefore: 0, spaceAfter: 40 }));
  }
  rightCellParagraphs.push(
    buildParagraphXml(
      buildTextRunXml(orgText, { bold: true, sizeHalfPt: 32, color: titleColor, fontName: lhFont }),
      { align: 'right', spaceBefore: 0, spaceAfter: subText ? 40 : 0 },
    ),
  );
  if (subText) {
    rightCellParagraphs.push(
      buildParagraphXml(
        buildTextRunXml(subText, { sizeHalfPt: 22, color: subColor, fontName: lhFont }),
        { align: 'right', spaceBefore: 0, spaceAfter: 0 },
      ),
    );
  }

  const metaParagraphs: string[] = [];
  const addMeta = (label: string, val: string) => {
    if (!val.trim()) return;
    metaParagraphs.push(
      buildParagraphXml(
        buildTextRunXml(`${label}: `, { sizeHalfPt: 20, color: metaLabelColor, fontName: lhFont }) +
          buildTextRunXml(val.trim(), { bold: true, sizeHalfPt: 20, color: metaValColor, fontName: lhFont }),
        { align: 'left', spaceBefore: 0, spaceAfter: 30 },
      ),
    );
  };
  addMeta('شماره', lh.letterNumber);
  addMeta('تاریخ', lh.letterDate);
  addMeta('پیوست', lh.attachment);
  if (metaParagraphs.length === 0) {
    metaParagraphs.push(buildParagraphXml('', { align: 'left', spaceBefore: 0, spaceAfter: 0 }));
  }

  const bottomBorderVal = isDouble ? 'double' : 'single';
  const bottomBorderSz = isModern ? '12' : isDouble ? '12' : '18';
  const rightAccentBorder =
    lh.style === 'minimal'
      ? `<w:tcBorders><w:right w:val="single" w:sz="24" w:space="0" w:color="${hex}"/></w:tcBorders>`
      : '';

  // Strict OOXML CT_TblPr order: tblW -> bidiVisual -> jc -> tblBorders -> tblLayout -> tblCellMar
  const tblPr = `<w:tblPr><w:tblW w:w="9412" w:type="dxa"/><w:bidiVisual/><w:jc w:val="center"/><w:tblBorders><w:top w:val="${lh.style === 'royal' || lh.style === 'legal' ? 'single' : 'none'}" w:sz="8" w:space="0" w:color="${hex}"/><w:left w:val="none"/><w:bottom w:val="${bottomBorderVal}" w:sz="${bottomBorderSz}" w:space="0" w:color="${hex}"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="140" w:type="dxa"/><w:left w:w="160" w:type="dxa"/><w:bottom w:w="140" w:type="dxa"/><w:right w:w="160" w:type="dxa"/></w:tblCellMar></w:tblPr>`;

  const tblGrid = '<w:tblGrid><w:gridCol w:w="6200"/><w:gridCol w:w="3212"/></w:tblGrid>';
  const shd = `<w:shd w:val="clear" w:color="auto" w:fill="${cellFill}"/>`;

  // Strict OOXML CT_TcPr order: tcW -> tcBorders -> shd -> vAlign
  const rightCell = `<w:tc><w:tcPr><w:tcW w:w="6200" w:type="dxa"/>${rightAccentBorder}${shd}<w:vAlign w:val="center"/></w:tcPr>${rightCellParagraphs.join('')}</w:tc>`;
  const leftCell = `<w:tc><w:tcPr><w:tcW w:w="3212" w:type="dxa"/>${shd}<w:vAlign w:val="center"/></w:tcPr>${metaParagraphs.join('')}</w:tc>`;

  return `${preXml}<w:tbl>${tblPr}${tblGrid}<w:tr>${rightCell}${leftCell}</w:tr></w:tbl>${buildParagraphXml('', { spaceBefore: 0, spaceAfter: 160 })}`;
}

function buildLetterheadWordFooterXml(lh: LetterheadConfig): string {
  if (!lh.footerText.trim()) return '';
  const hex = cleanHex6(lh.primaryColor);
  const lhFont = getLetterheadFontFamily(lh);
  return buildParagraphXml(
    buildTextRunXml(lh.footerText.trim(), { sizeHalfPt: 20, color: '475569', fontName: lhFont }),
    { align: 'center', borderTopColor: hex, spaceBefore: 320, spaceAfter: 60 },
  );
}

/**
 * Builds a genuine OOXML `.docx` ZIP package (WordprocessingML) with full
 * Persian RTL support, real Word tables, custom Pro letterheads, inline
 * formatting, and embedded signature images.
 */
export function buildDocxBlob(content: string): Blob {
  const html = normalizeRichHtml(content);
  const letterhead = parseLetterheadFromHtml(html) ?? parseLetterheadFromHtml(content);
  const bodyHtml = stripLetterheadBlockHtml(html);

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${bodyHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild ?? doc.body;

  const images: EmbeddedImage[] = [];
  const headerXml = letterhead ? buildLetterheadWordHeaderXml(letterhead, images) : '';
  const mainXml = convertBlockNodes(root, images) || buildParagraphXml('');
  const footerXml = letterhead ? buildLetterheadWordFooterXml(letterhead) : '';
  const bodyXml = `${headerXml}${mainXml}${footerXml}`;

  const documentXml = `${XML_DECL}
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1247" w:right="1247" w:bottom="1247" w:left="1247" w:header="708" w:footer="708" w:gutter="0"/>
      <w:bidi/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `${XML_DECL}
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="B Nazanin" w:hAnsi="B Nazanin" w:cs="B Nazanin"/>
        <w:sz w:val="26"/>
        <w:szCs w:val="26"/>
        <w:lang w:val="fa-IR" w:bidi="fa-IR"/>
        <w:rtl/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:bidi/>
        <w:spacing w:after="140" w:line="360" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:bidi/></w:pPr>
    <w:rPr><w:rtl/></w:rPr>
  </w:style>
</w:styles>`;

  const rootRelsXml = `${XML_DECL}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const imgRels = images
    .map(
      (img) =>
        `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.fileName}"/>`,
    )
    .join('\n  ');

  const docRelsXml = `${XML_DECL}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${imgRels}
</Relationships>`;

  const hasPng = images.some((i) => i.ext === 'png');
  const hasJpg = images.some((i) => i.ext === 'jpeg');
  const contentTypesXml = `${XML_DECL}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  ${hasJpg ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const zipFiles: { name: string; data: Uint8Array }[] = [
    { name: '[Content_Types].xml', data: enc(contentTypesXml) },
    { name: '_rels/.rels', data: enc(rootRelsXml) },
    { name: 'word/document.xml', data: enc(documentXml) },
    { name: 'word/styles.xml', data: enc(stylesXml) },
    { name: 'word/_rels/document.xml.rels', data: enc(docRelsXml) },
    ...images.map((img) => ({
      name: `word/media/${img.fileName}`,
      data: img.bytes,
    })),
  ];

  const bytes = buildZip(zipFiles);
  return new Blob([bytes as BlobPart], { type: DOCX_MIME });
}

export async function exportToWord(
  content: string,
  fileName: string,
): Promise<{ shared: boolean; downloaded: boolean; opened?: boolean }> {
  if (!content) throw new Error('Word export failed: no content');

  const blob = buildDocxBlob(content);
  const safeName = `${sanitizeFileName(fileName)}.docx`;
  const { saveBlobToDownloads, saveAndShareBlob, saveBlob } = await import('@/lib/capacitor');

  try {
    const result = await saveBlobToDownloads(blob, safeName);
    if (result.downloaded) {
      return { shared: false, downloaded: true, opened: result.opened };
    }
  } catch (err) {
    console.warn('[word] direct download failed, using share sheet', err);
  }

  try {
    return await saveAndShareBlob(blob, safeName);
  } catch (shareErr) {
    console.warn('[word] share failed, falling back to private save', shareErr);
  }

  const { downloaded } = await saveBlob(blob, safeName);
  return { shared: false, downloaded };
}
