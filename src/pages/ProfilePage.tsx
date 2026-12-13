import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  User,
  Plus,
  Pencil,
  Trash2,
  Star,
  Check,
  X,
  Briefcase,
  IdCard,
  Building2,
  Hash,
  Crown,
  Gift,
  Zap,
  Receipt,
  CreditCard,
  ArrowRight,
  Clock,
  Loader2,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  PlusCircle,
} from 'lucide-react';
import { useProfileStore } from '@/store/profileStore';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';
import { useAppStore } from '@/store/appStore';
import { PLANS, formatToman, type PlanId } from '@/data/plans';
import { planTransactionsListApi } from '@/lib/api';
import type { Profile } from '@/types';

interface ProfileFormState {
  fullName: string;
  nationalId: string;
  employeeCode: string;
  organization: string;
  jobTitle: string;
  isDefault: boolean;
}

interface ExtraFieldRow {
  id: string;
  key: string;
  value: string;
}

const emptyForm: ProfileFormState = {
  fullName: '',
  nationalId: '',
  employeeCode: '',
  organization: '',
  jobTitle: '',
  isDefault: false,
};

const QUICK_EXTRA_FIELDS: { key: string; placeholder: string }[] = [
  { key: 'شماره تماس', placeholder: 'مثلاً: 09123456789' },
  { key: 'ایمیل', placeholder: 'name@example.com' },
  { key: 'آدرس', placeholder: 'نشانی محل سکونت یا کار' },
  { key: 'نام پدر', placeholder: 'نام پدر' },
  { key: 'کد پستی', placeholder: '۱۰ رقم' },
  { key: 'شماره شبا / حساب', placeholder: 'IR...' },
  { key: 'شماره دانشجویی', placeholder: 'شماره دانشجویی' },
  { key: 'شماره شناسنامه', placeholder: 'شماره شناسنامه' },
];

function toLatinDigits(s: string): string {
  return s
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function getProfileCompleteness(p: Profile): number {
  const coreFilled = [
    p.fullName,
    p.nationalId,
    p.employeeCode,
    p.organization,
    p.jobTitle,
  ].filter((v) => Boolean(v && v.trim())).length;
  const extraCount = Object.values(p.extraFields ?? {}).filter((v) => Boolean(v && v.trim())).length;
  // 5 core fields (80%) + at least 1 extra field (20%)
  const coreScore = (coreFilled / 5) * 80;
  const extraScore = Math.min(20, extraCount * 10);
  return Math.round(coreScore + extraScore);
}

export function ProfilePage() {
  const profiles = useProfileStore((s) => s.profiles);
  const addProfile = useProfileStore((s) => s.addProfile);
  const updateProfile = useProfileStore((s) => s.updateProfile);
  const deleteProfile = useProfileStore((s) => s.deleteProfile);
  const setDefault = useProfileStore((s) => s.setDefault);

  const user = useAuthStore((s) => s.user);
  const planType = usePlanStore((s) => s.planType);
  const expiresAt = usePlanStore((s) => s.expiresAt);
  const aiAssistantUsage = usePlanStore((s) => s.aiAssistantUsage);
  const templateUsage = usePlanStore((s) => s.templateUsage);
  const getAiAssistantLimit = usePlanStore((s) => s.getAiAssistantLimit);
  const getTemplateLimit = usePlanStore((s) => s.getTemplateLimit);
  const getProfileLimit = usePlanStore((s) => s.getProfileLimit);
  const canAddProfile = usePlanStore((s) => s.canAddProfile);
  const openUpgradeModal = usePlanStore((s) => s.openUpgradeModal);
  const setPage = useAppStore((s) => s.setPage);

  const [activeTab, setActiveTab] = useState<'profiles' | 'subscription'>('profiles');
  const [transactions, setTransactions] = useState<any[]>([]);

  const currentPlan = PLANS.find((p) => p.id === planType);
  const aiLimit = getAiAssistantLimit();
  const templateLimit = getTemplateLimit();
  const profileLimit = getProfileLimit();
  const profileLimitReached = !canAddProfile(profiles.length);

  const planIcons: Record<PlanId, typeof Gift> = { free: Gift, basic: Zap, pro: Crown };
  const PlanIcon = planIcons[planType];

  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      try {
        const data = await planTransactionsListApi();
        setTransactions(data);
      } catch {
        setTransactions([]);
      }
    })();
  }, [user?.id]);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileFormState>(emptyForm);
  const [extraRows, setExtraRows] = useState<ExtraFieldRow[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setFeedback({ ok, text });
    setTimeout(() => setFeedback(null), 3000);
  };

  const openAdd = () => {
    if (profileLimitReached) {
      openUpgradeModal('profile-limit');
      return;
    }
    setForm({
      ...emptyForm,
      fullName: profiles.length === 0 ? (user?.full_name ?? '') : '',
      isDefault: profiles.length === 0,
    });
    setExtraRows(
      profiles.length === 0 && user?.phone
        ? [{ id: crypto.randomUUID(), key: 'شماره تماس', value: user.phone }]
        : [],
    );
    setEditingId(null);
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (p: Profile) => {
    setForm({
      fullName: p.fullName ?? '',
      nationalId: p.nationalId ?? '',
      employeeCode: p.employeeCode ?? '',
      organization: p.organization ?? '',
      jobTitle: p.jobTitle ?? '',
      isDefault: Boolean(p.isDefault),
    });
    const rows = Object.entries(p.extraFields ?? {}).map(([key, value]) => ({
      id: crypto.randomUUID(),
      key,
      value: String(value ?? ''),
    }));
    setExtraRows(rows);
    setEditingId(p.id);
    setFormError(null);
    setShowForm(true);
  };

  const addQuickExtraField = (key: string) => {
    if (extraRows.some((r) => r.key.trim() === key)) return;
    setExtraRows((prev) => [...prev, { id: crypto.randomUUID(), key, value: '' }]);
  };

  const addCustomExtraField = () => {
    setExtraRows((prev) => [...prev, { id: crypto.randomUUID(), key: '', value: '' }]);
  };

  const updateExtraRow = (id: string, field: 'key' | 'value', val: string) => {
    setExtraRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)));
  };

  const removeExtraRow = (id: string) => {
    setExtraRows((prev) => prev.filter((r) => r.id !== id));
  };

  const normalizedNationalId = toLatinDigits(form.nationalId).replace(/\D/g, '');
  const nationalIdWarning =
    form.nationalId.trim().length > 0 && normalizedNationalId.length !== 10;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = form.fullName.trim();
    if (!trimmedName) {
      setFormError('وارد کردن نام و نام خانوادگی الزامی است.');
      return;
    }

    if (nationalIdWarning) {
      setFormError('کد ملی باید دقیقاً ۱۰ رقم باشد (یا آن را خالی بگذارید).');
      return;
    }

    const extraFields: Record<string, string> = {};
    for (const row of extraRows) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) {
        extraFields[k] = v;
      }
    }

    const payload = {
      fullName: trimmedName,
      nationalId: normalizedNationalId,
      employeeCode: toLatinDigits(form.employeeCode).trim(),
      organization: form.organization.trim(),
      jobTitle: form.jobTitle.trim(),
      isDefault: form.isDefault,
      extraFields,
    };

    setSaving(true);
    try {
      let ok = false;
      if (editingId) {
        ok = await updateProfile(editingId, payload);
      } else {
        if (!canAddProfile(profiles.length)) {
          setSaving(false);
          openUpgradeModal('profile-limit');
          return;
        }
        ok = await addProfile(payload);
      }

      if (!ok) {
        setFormError('ذخیره پروفایل انجام نشد. لطفاً اتصال اینترنت را بررسی کرده و دوباره تلاش کنید.');
        return;
      }

      setShowForm(false);
      setForm(emptyForm);
      setExtraRows([]);
      setEditingId(null);
      showToast(true, editingId ? 'تغییرات پروفایل ذخیره شد' : 'پروفایل جدید با موفقیت ایجاد شد');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    setBusyId(id);
    try {
      const ok = await setDefault(id);
      if (ok) {
        showToast(true, 'پروفایل پیش‌فرض تغییر کرد');
      } else {
        showToast(false, 'تغییر پروفایل پیش‌فرض انجام نشد');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const ok = await deleteProfile(id);
      setConfirmDelete(null);
      if (ok) {
        showToast(true, 'پروفایل حذف شد');
      } else {
        showToast(false, 'حذف پروفایل انجام نشد');
      }
    } finally {
      setBusyId(null);
    }
  };

  const fields: {
    key: 'fullName' | 'nationalId' | 'employeeCode' | 'organization' | 'jobTitle';
    label: string;
    icon: typeof User;
    placeholder: string;
    required?: boolean;
    numeric?: boolean;
    ltr?: boolean;
  }[] = [
    { key: 'fullName', label: 'نام و نام خانوادگی', icon: User, placeholder: 'مثلاً: علی محمدی', required: true },
    { key: 'nationalId', label: 'کد ملی', icon: IdCard, placeholder: '۱۰ رقم', numeric: true, ltr: true },
    { key: 'employeeCode', label: 'کد پرسنلی', icon: Hash, placeholder: 'کد پرسنلی', ltr: true },
    { key: 'organization', label: 'سازمان / واحد', icon: Building2, placeholder: 'نام سازمان یا شرکت' },
    { key: 'jobTitle', label: 'سمت شغلی', icon: Briefcase, placeholder: 'مثلاً: کارشناس ارشد' },
  ];

  const existingExtraKeys = new Set(extraRows.map((r) => r.key.trim()));

  return (
    <div className="space-y-5">
      {/* Top tab switcher */}
      <div className="glass rounded-2xl p-1.5 shadow-glass grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('profiles')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-sm font-semibold transition-all ${
            activeTab === 'profiles'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/25'
              : 'text-slate-600 hover:bg-white/70'
          }`}
        >
          <User className="h-4 w-4" />
          <span>پروفایل‌های من</span>
          <span
            className={`text-[11px] px-1.5 py-0.5 rounded-md ${
              activeTab === 'profiles' ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            {profiles.length.toLocaleString('fa-IR')}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('subscription')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-sm font-semibold transition-all ${
            activeTab === 'subscription'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/25'
              : 'text-slate-600 hover:bg-white/70'
          }`}
        >
          <Crown className="h-4 w-4" />
          <span>اشتراک و پرداخت‌ها</span>
        </button>
      </div>

      {/* Feedback toast */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold border ${
              feedback.ok
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {feedback.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {activeTab === 'profiles' ? (
        <div className="space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900 mb-0.5">پروفایل‌ها</h2>
              <p className="text-xs sm:text-sm text-slate-500">
                {profileLimit === Infinity
                  ? `${profiles.length.toLocaleString('fa-IR')} پروفایل · نامحدود`
                  : `${profiles.length.toLocaleString('fa-IR')} از ${profileLimit.toLocaleString('fa-IR')} پروفایل`}
              </p>
            </div>
            <button
              type="button"
              onClick={openAdd}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors shadow-lg ${
                profileLimitReached
                  ? 'bg-amber-500 text-white hover:bg-amber-600 shadow-amber-500/25'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-500/30'
              }`}
            >
              {profileLimitReached ? <Crown className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{profileLimitReached ? 'ارتقا برای پروفایل جدید' : 'پروفایل جدید'}</span>
            </button>
          </div>

          {/* Smart auto-fill hint */}
          <div className="flex items-start gap-2.5 rounded-2xl bg-indigo-50/70 border border-indigo-100 px-4 py-3">
            <Sparkles className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
            <p className="text-xs text-indigo-800 leading-relaxed">
              اطلاعات پروفایل پیش‌فرض (شامل فیلدهای تکمیلی مانند شماره تماس، ایمیل و آدرس) به‌صورت خودکار در مکاتبات هوشمند و نگارش دستی جای‌گذاری می‌شود تا دیگر نیازی به تکرار آن‌ها نباشد.
            </p>
          </div>

          {profileLimitReached && planType !== 'pro' && (
            <div className="glass rounded-2xl p-4 shadow-glass flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Crown className="h-5 w-5 text-indigo-500 shrink-0" />
                <p className="text-xs text-slate-600">
                  سقف پروفایل طرح {currentPlan?.name} ({profileLimit === Infinity ? 'نامحدود' : profileLimit.toLocaleString('fa-IR')}) تکمیل شده است.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPage('pricing')}
                className="shrink-0 rounded-lg bg-indigo-600 text-white px-3 py-2 text-xs font-semibold hover:bg-indigo-700 transition-colors"
              >
                ارتقای طرح
              </button>
            </div>
          )}

          {profiles.length === 0 && !showForm && (
            <div className="glass rounded-2xl p-10 text-center shadow-glass">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 mb-4">
                <User className="h-8 w-8" />
              </div>
              <p className="text-sm font-semibold text-slate-700">هنوز پروفایلی نساخته‌اید</p>
              <p className="text-xs text-slate-400 mt-1 mb-5">
                با ساخت پروفایل، مشخصات شما به‌صورت خودکار در نامه‌ها و مکتوب‌ها پر می‌شود
              </p>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 text-white px-5 py-2.5 text-sm font-semibold hover:bg-indigo-700 transition-colors"
              >
                <Plus className="h-4 w-4" />
                ساخت اولین پروفایل
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <AnimatePresence mode="popLayout">
              {profiles.map((p, i) => {
                const subtitle = [p.jobTitle?.trim(), p.organization?.trim()].filter(Boolean).join(' · ');
                const completeness = getProfileCompleteness(p);
                const initial = (p.fullName ?? '').trim().charAt(0) || 'ک';
                const extraEntries = Object.entries(p.extraFields ?? {}).filter(
                  ([k, v]) => k.trim() && String(v ?? '').trim(),
                );
                const isBusy = busyId === p.id;

                return (
                  <motion.div
                    key={p.id}
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.25, delay: i * 0.04 }}
                    className={`glass rounded-2xl p-5 shadow-glass transition-all ${
                      p.isDefault ? 'ring-2 ring-amber-300/80' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl text-white text-xl font-bold shadow-md ${
                          p.isDefault
                            ? 'bg-gradient-to-br from-indigo-600 to-teal-600'
                            : 'bg-gradient-to-br from-slate-700 to-slate-900'
                        }`}
                      >
                        {initial}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-slate-900 truncate">{p.fullName}</h3>
                          {p.isDefault && (
                            <span className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/70">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                              پیش‌فرض
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {subtitle || 'سمت و سازمان ثبت نشده'}
                        </p>

                        {/* Completeness bar */}
                        <div className="mt-2.5">
                          <div className="flex items-center justify-between text-[10px] mb-1">
                            <span className="text-slate-400">تکمیل اطلاعات</span>
                            <span
                              className={`font-semibold ${
                                completeness >= 80
                                  ? 'text-emerald-600'
                                  : completeness >= 50
                                    ? 'text-amber-600'
                                    : 'text-slate-500'
                              }`}
                            >
                              {completeness.toLocaleString('fa-IR')}٪
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                completeness >= 80
                                  ? 'bg-emerald-500'
                                  : completeness >= 50
                                    ? 'bg-amber-400'
                                    : 'bg-slate-400'
                              }`}
                              style={{ width: `${completeness}%` }}
                            />
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                            <span className="block text-[10px] text-slate-400">کد ملی</span>
                            <span className="font-medium text-slate-700" dir="ltr">
                              {p.nationalId || '—'}
                            </span>
                          </div>
                          <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                            <span className="block text-[10px] text-slate-400">کد پرسنلی</span>
                            <span className="font-medium text-slate-700" dir="ltr">
                              {p.employeeCode || '—'}
                            </span>
                          </div>
                        </div>

                        {/* Extra fields */}
                        {extraEntries.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-slate-200/60">
                            <p className="text-[10px] font-semibold text-slate-400 mb-1.5">
                              فیلدهای تکمیلی ({extraEntries.length.toLocaleString('fa-IR')}):
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {extraEntries.map(([key, val]) => (
                                <span
                                  key={key}
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50/70 border border-indigo-100 px-2 py-1 text-[11px] text-slate-700 max-w-full"
                                >
                                  <span className="text-indigo-600 font-medium shrink-0">{key}:</span>
                                  <span className="truncate">{val}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 mt-4 pt-3.5 border-t border-slate-200/60">
                      {!p.isDefault && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetDefault(p.id)}
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-amber-700 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-amber-50 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Star className="h-3.5 w-3.5" />
                          )}
                          پیش‌فرض
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEdit(p)}
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        ویرایش
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDelete(p.id)}
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-red-50 mr-auto disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف
                      </button>
                    </div>

                    <AnimatePresence>
                      {confirmDelete === p.id && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden mt-3"
                        >
                          <div className="rounded-xl bg-red-50 p-3 flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-red-700">
                              این پروفایل حذف شود؟
                            </span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(p.id)}
                                className="flex items-center gap-1 rounded-lg bg-red-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-red-700 disabled:opacity-60"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                بله
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="flex items-center gap-1 rounded-lg bg-white text-slate-600 px-3 py-1.5 text-xs font-medium border border-slate-200"
                              >
                                <X className="h-3.5 w-3.5" />
                                خیر
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Subscription card */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className={`glass rounded-2xl p-5 shadow-glass ${planType === 'pro' ? 'ring-2 ring-indigo-300' : ''}`}
          >
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${currentPlan?.gradient ?? 'from-slate-400 to-slate-600'} text-white shadow-lg`}>
                  <PlanIcon className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">نوع اشتراک</p>
                  <p className="text-lg font-bold text-slate-900">طرح {currentPlan?.name ?? 'آزمایشی'}</p>
                  {expiresAt ? (
                    <p className="text-[11px] text-slate-400 font-medium flex items-center gap-1 mt-0.5">
                      <Clock className="h-3 w-3" />
                      انقضا: {new Date(expiresAt).toLocaleDateString('fa-IR')}
                    </p>
                  ) : planType === 'free' && (
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5">بدون انقضا</p>
                  )}
                </div>
              </div>
              {planType !== 'pro' && (
                <button
                  type="button"
                  onClick={() => setPage('pricing')}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-500/30"
                >
                  <Crown className="h-4 w-4" />
                  ارتقای طرح
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 mt-4">
              <div className="rounded-xl bg-cyan-50 border border-cyan-100 p-3">
                <div className="flex items-center gap-1.5 mb-1">
                  <Zap className="h-3.5 w-3.5 text-cyan-500" />
                  <span className="text-xs font-semibold text-cyan-700">دستیار هوشمند</span>
                </div>
                <p className="text-sm font-bold text-cyan-800">
                  {(aiLimit - aiAssistantUsage).toLocaleString('fa-IR')} / {aiLimit.toLocaleString('fa-IR')} باقی‌مانده
                </p>
              </div>
              <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3">
                <div className="flex items-center gap-1.5 mb-1">
                  <Gift className="h-3.5 w-3.5 text-indigo-500" />
                  <span className="text-xs font-semibold text-indigo-700">قالب‌ها</span>
                </div>
                <p className="text-sm font-bold text-indigo-800">
                  {(templateLimit - templateUsage).toLocaleString('fa-IR')} / {templateLimit.toLocaleString('fa-IR')} باقی‌مانده
                </p>
              </div>
            </div>
          </motion.div>

          {/* Payment history */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="glass rounded-2xl p-5 shadow-glass"
          >
            <div className="flex items-center gap-2 mb-4">
              <Receipt className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-bold text-slate-900">تاریخچه پرداخت‌ها</h3>
            </div>
            {transactions.length === 0 ? (
              <div className="text-center py-6">
                <CreditCard className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-400">هنوز پرداختی ثبت نشده است</p>
                {planType === 'free' && (
                  <button
                    type="button"
                    onClick={() => setPage('pricing')}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    مشاهده طرح‌ها
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {transactions.map((tx) => {
                  const txPlan = PLANS.find((p) => p.id === tx.plan_id);
                  const isPaid = tx.status === 'paid';
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                          isPaid ? 'bg-emerald-50 text-emerald-500' : 'bg-amber-50 text-amber-500'
                        }`}>
                          <CreditCard className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-700">طرح {txPlan?.name ?? tx.plan_id}</p>
                          <p className="text-[10px] text-slate-400">
                            {new Date(tx.created_at).toLocaleDateString('fa-IR')}
                            {tx.ref_id && ` · ${tx.ref_id}`}
                            {tx.payment_provider && ` · ${tx.payment_provider === 'bazaar' ? 'کافه‌بازار' : 'زرین‌پال'}`}
                          </p>
                        </div>
                      </div>
                      <div className="text-left">
                        <p className="text-xs font-bold text-slate-700">{formatToman(tx.amount_toman)} ت</p>
                        <span className={`text-[10px] font-medium ${
                          isPaid ? 'text-emerald-600' : tx.status === 'pending' ? 'text-amber-500' : 'text-red-500'
                        }`}>
                          {isPaid ? 'موفق' : tx.status === 'pending' ? 'در انتظار' : 'ناموفق'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        </div>
      )}

      {/* Add / Edit Profile Modal */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => !saving && setShowForm(false)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ type: 'spring', damping: 30, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="sticky top-0 z-10 bg-white px-6 pt-5 pb-4 border-b border-slate-100 flex items-center justify-between rounded-t-3xl">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {editingId ? 'ویرایش پروفایل' : 'پروفایل جدید'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    اطلاعات ثبت‌شده به‌طور خودکار در نامه‌ها استفاده می‌شود
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowForm(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {formError && (
                  <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {fields.map((f) => {
                  const Icon = f.icon;
                  const isNatId = f.key === 'nationalId';
                  return (
                    <div key={f.key}>
                      <label className="block text-sm font-medium text-slate-700 mb-1.5">
                        {f.label}
                        {f.required && <span className="text-red-500 mr-1">*</span>}
                      </label>
                      <div className="relative">
                        <Icon className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4.5 w-4.5 text-slate-400 pointer-events-none" />
                        <input
                          value={form[f.key]}
                          onChange={(e) => {
                            setForm({ ...form, [f.key]: e.target.value });
                            if (formError) setFormError(null);
                          }}
                          inputMode={f.numeric ? 'numeric' : undefined}
                          dir={f.ltr ? 'ltr' : 'rtl'}
                          maxLength={isNatId ? 10 : undefined}
                          placeholder={f.placeholder}
                          className={`w-full rounded-xl border bg-slate-50 py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus-ring transition-all ${
                            f.ltr ? 'text-right' : ''
                          } ${
                            isNatId && nationalIdWarning
                              ? 'border-amber-400 focus:border-amber-500'
                              : 'border-slate-200 focus:border-indigo-300'
                          }`}
                        />
                      </div>
                      {isNatId && nationalIdWarning && (
                        <p className="text-[11px] text-amber-600 mt-1">
                          کد ملی باید ۱۰ رقم باشد ({normalizedNationalId.length.toLocaleString('fa-IR')} رقم وارد شده)
                        </p>
                      )}
                    </div>
                  );
                })}

                {/* Default profile toggle */}
                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 cursor-pointer">
                  <div className="flex items-center gap-2">
                    <Star className={`h-4 w-4 ${form.isDefault ? 'fill-amber-400 text-amber-500' : 'text-slate-400'}`} />
                    <span className="text-xs font-semibold text-slate-700">تعیین به‌عنوان پروفایل پیش‌فرض</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.isDefault}
                    onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                    className="h-4 w-4 accent-indigo-600 rounded"
                  />
                </label>

                {/* Extra fields section */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">فیلدهای تکمیلی (اختیاری)</p>
                      <p className="text-[11px] text-slate-400">
                        برای تکمیل خودکار سریع‌تر در مکتوب‌های هوشمند
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addCustomExtraField}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 transition-colors"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      فیلد دلخواه
                    </button>
                  </div>

                  {/* Quick-add chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_EXTRA_FIELDS.filter((q) => !existingExtraKeys.has(q.key)).map((q) => (
                      <button
                        key={q.key}
                        type="button"
                        onClick={() => addQuickExtraField(q.key)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 px-2.5 py-1 text-[11px] font-medium transition-colors"
                      >
                        <Plus className="h-3 w-3" />
                        {q.key}
                      </button>
                    ))}
                  </div>

                  {/* Extra field rows */}
                  {extraRows.length > 0 && (
                    <div className="space-y-2">
                      {extraRows.map((row) => {
                        const preset = QUICK_EXTRA_FIELDS.find((q) => q.key === row.key);
                        return (
                          <div key={row.id} className="flex items-center gap-2">
                            <input
                              value={row.key}
                              onChange={(e) => updateExtraRow(row.id, 'key', e.target.value)}
                              placeholder="عنوان فیلد"
                              className="w-2/5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus-ring"
                            />
                            <input
                              value={row.value}
                              onChange={(e) => updateExtraRow(row.id, 'value', e.target.value)}
                              placeholder={preset?.placeholder ?? 'مقدار'}
                              className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus-ring"
                            />
                            <button
                              type="button"
                              onClick={() => removeExtraRow(row.id)}
                              aria-label="حذف فیلد"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-indigo-600 text-white py-3 text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-500/30 disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    {saving ? 'در حال ذخیره...' : editingId ? 'ذخیره تغییرات' : 'ایجاد پروفایل'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setShowForm(false)}
                    className="rounded-xl border border-slate-200 text-slate-600 px-5 py-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
                  >
                    انصراف
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
