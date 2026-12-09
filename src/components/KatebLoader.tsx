import { motion } from 'framer-motion';
import { PenLine } from 'lucide-react';

interface KatebLoaderProps {
  title?: string;
  subtitle?: string;
  fullScreen?: boolean;
}

export function KatebLoader({
  title = 'کاتب',
  subtitle = 'در حال آماده‌سازی...',
  fullScreen = false,
}: KatebLoaderProps) {
  return (
    <div
      className={
        fullScreen
          ? 'min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-slate-50 via-sky-50/40 to-slate-100 px-6 text-center'
          : 'flex flex-col items-center justify-center py-16 px-4 text-center'
      }
      dir="rtl"
    >
      <div className="relative mb-5 flex items-center justify-center">
        {/* Soft pulsing brand halo */}
        <motion.div
          animate={{ scale: [1, 1.22, 1], opacity: [0.35, 0.12, 0.35] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute h-20 w-20 rounded-3xl bg-gradient-to-br from-sky-400 to-indigo-500 blur-md"
        />
        {/* Brand emblem */}
        <motion.div
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 via-sky-700 to-teal-500 text-white shadow-xl shadow-sky-600/25"
        >
          <PenLine className="h-8 w-8" />
        </motion.div>
      </div>

      <p className="text-base font-bold text-slate-900">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{subtitle}</p>

      {/* Smooth animated loading dots */}
      <div className="mt-4 flex items-center gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-2 w-2 rounded-full bg-sky-500"
            animate={{ y: [0, -5, 0], opacity: [0.35, 1, 0.35] }}
            transition={{
              duration: 0.9,
              repeat: Infinity,
              delay: i * 0.16,
              ease: 'easeInOut',
            }}
          />
        ))}
      </div>
    </div>
  );
}
