import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import * as api from '@/lib/api';
import { getItem, setItem } from '@/lib/safeStorage';

interface KatebNotificationNative {
  requestPermission(): Promise<{ granted: boolean }>;
  showNotification(opts: { id: number; title: string; body: string }): Promise<{ shown: boolean }>;
}

const KatebNotification = registerPlugin<KatebNotificationNative>('KatebNotification');

const LAST_NOTIF_ID_KEY = 'kateb_last_notif_id_v1';
const POLL_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes

export interface AppNotificationItem {
  id: number;
  title: string;
  body: string;
  category: string;
  created_at: string;
}

type ToastListener = (item: AppNotificationItem) => void;
const listeners = new Set<ToastListener>();

export function subscribeInAppNotifications(cb: ToastListener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

async function deliverNotification(item: AppNotificationItem): Promise<void> {
  // Always notify in-app toast subscribers (useful on web and while app is open)
  listeners.forEach((fn) => {
    try {
      fn(item);
    } catch {
      // ignore listener errors
    }
  });

  if (Capacitor.isNativePlatform()) {
    try {
      await KatebNotification.showNotification({
        id: item.id,
        title: item.title || 'کاتب',
        body: item.body,
      });
    } catch (err) {
      console.warn('[Notif] native showNotification failed', err);
    }
    return;
  }

  // Web Notification API fallback when granted
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(item.title || 'کاتب', {
        body: item.body,
        icon: '/kateb-logo.png',
      });
    } catch {
      // ignore web notification errors
    }
  }
}

export async function pollAndShowAppNotifications(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const lastId = parseInt(getItem(LAST_NOTIF_ID_KEY) || '0', 10) || 0;
    const items = await api.pollNotifications(lastId);
    if (!items.length) return;

    let maxId = lastId;
    for (const item of items) {
      if (item.id > maxId) maxId = item.id;
      await deliverNotification(item);
    }
    setItem(LAST_NOTIF_ID_KEY, String(maxId));
  } catch {
    // Silent fail on network/server hiccup
  }
}

export function startAppNotificationsPoller(): () => void {
  let stopped = false;

  // Request Android 13+ notification permission once cleanly
  if (Capacitor.isNativePlatform()) {
    KatebNotification.requestPermission().catch(() => {});
  }

  const run = () => {
    if (!stopped) {
      void pollAndShowAppNotifications();
    }
  };

  // Initial poll shortly after boot
  const bootTimer = window.setTimeout(run, 2500);
  const interval = window.setInterval(run, POLL_INTERVAL_MS);

  const onOnline = () => run();
  window.addEventListener('online', onOnline);

  let appStateHandle: { remove: () => Promise<void> } | null = null;
  if (Capacitor.isNativePlatform()) {
    CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) run();
    })
      .then((h) => {
        appStateHandle = h;
      })
      .catch(() => {});
  }

  return () => {
    stopped = true;
    window.clearTimeout(bootTimer);
    window.clearInterval(interval);
    window.removeEventListener('online', onOnline);
    if (appStateHandle) {
      void appStateHandle.remove();
    }
  };
}
