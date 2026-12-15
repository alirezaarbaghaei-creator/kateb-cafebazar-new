import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PenTool, Upload, X, RotateCcw, Plus } from 'lucide-react';
import { getItem, setItem } from '@/lib/safeStorage';

const SAVED_SIGNATURE_KEY = 'kateb_saved_signature_v1';

const PEN_COLORS = [
  { id: 'blue', label: 'آبی امضایی', value: '#1d4ed8' },
  { id: 'navy', label: 'سرمه‌ای', value: '#1e3a8a' },
  { id: 'black', label: 'مشکی', value: '#0f172a' },
];

export interface LetterSignature {
  id: string;
  dataUrl: string;
  label: string;
  xPct: number; // 0..88 (% from left edge of A4 page)
  yPct: number; // 0..92 (% from top edge of A4 page)
  height: number; // 36..180 px
  pageIndex?: number; // 0-based A4 page index (undefined = last page for legacy docs)
}

function escapeAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderSignaturesHtml(signatures: LetterSignature[]): string {
  if (!signatures.length) return '';
  const metaJson = escapeAttr(
    JSON.stringify(
      signatures.map((s) => ({
        id: s.id,
        label: s.label,
        xPct: Math.round(s.xPct * 10) / 10,
        yPct: Math.round(s.yPct * 10) / 10,
        height: Math.round(s.height),
        ...(typeof s.pageIndex === 'number' ? { pageIndex: s.pageIndex } : {}),
      })),
    ),
  );

  const itemsHtml = signatures
    .map((s) => {
      const h = Math.max(36, Math.min(180, Math.round(s.height || 76)));
      const x = Math.max(0, Math.min(88, Math.round(s.xPct * 10) / 10));
      const y = Math.max(0, Math.min(92, Math.round(s.yPct * 10) / 10));
      const align = x < 33 ? 'left' : x > 60 ? 'right' : 'center';
      const pageClass =
        typeof s.pageIndex === 'number' && s.pageIndex >= 0
          ? ` kateb-sig-page-${s.pageIndex}`
          : '';
      const labelHtml = s.label.trim()
        ? `<div class="kateb-sig-label" style="font-size: 11px; color: #475569; margin-top: 3px; white-space: nowrap;">${escapeAttr(s.label.trim())}</div>`
        : '';
      return `<div class="kateb-sig-item${pageClass}" style="position: absolute; left: ${x}%; top: ${y}%; z-index: 10; text-align: ${align};"><img src="${s.dataUrl}" alt="امضا" style="height: ${h}px; width: auto; max-width: ${Math.round(h * 3.2)}px; display: block; margin: 0 auto;" />${labelHtml}</div>`;
    })
    .join('');

  return `<div class="kateb-signature-block" data-sigs="${metaJson}">${itemsHtml}</div>`;
}

export function parseSignaturesFromHtml(html: string): LetterSignature[] {
  if (!html || !/kateb-signature-block/i.test(html)) return [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const block = doc.querySelector('.kateb-signature-block');
    if (!block) return [];

    const imgs = Array.from(block.querySelectorAll('img'));
    if (imgs.length === 0) return [];

    let metaList: Array<Partial<LetterSignature> & { align?: string }> = [];
    const rawMeta = block.getAttribute('data-sigs');
    if (rawMeta) {
      try {
        const parsed = JSON.parse(rawMeta);
        if (Array.isArray(parsed)) metaList = parsed;
      } catch {
        // ignore invalid metadata
      }
    }

    return imgs
      .map((img, idx) => {
        const m = metaList[idx] ?? {};
        const itemEl = img.closest('.kateb-sig-item') as HTMLElement | null;
        const itemStyle = itemEl?.getAttribute('style') || '';
        const imgStyle = img.getAttribute('style') || '';

        const leftMatch = /left\s*:\s*([0-9.]+)%/i.exec(itemStyle);
        const topMatch = /top\s*:\s*([0-9.]+)%/i.exec(itemStyle);
        const heightMatch = /height\s*:\s*([0-9.]+)px/i.exec(imgStyle);

        const fallbackX =
          m.align === 'right' ? 68 : m.align === 'center' ? 40 : idx % 2 === 0 ? 8 : 62;
        const fallbackY = Math.min(84, 74 + Math.floor(idx / 2) * 10);

        const parsedX = typeof m.xPct === 'number'
          ? m.xPct
          : leftMatch
            ? parseFloat(leftMatch[1])
            : fallbackX;
        const parsedY = typeof m.yPct === 'number'
          ? m.yPct
          : topMatch
            ? parseFloat(topMatch[1])
            : fallbackY;
        const parsedH = typeof m.height === 'number'
          ? m.height
          : heightMatch
            ? Math.round(parseFloat(heightMatch[1]))
            : 76;

        const labelEl = itemEl?.querySelector('.kateb-sig-label') as HTMLElement | null;
        const parsedLabel = typeof m.label === 'string' && m.label.trim()
          ? m.label
          : (labelEl?.textContent ?? '').trim();

        const classMatch = /kateb-sig-page-(\d+)/i.exec(itemEl?.className || '');
        const parsedPage =
          typeof m.pageIndex === 'number' && m.pageIndex >= 0
            ? m.pageIndex
            : classMatch
              ? parseInt(classMatch[1], 10)
              : undefined;

        return {
          id: m.id || `sig-${idx + 1}`,
          dataUrl: img.getAttribute('src') || '',
          label: parsedLabel,
          xPct: Number.isFinite(parsedX) ? parsedX : fallbackX,
          yPct: Number.isFinite(parsedY) ? parsedY : fallbackY,
          height: Number.isFinite(parsedH) ? parsedH : 76,
          ...(typeof parsedPage === 'number' && Number.isFinite(parsedPage) ? { pageIndex: parsedPage } : {}),
        };
      })
      .filter((s) => Boolean(s.dataUrl));
  } catch {
    return [];
  }
}

interface SignatureModalProps {
  open: boolean;
  existingCount: number;
  onClose: () => void;
  onAddSignature: (sig: LetterSignature) => void;
}

export function SignatureModal({
  open,
  existingCount,
  onClose,
  onAddSignature,
}: SignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'upload'>('draw');
  const [penColor, setPenColor] = useState(PEN_COLORS[0].value);
  const [label, setLabel] = useState('');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [uploadedUrl, setUploadedUrl] = useState<string>('');
  const [savedSignature, setSavedSignature] = useState<string>('');
  const [uploadError, setUploadError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = getItem(SAVED_SIGNATURE_KEY) || '';
    setSavedSignature(prev);
    setUploadError('');
    setHasDrawn(false);
    setUploadedUrl('');
    setLabel('');
  }, [open]);

  // Setup crisp HiDPI canvas when modal opens in draw mode
  useEffect(() => {
    if (!open || tab !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(rect.width, 280);
    const h = Math.max(rect.height, 175);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(ratio, ratio);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = penColor;
    }
    setHasDrawn(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCoords(e);
    lastPointRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = penColor;
      ctx.fillStyle = penColor;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const last = lastPointRef.current;
    if (!canvas || !ctx || !last) return;
    const pt = getCoords(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('لطفاً یک فایل تصویری معتبر (PNG یا JPG) انتخاب کنید.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('حجم تصویر باید کمتر از ۵ مگابایت باشد.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 440;
        const maxH = 180;
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setUploadedUrl(off.toDataURL('image/png'));
        }
      };
      img.onerror = () => setUploadError('خواندن تصویر ناموفق بود.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const trimCanvas = (canvas: HTMLCanvasElement): string => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas.toDataURL('image/png');
    const { width, height } = canvas;
    const imgData = ctx.getImageData(0, 0, width, height).data;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    let found = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (imgData[(y * width + x) * 4 + 3] > 10) {
          found = true;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!found) return canvas.toDataURL('image/png');
    const pad = 12;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + pad * 2);
    const out = document.createElement('canvas');
    out.width = Math.max(1, sw);
    out.height = Math.max(1, sh);
    const outCtx = out.getContext('2d');
    if (outCtx) outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return out.toDataURL('image/png');
  };

  const emitNewSignature = (dataUrl: string) => {
    setItem(SAVED_SIGNATURE_KEY, dataUrl);
    // Stagger default position nicely near the bottom of the paper so multiple signatures don't overlap
    const positions = [
      { xPct: 10, yPct: 78 },
      { xPct: 58, yPct: 78 },
      { xPct: 34, yPct: 68 },
      { xPct: 10, yPct: 62 },
    ];
    const pos = positions[existingCount % positions.length];
    onAddSignature({
      id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dataUrl,
      label: label.trim(),
      xPct: pos.xPct,
      yPct: pos.yPct,
      height: 76,
    });
  };

  const handleConfirm = () => {
    if (tab === 'draw') {
      if (!canvasRef.current || !hasDrawn) return;
      emitNewSignature(trimCanvas(canvasRef.current));
    } else {
      if (!uploadedUrl) return;
      emitNewSignature(uploadedUrl);
    }
  };

  const canSubmit = tab === 'draw' ? hasDrawn : Boolean(uploadedUrl);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4"
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            dir="rtl"
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <PenTool className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {existingCount > 0 ? 'افزودن امضای جدید' : 'درج امضا در مکتوب'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    پس از درج، می‌توانید امضا را روی صفحه جابه‌جا و تغییر اندازه دهید
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1 mb-4">
              <button
                type="button"
                onClick={() => setTab('draw')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                  tab === 'draw' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                کشیدن روی صفحه
              </button>
              <button
                type="button"
                onClick={() => setTab('upload')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                  tab === 'upload' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                انتخاب تصویر امضا
              </button>
            </div>

            {/* Optional caption */}
            <div className="mb-3">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="عنوان زیر امضا (اختیاری، مثلاً: امضای متقاضی)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
              />
            </div>

            {/* Quick reuse previously saved signature */}
            {savedSignature && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/50 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={savedSignature}
                    alt="امضای ذخیره‌شده"
                    className="h-9 max-w-[110px] object-contain rounded bg-white px-2 py-0.5 border border-indigo-100"
                  />
                  <span className="text-xs font-medium text-indigo-900 truncate">امضای ذخیره‌شده قبلی</span>
                </div>
                <button
                  type="button"
                  onClick={() => emitNewSignature(savedSignature)}
                  className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  درج روی صفحه
                </button>
              </div>
            )}

            {tab === 'draw' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">رنگ قلم:</span>
                    {PEN_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPenColor(c.value)}
                        title={c.label}
                        className={`h-6 w-6 rounded-full border-2 transition-transform ${
                          penColor === c.value ? 'scale-110 border-indigo-500 ring-2 ring-indigo-200' : 'border-white shadow'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    پاک کردن
                  </button>
                </div>

                <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60">
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="block h-44 w-full cursor-crosshair touch-none"
                  />
                  {!hasDrawn && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                      با انگشت یا موس اینجا امضا بکشید
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 py-8 text-slate-500 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors"
                >
                  <Upload className="h-7 w-7 text-indigo-500" />
                  <span className="text-xs font-semibold text-slate-700">انتخاب تصویر امضا از دستگاه</span>
                  <span className="text-[11px] text-slate-400">فرمت PNG (پس‌زمینه شفاف) یا JPG</span>
                </button>

                {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}

                {uploadedUrl && (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
                    <img src={uploadedUrl} alt="پیش‌نمایش امضا" className="max-h-24 max-w-full object-contain" />
                    <span className="text-[11px] text-emerald-600 font-medium">تصویر امضا آماده درج است</span>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleConfirm}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition-colors shadow-lg shadow-indigo-500/25"
              >
                <Plus className="h-4 w-4" />
                درج امضا روی مکتوب
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
