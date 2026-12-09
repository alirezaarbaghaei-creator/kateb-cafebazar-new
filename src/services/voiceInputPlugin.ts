import { isNativeApp } from '@/lib/capacitor';

const WRAPPED_METHODS = [
  'start',
  'stop',
  'cancel',
  'addListener',
  'removeAllListeners',
] as const;

type WrappedVoicePlugin = Record<
  (typeof WRAPPED_METHODS)[number],
  (...args: any[]) => Promise<any>
>;

let wrapped: WrappedVoicePlugin | null = null;
let loadPromise: Promise<boolean> | null = null;

function buildWrapper(proxy: any): WrappedVoicePlugin {
  const out = {} as WrappedVoicePlugin;
  for (const name of WRAPPED_METHODS) {
    out[name] = (...args: any[]) => proxy[name](...args);
  }
  return out;
}

export function getVoiceInputPluginSync(): WrappedVoicePlugin | null {
  return wrapped;
}

export async function ensureVoiceInputPlugin(): Promise<boolean> {
  if (wrapped) return true;
  if (!isNativeApp()) return false;

  if (!loadPromise) {
    loadPromise = import(/* @vite-ignore */ '@capacitor/core')
      .then(({ registerPlugin }) => {
        wrapped = buildWrapper(registerPlugin('VoiceInput'));
        return true;
      })
      .catch((err) => {
        console.warn('[voice-input] native plugin registration failed', err);
        loadPromise = null;
        return false;
      });
  }

  return loadPromise;
}
