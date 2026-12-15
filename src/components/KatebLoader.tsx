import { motion } from 'framer-motion';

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
          ? 'min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-white via-sky-50/40 to-slate-50 px-6 text-center'
          : 'flex flex-col items-center justify-center py-16 px-4 text-center'
      }
      dir="rtl"
    >
      <div className="relative mb-5 flex items-center justify-center">
        {/* Soft pulsing brand halo */}
        <motion.div
          animate={{ scale: [1, 1.18, 1], opacity: [0.3, 0.1, 0.3] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute h-24 w-24 rounded-3xl bg-sky-400/50 blur-xl"
        />
        {/* Main Kateb logo centered */}
        <motion.div
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          className="relative flex h-20 w-20 items-center justify-center rounded-2xl overflow-hidden shadow-xl shadow-sky-600/20"
        >
          <img
            src="/kateb-logo.png"
            alt="لوگوی کاتب"
            className="h-full w-full object-contain"
          />
        </motion.div>
      </div>

      <p className="text-base font-extrabold text-slate-900">{title}</p>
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
