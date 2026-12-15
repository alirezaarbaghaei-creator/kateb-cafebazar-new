import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Users,
  Search,
  Clock,
  RefreshCw,
  Trash2,
  SlidersHorizontal,
  Save,
} from 'lucide-react';
import * as api from '@/lib/api';
import type { AdminNotificationBatch, AdminUserRow, AutoNotificationConfig } from '@/lib/api';

type TargetGroup = 'all' | 'free' | 'basic' | 'pro' | 'expiring_soon' | 'expired' | 'selected';

const PRESET_TEMPLATES: {
  id: string;
  label: string;
  category: string;
  target: TargetGroup;
  title: string;
  body: string;
}[] = [
  {
    id: 'sub_activated',
    label: 'فعال شدن اشتراک',
    category: 'subscription',
    target: 'selected',
    title: 'اشتراک کاتب شما فعال شد 🎉',
    body: 'اشتراک ویژه شما با موفقیت فعال گردید. اکنون می‌توانید از سربرگ سفارشی، امضای دیجیتال، ویرایش هوشمند و خروجی Word استفاده کنید.',
  },
  {
    id: 'expiring_soon',
    label: 'نزدیک شدن به انقضا',
    category: 'expiry',
    target: 'expiring_soon',
    title: 'یادآوری انقضای اشتراک کاتب ⏳',
    body: 'تنها چند روز تا پایان اعتبار اشتراک شما باقی مانده است. برای جلوگیری از قطع امکانات ویژه، همین حالا طرح خود را تمدید کنید.',
  },
  {
    id: 'expired_renew',
    label: 'تمدید اشتراک منقضی‌شده',
    category: 'expiry',
    target: 'expired',
    title: 'اشتراک کاتب شما منقضی شده است',
    body: 'مدت اعتبار اشتراک قبلی شما به پایان رسیده است. برای دسترسی مجدد به ابزارهای حرفه‌ای نگارش، اشتراک خود را تمدید نمایید.',
  },
  {
    id: 'new_features',
    label: 'معرفی امکانات جدید',
    category: 'announcement',
    target: 'all',
    title: 'امکانات جدید کاتب منتشر شد ✨',
    body: 'سربرگ سفارشی با رنگ دلخواه، ویرایش هوشمند مکتوب با هوش مصنوعی و صفحه‌بندی دقیق A4 به کاتب اضافه شد!',
  },
  {
    id: 'pro_promo',
    label: 'پیشنهاد ارتقا به حرفه‌ای',
    category: 'promo',
    target: 'free',
    title: 'حرفه‌ای‌تر بنویسید با طرح حرفه‌ای کاتب 👑',
    body: 'با ارتقا به طرح حرفه‌ای، از سربرگ اختصاصی، امضای دیجیتال، ۱۰ فونت فارسی رسمی و خروجی قابل ویرایش Word بهره‌مند شوید.',
  },
];

const TARGET_OPTIONS: { id: TargetGroup; label: string }[] = [
  { id: 'all', label: 'همه کاربران' },
  { id: 'free', label: 'کاربران آزمایشی (رایگان)' },
  { id: 'basic', label: 'کاربران طرح پایه' },
  { id: 'pro', label: 'کاربران طرح حرفه‌ای' },
  { id: 'expiring_soon', label: 'در حال انقضا (≤۷ روز)' },
  { id: 'expired', label: 'اشتراک منقضی‌شده' },
  { id: 'selected', label: 'کاربران انتخابی' },
];

const TARGET_LABELS: Record<string, string> = Object.fromEntries(
  TARGET_OPTIONS.map((o) => [o.id, o.label]),
);

export function NotificationsTab({ users }: { users: AdminUserRow[] }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('general');
  const [target, setTarget] = useState<TargetGroup>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');

  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<AdminNotificationBatch[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const [autoCfg, setAutoCfg] = useState<AutoNotificationConfig | null>(null);
  const [savingAuto, setSavingAuto] = useState(false);
  const [autoMsg, setAutoMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const list = await api.adminNotificationsList();
      setHistory(list);
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false);
    }
  };

  const loadAutoConfig = async () => {
    try {
      const cfg = await api.adminAutoNotificationsGet();
      setAutoCfg(cfg);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadHistory();
    void loadAutoConfig();
  }, []);

  const handleDeleteBatch = async (id: number) => {
    setDeletingId(id);
    try {
      await api.adminDeleteNotificationBatch(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
    } catch {
      // ignore
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearHistory = async () => {
    setClearingHistory(true);
    try {
      await api.adminClearNotificationHistory();
      setHistory([]);
      setConfirmClear(false);
    } catch {
      // ignore
    } finally {
      setClearingHistory(false);
    }
  };

  const handleSaveAutoConfig = async () => {
    if (!autoCfg) return;
    setSavingAuto(true);
    setAutoMsg(null);
    try {
      const saved = await api.adminAutoNotificationsSave(autoCfg);
      setAutoCfg(saved);
      setAutoMsg({ ok: true, text: 'تنظیمات اعلان‌های خودکار با موفقیت ذخیره شد.' });
      setTimeout(() => setAutoMsg(null), 3000);
    } catch (err) {
      setAutoMsg({ ok: false, text: err instanceof Error ? err.message : 'ذخیره تنظیمات ناموفق بود.' });
    } finally {
      setSavingAuto(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users.slice(0, 40);
    return users
      .filter(
        (u) =>
          (u.full_name || '').toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [users, userSearch]);

  const toggleUser = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const applyPreset = (preset: (typeof PRESET_TEMPLATES)[number]) => {
    setTitle(preset.title);
    setBody(preset.body);
    setCategory(preset.category);
    setTarget(preset.target);
    setFeedback(null);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!title.trim() || !body.trim()) {
      setFeedback({ ok: false, text: 'لطفاً عنوان و متن اعلان را وارد کنید.' });
      return;
    }
    if (target === 'selected' && selectedIds.length === 0) {
      setFeedback({ ok: false, text: 'لطفاً حداقل یک کاربر را انتخاب کنید.' });
      return;
    }

    setSending(true);
    try {
      const res = await api.adminSendNotification({
        title: title.trim(),
        body: body.trim(),
        category,
        target,
        user_ids: target === 'selected' ? selectedIds : undefined,
      });
      setFeedback({
        ok: true,
        text: `اعلان با موفقیت برای ${res.sent_count.toLocaleString('fa-IR')} کاربر در صف نوار نوتیفیکیشن ثبت شد.`,
      });
      setTitle('');
      setBody('');
      if (target === 'selected') setSelectedIds([]);
      await loadHistory();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'ارسال اعلان با خطا مواجه شد.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Info banner */}
      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-md">
          <Bell className="h-5 w-5" />
        </div>
        <div className="text-xs leading-relaxed text-sky-900">
          <p className="font-bold text-sm mb-0.5">ارسال اعلان مستقیم در نوار نوتیفیکیشن گوشی (سیستم داخلی اپ)</p>
          <p className="text-sky-700">
            اعلان‌های ارسالی از طریق کانال اختصاصی اپلیکیشن کاتب مستقیم در نوار نوتیفیکیشن گوشی کاربران نمایش داده می‌شوند.
            علاوه بر ارسال دستی، اعلان‌های <strong>فعال شدن اشتراک</strong> و <strong>نزدیک شدن به تاریخ انقضا (۳ روز مانده و پس از انقضا)</strong> به‌صورت خودکار نیز برای کاربران ارسال می‌شوند.
          </p>
        </div>
      </div>

      {/* Preset templates */}
      <div className="glass rounded-2xl p-5 shadow-glass space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-500" />
          <h3 className="text-sm font-bold text-slate-900">اعلان‌های پیش‌فرض آماده</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESET_TEMPLATES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Composer form */}
      <form onSubmit={handleSend} className="glass rounded-2xl p-5 shadow-glass space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Send className="h-4 w-4 text-sky-600" />
          ارسال اعلان جدید
        </h3>

        {/* Target Audience */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-2">مخاطبان اعلان</label>
          <div className="flex flex-wrap gap-2">
            {TARGET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTarget(opt.id)}
                className={`rounded-xl px-3 py-2 text-xs font-bold border transition-all ${
                  target === opt.id
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Specific Users Picker */}
        {target === 'selected' && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-indigo-500" />
                انتخاب کاربران ({selectedIds.length.toLocaleString('fa-IR')} انتخاب‌شده)
              </span>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-[11px] font-semibold text-red-500 hover:underline"
                >
                  پاک کردن انتخاب‌ها
                </button>
              )}
            </div>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="جستجو با نام یا شماره موبایل..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-3 text-xs text-slate-800 focus-ring"
              />
            </div>
            <div className="max-h-44 overflow-y-auto space-y-1">
              {filteredUsers.map((u) => {
                const checked = selectedIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs cursor-pointer transition-colors ${
                      checked ? 'bg-indigo-50 border border-indigo-200' : 'bg-white border border-slate-100 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUser(u.id)}
                        className="h-4 w-4 accent-indigo-600 rounded"
                      />
                      <span className="font-semibold text-slate-800 truncate">{u.full_name || 'کاربر'}</span>
                    </div>
                    <span className="text-[11px] text-slate-500 shrink-0" dir="ltr">
                      {u.phone}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Title & Body */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">عنوان اعلان</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: تخفیف ویژه ارتقا به طرح حرفه‌ای"
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus-ring"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">متن پیام اعلان</label>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="متن پیام که در نوار نوتیفیکیشن گوشی کاربر نمایش داده می‌شود..."
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus-ring resize-none"
            />
          </div>
        </div>

        {/* Live Android Notification Bar Preview */}
        {(title.trim() || body.trim()) && (
          <div className="rounded-2xl bg-slate-900/95 text-white p-3.5 shadow-lg max-w-md">
            <div className="flex items-center gap-2 text-[10px] text-slate-300 mb-1.5">
              <img src="/kateb-logo.png" alt="کاتب" className="h-4 w-4 rounded" />
              <span className="font-bold">کاتب</span>
              <span>· هم‌اکنون</span>
            </div>
            <p className="text-xs font-bold text-white">{title.trim() || 'عنوان اعلان'}</p>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
              {body.trim() || 'متن اعلان اینجا نمایش داده می‌شود...'}
            </p>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
              feedback.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-red-50 border-red-200 text-red-600'
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={sending}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 text-white px-6 py-2.5 text-sm font-bold shadow-md shadow-indigo-500/25 hover:opacity-95 disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          ارسال اعلان به نوار نوتیفیکیشن
        </button>
      </form>

      {/* Automatic Notifications Management */}
      {autoCfg && (
        <div className="glass rounded-2xl p-5 shadow-glass space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">مدیریت اعلان‌های خودکار سیستم</h3>
                <p className="text-[11px] text-slate-500">
                  فعال/غیرفعال‌سازی و ویرایش متن اعلان‌های خودکار (حتی هنگام بسته بودن اپ ارسال می‌شوند)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSaveAutoConfig}
              disabled={savingAuto}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 shadow-sm"
            >
              {savingAuto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              ذخیره تنظیمات
            </button>
          </div>

          {autoMsg && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium border ${
                autoMsg.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-600'
              }`}
            >
              {autoMsg.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span>{autoMsg.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* 1. Subscription Activated */}
            <div className="rounded-2xl border border-slate-200 bg-white/85 p-3.5 space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-bold text-slate-800">۱. فعال شدن اشتراک</span>
                <input
                  type="checkbox"
                  checked={autoCfg.sub_activated.enabled}
                  onChange={(e) =>
                    setAutoCfg({
                      ...autoCfg,
                      sub_activated: { ...autoCfg.sub_activated, enabled: e.target.checked },
                    })
                  }
                  className="h-4 w-4 accent-indigo-600 rounded"
                />
              </label>
              <input
                type="text"
                value={autoCfg.sub_activated.title}
                onChange={(e) =>
                  setAutoCfg({
                    ...autoCfg,
                    sub_activated: { ...autoCfg.sub_activated, title: e.target.value },
                  })
                }
                placeholder="عنوان اعلان"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:bg-white focus-ring"
              />
              <textarea
                rows={3}
                value={autoCfg.sub_activated.body}
                onChange={(e) =>
                  setAutoCfg({
                    ...autoCfg,
                    sub_activated: { ...autoCfg.sub_activated, body: e.target.value },
                  })
                }
                placeholder="متن پیام"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:bg-white focus-ring resize-none"
              />
              <p className="text-[10px] text-slate-400">متغیرها: {'{plan}'} (نام طرح)، {'{months}'} (تعداد ماه)</p>
            </div>

            {/* 2. Expiring Soon */}
            <div className="rounded-2xl border border-slate-200 bg-white/85 p-3.5 space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-bold text-slate-800">۲. نزدیک شدن به انقضا</span>
                <input
                  type="checkbox"
                  checked={autoCfg.expiring_soon.enabled}
                  onChange={(e) =>
                    setAutoCfg({
                      ...autoCfg,
                      expiring_soon: { ...autoCfg.expiring_soon, enabled: e.target.checked },
                    })
                  }
                  className="h-4 w-4 accent-indigo-600 rounded"
                />
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-600 shrink-0">ارسال از چند روز مانده:</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={autoCfg.expiring_soon.days_before}
                  onChange={(e) =>
                    setAutoCfg({
                      ...autoCfg,
                      expiring_soon: {
                        ...autoCfg.expiring_soon,
                        days_before: Math.max(1, Math.min(30, Number(e.target.value) || 3)),
                      },
                    })
                  }
                  className="w-16 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-xs font-bold text-center text-slate-900 focus:bg-white focus-ring"
                />
                <span className="text-[11px] text-slate-500">روز</span>
              </div>
              <input
                type="text"
                value={autoCfg.expiring_soon.title}
                onChange={(e) =>
                  setAutoCfg({
                    ...autoCfg,
                    expiring_soon: { ...autoCfg.expiring_soon, title: e.target.value },
                  })
                }
                placeholder="عنوان اعلان"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:bg-white focus-ring"
              />
              <textarea
                rows={3}
                value={autoCfg.expiring_soon.body}
                onChange={(e) =>
                  setAutoCfg({
                    ...autoCfg,
                    expiring_soon: { ...autoCfg.expiring_soon, body: e.target.value },
                  })
                }
                placeholder="متن پیام"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:bg-white focus-ring resize-none"
              />
              <p className="text-[10px] text-slate-400">متغیرها: {'{days}'} (روز باقی‌مانده)، {'{plan}'} (نام طرح)</p>
            </div>

            {/* 3. Expired */}
            <div className="rounded-2xl border border-slate-200 bg-white/85 p-3.5 space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-bold text-slate-800">۳. پس از انقضای اشتراک</span>
                <input
                  type="checkbox"
                  checked={autoCfg.expired.enabled}
                  onChange={(e) =>
                    setAutoCfg({
                      ...autoCfg,
                      expired: { ...autoCfg.expired, enabled: e.target.checked },
                    })
                  }
                  className="h-4 w-4 accent-indigo-600 rounded"
                />
              </label>
              <input
                type="text"
                value={autoCfg.expired.title}
                onChange={(e) =>
                  setAutoCfg({
                    ...autoCfg,
                    expired: { ...autoCfg.expired, title: e.target.value },
                  })
                }
                placeholder="عنوان اعلان"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:bg-white focus-ring"
              />
              <textarea
                rows={3}
                value={autoCfg.expired.body}
                onChange={(e) =>
                  setAutoCfg({
                    ...autoCfg,
                    expired: { ...autoCfg.expired, body: e.target.value },
                  })
                }
                placeholder="متن پیام"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:bg-white focus-ring resize-none"
              />
              <p className="text-[10px] text-slate-400">متغیر: {'{plan}'} (نام طرح منقضی‌شده)</p>
            </div>
          </div>
        </div>
      )}

      {/* History */}
      <div className="glass rounded-2xl p-5 shadow-glass space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-400" />
            تاریخچه اعلان‌های ارسالی
          </h3>
          <div className="flex items-center gap-2">
            {history.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                پاک کردن کل تاریخچه
              </button>
            )}
            {confirmClear && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={clearingHistory}
                  onClick={handleClearHistory}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {clearingHistory ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                  تأیید حذف همه
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200"
                >
                  انصراف
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={loadHistory}
              disabled={loadingHistory}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
              بروزرسانی
            </button>
          </div>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">هنوز اعلانی ارسال نشده است.</p>
        ) : (
          <div className="space-y-2">
            {history.map((h) => (
              <div
                key={h.id}
                className="rounded-xl border border-slate-200/80 bg-white/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">{h.title}</p>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{h.body}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[10px]">
                  <span className="rounded-md bg-indigo-50 text-indigo-700 px-2 py-0.5 font-bold">
                    {TARGET_LABELS[h.target] ?? h.target} ({Number(h.recipient_count || 0).toLocaleString('fa-IR')})
                  </span>
                  <span className="text-slate-400">
                    {h.created_at ? new Date(h.created_at).toLocaleDateString('fa-IR') : ''}
                  </span>
                  <button
                    type="button"
                    disabled={deletingId === h.id}
                    onClick={() => handleDeleteBatch(h.id)}
                    title="حذف از تاریخچه"
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-50 text-red-500 hover:bg-red-100 hover:text-red-700 transition-colors disabled:opacity-50"
                  >
                    {deletingId === h.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
