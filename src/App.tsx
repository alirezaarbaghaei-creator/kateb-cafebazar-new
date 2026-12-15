import { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { App as CapacitorApp } from '@capacitor/app';
import { Sidebar, BottomNav } from '@/components/Navigation';
import { MobileHeader } from '@/components/MobileHeader';
import { Dashboard } from '@/pages/Dashboard';
import { AuthPage } from '@/pages/AuthPage';
import { OfflineBanner } from '@/components/OfflineBanner';
import { UpgradeModal } from '@/components/UpgradeModal';
import { KatebLoader } from '@/components/KatebLoader';

// Route-level code splitting: keeps TipTap (~422 KB), jsPDF (~543 KB),
// AdminPage, and ManagerPage completely out of the initial boot bundle.
const Templates = lazy(() => import('@/pages/Templates').then((m) => ({ default: m.Templates })));
const ChatFlow = lazy(() => import('@/pages/ChatFlow').then((m) => ({ default: m.ChatFlow })));
const Preview = lazy(() => import('@/pages/Preview').then((m) => ({ default: m.Preview })));
const Archive = lazy(() => import('@/pages/Archive').then((m) => ({ default: m.Archive })));
const ProfilePage = lazy(() => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const Discovery = lazy(() => import('@/pages/Discovery').then((m) => ({ default: m.Discovery })));
const Drafts = lazy(() => import('@/pages/Drafts').then((m) => ({ default: m.Drafts })));
const AdminPage = lazy(() => import('@/pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const AccountPage = lazy(() => import('@/pages/AccountPage').then((m) => ({ default: m.AccountPage })));
const PricingPage = lazy(() => import('@/pages/PricingPage').then((m) => ({ default: m.PricingPage })));
const ManagerPage = lazy(() => import('@/pages/ManagerPage').then((m) => ({ default: m.ManagerPage })));
const PaymentCallback = lazy(() => import('@/pages/PaymentCallback').then((m) => ({ default: m.PaymentCallback })));
const PaymentResult = lazy(() => import('@/pages/PaymentResult').then((m) => ({ default: m.PaymentResult })));
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { useDraftsStore } from '@/store/draftsStore';
import { useProfileStore } from '@/store/profileStore';
import { useArchiveStore } from '@/store/archiveStore';
import { useTemplateStore } from '@/store/templateStore';
import { useDeepLinks, parseDeepLink } from '@/hooks/useDeepLinks';
import { initPushNotifications, cleanupPushNotifications } from '@/services/pushNotifications';
import {
  startAppNotificationsPoller,
  subscribeInAppNotifications,
  clearNativeBackgroundNotifications,
  type AppNotificationItem,
} from '@/services/appNotifications';
import { IntroTour, INTRO_SEEN_KEY } from '@/components/IntroTour';
import { getItem as getStoredItem, setItem as setStoredItem } from '@/lib/safeStorage';
import { installDiagnostics } from '@/services/diagnostics';

// Install the global error capture at module load, before React mounts, so early
// failures are recorded too. Safe to call repeatedly.
installDiagnostics();

function AppShell() {
  const currentPage = useAppStore((s) => s.currentPage);
  const setPage = useAppStore((s) => s.setPage);
  const session = useAuthStore((s) => s.session);
  const user = useAuthStore((s) => s.user);
  const loading = useAuthStore((s) => s.loading);
  const restoreSession = useAuthStore((s) => s.restoreSession);
  const loadDrafts = useDraftsStore((s) => s.loadDrafts);
  const loadProfiles = useProfileStore((s) => s.loadProfiles);
  const ensureDefaultProfile = useProfileStore((s) => s.ensureDefaultProfile);
  const loadLetters = useArchiveStore((s) => s.loadLetters);
  const loadTemplates = useTemplateStore((s) => s.loadTemplates);

  // Track whether we're showing a standalone payment page (not part of the SPA)
  const [paymentView, setPaymentView] = useState<'callback' | 'result' | null>(() => {
    const path = window.location.pathname;
    if (path === '/payment/callback') return 'callback';
    if (path === '/payment/result') return 'result';
    return null;
  });

  // First-run onboarding: shown once before the login page, then remembered
  // in safeStorage (memory fallback on WebViews where localStorage is blocked).
  const [introSeen, setIntroSeen] = useState(() => getStoredItem(INTRO_SEEN_KEY) === '1');

  const handleIntroDone = () => {
    setStoredItem(INTRO_SEEN_KEY, '1');
    setIntroSeen(true);
  };

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  // Initialize FCM push notifications on native (Android) builds.
  // Stage 1: permission + registration + listeners only; token is logged.
  useEffect(() => {
    initPushNotifications().catch((err) => {
      console.error('[Push] Init failed', err);
    });
    return () => {
      cleanupPushNotifications().catch(() => {});
    };
  }, []);

  const sessionToken = session?.access_token ?? null;
  const userId = user?.id ?? null;
  const [inAppToast, setInAppToast] = useState<AppNotificationItem | null>(null);

  // Start native/web app-notification poller once signed in; cancel background worker on logout
  useEffect(() => {
    if (!sessionToken) {
      clearNativeBackgroundNotifications();
      return;
    }
    let dismissTimer: number | null = null;
    const unsub = subscribeInAppNotifications((item) => {
      setInAppToast(item);
      if (dismissTimer) window.clearTimeout(dismissTimer);
      dismissTimer = window.setTimeout(() => setInAppToast(null), 6500);
    });
    const stopPoller = startAppNotificationsPoller();
    return () => {
      unsub();
      stopPoller();
      if (dismissTimer) window.clearTimeout(dismissTimer);
    };
  }, [sessionToken]);

  useEffect(() => {
    if (!sessionToken) return;
    const syncAll = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        ensureDefaultProfile(user);
        return;
      }
      loadDrafts();
      loadProfiles().then(() => ensureDefaultProfile(user));
      loadLetters();
      loadTemplates();
    };
    syncAll();
    window.addEventListener('online', syncAll);
    return () => window.removeEventListener('online', syncAll);
    // Keyed on sessionToken & userId so updating user name/plan doesn't re-fetch everything
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken, userId]);

  // Prefetch lightweight core tab chunks on browser idle so tab navigation is instant
  useEffect(() => {
    if (!sessionToken) return;
    const prefetch = () => {
      void import('@/pages/Templates');
      void import('@/pages/Archive');
      void import('@/pages/ProfilePage');
      void import('@/pages/Drafts');
      void import('@/pages/AccountPage');
      void import('@/pages/Discovery');
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetch, { timeout: 2000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 1200);
    return () => window.clearTimeout(timer);
  }, [sessionToken]);

  // Handle deep links from Capacitor (Android)
  useDeepLinks((url) => {
    const parsed = parseDeepLink(url);
    if (!parsed) return;
    let { pathname, search } = parsed;

    // Normalize kateb://payment/callback → /payment/callback
    if (pathname === '/callback') pathname = '/payment/callback';
    if (pathname === '/result') pathname = '/payment/result';

    if (pathname === '/payment/callback') {
      const queryString = search.toString();
      const newUrl = queryString ? `/payment/callback?${queryString}` : '/payment/callback';
      window.history.replaceState({}, '', newUrl);
      setPaymentView('callback');
    } else if (pathname === '/payment/result') {
      const orderId = search.get('order_id');
      const newUrl = orderId
        ? `/payment/result?order_id=${orderId}`
        : '/payment/result';
      window.history.replaceState({}, '', newUrl);
      setPaymentView('result');
    }
  });

  // Handle Android back button
  useEffect(() => {
    let listener: { remove: () => Promise<void> } | null = null;
    try {
      CapacitorApp.addListener('backButton', () => {
        // If we're on a sub-page, go back to dashboard
        if (currentPage !== 'dashboard') {
          setPage('dashboard');
        } else {
          // On dashboard, exit the app
          CapacitorApp.exitApp().catch((error: unknown) => {
            console.error('[Kateb] app exit failed', error);
          });
        }
      })
        .then((l) => { listener = l; })
        .catch((error: unknown) => {
          console.error('[Kateb] back-button listener unavailable', error);
        });
    } catch (error) {
      console.error('[Kateb] back-button initialization failed', error);
    }

    return () => {
      if (listener) listener.remove().catch(() => {});
    };
  }, [currentPage, setPage]);

  // Payment callback route: standalone page, no auth required
  if (paymentView === 'callback') {
    return (
      <Suspense fallback={<KatebLoader fullScreen title="کاتب" subtitle="در حال بررسی وضعیت پرداخت..." />}>
        <PaymentCallback onDone={(oid) => {
          const newUrl = oid ? `/payment/result?order_id=${oid}` : '/payment/result';
          window.history.replaceState({}, '', newUrl);
          setPaymentView('result');
        }} />
      </Suspense>
    );
  }

  // Payment result route: standalone page, no auth required
  if (paymentView === 'result') {
    return (
      <Suspense fallback={<KatebLoader fullScreen title="کاتب" subtitle="در حال بارگذاری نتیجه پرداخت..." />}>
        <PaymentResult onDone={() => {
          window.history.replaceState({}, '', '/');
          setPaymentView(null);
        }} />
      </Suspense>
    );
  }

  if (loading) {
    return <KatebLoader fullScreen title="کاتب" subtitle="دستیار هوشمند نگارش مکتوب" />;
  }

  if (!session) {
    // First launch: multi-step intro first, login page only after it's done
    // (or skipped). The seen-flag makes sure it never shows a second time.
    if (!introSeen) {
      return <IntroTour onDone={handleIntroDone} />;
    }
    return <AuthPage />;
  }

  const pages: Record<string, React.ReactNode> = {
    dashboard: <Dashboard />,
    templates: <Templates />,
    discovery: <Discovery />,
    chat: <ChatFlow />,
    preview: <Preview />,
    archive: <Archive />,
    drafts: <Drafts />,
    profile: <ProfilePage />,
    admin: <AdminPage />,
    account: <AccountPage />,
    pricing: <PricingPage />,
    manager: <ManagerPage />,
  };

  return (
    <div className="min-h-screen bg-surface overflow-x-clip">
      <OfflineBanner />
      {/* Ambient background blobs */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-indigo-200/30 blur-3xl" />
        <div className="absolute top-1/2 -left-40 h-96 w-96 rounded-full bg-cyan-200/20 blur-3xl" />
        <div className="absolute bottom-0 right-1/3 h-80 w-80 rounded-full bg-indigo-100/40 blur-3xl" />
      </div>

      <Sidebar />
      <MobileHeader />

      <main className="relative lg:mr-64 min-w-0">
        <div className="mx-auto max-w-3xl px-3.5 sm:px-6 py-5 sm:py-6 pb-28 lg:pb-10 min-w-0">
          <AnimatePresence mode="sync">
            <motion.div
              key={currentPage}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            >
              <Suspense fallback={<KatebLoader title="کاتب" subtitle="در حال بارگذاری صفحه..." />}>
                {pages[currentPage] ?? <Dashboard />}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      <BottomNav />
      <UpgradeModal />

      {/* In-app notification toast banner */}
      <AnimatePresence>
        {inAppToast && (
          <motion.div
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -24 }}
            className="fixed top-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-96 z-[80] rounded-2xl bg-slate-900/95 text-white p-4 shadow-2xl border border-white/10 backdrop-blur-md"
            dir="rtl"
          >
            <div className="flex items-start gap-3">
              <img src="/kateb-logo.png" alt="کاتب" className="h-9 w-9 rounded-xl shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-extrabold text-white">{inAppToast.title}</p>
                <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">{inAppToast.body}</p>
              </div>
              <button
                type="button"
                onClick={() => setInAppToast(null)}
                className="text-slate-400 hover:text-white text-xs font-bold px-1"
                aria-label="بستن"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Kept as a thin wrapper so the root stays a stable mount point.
function App() {
  return <AppShell />;
}

export default App;
