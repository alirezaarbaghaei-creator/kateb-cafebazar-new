/**
 * Pro Custom Letterhead (سربرگ سفارشی) engine.
 *
 * Uses pure HTML <table> layouts with zero flexbox and zero letter-spacing so
 * Persian RTL typography renders pixel-identically in both the browser preview
 * AND html2canvas PDF exports (no overlapping or disconnected glyphs).
 */

import { persianFonts, type PersianFontId } from '@/data/fonts';

export type LetterheadStyleId =
  | 'classic'
  | 'modern'
  | 'minimal'
  | 'royal'
  | 'corporate'
  | 'legal';

export interface LetterheadConfig {
  style: LetterheadStyleId;
  primaryColor: string;
  fontId?: PersianFontId;
  orgName: string;
  subtitle: string;
  logoDataUrl?: string;
  letterNumber: string;
  letterDate: string;
  attachment: string;
  footerText: string;
  applyToAllPages: boolean;
}

export interface LetterheadStyleMeta {
  id: LetterheadStyleId;
  name: string;
  desc: string;
}

export const LETTERHEAD_STYLES: LetterheadStyleMeta[] = [
  { id: 'classic', name: 'رسمی کلاسیک', desc: 'سربرگ استاندارد اداری با نوار دوتایی، بسمه تعالی و جدول شماره و تاریخ' },
  { id: 'modern', name: 'مدرن گرادیانی', desc: 'هدر رنگی یکپارچه با کادر مشخصات و فوتر هماهنگ' },
  { id: 'minimal', name: 'مینیمال اداری', desc: 'سبک مدرن و خلوت با خط تاکیدی عمودی و ساختار تمیز' },
  { id: 'royal', name: 'لوکس و تشریفاتی', desc: 'قاب رسمی با نشان بسمه تعالی، پس‌زمینه لطیف و جلوه مدیریتی' },
  { id: 'corporate', name: 'شرکتی و تجاری', desc: 'برندینگ حرفه‌ای سازمانی با قاب مشخصات و نوار تماس پایین صفحه' },
  { id: 'legal', name: 'حقوقی و وکالتی', desc: 'ساختار متقارن و سنگین با خطوط دوگانه رسمی مناسب دفاتر وکالت' },
];

export const LETTERHEAD_COLORS = [
  { id: 'navy', label: 'سرمه‌ای رسمی', hex: '#1e3a8a' },
  { id: 'sky', label: 'آبی کاربنی', hex: '#0369a1' },
  { id: 'emerald', label: 'سبز یشمی', hex: '#065f46' },
  { id: 'crimson', label: 'زرشکی تشریفاتی', hex: '#881337' },
  { id: 'gold', label: 'طلایی قهوه‌ای', hex: '#78350f' },
  { id: 'purple', label: 'بنفش اداری', hex: '#4c1d95' },
  { id: 'teal', label: 'فیروزه‌ای', hex: '#0f766e' },
  { id: 'slate', label: 'گرافیتی تیره', hex: '#1e293b' },
];

export function getLetterheadFontFamily(lh: LetterheadConfig | null | undefined): string {
  const font = persianFonts.find((f) => f.id === (lh?.fontId ?? 'vazirmatn'));
  return font?.cssFamily ?? 'Vazirmatn';
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseRgb(hex: string): [number, number, number] {
  const clean = (hex || '#1e3a8a').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [30, 58, 138];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function darkenHex(hex: string, factor = 0.72): string {
  const [r, g, b] = parseRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n * factor)));
  return `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
}

/** Height reserved at the top of an A4 page when this letterhead is rendered on that page. */
export function getLetterheadHeaderReserve(lh: LetterheadConfig | null): number {
  if (!lh) return 0;
  switch (lh.style) {
    case 'modern':
      return 134;
    case 'royal':
      return 146;
    case 'corporate':
      return 132;
    case 'legal':
      return 132;
    case 'minimal':
      return 108;
    case 'classic':
    default:
      return 138;
  }
}

/** Extra height reserved at the bottom of an A4 page when a letterhead footer is present. */
export function getLetterheadFooterReserve(lh: LetterheadConfig | null): number {
  if (!lh || !lh.footerText.trim()) return 0;
  return 38;
}

/** Strips any embedded letterhead metadata marker from letter HTML. */
export function stripLetterheadBlockHtml(html: string): string {
  if (!html || !/kateb-letterhead-data/i.test(html)) return html;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return html;
    root.querySelectorAll('.kateb-letterhead-data').forEach((el) => el.remove());
    return root.innerHTML.trim();
  } catch {
    return html.replace(/<div[^>]*class="kateb-letterhead-data"[^>]*>[\s\S]*?<\/div>/gi, '').trim();
  }
}

/**
 * Serializes a LetterheadConfig into a zero-footprint hidden HTML marker.
 * Uses the standard `title` attribute (which DOMPurify preserves even with
 * ALLOW_DATA_ATTR: false) so it survives sanitizeLetterHtml, archive save,
 * and never leaks into plain-text copy/share.
 */
export function renderLetterheadMarkerHtml(lh: LetterheadConfig | null): string {
  if (!lh) return '';
  const payload = escapeHtml(JSON.stringify(lh));
  return `<div class="kateb-letterhead-data" title="${payload}" style="display:none;"></div>`;
}

/** Parses an embedded LetterheadConfig from letter HTML, or null if none is attached. */
export function parseLetterheadFromHtml(html: string): LetterheadConfig | null {
  if (!html || !/kateb-letterhead-data/i.test(html)) return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const el = doc.querySelector('.kateb-letterhead-data');
    if (!el) return null;
    const raw = el.getAttribute('title') || el.getAttribute('data-lh');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LetterheadConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      style: parsed.style ?? 'classic',
      primaryColor: parsed.primaryColor || '#1e3a8a',
      fontId: parsed.fontId ?? 'vazirmatn',
      orgName: parsed.orgName || '',
      subtitle: parsed.subtitle || '',
      logoDataUrl: parsed.logoDataUrl || undefined,
      letterNumber: parsed.letterNumber || '',
      letterDate: parsed.letterDate || '',
      attachment: parsed.attachment || '',
      footerText: parsed.footerText || '',
      applyToAllPages: Boolean(parsed.applyToAllPages),
    };
  } catch {
    return null;
  }
}

/** Table-based metadata block (100% html2canvas-safe in RTL). */
function renderMetaTable(
  lh: LetterheadConfig,
  textColor = '#0f172a',
  labelColor = '#64748b',
): string {
  const rows: string[] = [];
  const addRow = (label: string, val: string) => {
    if (!val.trim()) return;
    rows.push(
      `<tr>
        <td style="border:none;background:transparent;padding:1px 0 1px 6px;font-size:11px;line-height:1.7;color:${labelColor};text-align:right;white-space:nowrap;">${label}:</td>
        <td style="border:none;background:transparent;padding:1px 0;font-size:11px;line-height:1.7;color:${textColor};font-weight:700;text-align:left;white-space:nowrap;">${escapeHtml(val.trim())}</td>
      </tr>`,
    );
  };
  addRow('شماره', lh.letterNumber);
  addRow('تاریخ', lh.letterDate);
  addRow('پیوست', lh.attachment);
  if (!rows.length) return '';
  return `<table dir="rtl" style="width:100%;border-collapse:collapse;margin:0;border:none;"><tbody>${rows.join('')}</tbody></table>`;
}

function renderLogoCell(
  lh: LetterheadConfig,
  size = 54,
  rounded = '10px',
  bg = 'transparent',
  border = 'none',
): string {
  if (!lh.logoDataUrl) return '';
  return `<td style="width:${size + 14}px;border:none;background:transparent;padding:0 0 0 12px;vertical-align:middle;">
    <div style="width:${size}px;height:${size}px;border-radius:${rounded};background:${bg};border:${border};padding:4px;box-sizing:border-box;text-align:center;overflow:hidden;">
      <img src="${lh.logoDataUrl}" alt="لوگو" style="max-width:${size - 10}px;max-height:${size - 10}px;object-fit:contain;display:inline-block;vertical-align:middle;" />
    </div>
  </td>`;
}

/**
 * Renders the top letterhead HTML block for a 794px A4 page.
 * Pure <table> layout + zero letter-spacing so html2canvas renders Persian text cleanly.
 */
export function renderLetterheadHeaderHtml(lh: LetterheadConfig): string {
  const color = lh.primaryColor || '#1e3a8a';
  const darkColor = darkenHex(color, 0.72);
  const softBg = hexToRgba(color, 0.065);
  const medBg = hexToRgba(color, 0.13);
  const borderTint = hexToRgba(color, 0.28);
  const fontFamily = `${getLetterheadFontFamily(lh)}, Tahoma, sans-serif`;
  const org = escapeHtml(lh.orgName.trim() || 'نام سازمان یا شرکت');
  const sub = lh.subtitle.trim() ? escapeHtml(lh.subtitle.trim()) : '';

  if (lh.style === 'modern') {
    const metaHtml = renderMetaTable(lh, '#ffffff', 'rgba(255,255,255,0.82)');
    return `
      <div dir="rtl" style="position:absolute;top:0;left:0;right:0;height:122px;background:linear-gradient(125deg, ${darkColor} 0%, ${color} 65%, ${hexToRgba(color, 0.88)} 100%);color:#ffffff;padding:18px 64px;box-sizing:border-box;font-family:${fontFamily};overflow:hidden;">
        <table dir="rtl" style="width:100%;height:86px;border-collapse:collapse;table-layout:fixed;margin:0;border:none;">
          <tbody>
            <tr>
              ${renderLogoCell(lh, 58, '12px', 'rgba(255,255,255,0.96)', '1px solid rgba(255,255,255,0.3)')}
              <td style="border:none;background:transparent;padding:0 0 0 12px;vertical-align:middle;text-align:right;">
                <div style="font-size:20px;font-weight:800;line-height:1.4;color:#ffffff;">${org}</div>
                ${sub ? `<div style="margin-top:4px;font-size:11.5px;font-weight:600;color:rgba(255,255,255,0.9);">${sub}</div>` : ''}
              </td>
              ${
                metaHtml
                  ? `<td style="width:176px;border:none;background:transparent;padding:0;vertical-align:middle;">
                      <div style="background:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.24);border-radius:10px;padding:7px 11px;">${metaHtml}</div>
                    </td>`
                  : ''
              }
            </tr>
          </tbody>
        </table>
      </div>
      <div style="position:absolute;top:122px;left:0;right:0;height:4px;background:${hexToRgba(color, 0.35)};"></div>
    `;
  }

  if (lh.style === 'minimal') {
    const metaHtml = renderMetaTable(lh, '#0f172a', '#64748b');
    return `
      <div dir="rtl" style="position:absolute;top:24px;left:64px;right:64px;padding-bottom:14px;border-bottom:1.5px solid #e2e8f0;box-sizing:border-box;font-family:${fontFamily};">
        <table dir="rtl" style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0;border:none;">
          <tbody>
            <tr>
              ${renderLogoCell(lh, 48, '10px', softBg)}
              <td style="border:none;background:transparent;border-right:4.5px solid ${color};padding:2px 14px 2px 12px;vertical-align:middle;text-align:right;">
                <div style="font-size:18.5px;font-weight:800;color:#0f172a;line-height:1.4;">${org}</div>
                ${sub ? `<div style="font-size:11.5px;font-weight:500;color:#64748b;margin-top:3px;">${sub}</div>` : ''}
              </td>
              ${
                metaHtml
                  ? `<td style="width:168px;border:none;background:transparent;border-right:1px solid #e2e8f0;padding:0 12px 0 0;vertical-align:middle;">${metaHtml}</td>`
                  : ''
              }
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  if (lh.style === 'royal') {
    const metaHtml = renderMetaTable(lh, '#1e293b', '#64748b');
    return `
      <div dir="rtl" style="position:absolute;top:16px;left:48px;right:48px;border:1.5px solid ${borderTint};border-radius:14px;background:${softBg};padding:11px 20px 13px 20px;box-sizing:border-box;font-family:${fontFamily};">
        <div style="text-align:center;font-size:12px;font-weight:800;color:${color};margin-bottom:6px;">بسمه تعالی</div>
        <table dir="rtl" style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0;border:none;">
          <tbody>
            <tr>
              ${renderLogoCell(lh, 52, '10px', '#ffffff', `1px solid ${borderTint}`)}
              <td style="border:none;background:transparent;padding:0 0 0 12px;vertical-align:middle;text-align:right;">
                <div style="font-size:18.5px;font-weight:800;color:${darkColor};line-height:1.4;">${org}</div>
                ${sub ? `<div style="font-size:11.5px;font-weight:600;color:#475569;margin-top:3px;">${sub}</div>` : ''}
              </td>
              ${
                metaHtml
                  ? `<td style="width:176px;border:none;background:transparent;padding:0;vertical-align:middle;">
                      <div style="background:#ffffff;border:1px solid ${borderTint};border-radius:10px;padding:6px 11px;">${metaHtml}</div>
                    </td>`
                  : ''
              }
            </tr>
          </tbody>
        </table>
      </div>
      <div style="position:absolute;top:138px;left:64px;right:64px;height:2px;background:${color};opacity:0.45;"></div>
    `;
  }

  if (lh.style === 'corporate') {
    const metaHtml = renderMetaTable(lh, '#0f172a', '#64748b');
    return `
      <div style="position:absolute;top:0;left:0;right:0;height:9px;background:linear-gradient(90deg, ${darkColor} 0%, ${color} 65%, ${hexToRgba(color, 0.45)} 100%);"></div>
      <div dir="rtl" style="position:absolute;top:22px;left:64px;right:64px;padding-bottom:14px;border-bottom:2px solid ${color};box-sizing:border-box;font-family:${fontFamily};">
        <table dir="rtl" style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0;border:none;">
          <tbody>
            <tr>
              ${renderLogoCell(lh, 56, '12px', softBg, `1.5px solid ${borderTint}`)}
              <td style="border:none;background:transparent;padding:0 0 0 12px;vertical-align:middle;text-align:right;">
                <div style="font-size:19.5px;font-weight:800;color:#0f172a;line-height:1.4;">${org}</div>
                ${sub ? `<div style="margin-top:4px;font-size:11.5px;font-weight:700;color:${darkColor};background:${medBg};padding:2px 9px;border-radius:6px;display:inline-block;">${sub}</div>` : ''}
              </td>
              <td style="width:178px;border:none;background:transparent;padding:0;vertical-align:middle;">
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-right:3px solid ${color};border-radius:10px;padding:7px 11px;">
                  ${metaHtml || `<div style="font-size:11px;font-weight:600;color:#64748b;text-align:center;">سند رسمی سازمانی</div>`}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  if (lh.style === 'legal') {
    const metaHtml = renderMetaTable(lh, '#0f172a', '#475569');
    return `
      <div style="position:absolute;top:16px;left:64px;right:64px;height:3px;background:${color};"></div>
      <div style="position:absolute;top:21px;left:64px;right:64px;height:1px;background:${borderTint};"></div>
      <div dir="rtl" style="position:absolute;top:29px;left:64px;right:64px;padding-bottom:13px;border-bottom:3px double ${color};box-sizing:border-box;font-family:${fontFamily};">
        <table dir="rtl" style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0;border:none;">
          <tbody>
            <tr>
              ${renderLogoCell(lh, 54, '50%', softBg, `1.5px solid ${borderTint}`)}
              <td style="border:none;background:transparent;padding:0 0 0 12px;vertical-align:middle;text-align:right;">
                <div style="font-size:18.5px;font-weight:800;color:${darkColor};line-height:1.4;">${org}</div>
                ${sub ? `<div style="font-size:12px;font-weight:600;color:#475569;margin-top:3px;">${sub}</div>` : ''}
              </td>
              ${
                metaHtml
                  ? `<td style="width:170px;border:none;background:transparent;border-right:2px solid ${borderTint};padding:0 12px 0 0;vertical-align:middle;">${metaHtml}</td>`
                  : ''
              }
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  // Default: 'classic'
  const metaHtml = renderMetaTable(lh, '#0f172a', '#64748b');
  return `
    <div style="position:absolute;top:0;left:0;right:0;height:6px;background:${color};"></div>
    <div style="position:absolute;top:6px;left:0;right:0;height:2px;background:${hexToRgba(color, 0.22)};"></div>
    <div dir="rtl" style="position:absolute;top:16px;left:64px;right:64px;box-sizing:border-box;font-family:${fontFamily};">
      <div style="text-align:center;font-size:11.5px;font-weight:700;color:${color};margin-bottom:6px;">بسمه تعالی</div>
      <div style="padding-bottom:12px;border-bottom:2px solid ${color};">
        <table dir="rtl" style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0;border:none;">
          <tbody>
            <tr>
              ${renderLogoCell(lh, 52, '10px', softBg, `1px solid ${borderTint}`)}
              <td style="border:none;background:transparent;padding:0 0 0 12px;vertical-align:middle;text-align:right;">
                <div style="font-size:18.5px;font-weight:800;color:${darkColor};line-height:1.4;">${org}</div>
                ${sub ? `<div style="font-size:11.5px;font-weight:500;color:#475569;margin-top:3px;">${sub}</div>` : ''}
              </td>
              ${
                metaHtml
                  ? `<td style="width:168px;border:none;background:transparent;border-right:2px solid ${borderTint};padding:0 12px 0 0;vertical-align:middle;">${metaHtml}</td>`
                  : ''
              }
            </tr>
          </tbody>
        </table>
      </div>
      <div style="margin-top:2px;height:1px;background:${borderTint};"></div>
    </div>
  `;
}

/** Renders the optional letterhead contact footer above the A4 page number. */
export function renderLetterheadFooterHtml(lh: LetterheadConfig): string {
  if (!lh.footerText.trim()) return '';
  const color = lh.primaryColor || '#1e3a8a';
  const softBg = hexToRgba(color, 0.065);
  const borderTint = hexToRgba(color, 0.32);
  const fontFamily = `${getLetterheadFontFamily(lh)}, Tahoma, sans-serif`;

  if (lh.style === 'modern' || lh.style === 'corporate') {
    return `
      <div dir="rtl" style="position:absolute;left:64px;right:64px;bottom:42px;border-radius:8px;background:${softBg};border-right:3.5px solid ${color};padding:6px 14px;font-family:${fontFamily};font-size:11px;font-weight:500;color:#334155;text-align:center;box-sizing:border-box;">
        ${escapeHtml(lh.footerText.trim())}
      </div>
    `;
  }

  if (lh.style === 'royal' || lh.style === 'legal') {
    return `
      <div dir="rtl" style="position:absolute;left:64px;right:64px;bottom:44px;border-top:2px double ${borderTint};padding-top:6px;font-family:${fontFamily};font-size:11px;font-weight:500;color:#475569;text-align:center;box-sizing:border-box;">
        ${escapeHtml(lh.footerText.trim())}
      </div>
    `;
  }

  return `
    <div dir="rtl" style="position:absolute;left:64px;right:64px;bottom:44px;border-top:1.5px solid ${borderTint};padding-top:6px;font-family:${fontFamily};font-size:11px;font-weight:500;color:#475569;text-align:center;box-sizing:border-box;">
      ${escapeHtml(lh.footerText.trim())}
    </div>
  `;
}
