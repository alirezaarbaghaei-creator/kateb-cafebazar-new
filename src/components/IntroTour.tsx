import { useEffect, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileDown,
  Mic,
  PenLine,
  PenTool,
  WifiOff,
  Sparkles,
} from 'lucide-react';

/**
 * First-run onboarding, shown once before the login page on new installs.
 * The "seen" flag itself is written by the parent via safeStorage.
 */
export const INTRO_SEEN_KEY = 'kateb_intro_v3_seen';

interface Slide {
  Icon: LucideIcon;
  grad: string;
  badge: string;
  title: string;
  desc: string;
  points: string[];
}

const slides: Slide[] = [
  {
    Icon: PenLine,
    grad: 'from-indigo-600 via-sky-600 to-teal-500',
    badge: 'دستیار هوشمند نگارش مکتوب',
    title: 'به کاتب خوش آمدید',
    desc: 'نامه‌های اداری، قراردادها، صورت‌جلسات، درخواست‌ها و اسناد رسمی خود را با استاندارد نگارش فارسی و در کمتر از یک دقیقه آماده کنید.',
    points: [
      'شروع رایگان با طرح آزمایشی و بدون تنظیمات پیچیده',
      'پشتیبانی از نگارش هوشمند (آنلاین) و نگارش دستی (آفلاین)',
      'صفحه‌آرایی رسمی با جدول‌بندی و استاندارد صفحه A4',
    ],
  },
  {
    Icon: Mic,
    grad: 'from-violet-600 to-fuchsia-500',
    badge: 'هوش مصنوعی + ورودی صوتی',
    title: 'بگویید تا کاتب بنویسد',
    desc: 'کافی است خواسته خود را تایپ کنید یا با صدا بگویید؛ کاتب پرسش‌های لازم را می‌پرسد، تاریخ و اعداد فارسی را خودکار تشخیص می‌دهد و متن رسمی و کامل تحویل می‌دهد.',
    points: [
      'ورودی صوتی فارسی هوشمند با تشخیص تاریخ شمسی و اعداد',
      'ساختار حرفه‌ای شامل تیتر، بندها، جدول و لحن رسمی',
      'پروفایل هوشمند با جای‌گذاری خودکار اطلاعات شما در نامه‌ها',
    ],
  },
  {
    Icon: WifiOff,
    grad: 'from-emerald-600 to-teal-500',
    badge: 'بدون نیاز به اینترنت',
    title: 'نگارش دستی و کاملاً آفلاین',
    desc: 'حتی وقتی به اینترنت دسترسی ندارید، با ۹ قالب آماده و پرکاربرد می‌توانید مکتوب بسازید، ویرایش کنید و در آرشیو ذخیره نمایید.',
    points: [
      '۹ قالب آماده آفلاین: نامه اداری، مرخصی، فاکتور، قرارداد، صورت‌جلسه و...',
      'حفظ نشست ورود در حالت آفلاین و دسترسی همیشگی به آرشیو',
      'همگام‌سازی خودکار مکتوب‌ها پس از اتصال مجدد به اینترنت',
    ],
  },
  {
    Icon: PenTool,
    grad: 'from-amber-500 to-orange-600',
    badge: 'امکانات حرفه‌ای ویرایشگر',
    title: 'امضای دیجیتال و فونت‌های رسمی',
    desc: 'امضای خود را روی صفحه بکشید یا تصویر آن را اضافه کنید، مستقیم روی برگه A4 جابه‌جا و تغییر اندازه دهید و از فونت‌های رسمی فارسی لذت ببرید.',
    points: [
      'امکان درج چندین امضا با جابه‌جایی و تغییر اندازه مستقیم روی صفحه',
      '۱۰ فونت فارسی اختصاصی و رسمی برای زیبایی بیشتر مکتوب‌ها',
      'ویرایشگر کامل با ابزارهای رنگ، تراز، تیتر و جدول',
    ],
  },
  {
    Icon: FileDown,
    grad: 'from-sky-600 to-indigo-700',
    badge: 'خروجی استاندارد و آماده چاپ',
    title: 'خروجی PDF و Word (.docx)',
    desc: 'مکتوب نهایی خود را با صفحه‌بندی تمیز A4 به‌صورت PDF آماده چاپ یا فایل Word قابل ویرایش دریافت کنید و با یک لمس به اشتراک بگذارید.',
    points: [
      'خروجی PDF استاندارد A4 بدون بریدگی متن در مرز صفحات',
      'خروجی فایل Word قابل ویرایش (.docx) با حفظ جدول و امضا',
      'ذخیره در آرشیو، کپی سریع و اشتراک‌گذاری مستقیم',
    ],
  },
];

const slideVariants = {
  enter: (d: number) => ({ x: d > 0 ? -44 : 44, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: d > 0 ? 44 : -44, opacity: 0 }),
};

export function IntroTour({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const total = slides.length;
  const isLast = index === total - 1;
  const slide = slides[index];
  const progressPct = Math.round(((index + 1) / total) * 100);

  const goNext = () => {
    setDir(1);
    setIndex((i) => Math.min(i + 1, total - 1));
  };
  const goPrev = () => {
    setDir(-1);
    setIndex((i) => Math.max(i - 1, 0));
  };
  const jumpTo = (i: number) => {
    setDir(i > index ? 1 : -1);
    setIndex(i);
  };

  // Keyboard: in RTL the "forward" arrow is ArrowLeft. Esc skips the tour.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
      else if (e.key === 'ArrowLeft') goNext();
      else if (e.key === 'ArrowRight') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // RTL swipe: dragging to the right reveals the next slide.
  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > 65 && !isLast) goNext();
    else if (info.offset.x < -65 && index > 0) goPrev();
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-surface"
      style={{ minHeight: '100dvh' }}
      dir="rtl"
    >
      {/* Ambient gradient blobs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-sky-300/35 blur-3xl" />
        <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-indigo-300/35 blur-3xl" />
        <div className="absolute top-1/3 left-1/2 h-64 w-64 rounded-full bg-teal-200/25 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-lg flex-col px-5 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {/* Top bar + progress */}
        <header className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {index > 0 ? (
                <button
                  type="button"
                  onClick={goPrev}
                  className="focus-ring flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:bg-white"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  قبلی
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-600 text-white shadow-sm">
                    <PenLine className="h-4 w-4" />
                  </div>
                  <span className="text-sm font-bold text-slate-800">کاتب</span>
                </div>
              )}
              <span className="text-xs font-medium text-slate-400">
                {(index + 1).toLocaleString('fa-IR')} از {total.toLocaleString('fa-IR')}
              </span>
            </div>
            <button
              type="button"
              onClick={onDone}
              className="focus-ring rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:bg-white/80 hover:text-slate-800"
            >
              رد کردن
            </button>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-200/70 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-l from-indigo-600 to-sky-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </header>

        {/* Main Slide Card */}
        <div className="flex flex-1 items-center py-5">
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div
              key={index}
              custom={dir}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.12}
              onDragEnd={handleDragEnd}
              className="w-full cursor-grab active:cursor-grabbing"
            >
              <div className="rounded-3xl border border-white/80 bg-white/85 p-6 sm:p-7 text-center shadow-xl shadow-slate-200/60 backdrop-blur-md">
                <motion.div
                  animate={{ y: [0, -6, 0] }}
                  transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                  className={`mx-auto flex h-20 w-20 items-center justify-center rounded-[1.5rem] bg-gradient-to-br ${slide.grad} shadow-lg shadow-indigo-500/20`}
                >
                  <slide.Icon className="h-9 w-9 text-white" />
                </motion.div>

                <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-100 px-3 py-1 text-[11px] font-semibold text-indigo-700">
                  <Sparkles className="h-3 w-3" />
                  {slide.badge}
                </div>

                <h2 className="mt-3 text-xl sm:text-2xl font-bold text-slate-900">
                  {slide.title}
                </h2>
                <p className="mt-2.5 text-sm leading-7 text-slate-600">{slide.desc}</p>

                <ul className="mt-5 space-y-2 text-right">
                  {slide.points.map((p) => (
                    <li
                      key={p}
                      className="flex items-start gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100">
                        <Check className="h-3 w-3 text-emerald-600" />
                      </span>
                      <span className="text-xs sm:text-[13px] leading-relaxed text-slate-700">
                        {p}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Footer dots + CTA */}
        <footer className="space-y-4 pb-1">
          <div className="flex items-center justify-center gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => jumpTo(i)}
                aria-label={`مرحله ${i + 1}`}
                className={`h-2.5 rounded-full transition-all duration-300 ${
                  i === index
                    ? 'w-8 bg-indigo-600'
                    : 'w-2.5 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={isLast ? onDone : goNext}
            className="focus-ring flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-indigo-600 to-sky-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/30 transition-all hover:brightness-105 active:scale-[0.99]"
          >
            {isLast ? 'ورود و شروع کار با کاتب' : 'مرحله بعد'}
            {isLast ? <Check className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
          </button>
        </footer>
      </div>
    </div>
  );
}
