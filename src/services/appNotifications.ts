import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import * as api from '@/lib/api';
import { getItem, setItem } from '@/lib/safeStorage';

interface KatebNotificationNative {
  requestPermission(): Promise<{ granted: boolean }>;
  configureBackgroundSync(opts: {
    apiUrl: string;
    token: string;
    lastId: number;
  }): Promise<{ scheduled: boolean; lastId: number }>;
  syncLastId(opts: { lastId: number }): Promise<{ lastId: number }>;
  clearBackgroundSync(): Promise<{ cleared: boolean }>;
  showNotification(opts: { id: number; title: string; body: string }): Promise<{ shown: boolean }>;
}

const KatebNotification = registerPlugin<KatebNotificationNative>('KatebNotification');

const LAST_NOTIF_ID_KEY = 'kateb_last_notif_id_v1';
const POLL_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes while foregrounded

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
    let lastId = parseInt(getItem(LAST_NOTIF_ID_KEY) || '0', 10) || 0;

    // Merge with native WorkManager's lastId so background-delivered alerts aren't shown twice
    if (Capacitor.isNativePlatform()) {
      try {
        const synced = await KatebNotification.syncLastId({ lastId });
        if (synced?.lastId > lastId) {
          lastId = synced.lastId;
          setItem(LAST_NOTIF_ID_KEY, String(lastId));
        }
      } catch {
        // ignore
      }
    }

    const items = await api.pollNotifications(lastId);
    if (!items.length) return;

    let maxId = lastId;
    for (const item of items) {
      if (item.id > maxId) maxId = item.id;
      await deliverNotification(item);
    }
    setItem(LAST_NOTIF_ID_KEY, String(maxId));

    if (Capacitor.isNativePlatform()) {
      KatebNotification.syncLastId({ lastId: maxId }).catch(() => {});
    }
  } catch {
    // Silent fail on network/server hiccup
  }
}

export function clearNativeBackgroundNotifications(): void {
  if (Capacitor.isNativePlatform()) {
    KatebNotification.clearBackgroundSync().catch(() => {});
  }
}

export function startAppNotificationsPoller(): () => void {
  let stopped = false;

  if (Capacitor.isNativePlatform()) {
    KatebNotification.requestPermission().catch(() => {});
    const token = getItem('kateb_token') || '';
    const lastId = parseInt(getItem(LAST_NOTIF_ID_KEY) || '0', 10) || 0;
    if (token) {
      KatebNotification.configureBackgroundSync({
        apiUrl: api.getStoredApiUrl(),
        token,
        lastId,
      })
        .then((res) => {
          if (res?.lastId && res.lastId > lastId) {
            setItem(LAST_NOTIF_ID_KEY, String(res.lastId));
          }
        })
        .catch(() => {});
    }
  }

  const run = () => {
    if (!stopped) {
      void pollAndShowAppNotifications();
    }
  };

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
