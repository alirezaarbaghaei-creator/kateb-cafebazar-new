import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Crown,
  Palette,
  Upload,
  Trash2,
  Check,
  LayoutTemplate,
  Sparkles,
  Type,
} from 'lucide-react';
import { getItem, setItem } from '@/lib/safeStorage';
import { persianFonts, type PersianFontId } from '@/data/fonts';
import { loadAllSecondaryFonts } from '@/lib/fontLoader';
import {
  LETTERHEAD_STYLES,
  LETTERHEAD_COLORS,
  renderLetterheadHeaderHtml,
  type LetterheadConfig,
  type LetterheadStyleId,
} from '@/lib/letterhead';

const SAVED_LETTERHEAD_KEY = 'kateb_saved_letterhead_v1';

interface LetterheadModalProps {
  open: boolean;
  current: LetterheadConfig | null;
  defaultOrgName?: string;
  defaultSubtitle?: string;
  defaultFooter?: string;
  onClose: () => void;
  onApply: (config: LetterheadConfig) => void;
  onRemove: () => void;
}

function loadSavedLetterhead(): Partial<LetterheadConfig> | null {
  try {
    const raw = getItem(SAVED_LETTERHEAD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<LetterheadConfig>) : null;
  } catch {
    return null;
  }
}

function todayPersian(): string {
  try {
    return new Date().toLocaleDateString('fa-IR');
  } catch {
    return '';
  }
}

export function LetterheadModal({
  open,
  current,
  defaultOrgName = '',
  defaultSubtitle = '',
  defaultFooter = '',
  onClose,
  onApply,
  onRemove,
}: LetterheadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(0.45);

  const [style, setStyle] = useState<LetterheadStyleId>('classic');
  const [primaryColor, setPrimaryColor] = useState('#1e3a8a');
  const [fontId, setFontId] = useState<PersianFontId>('vazirmatn');
  const [orgName, setOrgName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const [letterNumber, setLetterNumber] = useState('');
  const [letterDate, setLetterDate] = useState('');
  const [attachment, setAttachment] = useState('');
  const [footerText, setFooterText] = useState('');
  const [applyToAllPages, setApplyToAllPages] = useState(false);

  useEffect(() => {
    if (!open) return;
    loadAllSecondaryFonts();
    const saved = loadSavedLetterhead();
    const src = current ?? saved;
    setStyle(src?.style ?? 'classic');
    setPrimaryColor(src?.primaryColor || '#1e3a8a');
    setFontId(src?.fontId ?? 'vazirmatn');
    setOrgName(src?.orgName || defaultOrgName || '');
    setSubtitle(src?.subtitle || defaultSubtitle || '');
    setLogoDataUrl(src?.logoDataUrl);
    setLetterNumber(current?.letterNumber ?? saved?.letterNumber ?? '');
    setLetterDate(current?.letterDate ?? todayPersian());
    setAttachment(current?.attachment ?? 'ندارد');
    setFooterText(src?.footerText || defaultFooter || '');
    setApplyToAllPages(Boolean(src?.applyToAllPages));
  }, [open, current, defaultOrgName, defaultSubtitle, defaultFooter]);

  // Dynamically fit the 794px A4 letterhead preview to the exact modal width on mobile & desktop
  useEffect(() => {
    if (!open) return;
    const el = previewWrapRef.current;
    if (!el) return;
    const update = () => {
      const available = Math.max(220, el.clientWidth - 16);
      setPreviewScale(Math.min(0.72, Math.max(0.28, available / 794)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const draftConfig: LetterheadConfig = {
    style,
    primaryColor,
    fontId,
    orgName,
    subtitle,
    logoDataUrl,
    letterNumber,
    letterDate,
    attachment,
    footerText,
    applyToAllPages,
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 220;
        const ratio = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setLogoDataUrl(canvas.toDataURL('image/png'));
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleConfirm = () => {
    const finalConfig: LetterheadConfig = {
      ...draftConfig,
      orgName: draftConfig.orgName.trim() || defaultOrgName || 'سازمان / دفتر رسمی',
    };
    try {
      setItem(SAVED_LETTERHEAD_KEY, JSON.stringify(finalConfig));
    } catch {
      // ignore storage quota
    }
    onApply(finalConfig);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
        >
          <motion.div
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
            className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-600 text-white shadow-md">
                  <LayoutTemplate className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-base font-extrabold text-slate-900">سربرگ سفارشی مکتوب</h3>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                      <Crown className="h-3 w-3" />
                      حرفه‌ای
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">انتخاب طرح، رنگ سازمانی، لوگو و مشخصات سربرگ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:text-slate-800"
                aria-label="بستن"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Live Responsive Preview of the selected Letterhead (fits any mobile width cleanly) */}
              <div>
                <p className="text-xs font-bold text-slate-600 mb-2 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  پیش‌نمایش زنده سربرگ
                </p>
                <div
                  ref={previewWrapRef}
                  className="rounded-2xl bg-slate-100 border border-slate-200 p-2 overflow-hidden"
                >
                  <div
                    dir="ltr"
                    className="relative mx-auto overflow-hidden rounded-lg bg-white shadow-sm border border-slate-200/80"
                    style={{
                      width: `${Math.round(794 * previewScale)}px`,
                      height: `${Math.round(154 * previewScale)}px`,
                    }}
                  >
                    <div
                      style={{
                        width: '794px',
                        height: '154px',
                        transform: `scale(${previewScale})`,
                        transformOrigin: 'top left',
                      }}
                    >
                      <div
                        className="relative w-full h-full bg-white"
                        dangerouslySetInnerHTML={{ __html: renderLetterheadHeaderHtml(draftConfig) }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 1. Style Picker (6 designs) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">انتخاب طرح سربرگ</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {LETTERHEAD_STYLES.map((item) => {
                    const active = style === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setStyle(item.id)}
                        className={`rounded-xl border p-2.5 text-right transition-all ${
                          active
                            ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-xs font-bold ${active ? 'text-indigo-900' : 'text-slate-800'}`}>
                            {item.name}
                          </span>
                          {active && <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />}
                        </div>
                        <p className="text-[10px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">{item.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Brand Color Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5 text-indigo-500" />
                  رنگ اصلی سربرگ
                </label>
                <div className="flex items-center flex-wrap gap-2">
                  {LETTERHEAD_COLORS.map((c) => {
                    const active = primaryColor.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPrimaryColor(c.hex)}
                        title={c.label}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/60 shadow-inner"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}

                  {/* Custom color input */}
                  <label className="flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer hover:bg-slate-100">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span>رنگ دلخواه</span>
                  </label>
                </div>
              </div>

              {/* 2.5 Letterhead Font Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                  <Type className="h-3.5 w-3.5 text-indigo-500" />
                  فونت نوشته‌های سربرگ
                </label>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {persianFonts.map((f) => {
                    const active = fontId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFontId(f.id)}
                        style={{ fontFamily: `${f.cssFamily}, Tahoma, sans-serif` }}
                        className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Organization Name, Subtitle & Logo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">نام سازمان / شرکت / شخص</label>
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="مثلاً شرکت مهندسی فناوری کاتب"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">عنوان فرعی / سمت / شعار (اختیاری)</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="مثلاً دفتر مدیریت عامل"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus-ring"
                  />
                </div>
              </div>

              {/* Logo Upload */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center gap-3 min-w-0">
                  {logoDataUrl ? (
                    <img
                      src={logoDataUrl}
                      alt="لوگو"
                      className="h-11 w-11 rounded-xl border border-slate-200 bg-white object-contain p-1 shrink-0"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-400 shrink-0">
                      <Upload className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800">لوگوی اختصاصی (اختیاری)</p>
                    <p className="text-[11px] text-slate-500 truncate">تصویر PNG یا JPG با پس‌زمینه شفاف یا سفید</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    {logoDataUrl ? 'تغییر لوگو' : 'بارگذاری'}
                  </button>
                  {logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoDataUrl(undefined)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-50 text-red-600 hover:bg-red-100"
                      title="حذف لوگو"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* 4. Letter Metadata (Number, Date, Attachment) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">شماره نامه</label>
                  <input
                    type="text"
                    value={letterNumber}
                    onChange={(e) => setLetterNumber(e.target.value)}
                    placeholder="مثلاً ۱۴۰۵/۱۰۲"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">تاریخ</label>
                  <input
                    type="text"
                    value={letterDate}
                    onChange={(e) => setLetterDate(e.target.value)}
                    placeholder="۱۴۰۵/۰۹/۲۴"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">پیوست</label>
                  <input
                    type="text"
                    value={attachment}
                    onChange={(e) => setAttachment(e.target.value)}
                    placeholder="دارد / ندارد"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus-ring"
                  />
                </div>
              </div>

              {/* 5. Footer Text */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اطلاعات تماس پایین صفحه (اختیاری)
                </label>
                <input
                  type="text"
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="نشانی · تلفن: ۰۲۱-۸۸۰۰۰۰۰۰ · وب‌سایت یا ایمیل"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus-ring"
                />
              </div>

              {/* 6. Apply to all pages toggle */}
              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-slate-800">تکرار سربرگ در همه صفحات</p>
                  <p className="text-[11px] text-slate-500">در حالت غیرفعال، سربرگ فقط روی صفحه اول اعمال می‌شود</p>
                </div>
                <input
                  type="checkbox"
                  checked={applyToAllPages}
                  onChange={(e) => setApplyToAllPages(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600 rounded"
                />
              </label>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-between gap-2.5 px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 shrink-0">
              {current ? (
                <button
                  type="button"
                  onClick={onRemove}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 text-red-600 px-3.5 py-2.5 text-xs font-bold hover:bg-red-100 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  حذف سربرگ
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-white border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 text-white px-5 py-2.5 text-xs font-bold shadow-md shadow-indigo-500/25 hover:opacity-95"
                >
                  <Check className="h-4 w-4" />
                  اعمال سربرگ
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
