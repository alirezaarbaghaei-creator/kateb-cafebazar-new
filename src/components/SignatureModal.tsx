import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PenTool,
  Upload,
  Trash2,
  Check,
  X,
  RotateCcw,
  Plus,
  AlignRight,
  AlignCenter,
  AlignLeft,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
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
  height: number; // 44..160 px
  align: 'right' | 'center' | 'left';
  marginTop: number; // 0..80 px
  offsetX: number; // -120..120 px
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
        height: s.height,
        align: s.align,
        marginTop: s.marginTop,
        offsetX: s.offsetX,
      })),
    ),
  );

  const itemsHtml = signatures
    .map((s) => {
      const h = Math.max(40, Math.min(180, Math.round(s.height || 76)));
      const maxW = Math.round(h * 3);
      const mt = Math.max(0, Math.min(120, Math.round(s.marginTop || 16)));
      const ox = Math.max(-160, Math.min(160, Math.round(s.offsetX || 0)));
      const transformCss = ox !== 0 ? ` transform: translateX(${ox}px);` : '';
      const labelHtml = s.label.trim()
        ? `<div style="font-size: 11px; color: #475569; margin-top: 4px;">${escapeAttr(s.label.trim())}</div>`
        : '';
      return `<div class="kateb-sig-item" style="text-align: ${s.align}; margin-top: ${mt}px;${transformCss}"><div style="display: inline-block; text-align: center;"><img src="${s.dataUrl}" alt="امضا" style="height: ${h}px; max-width: ${maxW}px; width: auto; display: block; margin: 0 auto;" />${labelHtml}</div></div>`;
    })
    .join('');

  return `<div class="kateb-signature-block" data-sigs="${metaJson}">${itemsHtml}</div>`;
}

export function parseSignaturesFromHtml(html: string): LetterSignature[] {
  if (!html) return [];
  const blockMatch = html.match(/<div[^>]*class="kateb-signature-block"[^>]*>[\s\S]*?<\/div>\s*$/i)
    ?? html.match(/<div[^>]*class="kateb-signature-block"[^>]*>[\s\S]*?<\/div>/i);
  if (!blockMatch) return [];

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const block = doc.querySelector('.kateb-signature-block');
    if (!block) return [];

    const imgs = Array.from(block.querySelectorAll('img'));
    if (imgs.length === 0) return [];

    let metaList: Partial<LetterSignature>[] = [];
    const rawMeta = block.getAttribute('data-sigs');
    if (rawMeta) {
      try {
        const parsed = JSON.parse(rawMeta);
        if (Array.isArray(parsed)) metaList = parsed;
      } catch {
        // fallback to defaults
      }
    }

    return imgs.map((img, idx) => {
      const m = metaList[idx] ?? {};
      return {
        id: m.id || `sig-${idx + 1}`,
        dataUrl: img.getAttribute('src') || '',
        label: typeof m.label === 'string' ? m.label : '',
        height: typeof m.height === 'number' ? m.height : 76,
        align: m.align === 'right' || m.align === 'center' || m.align === 'left' ? m.align : 'left',
        marginTop: typeof m.marginTop === 'number' ? m.marginTop : 16,
        offsetX: typeof m.offsetX === 'number' ? m.offsetX : 0,
      };
    }).filter((s) => Boolean(s.dataUrl));
  } catch {
    return [];
  }
}

interface SignatureModalProps {
  open: boolean;
  signatures: LetterSignature[];
  onClose: () => void;
  onSaveSignatures: (signatures: LetterSignature[]) => void;
}

export function SignatureModal({
  open,
  signatures,
  onClose,
  onSaveSignatures,
}: SignatureModalProps) {
  const [draftSigs, setDraftSigs] = useState<LetterSignature[]>([]);
  const [view, setView] = useState<'list' | 'add'>('add');
  const [tab, setTab] = useState<'draw' | 'upload'>('draw');
  const [penColor, setPenColor] = useState(PEN_COLORS[0].value);
  const [newLabel, setNewLabel] = useState('');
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
    setDraftSigs(signatures);
    setView(signatures.length > 0 ? 'list' : 'add');
    const prev = getItem(SAVED_SIGNATURE_KEY) || '';
    setSavedSignature(prev);
    setUploadError('');
    setHasDrawn(false);
    setUploadedUrl('');
    setNewLabel('');
  }, [open, signatures]);

  // Setup crisp HiDPI canvas when in draw mode
  useEffect(() => {
    if (!open || view !== 'add' || tab !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(rect.width, 280);
    const h = Math.max(rect.height, 170);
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
  }, [open, view, tab]);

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

  const appendSignature = (dataUrl: string) => {
    setItem(SAVED_SIGNATURE_KEY, dataUrl);
    setSavedSignature(dataUrl);
    const item: LetterSignature = {
      id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dataUrl,
      label: newLabel.trim(),
      height: 76,
      align: draftSigs.length % 2 === 0 ? 'left' : 'right',
      marginTop: 16,
      offsetX: 0,
    };
    setDraftSigs((prev) => [...prev, item]);
    setNewLabel('');
    setUploadedUrl('');
    setHasDrawn(false);
    setView('list');
  };

  const handleAddFromCanvasOrUpload = () => {
    if (tab === 'draw') {
      if (!canvasRef.current || !hasDrawn) return;
      appendSignature(trimCanvas(canvasRef.current));
    } else {
      if (!uploadedUrl) return;
      appendSignature(uploadedUrl);
    }
  };

  const updateSig = (id: string, patch: Partial<LetterSignature>) => {
    setDraftSigs((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSig = (id: string) => {
    setDraftSigs((prev) => prev.filter((s) => s.id !== id));
  };

  const moveSig = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftSigs.length) return;
    setDraftSigs((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const canAdd = tab === 'draw' ? hasDrawn : Boolean(uploadedUrl);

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
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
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
                    {view === 'list' ? `مدیریت امضاها (${draftSigs.length.toLocaleString('fa-IR')})` : 'افزودن امضای جدید'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {view === 'list'
                      ? 'اندازه، محل قرارگیری و عنوان هر امضا را تنظیم کنید'
                      : 'امضا را روی صفحه بکشید یا تصویر آن را انتخاب کنید'}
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

            {view === 'list' ? (
              <div className="space-y-4">
                {draftSigs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
                    <p className="text-xs text-slate-500 mb-3">هنوز امضایی روی این مکتوب قرار نگرفته است</p>
                    <button
                      type="button"
                      onClick={() => setView('add')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-semibold hover:bg-indigo-700"
                    >
                      <Plus className="h-4 w-4" />
                      افزودن امضا
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {draftSigs.map((sig, idx) => (
                      <div key={sig.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                        {/* Preview + reorder/delete */}
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                            امضای {(idx + 1).toLocaleString('fa-IR')}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveSig(idx, -1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 disabled:opacity-35"
                              title="انتقال به بالا"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draftSigs.length - 1}
                              onClick={() => moveSig(idx, 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 disabled:opacity-35"
                              title="انتقال به پایین"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSig(sig.id)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                              title="حذف این امضا"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Live alignment/size mini-preview */}
                        <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2.5 overflow-hidden">
                          <div style={{ textAlign: sig.align, transform: `translateX(${Math.round(sig.offsetX * 0.5)}px)` }}>
                            <div className="inline-block text-center">
                              <img
                                src={sig.dataUrl}
                                alt="امضا"
                                style={{ height: `${Math.round(sig.height * 0.72)}px` }}
                                className="w-auto object-contain mx-auto"
                              />
                              {sig.label.trim() && (
                                <p className="text-[10px] text-slate-500 mt-1">{sig.label}</p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Label */}
                        <input
                          type="text"
                          value={sig.label}
                          onChange={(e) => updateSig(sig.id, { label: e.target.value })}
                          placeholder="عنوان زیر امضا (اختیاری، مثلاً: امضای متقاضی)"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                        />

                        {/* Alignment */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-600">محل افقی:</span>
                          <div className="flex items-center gap-1">
                            {[
                              { id: 'right' as const, label: 'راست', icon: AlignRight },
                              { id: 'center' as const, label: 'وسط', icon: AlignCenter },
                              { id: 'left' as const, label: 'چپ', icon: AlignLeft },
                            ].map((opt) => {
                              const Icon = opt.icon;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => updateSig(sig.id, { align: opt.id, offsetX: 0 })}
                                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                                    sig.align === opt.id
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300'
                                  }`}
                                >
                                  <Icon className="h-3.5 w-3.5" />
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Size & Position sliders */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                              <span>اندازه</span>
                              <span className="font-semibold text-slate-700">{sig.height}px</span>
                            </div>
                            <input
                              type="range"
                              min={44}
                              max={150}
                              value={sig.height}
                              onChange={(e) => updateSig(sig.id, { height: Number(e.target.value) })}
                              className="w-full accent-indigo-600"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                              <span>فاصله از بالا</span>
                              <span className="font-semibold text-slate-700">{sig.marginTop}px</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={80}
                              value={sig.marginTop}
                              onChange={(e) => updateSig(sig.id, { marginTop: Number(e.target.value) })}
                              className="w-full accent-indigo-600"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                              <span>جابه‌جایی ریز</span>
                              <span className="font-semibold text-slate-700" dir="ltr">{sig.offsetX}px</span>
                            </div>
                            <input
                              type="range"
                              min={-120}
                              max={120}
                              value={sig.offsetX}
                              onChange={(e) => updateSig(sig.id, { offsetX: Number(e.target.value) })}
                              className="w-full accent-indigo-600"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setView('add')}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 hover:bg-indigo-50 text-indigo-700 py-2.5 text-xs font-semibold transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  افزودن امضای جدید ({(draftSigs.length + 1).toLocaleString('fa-IR')})
                </button>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onSaveSignatures(draftSigs)}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-white py-3 text-sm font-semibold hover:bg-indigo-700 shadow-lg shadow-indigo-500/25"
                  >
                    <Check className="h-4 w-4" />
                    اعمال روی مکتوب
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-slate-200 text-slate-600 px-5 py-3 text-sm font-medium hover:bg-slate-50"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            ) : (
              <div>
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
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="عنوان زیر امضا (اختیاری، مثلاً: امضای طرف اول)"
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
                      onClick={() => appendSignature(savedSignature)}
                      className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      افزودن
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
                        <span className="text-[11px] text-emerald-600 font-medium">تصویر امضا آماده افزودن است</span>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-5 flex items-center gap-2">
                  {draftSigs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setView('list')}
                      className="rounded-xl border border-slate-200 text-slate-600 px-4 py-2.5 text-xs font-semibold hover:bg-slate-50"
                    >
                      بازگشت به لیست
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canAdd}
                    onClick={handleAddFromCanvasOrUpload}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition-colors shadow-lg shadow-indigo-500/25"
                  >
                    <Plus className="h-4 w-4" />
                    افزودن به مکتوب
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
