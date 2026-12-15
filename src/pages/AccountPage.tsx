import { useEffect, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  ArrowRight,
  Phone,
  Loader2,
  CheckCircle2,
  LogOut,
  User,
  Clock,
  Crown,
  Zap,
  Gift,
  KeyRound,
  Eye,
  EyeOff,
  Shield,
  Users,
  Archive,
  CreditCard,
  ChevronLeft,
  Info,
  Wifi,
  WifiOff,
  Sparkles,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';
import { PLANS } from '@/data/plans';
import { UsageProgressBars } from '@/components/UsageProgressBars';
import { IntroTour } from '@/components/IntroTour';
import * as api from '@/lib/api';

/** Fallback shown on web; on Android native builds, Capacitor App.getInfo() overrides these dynamically. */
const FALLBACK_APP_VERSION = '1.7.8';
const FALLBACK_BUILD_NUMBER = '16';

function getDaysRemaining(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24)));
}

export function AccountPage() {
  const setPage = useAppStore((s) => s.setPage);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const signOut = useAuthStore((s) => s.signOut);

  const planType = usePlanStore((s) => s.planType);
  const expiresAt = usePlanStore((s) => s.expiresAt);
  const aiAssistantUsage = usePlanStore((s) => s.aiAssistantUsage);
  const templateUsage = usePlanStore((s) => s.templateUsage);
  const getAiAssistantLimit = usePlanStore((s) => s.getAiAssistantLimit);
  const getTemplateLimit = usePlanStore((s) => s.getTemplateLimit);

  const currentPlan = PLANS.find((p) => p.id === planType);
  const daysLeft = getDaysRemaining(expiresAt);

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [saved, setSaved] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [error, setError] = useState('');
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [showIntro, setShowIntro] = useState(false);

  const [appVersion, setAppVersion] = useState(FALLBACK_APP_VERSION);
  const [appBuild, setAppBuild] = useState(FALLBACK_BUILD_NUMBER);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    setFullName(user?.full_name ?? '');
  }, [user?.full_name]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    CapacitorApp.getInfo()
      .then((info) => {
        if (info.version) setAppVersion(info.version);
        if (info.build) setAppBuild(info.build);
      })
      .catch(() => {
        // Keep fallback version
      });
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const avatarInitial = ((user?.full_name || user?.phone || 'ک').trim().charAt(0) || 'ک').toUpperCase();
  const isNameDirty = fullName.trim() !== (user?.full_name ?? '').trim();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const updatedUser = await api.updateAccount(fullName.trim());
      if (updatedUser) setUser(updatedUser);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ذخیره اطلاعات با خطا مواجه شد.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);
    if (password.length < 4) {
      setPasswordMessage({ type: 'err', text: 'رمز عبور باید حداقل ۴ کاراکتر باشد.' });
      return;
    }
    if (password !== passwordConfirmation) {
      setPasswordMessage({ type: 'err', text: 'تکرار رمز عبور با رمز جدید یکسان نیست.' });
      return;
    }
    setSavingPassword(true);
    try {
      await api.setPassword(password);
      setPassword('');
      setPasswordConfirmation('');
      setPasswordMessage({ type: 'ok', text: 'رمز عبور با موفقیت ثبت و به‌روزرسانی شد.' });
    } catch (err) {
      setPasswordMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'تغییر رمز عبور انجام نشد.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const quickLinks = [
    {
      label: 'پروفایل‌های من',
      desc: 'اطلاعات آماده برای نامه‌ها',
      icon: Users,
      accent: 'bg-sky-50 text-sky-600',
      onClick: () => setPage('profile'),
    },
    {
      label: 'آرشیو مکتوب‌ها',
      desc: 'نامه‌ها و اسناد ذخیره‌شده',
      icon: Archive,
      accent: 'bg-indigo-50 text-indigo-600',
      onClick: () => setPage('archive'),
    },
    {
      label: 'طرح‌ها و تعرفه‌ها',
      desc: 'مقایسه و ارتقای اشتراک',
      icon: CreditCard,
      accent: 'bg-amber-50 text-amber-600',
      onClick: () => setPage('pricing'),
    },
    ...(user?.is_admin
      ? [
          {
            label: 'پنل مدیریت',
            desc: 'کاربران، آمار و تنظیمات',
            icon: Shield,
            accent: 'bg-emerald-50 text-emerald-600',
            onClick: () => setPage('admin'),
          },
        ]
      : []),
  ];

  return (
    <>
      {showIntro && <IntroTour onDone={() => setShowIntro(false)} />}

      <div className="space-y-5 pb-4">
        {/* Page Header (always at top) */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPage('dashboard')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl glass text-slate-600 hover:text-slate-900 shadow-glass transition-colors"
              aria-label="بازگشت به داشبورد"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 leading-tight">حساب کاربری</h2>
              <p className="text-xs text-slate-500 mt-0.5">مدیریت مشخصات، اشتراک و امنیت حساب</p>
            </div>
          </div>

          {/* Connection status badge */}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
              isOnline
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                : 'bg-amber-50 text-amber-700 border-amber-200/80'
            }`}
          >
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {isOnline ? 'آنلاین' : 'آفلاین'}
          </span>
        </div>

        {/* Hero Identity + Subscription Card */}
        <div className="glass rounded-3xl p-5 shadow-glass border border-white/80 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Avatar & Identity */}
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${
                  currentPlan?.gradient ?? 'from-indigo-600 to-sky-600'
                } text-white text-xl font-extrabold shadow-lg`}
              >
                {avatarInitial}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-base font-extrabold text-slate-900 truncate">
                    {user?.full_name?.trim() || 'کاربر کاتب'}
                  </p>
                  {user?.is_admin && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-700 px-2 py-0.5 text-[10px] font-bold">
                      <Shield className="h-3 w-3" />
                      مدیر
                    </span>
                  )}
                </div>
                <p className="text-xs font-medium text-slate-500 mt-0.5 truncate" dir="ltr">
                  {user?.phone ?? ''}
                </p>
                <div className="flex items-center flex-wrap gap-2 mt-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                      planType === 'pro'
                        ? 'bg-amber-100 text-amber-800'
                        : planType === 'basic'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {planType === 'pro' ? (
                      <Crown className="h-3 w-3" />
                    ) : planType === 'basic' ? (
                      <Zap className="h-3 w-3" />
                    ) : (
                      <Gift className="h-3 w-3" />
                    )}
                    طرح {currentPlan?.name ?? 'آزمایشی'}
                  </span>

                  {expiresAt ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      <Clock className="h-3 w-3 text-slate-400" />
                      انقضا: {new Date(expiresAt).toLocaleDateString('fa-IR')}
                      {daysLeft !== null && (
                        <span className="text-indigo-600 font-semibold">
                          ({daysLeft.toLocaleString('fa-IR')} روز مانده)
                        </span>
                      )}
                    </span>
                  ) : (
                    planType === 'free' && (
                      <span className="text-[11px] font-medium text-slate-400">بدون محدودیت زمانی</span>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Upgrade / Plans CTA */}
            <button
              type="button"
              onClick={() => setPage('pricing')}
              className={`shrink-0 flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-[0.98] ${
                planType === 'pro'
                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  : 'bg-gradient-to-l from-indigo-600 to-sky-600 text-white shadow-md shadow-indigo-500/25 hover:opacity-95'
              }`}
            >
              <Crown className="h-4 w-4" />
              {planType === 'pro' ? 'مشاهده جزئیات طرح' : 'ارتقای اشتراک'}
            </button>
          </div>

          {/* Graphical Usage Progress Bars */}
          <div className="pt-4 border-t border-slate-100/90">
            <UsageProgressBars
              aiUsed={aiAssistantUsage}
              aiLimit={getAiAssistantLimit()}
              templateUsed={templateUsage}
              templateLimit={getTemplateLimit()}
            />
          </div>
        </div>

        {/* Quick Shortcuts */}
        <div className={`grid gap-2.5 ${user?.is_admin ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'}`}>
          {quickLinks.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="glass rounded-2xl p-3.5 shadow-glass flex items-center justify-between gap-2.5 text-right hover:bg-white/95 active:scale-[0.99] transition-all border border-white/80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.accent}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">{item.label}</p>
                    <p className="text-[10px] text-slate-400 truncate mt-0.5">{item.desc}</p>
                  </div>
                </div>
                <ChevronLeft className="h-4 w-4 text-slate-300 shrink-0" />
              </button>
            );
          })}
        </div>

        {/* Account Details + Security Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Account Info Card */}
          <div className="glass rounded-2xl p-5 shadow-glass border border-white/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                  <User className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">اطلاعات حساب</h3>
                  <p className="text-[11px] text-slate-400">نام نمایشی و شماره تماس ثبت‌شده</p>
                </div>
              </div>

              {/* Phone (read-only) */}
              <div className="mb-4">
                <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600">
                  <span>شماره موبایل</span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                    <Lock className="h-3 w-3" />
                    ثابت
                  </span>
                </label>
                <div className="relative">
                  <Phone className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-500" />
                  <input
                    type="tel"
                    value={user?.phone ?? ''}
                    readOnly
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50/80 py-2.5 pl-4 pr-10 text-sm font-semibold text-slate-700 text-left outline-none cursor-default"
                  />
                </div>
              </div>

              {/* Full name form */}
              <form onSubmit={handleSave} className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">نام و نام خانوادگی</label>
                  <div className="relative">
                    <User className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="مثلاً علیرضا رضایی"
                      dir="rtl"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus-ring"
                    />
                  </div>
                </div>

                {error && (
                  <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-3.5 py-2.5">
                    <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
                    <p className="text-xs text-red-600">{error}</p>
                  </div>
                )}

                {saved && (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-100 px-3.5 py-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <p className="text-xs text-emerald-700 font-medium">اطلاعات حساب با موفقیت ذخیره شد.</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving || !isNameDirty}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-sky-600 text-white py-2.5 text-sm font-semibold hover:bg-sky-700 transition-colors shadow-md shadow-sky-500/20 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'ذخیره نام و مشخصات'}
                </button>
              </form>
            </div>
          </div>

          {/* Security & Password Card */}
          <div className="glass rounded-2xl p-5 shadow-glass border border-white/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">امنیت و رمز عبور</h3>
                  <p className="text-[11px] text-slate-400">تعیین یا تغییر رمز عبور برای ورود سریع</p>
                </div>
              </div>

              <form onSubmit={handlePasswordChange} className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">رمز عبور جدید</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="حداقل ۴ کاراکتر"
                      dir="ltr"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 text-left focus-ring"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label={showPass ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">تکرار رمز عبور جدید</label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={passwordConfirmation}
                    onChange={(e) => setPasswordConfirmation(e.target.value)}
                    placeholder="تکرار رمز عبور"
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 text-left focus-ring"
                  />
                </div>

                {passwordMessage && (
                  <div
                    className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 border ${
                      passwordMessage.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-100 text-emerald-700'
                        : 'bg-red-50 border-red-100 text-red-600'
                    }`}
                  >
                    {passwordMessage.type === 'ok' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    <p className="text-xs font-medium">{passwordMessage.text}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingPassword || !password}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition-colors hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : 'ثبت رمز عبور جدید'}
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* About App & Version Card */}
        <div className="glass rounded-2xl p-4 sm:p-5 shadow-glass border border-white/80 divide-y divide-slate-100">
          <div className="flex items-center justify-between gap-3 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                <Info className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800">نسخه برنامه کاتب</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {Capacitor.isNativePlatform() ? 'نسخه اندروید' : 'نسخه وب'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5" dir="ltr">
              <span className="rounded-lg bg-indigo-50 border border-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700">
                v{appVersion}
              </span>
              <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-500">
                Build {appBuild}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowIntro(true)}
            className="w-full flex items-center justify-between gap-3 pt-3.5 text-right group"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 group-hover:bg-amber-100 transition-colors">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800">آشنایی با امکانات کاتب</p>
                <p className="text-[11px] text-slate-400 mt-0.5">مشاهده مجدد اسلایدهای معرفی برنامه</p>
              </div>
            </div>
            <ChevronLeft className="h-4 w-4 text-slate-400 group-hover:text-slate-700 transition-colors" />
          </button>
        </div>

        {/* Sign Out with Inline Confirmation */}
        <div className="glass rounded-2xl p-4 shadow-glass border border-red-100/80">
          {!confirmLogout ? (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              خروج از حساب کاربری
            </button>
          ) : (
            <div className="space-y-3 text-center">
              <p className="text-xs font-bold text-slate-700">
                آیا مطمئن هستید که می‌خواهید از حساب کاربری خود خارج شوید؟
              </p>
              <div className="flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="flex-1 max-w-[160px] flex items-center justify-center gap-1.5 rounded-xl bg-red-600 text-white py-2.5 text-xs font-bold hover:bg-red-700 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  بله، خارج شو
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  className="flex-1 max-w-[140px] rounded-xl bg-slate-100 text-slate-700 py-2.5 text-xs font-bold hover:bg-slate-200 transition-colors"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
