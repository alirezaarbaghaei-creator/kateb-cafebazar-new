import { useState, useRef, useCallback, useEffect } from 'react';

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
      return 'دسترسی به میکروفون داده نشد. لطفاً مجوز میکروفون را در مرورگر فعال کنید.';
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

  const isSupported = getSpeechRecognitionCtor() !== null;
  const [isListening, setIsListening] = useState(false);
  const [duration, setDuration] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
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

  const cleanup = useCallback(() => {
    stopTimer();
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
  }, [stopTimer]);

  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  const start = useCallback(() => {
    setError(null);

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('مرورگر شما از ضبط صوتی پشتیبانی نمی‌کند. لطفاً از Chrome یا Edge استفاده کنید.');
      return;
    }

    cleanup();
    cancelledRef.current = false;
    finalBufferRef.current = '';
    latestFullRef.current = '';
    setTranscript('');
    setDuration(0);

    try {
      const recognition = new Ctor();
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
        stopTimer();
        timerRef.current = setInterval(() => {
          setDuration((prev) => prev + 1);
        }, 1000);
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
  }, [cleanup, lang, stopTimer]);

  const stop = useCallback(() => {
    cancelledRef.current = false;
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
