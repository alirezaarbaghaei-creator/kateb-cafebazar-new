/**
 * Single owner of the SmsAutofill (Google SMS User Consent) plugin proxy.
 *
 * Uses Google Play Services SMS User Consent API on Android:
 * - Zero SMS permissions and zero NotificationListenerService settings toggle.
 * - Works with any Iranian SMS pattern provider without needing an app hash.
 *
 * The raw Capacitor Proxy NEVER leaves this file so it cannot be treated as a
 * thenable by JS promise resolution.
 */

import { isNativeApp } from '@/lib/capacitor';

const WRAPPED_METHODS = [
  'start',
  'stop',
  'isEnabled',
  'addListener',
  'removeAllListeners',
] as const;

type WrappedPlugin = Record<
  (typeof WRAPPED_METHODS)[number],
  (...args: any[]) => Promise<any>
>;

/** Payload of the 'code' event emitted when an OTP is read out of an SMS. */
export interface SmsCodeEvent {
  /** The extracted code, always ASCII digits. */
  code: string;
}

/** Result of isEnabled(). */
export interface SmsAutofillAccess {
  /** true when the user has granted notification access in Settings. */
  enabled: boolean;
}

/** Result of start()/stop(). */
export interface SmsAutofillStatus {
  /** true when codes are being forwarded to JS. */
  listening: boolean;
  /** Notification access state, echoed so one call can decide the whole flow. */
  enabled?: boolean;
}

let wrapped: WrappedPlugin | null = null;
let loadPromise: Promise<boolean> | null = null;

/**
 * Builds the thenable-proof wrapper around the raw Capacitor proxy.
 * Every call keeps the proxy as the receiver so routing still works.
 */
function buildWrapper(proxy: any): WrappedPlugin {
  const out = {} as WrappedPlugin;
  for (const name of WRAPPED_METHODS) {
    out[name] = (...args: any[]) => proxy[name](...args);
  }
  return out;
}

/**
 * The plugin wrapper, or null before it has been loaded.
 *
 * Synchronous on purpose, and safe to return from an async function because the
 * wrapper is a plain object with no `then` property.
 */
export function getSmsAutofillPluginSync(): WrappedPlugin | null {
  return wrapped;
}

/**
 * Loads `@capacitor/core` and registers the plugin exactly once.
 * Resolves to a BOOLEAN — the raw proxy stays inside this module.
 */
export async function ensureSmsAutofillPlugin(): Promise<boolean> {
  if (wrapped) return true;
  // Off native (plain browser) there is no notification listener and no access
  // toggle, so there is nothing to register. Report false rather than throwing;
  // the caller keeps manual code entry, which is the browser behaviour anyway.
  if (!isNativeApp()) return false;

  if (!loadPromise) {
    loadPromise = import(/* @vite-ignore */ '@capacitor/core')
      .then(({ registerPlugin }) => {
        wrapped = buildWrapper(registerPlugin('SmsAutofill'));
        return true;
      })
      .catch((err) => {
        console.warn('[sms-autofill] plugin registration failed', err);
        loadPromise = null; // allow a later retry
        return false;
      });
  }

  return loadPromise;
}

