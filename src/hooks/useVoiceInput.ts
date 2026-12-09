import { useState, useRef, useCallback, useEffect } from 'react';
import { isNativeApp } from '@/lib/capacitor';
import { ensureVoiceInputPlugin, getVoiceInputPluginSync } from '@/services/voiceInputPlugin';

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionLike, ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((this: SpeechRecognitionLike, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function mapVoiceError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'دسترسی به میکروفون داده نشد. لطفاً مجوز میکروفون را در تنظیمات گوشی یا مرورگر فعال کنید.';
    case 'no-speech':
      return 'صدایی شنیده نشد. لطفاً نزدیک‌تر به میکروفون صحبت کنید.';
    case 'audio-capture':
      return 'میکروفونی پیدا نشد. لطفاً اتصال میکروفون دستگاه را بررسی کنید.';
    case 'network':
      return 'برای تبدیل گفتار به متن نیاز به اتصال اینترنت است.';
    case 'aborted':
      return '';
    default:
      return 'خطا در ضبط پیام صوتی. لطفاً دوباره امتحان کنید.';
  }
}

export function formatVoiceDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const raw = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return raw.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export interface UseVoiceInputOptions {
  lang?: string;
  onInterim?: (text: string) => void;
  onFinish?: (finalText: string) => void;
}

export function useVoiceInput(options: UseVoiceInputOptions = {}) {
  const { lang = 'fa-IR', onInterim, onFinish } = options;

  const isSupported = isNativeApp() || getSpeechRecognitionCtor() !== null;
  const [isListening, setIsListening] = useState(false);
  const [duration, setDuration] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const nativeActiveRef = useRef(false);
  const nativeHandlesRef = useRef<{ remove: () => Promise<void> | void }[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = useRef(false);
  const finalBufferRef = useRef('');
  const latestFullRef = useRef('');
  const onInterimRef = useRef(onInterim);
  const onFinishRef = useRef(onFinish);

  useEffect(() => {
    onInterimRef.current = onInterim;
    onFinishRef.current = onFinish;
  }, [onInterim, onFinish]);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = setInterval(() => {
      setDuration((prev) => prev + 1);
    }, 1000);
  }, [stopTimer]);

  const clearNativeListeners = useCallback(() => {
    const handles = nativeHandlesRef.current;
    nativeHandlesRef.current = [];
    for (const h of handles) {
      try {
        void h.remove();
      } catch {
        // ignore
      }
    }
  }, []);

  const cleanup = useCallback(() => {
    stopTimer();
    clearNativeListeners();
    if (nativeActiveRef.current) {
      nativeActiveRef.current = false;
      const plugin = getVoiceInputPluginSync();
      if (plugin) {
        void plugin.cancel().catch(() => {});
      }
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore abort errors
      }
      recognitionRef.current = null;
    }
  }, [stopTimer, clearNativeListeners]);

  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  const startWebSpeech = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('مرورگر یا دستگاه شما از ضبط صوتی پشتیبانی نمی‌کند.');
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
        startTimer();
      };

      recognition.onresult = (event) => {
        let finalText = finalBufferRef.current;
        let interimText = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText = `${finalText} ${text}`.trim();
          } else {
            interimText = `${interimText} ${text}`.trim();
          }
        }

        finalBufferRef.current = finalText;
        const combined = `${finalText} ${interimText}`.trim();
        latestFullRef.current = combined;
        setTranscript(combined);
        onInterimRef.current?.(combined);
      };

      recognition.onerror = (event) => {
        const msg = mapVoiceError(event.error);
        if (msg) setError(msg);
      };

      recognition.onend = () => {
        stopTimer();
        setIsListening(false);
        recognitionRef.current = null;
        const committed = latestFullRef.current.trim();
        if (!cancelledRef.current && committed) {
          onFinishRef.current?.(committed);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      stopTimer();
      setIsListening(false);
      setError('امکان شروع ضبط صوتی وجود ندارد. لطفاً مجوز میکروفون را بررسی کنید.');
    }
  }, [lang, startTimer, stopTimer]);

  const startNativeSpeech = useCallback(async () => {
    const ok = await ensureVoiceInputPlugin();
    if (!ok) {
      startWebSpeech();
      return;
    }
    const plugin = getVoiceInputPluginSync();
    if (!plugin) {
      startWebSpeech();
      return;
    }

    clearNativeListeners();

    const hPartial = await plugin.addListener('partial', (ev: { text?: string }) => {
      if (cancelledRef.current) return;
      const text = (ev?.text ?? '').trim();
      if (!text) return;
      latestFullRef.current = text;
      setTranscript(text);
      onInterimRef.current?.(text);
    });

    const hResult = await plugin.addListener('result', (ev: { text?: string }) => {
      if (cancelledRef.current) return;
      const text = (ev?.text ?? '').trim();
      if (text) {
        latestFullRef.current = text;
        setTranscript(text);
      }
    });

    const hError = await plugin.addListener('error', (ev: { code?: string }) => {
      if (cancelledRef.current) return;
      const msg = mapVoiceError(ev?.code ?? 'unknown');
      if (msg) setError(msg);
    });

    const hEnd = await plugin.addListener('end', () => {
      stopTimer();
      nativeActiveRef.current = false;
      setIsListening(false);
      clearNativeListeners();
      const committed = latestFullRef.current.trim();
      if (!cancelledRef.current && committed) {
        onFinishRef.current?.(committed);
      }
    });

    nativeHandlesRef.current = [hPartial, hResult, hError, hEnd];

    try {
      const res = await plugin.start({ lang });
      if (res?.error) {
        clearNativeListeners();
        setIsListening(false);
        setError(mapVoiceError(res.error));
        return;
      }
      if (res?.fallback === 'web') {
        clearNativeListeners();
        startWebSpeech();
        return;
      }
      if (res?.listening) {
        nativeActiveRef.current = true;
        setIsListening(true);
        startTimer();
      }
    } catch {
      clearNativeListeners();
      startWebSpeech();
    }
  }, [lang, clearNativeListeners, startTimer, stopTimer, startWebSpeech]);

  const start = useCallback(() => {
    setError(null);
    cleanup();
    cancelledRef.current = false;
    finalBufferRef.current = '';
    latestFullRef.current = '';
    setTranscript('');
    setDuration(0);

    if (isNativeApp()) {
      void startNativeSpeech();
    } else {
      startWebSpeech();
    }
  }, [cleanup, startNativeSpeech, startWebSpeech]);

  const stop = useCallback(() => {
    cancelledRef.current = false;
    if (nativeActiveRef.current) {
      const plugin = getVoiceInputPluginSync();
      if (plugin) {
        void plugin.stop().catch(() => {});
      }
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        stopTimer();
        setIsListening(false);
      }
    } else {
      stopTimer();
      setIsListening(false);
    }
  }, [stopTimer]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    finalBufferRef.current = '';
    latestFullRef.current = '';
    setTranscript('');
    setDuration(0);
    setError(null);
    cleanup();
    setIsListening(false);
  }, [cleanup]);

  const clearError = useCallback(() => setError(null), []);

  return {
    isSupported,
    isListening,
    duration,
    transcript,
    error,
    start,
    stop,
    cancel,
    clearError,
  };
}
