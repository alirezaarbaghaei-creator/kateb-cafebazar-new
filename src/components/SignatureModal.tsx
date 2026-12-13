import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PenTool, Upload, Trash2, Check, X, RotateCcw } from 'lucide-react';
import { getItem, setItem } from '@/lib/safeStorage';

const SAVED_SIGNATURE_KEY = 'kateb_saved_signature_v1';

const PEN_COLORS = [
  { id: 'blue', label: 'آبی امضایی', value: '#1d4ed8' },
  { id: 'navy', label: 'سرمه‌ای', value: '#1e3a8a' },
  { id: 'black', label: 'مشکی', value: '#0f172a' },
];

interface SignatureModalProps {
  open: boolean;
  hasExistingSignature: boolean;
  onClose: () => void;
  onConfirm: (dataUrl: string) => void;
  onRemove?: () => void;
}

export function SignatureModal({
  open,
  hasExistingSignature,
  onClose,
  onConfirm,
  onRemove,
}: SignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'upload'>('draw');
  const [penColor, setPenColor] = useState(PEN_COLORS[0].value);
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
  }, [open]);

  // Setup crisp HiDPI canvas when modal opens in draw mode
  useEffect(() => {
    if (!open || tab !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(rect.width, 280);
    const h = Math.max(rect.height, 180);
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
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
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
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirm = () => {
    let finalUrl = '';
    if (tab === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas || !hasDrawn) return;
      finalUrl = canvas.toDataURL('image/png');
    } else {
      if (!uploadedUrl) return;
      finalUrl = uploadedUrl;
    }
    try {
      setItem(SAVED_SIGNATURE_KEY, finalUrl);
    } catch {
      // ignore storage quota errors
    }
    onConfirm(finalUrl);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.94, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.94, y: 16 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <PenTool className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">افزودن امضا به مکتوب</h3>
                  <p className="text-[11px] text-slate-400">روی صفحه بکشید یا تصویر امضا را بارگذاری کنید</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="بستن"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Reuse saved signature shortcut */}
            {savedSignature && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/50 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={savedSignature}
                    alt="امضای ذخیره‌شده"
                    className="h-9 max-w-[100px] rounded bg-white object-contain p-1 border border-slate-200"
                  />
                  <span className="text-xs font-medium text-indigo-800 truncate">امضای قبلی شما</span>
                </div>
                <button
                  type="button"
                  onClick={() => onConfirm(savedSignature)}
                  className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  استفاده سریع
                </button>
              </div>
            )}

            {/* Mode tabs */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 mb-4">
              <button
                type="button"
                onClick={() => setTab('draw')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                  tab === 'draw' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                کشیدن روی صفحه
              </button>
              <button
                type="button"
                onClick={() => setTab('upload')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                  tab === 'upload' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                بارگذاری تصویر
              </button>
            </div>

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
                          penColor === c.value ? 'scale-110 border-indigo-400 ring-2 ring-indigo-200' : 'border-white shadow'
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

                <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70">
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="h-44 w-full cursor-crosshair touch-none block"
                  />
                  {!hasDrawn && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                      امضای خود را با انگشت یا ماوس اینجا بکشید
                    </span>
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
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 text-center hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors"
                >
                  {uploadedUrl ? (
                    <img
                      src={uploadedUrl}
                      alt="پیش‌نمایش امضا"
                      className="max-h-32 max-w-full object-contain rounded-lg bg-white p-2 border border-slate-200"
                    />
                  ) : (
                    <>
                      <Upload className="h-7 w-7 text-indigo-400" />
                      <span className="text-xs font-semibold text-slate-700">انتخاب تصویر امضا از گالری یا فایل</span>
                      <span className="text-[11px] text-slate-400">فرمت‌های PNG، JPG یا WebP (ترجیحاً پس‌زمینه شفاف یا سفید)</span>
                    </>
                  )}
                </button>
                {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}
              </div>
            )}

            <div className="mt-5 flex items-center gap-2">
              {hasExistingSignature && onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                  حذف امضا
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={tab === 'draw' ? !hasDrawn : !uploadedUrl}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 shadow-md shadow-indigo-500/20"
              >
                <Check className="h-4 w-4" />
                ثبت امضا در مکتوب
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
