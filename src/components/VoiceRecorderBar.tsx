import { motion, AnimatePresence } from 'framer-motion';
import { Mic, Square, X, Check, Send, AlertCircle } from 'lucide-react';
import { formatVoiceDuration } from '@/hooks/useVoiceInput';

interface VoiceMicButtonProps {
  isListening: boolean;
  disabled?: boolean;
  highlight?: boolean;
  size?: 'sm' | 'md';
  onClick: () => void;
  title?: string;
}

export function VoiceMicButton({
  isListening,
  disabled = false,
  highlight = false,
  size = 'md',
  onClick,
  title,
}: VoiceMicButtonProps) {
  const sizeClass = size === 'sm' ? 'h-10 w-10 rounded-xl' : 'h-10 w-10 sm:h-12 sm:w-12 rounded-xl sm:rounded-2xl';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? (isListening ? 'توقف ضبط صوتی' : 'ارسال پیام صوتی')}
      aria-label={isListening ? 'توقف ضبط صوتی' : 'ارسال پیام صوتی'}
      className={`relative flex shrink-0 items-center justify-center transition-all disabled:opacity-40 ${sizeClass} ${
        isListening
          ? 'bg-red-500 text-white shadow-lg shadow-red-500/35 hover:bg-red-600'
          : highlight
            ? 'bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-lg shadow-teal-500/30 hover:scale-105'
            : 'glass text-teal-600 hover:bg-teal-50 hover:text-teal-700 shadow-glass'
      }`}
    >
      {isListening && (
        <span className="absolute inset-0 animate-ping rounded-inherit bg-red-400/40 pointer-events-none rounded-2xl" />
      )}
      {!isListening && highlight && (
        <span className="absolute -inset-1 animate-pulse rounded-2xl border-2 border-teal-400/60 pointer-events-none" />
      )}
      {isListening ? (
        <Square className="h-4 w-4 fill-current relative z-10" />
      ) : (
        <Mic className="h-5 w-5 relative z-10" />
      )}
    </button>
  );
}

interface VoiceRecordingBannerProps {
  isListening: boolean;
  duration: number;
  transcript: string;
  error: string | null;
  confirmLabel?: string;
  confirmIcon?: 'check' | 'send';
  onStop: () => void;
  onCancel: () => void;
  onDismissError: () => void;
}

const WAVE_BARS = [0.4, 0.85, 1, 0.65, 0.9, 0.5];

export function VoiceRecordingBanner({
  isListening,
  duration,
  transcript,
  error,
  confirmLabel = 'ثبت متن صوتی',
  confirmIcon = 'check',
  onStop,
  onCancel,
  onDismissError,
}: VoiceRecordingBannerProps) {
  return (
    <AnimatePresence>
      {isListening && (
        <motion.div
          key="voice-recording"
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className="mb-3 rounded-2xl border border-red-200/80 bg-gradient-to-l from-red-50 via-rose-50/90 to-white p-3.5 shadow-sm"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" />
              </span>

              {/* Animated waveform */}
              <div className="flex items-center gap-0.5 h-5" aria-hidden="true">
                {WAVE_BARS.map((height, idx) => (
                  <motion.span
                    key={idx}
                    className="w-1 rounded-full bg-red-500"
                    animate={{
                      scaleY: [0.35, height, 0.45, 0.95, 0.35],
                    }}
                    transition={{
                      duration: 0.9,
                      repeat: Infinity,
                      delay: idx * 0.1,
                      ease: 'easeInOut',
                    }}
                    style={{ height: '100%' }}
                  />
                ))}
              </div>

              <span className="text-xs font-bold text-red-700 shrink-0">در حال ضبط پیام صوتی</span>
              <span className="rounded-lg bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 tabular-nums">
                {formatVoiceDuration(duration)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onCancel}
                className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                لغو
              </button>
              <button
                type="button"
                onClick={onStop}
                className="flex items-center gap-1 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors shadow-sm"
              >
                {confirmIcon === 'send' ? (
                  <Send className="h-3.5 w-3.5 -scale-x-100" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                {confirmLabel}
              </button>
            </div>
          </div>

          <p className="mt-2 rounded-xl bg-white/80 px-3 py-2 text-xs leading-relaxed text-slate-700 border border-red-100/80 min-h-[2.25rem]">
            {transcript ? (
              transcript
            ) : (
              <span className="text-slate-400">صحبت کنید... گفتار شما به‌صورت زنده به متن فارسی تبدیل می‌شود.</span>
            )}
          </p>
        </motion.div>
      )}

      {!isListening && error && (
        <motion.div
          key="voice-error"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          className="mb-3 flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5"
        >
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
          <p className="text-xs text-amber-800 flex-1">{error}</p>
          <button
            type="button"
            onClick={onDismissError}
            className="text-amber-600 hover:text-amber-800"
            aria-label="بستن خطا"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
