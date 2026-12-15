import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, Settings, BarChart3, MessageSquare, Cpu, Trash2, Plus, Shield,
  CheckCircle2, AlertCircle, Loader2, Search, Edit2, X, Save, Phone, KeyRound,
  CreditCard, FileText, Star, Eye, Database, Crown, Zap, Gift, Receipt, Download,
  LogOut, Send, Check, Sparkles, RefreshCw, Calendar, ArrowUp, ArrowDown, Bell,
} from 'lucide-react';
import { NotificationsTab } from '@/components/admin/NotificationsTab';
import * as api from '@/lib/api';
import { getStoredApiUrl, setApiUrl } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';
import { PLANS, formatToman, type PlanId } from '@/data/plans';
import type { AdminUserRow, AdminSettings, AdminStats, AdminTemplateRow, AiProviderConfig, AiTestResult } from '@/lib/api';
import { exportToExcel } from '@/lib/excelExport';
import { renderTemplatePreviewHtml } from '@/lib/richtext';
import { categoryLabels } from '@/data/templates';

type Tab = 'stats' | 'users' | 'subs' | 'sms' | 'notifications' | 'ai' | 'payments' | 'transactions' | 'templates' | 'database';

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('stats');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const signOut = useAuthStore((s) => s.signOut);

  const loadStats = useCallback(async () => {
    const s = await api.adminStatsGet();
    setStats(s);
  }, []);

  const loadUsers = useCallback(async () => {
    const u = await api.adminUsersList();
    setUsers(u);
  }, []);

  const loadSettings = useCallback(async () => {
    const s = await api.adminSettingsGet();
    setSettings(s);
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await Promise.all([loadStats(), loadUsers(), loadSettings()]);
      setLoading(false);
    })();
  }, [loadStats, loadUsers, loadSettings]);

  const tabs: { id: Tab; label: string; icon: typeof BarChart3 }[] = [
    { id: 'stats', label: 'آمار', icon: BarChart3 },
    { id: 'users', label: 'کاربران', icon: Users },
    { id: 'subs', label: 'اشتراک‌ها', icon: Crown },
    { id: 'transactions', label: 'پرداخت‌ها', icon: Receipt },
    { id: 'sms', label: 'پنل پیامک', icon: MessageSquare },
    { id: 'notifications', label: 'اعلان‌ها', icon: Bell },
    { id: 'ai', label: 'هوش مصنوعی', icon: Cpu },
    { id: 'payments', label: 'درگاه پرداخت', icon: CreditCard },
    { id: 'templates', label: 'قالب‌ها', icon: FileText },
    { id: 'database', label: 'دیتابیس', icon: Database },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-sky-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 shadow-lg">
            <Shield className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">پنل مدیریت</h1>
            <p className="text-sm text-slate-500">مدیریت کاربران و تنظیمات سیستم</p>
          </div>
        </div>
        <button
          onClick={() => signOut()}
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 text-red-600 px-4 py-2.5 text-sm font-medium hover:bg-red-100 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          خروج از حساب
        </button>
      </div>

      <div className="flex gap-1 p-1 rounded-xl bg-slate-100/80 overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                active ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}>
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
          {tab === 'stats' && <StatsTab stats={stats} users={users} onRefresh={loadStats} onNavigateTab={setTab} />}
          {tab === 'users' && <UsersTab users={users} onReload={loadUsers} />}
          {tab === 'subs' && <SubsTab users={users} settings={settings} onUsersChanged={loadUsers} onSettingsSaved={loadSettings} />}
          {tab === 'transactions' && <TransactionsTab />}
          {tab === 'sms' && settings && <SmsTab settings={settings} users={users} onSave={loadSettings} />}
          {tab === 'notifications' && <NotificationsTab users={users} />}
          {tab === 'ai' && settings && <AiTab settings={settings} onSave={loadSettings} />}
          {tab === 'payments' && settings && <PaymentsTab settings={settings} onSave={loadSettings} />}
          {tab === 'templates' && <TemplatesTab />}
          {tab === 'database' && <DatabaseTab />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ─── Stats Tab ─────────────────────────────────────────────────
function StatsTab({
  stats,
  users,
  onRefresh,
  onNavigateTab,
}: {
  stats: AdminStats | null;
  users: AdminUserRow[];
  onRefresh: () => Promise<void>;
  onNavigateTab: (t: Tab) => void;
}) {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const totalUsers = stats?.users ?? users.length;
  const totalLetters = stats?.letters ?? 0;
  const totalTemplates = stats?.templates ?? 0;
  const pendingTemplates = stats?.templates_pending ?? 0;
  const approvedTemplates = stats?.templates_approved ?? totalTemplates;
  const totalRevenue = stats?.total_revenue ?? 0;
  const paidOrders = stats?.paid_orders ?? 0;

  // Fallback plan counts from users list if older server didn't return stats.plans
  const planCounts = stats?.plans ?? {
    pro: users.filter((u) => u.plan_type === 'pro').length,
    basic: users.filter((u) => u.plan_type === 'basic').length,
    free: users.filter((u) => !u.plan_type || u.plan_type === 'free').length,
    expired: 0,
  };
  const paidActiveUsers = planCounts.pro + planCounts.basic;
  const conversionRate = totalUsers > 0 ? ((paidActiveUsers / totalUsers) * 100).toFixed(1) : '0';
  const avgLettersPerUser = totalUsers > 0 ? (totalLetters / totalUsers).toFixed(1) : '0';

  const planBars = [
    { label: 'حرفه‌ای فعال (Pro)', count: planCounts.pro, color: 'bg-indigo-600', badge: 'bg-indigo-50 text-indigo-700' },
    { label: 'پایه فعال (Basic)', count: planCounts.basic, color: 'bg-cyan-500', badge: 'bg-cyan-50 text-cyan-700' },
    { label: 'رایگان (Free)', count: planCounts.free, color: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600' },
    { label: 'منقضی‌شده', count: planCounts.expired, color: 'bg-red-400', badge: 'bg-red-50 text-red-600' },
  ];

  return (
    <div className="space-y-5">
      {/* Header + refresh */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">نمای کلی و آمار سیستم</h3>
          <p className="text-xs text-slate-500 mt-0.5">خلاصه وضعیت کاربران، مکتوب‌ها، اشتراک‌ها و درآمد</p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefresh}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          بروزرسانی آمار
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigateTab('users')}
          className="glass rounded-2xl p-4 sm:p-5 text-right hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Users className="h-5 w-5" />
            </div>
            {(stats?.users_7d ?? 0) > 0 && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                +{(stats?.users_7d ?? 0).toLocaleString('fa-IR')} هفته اخیر
              </span>
            )}
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900">{totalUsers.toLocaleString('fa-IR')}</p>
          <p className="text-xs text-slate-500 mt-1">
            کل کاربران
            {(stats?.users_today ?? 0) > 0 && ` · ${(stats?.users_today ?? 0).toLocaleString('fa-IR')} امروز`}
          </p>
        </button>

        <div className="glass rounded-2xl p-4 sm:p-5 text-right">
          <div className="flex items-center justify-between mb-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <FileText className="h-5 w-5" />
            </div>
            {(stats?.letters_7d ?? 0) > 0 && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                +{(stats?.letters_7d ?? 0).toLocaleString('fa-IR')} هفته اخیر
              </span>
            )}
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900">{totalLetters.toLocaleString('fa-IR')}</p>
          <p className="text-xs text-slate-500 mt-1">
            کل مکتوب‌ها
            {(stats?.letters_today ?? 0) > 0 && ` · ${(stats?.letters_today ?? 0).toLocaleString('fa-IR')} امروز`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('transactions')}
          className="glass rounded-2xl p-4 sm:p-5 text-right hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Receipt className="h-5 w-5" />
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">
              {paidOrders.toLocaleString('fa-IR')} پرداخت موفق
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 truncate">
            {formatToman(totalRevenue)} <span className="text-xs font-medium text-slate-400">ت</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">درآمد کل ثبت‌شده</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('templates')}
          className="glass rounded-2xl p-4 sm:p-5 text-right hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <BarChart3 className="h-5 w-5" />
            </div>
            {pendingTemplates > 0 && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                {pendingTemplates.toLocaleString('fa-IR')} در انتظار تأیید
              </span>
            )}
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900">{totalTemplates.toLocaleString('fa-IR')}</p>
          <p className="text-xs text-slate-500 mt-1">
            کل قالب‌ها · {approvedTemplates.toLocaleString('fa-IR')} منتشرشده
          </p>
        </button>
      </div>

      {/* Distribution & Engagement */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Subscription distribution */}
        <div className="glass rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-indigo-600" />
              <h4 className="text-sm font-bold text-slate-900">توزیع اشتراک کاربران</h4>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('subs')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              مدیریت اشتراک‌ها ←
            </button>
          </div>
          <div className="space-y-3">
            {planBars.map((b) => {
              const pct = totalUsers > 0 ? Math.round((b.count / totalUsers) * 100) : 0;
              return (
                <div key={b.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{b.label}</span>
                    <span className={`font-semibold px-2 py-0.5 rounded-md text-[11px] ${b.badge}`}>
                      {b.count.toLocaleString('fa-IR')} نفر ({pct.toLocaleString('fa-IR')}٪)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${b.color} transition-all duration-500`}
                      style={{ width: `${Math.max(pct, b.count > 0 ? 3 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Activity metrics */}
        <div className="glass rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-600" />
            <h4 className="text-sm font-bold text-slate-900">شاخص‌های فعالیت و تعامل</h4>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5">
              <p className="text-xs text-slate-500 mb-1">کشف هوشمند (AI)</p>
              <p className="text-xl font-bold text-slate-900">{(stats?.discovery ?? 0).toLocaleString('fa-IR')}</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5">
              <p className="text-xs text-slate-500 mb-1">پیش‌نویس‌های فعال</p>
              <p className="text-xl font-bold text-slate-900">{(stats?.drafts ?? 0).toLocaleString('fa-IR')}</p>
            </div>
            <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3.5">
              <p className="text-xs text-indigo-700 mb-1">نرخ اشتراک پولی</p>
              <p className="text-xl font-bold text-indigo-800">{conversionRate}٪</p>
            </div>
            <div className="rounded-xl bg-emerald-50/60 border border-emerald-100 p-3.5">
              <p className="text-xs text-emerald-700 mb-1">میانگین مکتوب / کاربر</p>
              <p className="text-xl font-bold text-emerald-800">{avgLettersPerUser}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Users Tab ─────────────────────────────────────────────────
function UsersTab({ users, onReload }: { users: AdminUserRow[]; onReload: () => Promise<void> }) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<AdminUserRow | null>(null);
  const [subEdit, setSubEdit] = useState<AdminUserRow | null>(null);
  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newAdmin, setNewAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'user'>('all');
  const [planFilter, setPlanFilter] = useState<'all' | PlanId>('all');
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(1);
  const [refreshing, setRefreshing] = useState(false);

  const planOf = (u: AdminUserRow): PlanId => {
    if (u.plan_type === 'basic') return 'basic';
    if (u.plan_type === 'pro') return 'pro';
    return 'free';
  };

  const q = search.trim().toLowerCase();
  const filtered = users.filter((u) => {
    if (q && !(u.phone.includes(q) || (u.full_name ?? '').toLowerCase().includes(q))) return false;
    if (roleFilter === 'admin' && !u.is_admin) return false;
    if (roleFilter === 'user' && u.is_admin) return false;
    if (planFilter !== 'all' && planOf(u) !== planFilter) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedUsers = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter, planFilter, pageSize]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^09\d{9}$/.test(newPhone)) { setError('شماره نامعتبر'); return; }
    if (newPass.length < 4) { setError('رمز حداقل ۴ کاراکتر'); return; }
    setSaving(true);
    try {
      await api.adminUserCreate({ phone: newPhone, password: newPass, full_name: newName, is_admin: newAdmin });
      await onReload();
      setShowAdd(false);
      setNewPhone(''); setNewName(''); setNewPass(''); setNewAdmin(false);
      showToast('کاربر جدید ساخته شد');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('آیا از حذف این کاربر مطمئن هستید؟')) return;
    try {
      await api.adminUserDelete(id);
      await onReload();
      showToast('کاربر حذف شد');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleExport = () => {
    if (filtered.length === 0) {
      showToast('کاربری برای خروجی وجود ندارد');
      return;
    }
    exportToExcel({
      filename: `kateb-users-${new Date().toISOString().slice(0, 10)}`,
      name: 'کاربران',
      headers: ['نام', 'شماره موبایل', 'نقش', 'طرح', 'سکه', 'تاریخ عضویت'],
      rows: filtered.map((u) => {
        const created = new Date(u.created_at);
        return [
          u.full_name || '—',
          u.phone,
          u.is_admin ? 'مدیر' : 'کاربر عادی',
          PLANS.find((p) => p.id === planOf(u))?.name ?? 'آزمایشی',
          u.coins ?? 0,
          Number.isNaN(created.getTime()) ? '—' : created.toLocaleDateString('fa-IR'),
        ];
      }),
      widths: [22, 16, 13, 13, 9, 15],
      rtl: true,
    });
    showToast(`خروجی اکسل برای ${filtered.length.toLocaleString('fa-IR')} کاربر ساخته شد`);
  };

  const handleSaveEdit = async (patch: { full_name?: string; is_admin?: boolean; password?: string }) => {
    if (!editing) return;
    setSaving(true);
    try {
      await api.adminUserUpdate(editing.id, patch);
      await onReload();
      setEditing(null);
      showToast('اطلاعات کاربر به‌روزرسانی شد');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو بر اساس شماره یا نام..."
            className="w-full rounded-xl border border-slate-200 bg-white/80 py-2.5 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus-ring"
          />
        </div>
        <select value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as 'all' | 'admin' | 'user')}
          aria-label="فیلتر نقش کاربر"
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-slate-700 focus-ring">
          <option value="all">همه نقش‌ها</option>
          <option value="admin">مدیران</option>
          <option value="user">کاربران عادی</option>
        </select>
        <select value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value as 'all' | PlanId)}
          aria-label="فیلتر طرح اشتراک"
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-slate-700 focus-ring">
          <option value="all">همه طرح‌ها</option>
          {PLANS.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button onClick={handleExport} disabled={filtered.length === 0}
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 px-4 py-2.5 text-sm font-medium hover:bg-emerald-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
          <Download className="h-4 w-4" />
          خروجی اکسل
        </button>
        <button onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 rounded-xl bg-sky-600 text-white px-4 py-2.5 text-sm font-medium hover:bg-sky-700 transition-colors shadow-sm">
          <Plus className="h-4 w-4" />
          کاربر جدید
        </button>
      </div>

      {error && <ErrorBox text={error} />}

      <div className="glass rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200/60 text-slate-500 text-xs">
                <th className="text-right font-medium px-4 py-3">نام</th>
                <th className="text-right font-medium px-4 py-3">شماره موبایل</th>
                <th className="text-right font-medium px-4 py-3">نقش</th>
                <th className="text-right font-medium px-4 py-3">طرح</th>
                <th className="text-right font-medium px-4 py-3">تاریخ عضویت</th>
                <th className="text-center font-medium px-4 py-3">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {pagedUsers.map((u) => (
                <tr key={u.id} className="border-b border-slate-100/60 hover:bg-slate-50/40 transition-colors">
                  <td className="px-4 py-3 text-slate-800 font-medium">{u.full_name || '—'}</td>
                  <td className="px-4 py-3 text-slate-600" dir="ltr">{u.phone}</td>
                  <td className="px-4 py-3">
                    {u.is_admin ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 text-sky-600 px-2 py-1 text-xs font-medium">
                        <Shield className="h-3 w-3" /> مدیر
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">کاربر عادی</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => setSubEdit(u)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                        u.plan_type === 'pro' ? 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100' :
                        u.plan_type === 'basic' ? 'bg-cyan-50 text-cyan-600 hover:bg-cyan-100' :
                        'bg-slate-100 text-slate-500 hover:bg-slate-200'
                      }`}>
                      {u.plan_type === 'pro' && <Crown className="h-3 w-3" />}
                      {u.plan_type === 'basic' && <Zap className="h-3 w-3" />}
                      {(!u.plan_type || u.plan_type === 'free') && <Gift className="h-3 w-3" />}
                      {PLANS.find((p) => p.id === (u.plan_type ?? 'free'))?.name ?? 'آزمایشی'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">
                    {formatJalaliDate(u.created_at) ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-2">
                      <button onClick={() => setEditing(u)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-sky-600 hover:bg-sky-50 transition-colors">
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button onClick={() => setSubEdit(u)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors">
                        <Crown className="h-4 w-4" />
                      </button>
                      <button onClick={() => handleDelete(u.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {pagedUsers.length === 0 && (
                <tr><td colSpan={6} className="text-center text-slate-400 py-8 text-sm">کاربری یافت نشد</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fast Pagination Controls */}
      <div className="flex items-center justify-between gap-3 flex-wrap text-xs text-slate-500">
        <div className="flex items-center gap-2 flex-wrap">
          <span>
            نمایش {pagedUsers.length.toLocaleString('fa-IR')} از {filtered.length.toLocaleString('fa-IR')} کاربر
            {filtered.length !== users.length && ` (کل: ${users.length.toLocaleString('fa-IR')})`}
          </span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
          >
            <option value={25}>۲۵ در صفحه</option>
            <option value={50}>۵۰ در صفحه</option>
            <option value={100}>۱۰۰ در صفحه</option>
          </select>
          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              try { await onReload(); } finally { setRefreshing(false); }
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            بروزرسانی
          </button>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              قبلی
            </button>
            <span className="px-2 font-semibold text-slate-700">
              صفحه {safePage.toLocaleString('fa-IR')} از {totalPages.toLocaleString('fa-IR')}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              بعدی
            </button>
          </div>
        )}
      </div>

      {/* Add user modal */}
      <AnimatePresence>
        {showAdd && (
          <Modal onClose={() => setShowAdd(false)} title="کاربر جدید">
            <form onSubmit={handleAdd} className="space-y-4">
              <Field label="شماره موبایل" icon={Phone}>
                <input type="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  placeholder="09123456789" required dir="ltr"
                  className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left" />
              </Field>
              <Field label="نام و نام خانوادگی" icon={Edit2}>
                <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)}
                  placeholder="نام کاربر" dir="rtl"
                  className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none" />
              </Field>
              <Field label="رمز عبور" icon={KeyRound}>
                <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)}
                  placeholder="••••••" required dir="ltr"
                  className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left" />
              </Field>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={newAdmin} onChange={(e) => setNewAdmin(e.target.checked)}
                  className="h-4 w-4 rounded text-sky-600 focus:ring-sky-500" />
                <span className="text-sm text-slate-700">دسترسی مدیر</span>
              </label>
              {error && <ErrorBox text={error} />}
              <button type="submit" disabled={saving}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-sky-600 text-white py-3 text-sm font-semibold hover:bg-sky-700 transition-colors disabled:opacity-50">
                {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-4 w-4" />}
                ساخت کاربر
              </button>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      {/* Edit user modal */}
      <AnimatePresence>
        {editing && (
          <EditUserModal user={editing} onSave={handleSaveEdit} onClose={() => setEditing(null)} saving={saving} />
        )}
      </AnimatePresence>

      {/* Subscription management modal */}
      <AnimatePresence>
        {subEdit && (
          <SubEditModal user={subEdit} onClose={() => setSubEdit(null)} onSaved={async () => { await onReload(); setSubEdit(null); showToast('اشتراک کاربر به‌روزرسانی شد'); }} />
        )}
      </AnimatePresence>

      {toast && <Toast text={toast} />}
    </div>
  );
}

function EditUserModal({
  user, onSave, onClose, saving,
}: {
  user: AdminUserRow;
  onSave: (patch: { full_name?: string; is_admin?: boolean; password?: string }) => Promise<void>;
  onClose: () => void;
  saving: boolean;
}) {
  const [name, setName] = useState(user.full_name ?? '');
  const [isAdmin, setIsAdmin] = useState(user.is_admin);
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pass && pass.length < 4) { setError('رمز حداقل ۴ کاراکتر'); return; }
    const patch: { full_name?: string; is_admin?: boolean; password?: string } = {};
    if (name !== user.full_name) patch.full_name = name;
    if (isAdmin !== user.is_admin) patch.is_admin = isAdmin;
    if (pass) patch.password = pass;
    if (Object.keys(patch).length === 0) { onClose(); return; }
    try {
      await onSave(patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا');
    }
  };

  return (
    <Modal onClose={onClose} title={`ویرایش ${user.full_name || user.phone}`}>
      <form onSubmit={handleSave} className="space-y-4">
        <Field label="نام" icon={Edit2}>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} dir="rtl"
            className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 focus:outline-none" />
        </Field>
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
          <Phone className="h-4 w-4 text-slate-400" />
          <span className="text-sm text-slate-500" dir="ltr">{user.phone}</span>
        </div>
        <Field label="رمز عبور جدید (اختیاری)" icon={KeyRound}>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)}
            placeholder="خالی بگذارید اگر تغییر نمی‌کند" dir="ltr"
            className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left" />
        </Field>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)}
            className="h-4 w-4 rounded text-sky-600 focus:ring-sky-500" />
          <span className="text-sm text-slate-700 flex items-center gap-1">
            <Shield className="h-4 w-4 text-sky-500" /> دسترسی مدیر
          </span>
        </label>
        {error && <ErrorBox text={error} />}
        <button type="submit" disabled={saving}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-sky-600 text-white py-3 text-sm font-semibold hover:bg-sky-700 transition-colors disabled:opacity-50">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-4 w-4" />}
          ذخیره تغییرات
        </button>
      </form>
    </Modal>
  );
}

// ─── Subscription Management Modal ─────────────────────────────
const DURATION_PRESETS = [
  { days: 7, label: '۷ روز (آزمایشی)' },
  { days: 14, label: '۱۴ روز' },
  { days: 30, label: '۳۰ روز' },
  { days: 90, label: '۹۰ روز' },
  { days: 365, label: '۱ سال' },
];

function SubEditModal({ user, onClose, onSaved }: { user: AdminUserRow; onClose: () => void; onSaved: () => void }) {
  const [planId, setPlanId] = useState<PlanId>((user.plan_type as PlanId) ?? 'free');
  const [durationDays, setDurationDays] = useState<number>(30);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.adminUserSetPlan(user.id, planId, planId === 'free' ? 0 : Math.max(1, durationDays));
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره اشتراک');
    } finally {
      setSaving(false);
    }
  };

  const isProTrialSelected = planId === 'pro' && durationDays === 7;

  return (
    <Modal onClose={onClose} title={`مدیریت اشتراک — ${user.full_name || user.phone}`}>
      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
          <Crown className="h-5 w-5 text-indigo-500" />
          <div className="flex-1">
            <p className="text-xs text-slate-500">طرح فعلی</p>
            <p className="text-sm font-bold text-slate-700">
              {PLANS.find((p) => p.id === (user.plan_type ?? 'free'))?.name ?? 'آزمایشی'}
            </p>
          </div>
        </div>

        {/* 7-day Pro Trial quick preset */}
        <button
          type="button"
          onClick={() => {
            setPlanId('pro');
            setDurationDays(7);
          }}
          className={`w-full flex items-center gap-3 rounded-xl border-2 p-3 transition-all text-right ${
            isProTrialSelected
              ? 'border-amber-400 bg-amber-50/70 shadow-sm'
              : 'border-amber-200/70 bg-amber-50/30 hover:border-amber-300'
          }`}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-slate-900">حرفه‌ای آزمایشی (۷ روزه)</p>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                پیشنهادی
              </span>
            </div>
            <p className="text-xs text-slate-500">
              دسترسی کامل به امکانات حرفه‌ای (امضا، فونت‌ها، ۸۰ هوش) به مدت ۷ روز
            </p>
          </div>
          {isProTrialSelected && <CheckCircle2 className="h-5 w-5 text-amber-600" />}
        </button>

        <div className="space-y-2">
          {PLANS.map((plan) => {
            const active = planId === plan.id && !isProTrialSelected;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => {
                  setPlanId(plan.id);
                  if (plan.id !== 'free' && durationDays === 7) setDurationDays(30);
                }}
                className={`w-full flex items-center gap-3 rounded-xl border-2 p-3 transition-all text-right ${
                  active
                    ? plan.id === 'pro' ? 'border-indigo-400 bg-indigo-50/50'
                      : plan.id === 'basic' ? 'border-cyan-400 bg-cyan-50/50'
                      : 'border-slate-300 bg-slate-50'
                    : 'border-slate-100 hover:border-slate-200'
                }`}
              >
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br ${plan.gradient} text-white`}>
                  {plan.id === 'pro' ? <Crown className="h-4 w-4" /> : plan.id === 'basic' ? <Zap className="h-4 w-4" /> : <Gift className="h-4 w-4" />}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900">{plan.name}</p>
                  <p className="text-xs text-slate-500">
                    {plan.aiAssistantLimit.toLocaleString('fa-IR')} هوش + {plan.templateLimit.toLocaleString('fa-IR')} قالب
                  </p>
                </div>
                {active && <CheckCircle2 className="h-5 w-5 text-indigo-500" />}
              </button>
            );
          })}
        </div>

        {planId !== 'free' && (
          <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Calendar className="h-3.5 w-3.5 text-indigo-500" />
              مدت اعتبار اشتراک (روز)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((p) => (
                <button
                  key={p.days}
                  type="button"
                  onClick={() => setDurationDays(p.days)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    durationDays === p.days
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-slate-500">تعداد روز دلخواه:</span>
              <input
                type="number"
                min={1}
                max={3650}
                value={durationDays}
                onChange={(e) => setDurationDays(Math.max(1, Number(e.target.value) || 1))}
                className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 text-center"
                dir="ltr"
              />
              <span className="text-xs text-slate-400">روز</span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-100 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-amber-500 shrink-0" />
          <p className="text-xs text-amber-700">
            با تغییر طرح، شمارنده‌های ماهانه صفر می‌شوند و پس از پایان مدت اعتبار، اشتراک به‌طور خودکار به رایگان برمی‌گردد.
          </p>
        </div>

        {error && <ErrorBox text={error} />}
        <button type="submit" disabled={saving}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-600 text-white py-3 text-sm font-semibold hover:bg-indigo-700 transition-colors disabled:opacity-50">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Crown className="h-4 w-4" />}
          {isProTrialSelected ? 'فعالسازی حرفه‌ای آزمایشی ۷ روزه' : 'ذخیره طرح'}
        </button>
      </form>
    </Modal>
  );
}

// ─── Subscriptions Tab ─────────────────────────────────────────
type SubStatusFilter = 'all' | 'active' | 'free' | 'expired';

const jalaliFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function parseApiDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (typeof raw === 'number') {
    const d = new Date(raw < 1e12 ? raw * 1000 : raw);
    return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 ? null : d;
  }
  const str = String(raw).trim();
  if (!str || str.startsWith('0000-00-00')) return null;
  // Convert MySQL "YYYY-MM-DD HH:MM:SS" to ISO "YYYY-MM-DDTHH:MM:SS+03:30" for reliable parsing
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(str)
    ? `${str.replace(/\s+/, 'T')}+03:30`
    : str;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000) return null;
  return d;
}

function formatJalaliDate(raw: unknown): string | null {
  const d = parseApiDate(raw);
  if (!d) return null;
  return jalaliFormatter.format(d);
}

function getComputedSubStatus(s: any): 'active' | 'free' | 'expired' {
  const planId = s.plan_id || 'free';
  if (planId === 'free') return 'free';
  // Prefer server-computed status when available (immune to client clock drift)
  if (s.status === 'expired') return 'expired';
  if (typeof s.days_left === 'number') {
    return s.days_left <= 0 ? 'expired' : 'active';
  }
  const exp = parseApiDate(s.expires_at);
  if (exp && exp.getTime() < Date.now()) return 'expired';
  return 'active';
}

function getDaysLeft(s: any): number | null {
  const planId = s.plan_id || 'free';
  if (planId === 'free') return null;
  if (typeof s.days_left === 'number') return s.days_left;
  const exp = parseApiDate(s.expires_at);
  if (!exp) return null;
  const diff = exp.getTime() - Date.now();
  return diff <= 0 ? 0 : Math.ceil(diff / 86400000);
}

function inferDurationMonths(tx: any): number {
  const explicit = Number(tx?.duration_months);
  if (Number.isFinite(explicit) && explicit >= 1) return Math.round(explicit);
  const pid = String(tx?.product_id ?? '').toLowerCase();
  if (/12|year|annual|1y/.test(pid)) return 12;
  if (/6m|6_m|half/.test(pid)) return 6;
  if (/3m|3_m|quarter/.test(pid)) return 3;
  // Infer from amount_toman if known plan price
  const plan = PLANS.find((p) => p.id === tx?.plan_id);
  const amt = Number(tx?.amount_toman ?? 0);
  if (plan && plan.price > 0 && amt > 0) {
    if (amt >= plan.price * 8) return 12;
    if (amt >= plan.price * 2.2) return 3;
  }
  return 1;
}

function addMonthsToDate(d: Date, months: number): Date {
  const next = new Date(d.getTime());
  next.setMonth(next.getMonth() + months);
  return next;
}

function SubsTab({
  users,
  settings,
  onUsersChanged,
  onSettingsSaved,
}: {
  users: AdminUserRow[];
  settings: AdminSettings | null;
  onUsersChanged: () => Promise<void>;
  onSettingsSaved: () => Promise<void>;
}) {
  const [subs, setSubs] = useState<any[]>([]);
  const [paidTxs, setPaidTxs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | PlanId>('all');
  const [statusFilter, setStatusFilter] = useState<SubStatusFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingSubUser, setEditingSubUser] = useState<AdminUserRow | null>(null);

  // Editable monthly plan prices (Toman)
  const [basicPrice, setBasicPrice] = useState<number>(settings?.plan_prices?.basic ?? 59000);
  const [proPrice, setProPrice] = useState<number>(settings?.plan_prices?.pro ?? 119000);
  const [savingPrices, setSavingPrices] = useState(false);

  useEffect(() => {
    if (settings?.plan_prices) {
      setBasicPrice(settings.plan_prices.basic);
      setProPrice(settings.plan_prices.pro);
    }
  }, [settings?.plan_prices]);

  const handleSavePrices = async () => {
    const cleanBasic = Math.max(1000, Math.round(Number(basicPrice) || 59000));
    const cleanPro = Math.max(1000, Math.round(Number(proPrice) || 119000));
    setSavingPrices(true);
    try {
      await api.adminSettingsUpdate({ plan_prices: { basic: cleanBasic, pro: cleanPro } });
      usePlanStore.getState().setPlanPrices({ basic: cleanBasic, pro: cleanPro });
      await onSettingsSaved();
      showToast(true, 'قیمت اشتراک‌ها با موفقیت ذخیره شد.');
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'ذخیره قیمت‌ها انجام نشد.');
    } finally {
      setSavingPrices(false);
    }
  };

  // Bulk grant state (defaults to 7-day Pro Trial for free/expired users)
  const [bulkPlanId, setBulkPlanId] = useState<PlanId>('pro');
  const [bulkDays, setBulkDays] = useState<number>(7);
  const [bulkTarget, setBulkTarget] = useState<'free_only' | 'all' | 'selected'>('free_only');
  const [bulkResetUsage, setBulkResetUsage] = useState<boolean>(true);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 4500);
  };

  const loadSubs = useCallback(async () => {
    setLoading(true);
    try {
      const [subsData, txsData] = await Promise.all([
        api.adminSubsListApi().catch(() => []),
        api.adminTransactionsListApi().catch(() => []),
      ]);
      setSubs(subsData);
      setPaidTxs(txsData.filter((t) => t.status === 'paid'));
    } catch {
      setSubs([]);
      setPaidTxs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubs();
  }, [loadSubs]);

  // Index latest paid transaction by user_id and phone to derive missing expiry dates
  const latestPaidByUserId = new Map<string, any>();
  const latestPaidByPhone = new Map<string, any>();
  for (const tx of paidTxs) {
    if (tx.user_id && !latestPaidByUserId.has(tx.user_id)) {
      latestPaidByUserId.set(tx.user_id, tx);
    }
    const phone = String(tx.kateb_users?.phone ?? '').trim();
    if (phone && !latestPaidByPhone.has(phone)) {
      latestPaidByPhone.set(phone, tx);
    }
  }

  // Merge with full users list so even if an older backend caps admin_subs_list at 50,
  // every single user is still included in counts, filters, selection, and bulk grants.
  const subsById = new Map<string, any>(subs.map((s) => [s.id, s]));
  const mergedRawSubs = [
    ...subs,
    ...users
      .filter((u) => !subsById.has(u.id))
      .map((u) => {
        const planId = (u.plan_type || 'free') as PlanId;
        const plan = PLANS.find((p) => p.id === planId) ?? PLANS[0];
        return {
          id: u.id,
          plan_id: planId,
          status: planId === 'free' ? 'free' : 'active',
          days_left: null,
          ai_assistant_usage: 0,
          template_usage: 0,
          ai_assistant_limit: plan.aiAssistantLimit,
          template_limit: plan.templateLimit,
          started_at: u.created_at,
          expires_at: planId === 'free' ? null : ((u as any).plan_expires_at ?? null),
          kateb_users: { full_name: u.full_name, phone: u.phone },
        };
      }),
  ];

  const enrichedSubs = mergedRawSubs.map((s) => {
    const planId = (s.plan_id || 'free') as PlanId;
    let resolvedExpiresAt = planId === 'free' ? null : (s.expires_at ?? null);
    if (planId !== 'free' && !parseApiDate(resolvedExpiresAt)) {
      const phone = String(s.kateb_users?.phone ?? '').trim();
      const tx = latestPaidByUserId.get(s.id) ?? (phone ? latestPaidByPhone.get(phone) : undefined);
      if (tx) {
        if (parseApiDate(tx.expires_at)) {
          resolvedExpiresAt = tx.expires_at;
        } else {
          const baseDate = parseApiDate(tx.paid_at || tx.created_at);
          if (baseDate) {
            resolvedExpiresAt = addMonthsToDate(baseDate, inferDurationMonths(tx)).toISOString();
          }
        }
      } else {
        const cycleDate = parseApiDate(s.cycle_start || s.started_at);
        if (cycleDate) {
          resolvedExpiresAt = new Date(cycleDate.getTime() + 30 * 86400000).toISOString();
        }
      }
    }
    const withExpiry = { ...s, expires_at: resolvedExpiresAt };
    return {
      ...withExpiry,
      computedStatus: getComputedSubStatus(withExpiry),
      computedDaysLeft: getDaysLeft(withExpiry),
    };
  });

  const stats = {
    proActive: enrichedSubs.filter((s) => s.plan_id === 'pro' && s.computedStatus === 'active').length,
    basicActive: enrichedSubs.filter((s) => s.plan_id === 'basic' && s.computedStatus === 'active').length,
    freeCount: enrichedSubs.filter((s) => s.computedStatus === 'free').length,
    expiredCount: enrichedSubs.filter((s) => s.computedStatus === 'expired').length,
  };

  const filtered = enrichedSubs.filter((s) => {
    const name = String(s.kateb_users?.full_name ?? '').toLowerCase();
    const phone = String(s.kateb_users?.phone ?? '');
    const q = search.trim().toLowerCase();
    if (q && !name.includes(q) && !phone.includes(q)) return false;
    if (planFilter !== 'all' && (s.plan_id || 'free') !== planFilter) return false;
    if (statusFilter !== 'all' && s.computedStatus !== statusFilter) return false;
    return true;
  });

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((s) => selectedIds.includes(s.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((s) => s.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filtered.map((s) => s.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const estimatedTargetCount =
    bulkTarget === 'all'
      ? enrichedSubs.length
      : bulkTarget === 'free_only'
        ? enrichedSubs.filter((s) => s.computedStatus === 'free' || s.computedStatus === 'expired').length
        : selectedIds.length;

  const bulkPlanLabel =
    bulkPlanId === 'pro' && bulkDays === 7
      ? 'حرفه‌ای آزمایشی ۷ روزه'
      : bulkPlanId === 'free'
        ? 'رایگان'
        : `${PLANS.find((p) => p.id === bulkPlanId)?.name ?? bulkPlanId} (${bulkDays.toLocaleString('fa-IR')} روزه)`;

  const handleBulkGrant = async () => {
    if (bulkTarget === 'selected' && selectedIds.length === 0) {
      showToast(false, 'ابتدا حداقل یک کاربر را از جدول زیر انتخاب کنید.');
      return;
    }
    setBulkBusy(true);
    setBulkConfirm(false);
    try {
      const res = await api.adminBulkSetPlan({
        plan_id: bulkPlanId,
        duration_days: bulkPlanId === 'free' ? 0 : Math.max(1, bulkDays),
        target_mode: bulkTarget,
        user_ids: bulkTarget === 'selected' ? selectedIds : undefined,
        reset_usage: bulkResetUsage,
      });
      await Promise.all([loadSubs(), onUsersChanged()]);
      setSelectedIds([]);
      showToast(
        true,
        `اشتراک «${bulkPlanLabel}» با موفقیت برای ${(res.updated ?? 0).toLocaleString('fa-IR')} کاربر فعال شد.`,
      );
    } catch (err) {
      showToast(
        false,
        err instanceof Error
          ? err.message
          : 'اعطای دسته‌جمعی ناموفق بود. مطمئن شوید فایل php-api/index.php روی سرور به‌روزرسانی شده است.',
      );
    } finally {
      setBulkBusy(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-sky-500" /></div>;
  }

  const planIcons: Record<PlanId, typeof Gift> = { free: Gift, basic: Zap, pro: Crown };

  return (
    <div className="space-y-4">
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold border ${
              toast.ok
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {toast.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="glass rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-indigo-600 font-semibold mb-1">
            <Crown className="h-3.5 w-3.5" />
            حرفه‌ای فعال
          </div>
          <p className="text-xl font-bold text-slate-900">{stats.proActive.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-cyan-600 font-semibold mb-1">
            <Zap className="h-3.5 w-3.5" />
            پایه فعال
          </div>
          <p className="text-xl font-bold text-slate-900">{stats.basicActive.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold mb-1">
            <Gift className="h-3.5 w-3.5" />
            کاربران رایگان
          </div>
          <p className="text-xl font-bold text-slate-900">{stats.freeCount.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-red-500 font-semibold mb-1">
            <AlertCircle className="h-3.5 w-3.5" />
            منقضی‌شده
          </div>
          <p className="text-xl font-bold text-slate-900">{stats.expiredCount.toLocaleString('fa-IR')}</p>
        </div>
      </div>

      {/* Editable Subscription Pricing Card */}
      <div className="glass rounded-2xl p-4 sm:p-5 border border-indigo-200/70 space-y-3.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">تنظیم قیمت اشتراک‌ها (تومان / ماهانه)</h3>
              <p className="text-xs text-slate-500">
                تغییر قیمت‌ها بلافاصله در صفحه اشتراک‌ها و درگاه پرداخت اعمال می‌شود (تخفیف ۳ ماهه ۱۰٪ و ۶ ماهه ۲۰٪ خودکار محاسبه می‌شود)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={savingPrices}
            onClick={handleSavePrices}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-semibold hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-50"
          >
            {savingPrices ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            ذخیره قیمت‌ها
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-cyan-50/60 border border-cyan-100 p-3 space-y-1.5">
            <label className="flex items-center justify-between text-xs font-semibold text-cyan-800">
              <span className="flex items-center gap-1">
                <Zap className="h-3.5 w-3.5" />
                طرح پایه (Basic) — ماهانه
              </span>
              <span className="text-[11px] font-normal text-cyan-600">
                {formatToman(Math.max(0, Number(basicPrice) || 0))} تومان
              </span>
            </label>
            <input
              type="number"
              min={1000}
              step={1000}
              value={basicPrice}
              onChange={(e) => setBasicPrice(Number(e.target.value) || 0)}
              dir="ltr"
              className="w-full rounded-xl border border-cyan-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 text-left focus:outline-none focus:border-cyan-400"
            />
            <p className="text-[10px] text-slate-500">
              ۳ ماهه: {formatToman(Math.round((Number(basicPrice) || 0) * 3 * 0.9))} ت · ۶ ماهه: {formatToman(Math.round((Number(basicPrice) || 0) * 6 * 0.8))} ت
            </p>
          </div>

          <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3 space-y-1.5">
            <label className="flex items-center justify-between text-xs font-semibold text-indigo-800">
              <span className="flex items-center gap-1">
                <Crown className="h-3.5 w-3.5" />
                طرح حرفه‌ای (Pro) — ماهانه
              </span>
              <span className="text-[11px] font-normal text-indigo-600">
                {formatToman(Math.max(0, Number(proPrice) || 0))} تومان
              </span>
            </label>
            <input
              type="number"
              min={1000}
              step={1000}
              value={proPrice}
              onChange={(e) => setProPrice(Number(e.target.value) || 0)}
              dir="ltr"
              className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 text-left focus:outline-none focus:border-indigo-400"
            />
            <p className="text-[10px] text-slate-500">
              ۳ ماهه: {formatToman(Math.round((Number(proPrice) || 0) * 3 * 0.9))} ت · ۶ ماهه: {formatToman(Math.round((Number(proPrice) || 0) * 6 * 0.8))} ت
            </p>
          </div>
        </div>
      </div>

      {/* Bulk Pro Trial / Subscription Grant Panel */}
      <div className="glass rounded-2xl p-4 sm:p-5 border border-amber-200/70 bg-gradient-to-br from-amber-50/40 via-white/80 to-indigo-50/40 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">اعطای دسته‌جمعی اشتراک (از جمله حرفه‌ای آزمایشی ۷ روزه)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                به کاربران رایگان، انتخاب‌شده یا کل کاربران به‌صورت یکجا اشتراک هدیه یا آزمایشی بدهید
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setBulkPlanId('pro');
              setBulkDays(7);
              setBulkTarget('free_only');
              setBulkResetUsage(true);
            }}
            className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-100 text-amber-800 hover:bg-amber-200 transition-colors"
          >
            پیش‌فرض: حرفه‌ای آزمایشی ۷ روزه
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Plan & Preset */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600">نوع اشتراک</label>
            <select
              value={bulkPlanId === 'pro' && bulkDays === 7 ? 'pro_trial_7' : bulkPlanId}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'pro_trial_7') {
                  setBulkPlanId('pro');
                  setBulkDays(7);
                } else {
                  setBulkPlanId(v as PlanId);
                  if (v !== 'free' && bulkDays === 7) setBulkDays(30);
                }
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 focus-ring"
            >
              <option value="pro_trial_7">حرفه‌ای آزمایشی (۷ روزه)</option>
              <option value="pro">حرفه‌ای (Pro)</option>
              <option value="basic">پایه (Basic)</option>
              <option value="free">رایگان (Free)</option>
            </select>
          </div>

          {/* Duration */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600">مدت اعتبار (روز)</label>
            <div className="flex items-center gap-1.5">
              {[7, 14, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={bulkPlanId === 'free'}
                  onClick={() => setBulkDays(d)}
                  className={`flex-1 rounded-xl py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
                    bulkPlanId !== 'free' && bulkDays === d
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300'
                  }`}
                >
                  {d.toLocaleString('fa-IR')}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={3650}
                disabled={bulkPlanId === 'free'}
                value={bulkPlanId === 'free' ? 0 : bulkDays}
                onChange={(e) => setBulkDays(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-800 text-center disabled:opacity-40"
                dir="ltr"
              />
            </div>
          </div>

          {/* Target group */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600">کاربران هدف</label>
            <select
              value={bulkTarget}
              onChange={(e) => setBulkTarget(e.target.value as 'free_only' | 'all' | 'selected')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 focus-ring"
            >
              <option value="free_only">
                کاربران رایگان و منقضی ({(stats.freeCount + stats.expiredCount).toLocaleString('fa-IR')} نفر)
              </option>
              <option value="selected">
                کاربران انتخاب‌شده از جدول ({selectedIds.length.toLocaleString('fa-IR')} نفر)
              </option>
              <option value="all">
                همه کاربران ({enrichedSubs.length.toLocaleString('fa-IR')} نفر)
              </option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={bulkResetUsage}
              onChange={(e) => setBulkResetUsage(e.target.checked)}
              className="h-4 w-4 accent-indigo-600 rounded"
            />
            صفر کردن شمارنده مصرف ماهانه کاربران هدف
          </label>

          {!bulkConfirm ? (
            <button
              type="button"
              disabled={bulkBusy || estimatedTargetCount === 0}
              onClick={() => setBulkConfirm(true)}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 text-white px-4 py-2.5 text-xs font-semibold hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-500/25 disabled:opacity-50"
            >
              {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              اعطای «{bulkPlanLabel}» به {estimatedTargetCount.toLocaleString('fa-IR')} کاربر
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
              <span className="text-xs font-semibold text-amber-800">
                تأیید اعطا به {estimatedTargetCount.toLocaleString('fa-IR')} کاربر؟
              </span>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleBulkGrant}
                className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-emerald-700"
              >
                بله، اعمال شود
              </button>
              <button
                type="button"
                onClick={() => setBulkConfirm(false)}
                className="rounded-lg bg-white border border-slate-200 text-slate-600 px-2.5 py-1.5 text-xs font-medium"
              >
                انصراف
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی نام یا شماره موبایل..."
            className="w-full rounded-xl border border-slate-200 bg-white/80 py-2.5 pr-10 pl-3 text-xs text-slate-800 placeholder:text-slate-400 focus-ring"
          />
        </div>
        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value as 'all' | PlanId)}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="all">همه طرح‌ها</option>
          <option value="pro">حرفه‌ای</option>
          <option value="basic">پایه</option>
          <option value="free">رایگان</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SubStatusFilter)}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="all">همه وضعیت‌ها</option>
          <option value="active">فعال</option>
          <option value="free">رایگان</option>
          <option value="expired">منقضی‌شده</option>
        </select>
        <button
          type="button"
          onClick={loadSubs}
          title="بروزرسانی لیست"
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          بروزرسانی
        </button>
      </div>

      {/* Subscriptions Table */}
      <div className="glass rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200/60 text-slate-500 text-xs">
                <th className="w-10 px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAll}
                    aria-label="انتخاب همه"
                    className="h-4 w-4 accent-indigo-600 rounded"
                  />
                </th>
                <th className="text-right font-medium px-3 py-3">کاربر</th>
                <th className="text-right font-medium px-3 py-3">طرح</th>
                <th className="text-right font-medium px-3 py-3">وضعیت</th>
                <th className="text-right font-medium px-3 py-3">استفاده ماهانه</th>
                <th className="text-right font-medium px-3 py-3">انقضا</th>
                <th className="text-center font-medium px-3 py-3">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const planId = (s.plan_id || 'free') as PlanId;
                const plan = PLANS.find((p) => p.id === planId);
                const Icon = planIcons[planId] ?? Gift;
                const isSelected = selectedIds.includes(s.id);
                const isTrialLike =
                  planId === 'pro' &&
                  s.computedStatus === 'active' &&
                  s.computedDaysLeft !== null &&
                  s.computedDaysLeft <= 7;

                return (
                  <tr
                    key={s.id}
                    className={`border-b border-slate-100/60 hover:bg-slate-50/50 transition-colors ${
                      isSelected ? 'bg-indigo-50/40' : ''
                    }`}
                  >
                    <td className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(s.id)}
                        className="h-4 w-4 accent-indigo-600 rounded"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-slate-800 font-semibold text-xs">
                        {s.kateb_users?.full_name || 'بدون نام'}
                      </p>
                      <p className="text-[11px] text-slate-400" dir="ltr">
                        {s.kateb_users?.phone || '—'}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-lg ${
                            planId === 'pro'
                              ? 'bg-indigo-50 text-indigo-700'
                              : planId === 'basic'
                                ? 'bg-cyan-50 text-cyan-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                          {isTrialLike ? 'حرفه‌ای آزمایشی' : (plan?.name ?? planId)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`text-xs font-medium px-2 py-1 rounded-lg ${
                          s.computedStatus === 'active'
                            ? 'bg-emerald-50 text-emerald-700'
                            : s.computedStatus === 'expired'
                              ? 'bg-red-50 text-red-600'
                              : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {s.computedStatus === 'active'
                          ? 'فعال'
                          : s.computedStatus === 'expired'
                            ? 'منقضی'
                            : 'رایگان'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      {(s.ai_assistant_usage ?? 0).toLocaleString('fa-IR')} / {(s.ai_assistant_limit ?? 0).toLocaleString('fa-IR')} هوش
                      <br />
                      {(s.template_usage ?? 0).toLocaleString('fa-IR')} / {(s.template_limit ?? 0).toLocaleString('fa-IR')} قالب
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      {planId === 'free' ? (
                        '—'
                      ) : (() => {
                        const formatted = formatJalaliDate(s.expires_at);
                        if (!formatted) {
                          return <span className="text-slate-400">ثبت‌نشده</span>;
                        }
                        return (
                          <div>
                            <p className="font-medium text-slate-700">{formatted}</p>
                            {s.computedStatus === 'active' && s.computedDaysLeft !== null && (
                              <p className="text-[10px] text-emerald-600 font-medium">
                                {s.computedDaysLeft.toLocaleString('fa-IR')} روز مانده
                              </p>
                            )}
                            {s.computedStatus === 'expired' && (
                              <p className="text-[10px] text-red-500 font-medium">منقضی شده</p>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingSubUser({
                            id: s.id,
                            phone: s.kateb_users?.phone ?? '',
                            full_name: s.kateb_users?.full_name ?? '',
                            is_admin: false,
                            coins: 0,
                            plan_type: planId,
                            created_at: s.started_at ?? '',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 px-2.5 py-1.5 text-xs font-semibold transition-colors"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        تغییر
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center text-slate-400 py-8 text-sm">
                    اشتراکی با این فیلتر یافت نشد
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit single user's subscription modal */}
      <AnimatePresence>
        {editingSubUser && (
          <SubEditModal
            user={editingSubUser}
            onClose={() => setEditingSubUser(null)}
            onSaved={async () => {
              await Promise.all([loadSubs(), onUsersChanged()]);
              setEditingSubUser(null);
              showToast(true, 'اشتراک کاربر با موفقیت به‌روزرسانی شد.');
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Transactions Tab ──────────────────────────────────────────
function TransactionsTab() {
  const [txs, setTxs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending' | 'failed'>('all');
  const [providerFilter, setProviderFilter] = useState<'all' | 'zarinpal' | 'bazaar'>('all');
  const [planFilter, setPlanFilter] = useState<'all' | 'basic' | 'pro'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadTxs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.adminTransactionsListApi();
      setTxs(data);
    } catch {
      setTxs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTxs();
  }, [loadTxs]);

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-sky-500" /></div>;
  }

  const enrichedTxs = txs.map((t) => {
    const provider = t.payment_provider === 'bazaar' ? 'bazaar' : 'zarinpal';
    const months = inferDurationMonths(t);
    const payDateRaw = t.status === 'paid' ? (t.paid_at || t.created_at) : t.created_at;
    const payDate = parseApiDate(payDateRaw);
    let expiresAt: Date | null = null;
    if (t.status === 'paid') {
      expiresAt = parseApiDate(t.expires_at) ?? (payDate ? addMonthsToDate(payDate, months) : null);
    }
    const normalizedStatus: 'paid' | 'pending' | 'failed' =
      t.status === 'paid' ? 'paid' : t.status === 'pending' ? 'pending' : 'failed';
    return {
      ...t,
      provider,
      months,
      payDate,
      expiresAt,
      normalizedStatus,
    };
  });

  const paidList = enrichedTxs.filter((t) => t.normalizedStatus === 'paid');
  const totalRevenue = paidList.reduce((sum, t) => sum + (Number(t.amount_toman) || 0), 0);
  const pendingOrFailedCount = enrichedTxs.length - paidList.length;

  const filtered = enrichedTxs.filter((t) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const hay = [
        t.kateb_users?.full_name,
        t.kateb_users?.phone,
        t.ref_id,
        t.authority,
        t.bazaar_purchase_id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (statusFilter !== 'all' && t.normalizedStatus !== statusFilter) return false;
    if (providerFilter !== 'all' && t.provider !== providerFilter) return false;
    if (planFilter !== 'all' && t.plan_id !== planFilter) return false;
    return true;
  });

  const handleCopyRef = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportExcel = () => {
    const headers = [
      'نام کاربر',
      'شماره موبایل',
      'طرح',
      'مدت (ماه)',
      'درگاه',
      'مبلغ (تومان)',
      'وضعیت',
      'کد پیگیری',
      'تاریخ پرداخت',
      'تاریخ انقضا',
    ];
    const rows = filtered.map((t) => {
      const plan = PLANS.find((p) => p.id === t.plan_id);
      return [
        t.kateb_users?.full_name || '—',
        t.kateb_users?.phone || '—',
        plan?.name ?? t.plan_id,
        t.months,
        t.provider === 'bazaar' ? 'کافه‌بازار' : 'زرین‌پال',
        t.amount_toman ?? 0,
        t.normalizedStatus === 'paid' ? 'موفق' : t.normalizedStatus === 'pending' ? 'در انتظار' : 'ناموفق',
        t.ref_id || t.bazaar_purchase_id || '—',
        t.payDate ? jalaliFormatter.format(t.payDate) : '—',
        t.expiresAt ? jalaliFormatter.format(t.expiresAt) : '—',
      ];
    });
    exportToExcel({ filename: 'kateb-transactions', name: 'تراکنش‌ها', headers, rows });
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="glass rounded-2xl p-4">
          <div className="flex items-center gap-1.5 mb-1">
            <Receipt className="h-4 w-4 text-emerald-500" />
            <span className="text-xs text-slate-500">درآمد ثبت‌شده</span>
          </div>
          <p className="text-lg font-bold text-slate-900">{formatToman(totalRevenue)} ت</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <div className="flex items-center gap-1.5 mb-1">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <span className="text-xs text-slate-500">پرداخت‌های موفق</span>
          </div>
          <p className="text-lg font-bold text-emerald-700">{paidList.length.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <div className="flex items-center gap-1.5 mb-1">
            <AlertCircle className="h-4 w-4 text-amber-500" />
            <span className="text-xs text-slate-500">ناموفق / در انتظار</span>
          </div>
          <p className="text-lg font-bold text-slate-900">{pendingOrFailedCount.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-4">
          <div className="flex items-center gap-1.5 mb-1">
            <CreditCard className="h-4 w-4 text-sky-500" />
            <span className="text-xs text-slate-500">کل تراکنش‌ها</span>
          </div>
          <p className="text-lg font-bold text-slate-900">{enrichedTxs.length.toLocaleString('fa-IR')}</p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی کاربر، موبایل یا کد پیگیری..."
            className="w-full rounded-xl border border-slate-200 bg-white/80 py-2.5 pr-10 pl-3 text-xs text-slate-800 placeholder:text-slate-400 focus-ring"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'paid' | 'pending' | 'failed')}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="all">همه وضعیت‌ها</option>
          <option value="paid">موفق</option>
          <option value="pending">در انتظار</option>
          <option value="failed">ناموفق</option>
        </select>
        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value as 'all' | 'zarinpal' | 'bazaar')}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="all">همه درگاه‌ها</option>
          <option value="zarinpal">زرین‌پال</option>
          <option value="bazaar">کافه‌بازار</option>
        </select>
        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value as 'all' | 'basic' | 'pro')}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="all">همه طرح‌ها</option>
          <option value="pro">حرفه‌ای</option>
          <option value="basic">پایه</option>
        </select>
        <button
          type="button"
          onClick={loadTxs}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          بروزرسانی
        </button>
        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={handleExportExcel}
          className="flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-3.5 py-2.5 text-xs font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          اکسل
        </button>
      </div>

      {/* Transactions Table */}
      <div className="glass rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200/60 text-slate-500 text-xs">
                <th className="text-right font-medium px-3.5 py-3">کاربر</th>
                <th className="text-right font-medium px-3.5 py-3">طرح و مدت</th>
                <th className="text-right font-medium px-3.5 py-3">درگاه</th>
                <th className="text-right font-medium px-3.5 py-3">مبلغ</th>
                <th className="text-right font-medium px-3.5 py-3">وضعیت</th>
                <th className="text-right font-medium px-3.5 py-3">کد پیگیری</th>
                <th className="text-right font-medium px-3.5 py-3">تاریخ پرداخت</th>
                <th className="text-right font-medium px-3.5 py-3">تاریخ انقضا</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => {
                const plan = PLANS.find((p) => p.id === t.plan_id);
                const isPaid = t.normalizedStatus === 'paid';
                const refText = t.ref_id || t.bazaar_purchase_id || '';
                const durationLabel = t.months === 12 ? '۱ ساله' : `${t.months.toLocaleString('fa-IR')} ماهه`;

                return (
                  <tr key={t.id} className="border-b border-slate-100/60 hover:bg-slate-50/50 transition-colors">
                    <td className="px-3.5 py-3">
                      <p className="text-slate-800 font-semibold text-xs">
                        {t.kateb_users?.full_name || 'بدون نام'}
                      </p>
                      <p className="text-[11px] text-slate-400" dir="ltr">
                        {t.kateb_users?.phone || '—'}
                      </p>
                    </td>
                    <td className="px-3.5 py-3">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-lg ${
                          t.plan_id === 'pro'
                            ? 'bg-indigo-50 text-indigo-700'
                            : t.plan_id === 'basic'
                              ? 'bg-cyan-50 text-cyan-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {t.plan_id === 'pro' ? <Crown className="h-3 w-3" /> : <Zap className="h-3 w-3" />}
                        {plan?.name ?? t.plan_id}
                      </span>
                      <span className="block text-[10px] text-slate-400 mt-0.5">{durationLabel}</span>
                    </td>
                    <td className="px-3.5 py-3">
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                          t.provider === 'bazaar'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {t.provider === 'bazaar' ? 'کافه‌بازار' : 'زرین‌پال'}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-xs font-semibold text-slate-700">
                      {t.provider === 'bazaar' && !(t.amount_toman > 0) ? (
                        <span className="text-[11px] font-medium text-emerald-600">پرداخت در بازار</span>
                      ) : (
                        `${formatToman(t.amount_toman ?? 0)} ت`
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      <span
                        className={`text-[11px] font-medium px-2 py-1 rounded-lg ${
                          isPaid
                            ? 'bg-emerald-50 text-emerald-700'
                            : t.normalizedStatus === 'pending'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-600'
                        }`}
                      >
                        {isPaid ? 'موفق' : t.normalizedStatus === 'pending' ? 'در انتظار' : 'ناموفق'}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-[11px] text-slate-500" dir="ltr">
                      {refText ? (
                        <button
                          type="button"
                          onClick={() => handleCopyRef(t.id, refText)}
                          title="کپی کد پیگیری"
                          className="inline-flex items-center gap-1 max-w-[120px] truncate hover:text-indigo-600 transition-colors"
                        >
                          {copiedId === t.id ? (
                            <Check className="h-3 w-3 text-emerald-600 shrink-0" />
                          ) : null}
                          <span className="truncate">{refText}</span>
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-xs text-slate-600">
                      {t.payDate ? jalaliFormatter.format(t.payDate) : '—'}
                    </td>
                    <td className="px-3.5 py-3 text-xs">
                      {t.expiresAt ? (
                        <span className="font-medium text-slate-700">
                          {jalaliFormatter.format(t.expiresAt)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center text-slate-400 py-8 text-sm">
                    تراکنشی با این فیلتر یافت نشد
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Payments Settings Tab ─────────────────────────────────────
function PaymentsTab({ settings, onSave }: { settings: AdminSettings; onSave: () => Promise<void> }) {
  const [merchantId, setMerchantId] = useState(settings.zarinpal_merchant_id ?? '');
  const [sandbox, setSandbox] = useState(settings.zarinpal_sandbox ?? true);
  const [bazaarClientId, setBazaarClientId] = useState(settings.bazaar_client_id ?? '');
  const [bazaarClientSecret, setBazaarClientSecret] = useState(settings.bazaar_client_secret ?? '');
  const [bazaarRefreshToken, setBazaarRefreshToken] = useState(settings.bazaar_refresh_token ?? '');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.adminSettingsUpdate({
        zarinpal_merchant_id: merchantId,
        zarinpal_sandbox: sandbox,
        bazaar_client_id: bazaarClientId,
        bazaar_client_secret: bazaarClientSecret,
        bazaar_refresh_token: bazaarRefreshToken,
      });
      await onSave();
      setToast('تنظیمات پرداخت ذخیره شد');
      setTimeout(() => setToast(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4 max-w-lg">
      <SettingsCard title="تنظیمات درگاه پرداخت زرین‌پال">
        <Field label="کد پذیرنده (Merchant ID)" icon={KeyRound}>
          <input type="text" value={merchantId} onChange={(e) => setMerchantId(e.target.value)} dir="ltr"
            placeholder="00000000-0000-0000-0000-000000000000"
            className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left font-mono" />
        </Field>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={sandbox} onChange={(e) => setSandbox(e.target.checked)}
            className="h-4 w-4 rounded text-amber-600 focus:ring-amber-500" />
          <span className="text-sm text-slate-700">حالت تست (Sandbox)</span>
        </label>
        {sandbox && (
          <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-100 px-4 py-3">
            <AlertCircle className="h-4 w-4 text-amber-500 shrink-0" />
            <p className="text-xs text-amber-600">
              در حالت تست، پرداخت‌ها واقعی نیستند. کد پذیرنده پیش‌فرض برای تست کافی است.
            </p>
          </div>
        )}
      </SettingsCard>

      <SettingsCard title="تنظیمات کافه‌بازار (پرداخت درون‌برنامه‌ای Android)">
        <Field label="Client ID" icon={KeyRound}>
          <input type="text" value={bazaarClientId} onChange={(e) => setBazaarClientId(e.target.value)} dir="ltr"
            placeholder="Bazaar Developer Client ID"
            className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left font-mono" />
        </Field>
        <Field label="Client Secret" icon={KeyRound}>
          <input type="password" value={bazaarClientSecret} onChange={(e) => setBazaarClientSecret(e.target.value)} dir="ltr"
            placeholder="Bazaar Developer Client Secret"
            className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left font-mono" />
        </Field>
        <Field label="Refresh Token" icon={KeyRound}>
          <input type="password" value={bazaarRefreshToken} onChange={(e) => setBazaarRefreshToken(e.target.value)} dir="ltr"
            placeholder="Bazaar OAuth Refresh Token"
            className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left font-mono" />
        </Field>
        <div className="flex items-center gap-2 rounded-xl bg-sky-50 border border-sky-100 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-sky-500 shrink-0" />
          <p className="text-xs text-sky-700">
            این اطلاعات از پنل توسعه‌دهندگان کافه‌بازار دریافت می‌شود و فقط در سرور ذخیره می‌شود.
          </p>
        </div>
      </SettingsCard>

      <button type="submit" disabled={saving}
        className="flex items-center gap-2 rounded-xl bg-sky-600 text-white px-6 py-3 text-sm font-semibold hover:bg-sky-700 transition-colors disabled:opacity-50">
        {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-4 w-4" />}
        ذخیره تنظیمات
      </button>
      {toast && <Toast text={toast} />}
    </form>
  );
}

// ─── SMS Settings & Bulk Pattern SMS Tab ───────────────────────
function SmsTab({
  settings,
  users,
  onSave,
}: {
  settings: AdminSettings;
  users: AdminUserRow[];
  onSave: () => Promise<void>;
}) {
  // Settings state
  const [apiKey, setApiKey] = useState(settings.sms_api_key);
  const [pattern, setPattern] = useState(settings.sms_pattern_code);
  const [line, setLine] = useState(settings.sms_line_number);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  // Bulk pattern SMS state
  const [customPattern, setCustomPattern] = useState('');
  const [customLine, setCustomLine] = useState('');
  const [attrs, setAttrs] = useState<{ id: string; key: string; value: string }[]>([
    { id: 'attr-1', key: 'name', value: '{name}' },
  ]);
  const [targetMode, setTargetMode] = useState<'all' | 'selected' | 'plan' | 'expired' | 'expiring_soon' | 'custom'>('selected');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'free' | 'basic' | 'pro'>('free');
  const [expiringDays, setExpiringDays] = useState<number>(3);
  const [customPhonesText, setCustomPhonesText] = useState('');
  const [confirmSend, setConfirmSend] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sendResult, setSendResult] = useState<api.AdminBulkSmsResult | null>(null);
  const [subRecords, setSubRecords] = useState<any[]>([]);
  const [paidOrders, setPaidOrders] = useState<any[]>([]);

  useEffect(() => {
    Promise.all([
      api.adminSubsListApi().catch(() => []),
      api.adminTransactionsListApi().catch(() => []),
    ]).then(([sData, tData]) => {
      setSubRecords(sData);
      setPaidOrders(tData.filter((t) => t.status === 'paid'));
    });
  }, []);

  const validUsers = users.filter((u) => /^09\d{9}$/.test((u.phone || '').replace(/\D/g, '')));
  const filteredUsers = validUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (u.full_name || '').toLowerCase().includes(q) || (u.phone || '').includes(q);
  });

  // Compute expired & expiring-soon recipients from subscriptions + paid orders
  const subsMap = new Map<string, any>(subRecords.map((s) => [s.id, s]));
  const paidByUid = new Map<string, any>();
  const paidByPhone = new Map<string, any>();
  for (const tx of paidOrders) {
    if (tx.user_id && !paidByUid.has(tx.user_id)) paidByUid.set(tx.user_id, tx);
    const ph = String(tx.kateb_users?.phone ?? '').trim();
    if (ph && !paidByPhone.has(ph)) paidByPhone.set(ph, tx);
  }

  const nowMs = Date.now();
  const windowEndMs = nowMs + expiringDays * 86400000;
  const expiredUsers: { id: string; fullName: string; phone: string; planId: string; expiresAt: Date }[] = [];
  const expiringSoonUsers: { id: string; fullName: string; phone: string; planId: string; expiresAt: Date; daysLeft: number }[] = [];

  for (const u of validUsers) {
    const sub = subsMap.get(u.id);
    const planId = String(sub?.plan_id || (u as any).plan_type || 'free');
    const paidTx = paidByUid.get(u.id) ?? paidByPhone.get((u.phone || '').trim());
    let expDate: Date | null = planId !== 'free' ? parseApiDate(sub?.expires_at ?? (u as any).plan_expires_at) : null;
    let effectivePlan = planId;

    if (!expDate && paidTx) {
      expDate = parseApiDate(paidTx.expires_at);
      if (!expDate) {
        const base = parseApiDate(paidTx.paid_at || paidTx.created_at);
        if (base) expDate = addMonthsToDate(base, inferDurationMonths(paidTx));
      }
      if (effectivePlan === 'free') effectivePlan = paidTx.plan_id || 'pro';
    } else if (planId !== 'free' && !expDate) {
      const cycle = parseApiDate(sub?.cycle_start || sub?.started_at);
      if (cycle) expDate = new Date(cycle.getTime() + 30 * 86400000);
    }

    if (!expDate) continue;
    const expMs = expDate.getTime();
    if (expMs < nowMs && (planId !== 'free' || Boolean(paidTx))) {
      expiredUsers.push({
        id: u.id,
        fullName: u.full_name || 'بدون نام',
        phone: u.phone,
        planId: effectivePlan,
        expiresAt: expDate,
      });
    } else if (planId !== 'free' && expMs >= nowMs && expMs <= windowEndMs) {
      const daysLeft = Math.max(1, Math.ceil((expMs - nowMs) / 86400000));
      expiringSoonUsers.push({
        id: u.id,
        fullName: u.full_name || 'بدون نام',
        phone: u.phone,
        planId,
        expiresAt: expDate,
        daysLeft,
      });
    }
  }

  const parsedCustomPhones = Array.from(
    new Set(
      customPhonesText
        .split(/[\n,،;\s]+/)
        .map((p) => p.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/\D/g, ''))
        .filter((p) => /^09\d{9}$/.test(p)),
    ),
  );

  const planUsersCount = validUsers.filter((u) => ((u as any).plan_type ?? 'free') === planFilter).length;

  const recipientCount =
    targetMode === 'all'
      ? validUsers.length
      : targetMode === 'selected'
        ? selectedUserIds.length
        : targetMode === 'plan'
          ? planUsersCount
          : targetMode === 'expired'
            ? expiredUsers.length
            : targetMode === 'expiring_soon'
              ? expiringSoonUsers.length
              : parsedCustomPhones.length;

  const toggleUser = (id: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectAllFiltered = () => {
    const ids = filteredUsers.map((u) => u.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedUserIds.includes(id));
    if (allSelected) {
      setSelectedUserIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedUserIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const addAttrRow = () => {
    setAttrs((prev) => [...prev, { id: `attr-${Date.now()}-${prev.length}`, key: '', value: '' }]);
  };

  const updateAttrRow = (id: string, field: 'key' | 'value', val: string) => {
    setAttrs((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: val } : row)));
  };

  const removeAttrRow = (id: string) => {
    setAttrs((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.adminSettingsUpdate({
        sms_api_key: apiKey, sms_pattern_code: pattern, sms_line_number: line,
      });
      await onSave();
      setToast('تنظیمات پیامک ذخیره شد');
      setTimeout(() => setToast(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const executeBulkSend = async () => {
    setConfirmSend(false);
    setSendError('');
    setSendResult(null);

    if (!customPattern.trim()) {
      setSendError('لطفاً کد پترن دلخواه را وارد کنید.');
      return;
    }
    if (recipientCount === 0 && targetMode !== 'plan' && targetMode !== 'expired' && targetMode !== 'expiring_soon') {
      setSendError('حداقل یک گیرنده معتبر انتخاب کنید.');
      return;
    }

    const attributes: Record<string, string> = {};
    for (const row of attrs) {
      if (row.key.trim()) {
        attributes[row.key.trim()] = row.value;
      }
    }

    setSending(true);
    try {
      const result = await api.adminSendPatternSms({
        pattern_code: customPattern.trim(),
        attributes,
        line_number: customLine.trim() || undefined,
        target_mode: targetMode,
        user_ids: targetMode === 'selected' ? selectedUserIds : undefined,
        plan_type: targetMode === 'plan' ? planFilter : undefined,
        expiring_days: targetMode === 'expiring_soon' ? expiringDays : undefined,
        phones: targetMode === 'custom' ? parsedCustomPhones : undefined,
      });
      setSendResult(result);
      setToast(`ارسال گروهی انجام شد (${result.sent.toLocaleString('fa-IR')} موفق)`);
      setTimeout(() => setToast(''), 4000);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'خطا در ارسال گروهی پیامک');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Bulk Pattern SMS Sender */}
      <div className="glass rounded-2xl p-5 shadow-glass space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Send className="h-4 w-4 text-sky-600 -scale-x-100" />
              ارسال گروهی پیامک با پترن دلخواه
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              کد پترن تأییدشده در ایران‌پیامک/فراز و متغیرهای آن را وارد کرده و به کاربران انتخاب‌شده یا همه کاربران ارسال کنید.
            </p>
          </div>
          <span className="rounded-xl bg-sky-50 border border-sky-100 px-3 py-1.5 text-xs font-bold text-sky-700">
            گیرندگان: {recipientCount.toLocaleString('fa-IR')} نفر
          </span>
        </div>

        {/* Pattern Code & Optional Line */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="کد پترن دلخواه (Pattern Code)" icon={BarChart3}>
            <input
              type="text"
              value={customPattern}
              onChange={(e) => setCustomPattern(e.target.value)}
              placeholder="مثلاً: x9k2p4m1q8"
              dir="ltr"
              className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 focus:outline-none text-left font-mono"
            />
          </Field>
          <Field label="شماره خط فرستنده (اختیاری — پیش‌فرض تنظیمات)" icon={Phone}>
            <input
              type="text"
              value={customLine}
              onChange={(e) => setCustomLine(e.target.value)}
              placeholder={line || 'خط پیش‌فرض تنظیمات'}
              dir="ltr"
              className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 focus:outline-none text-left font-mono"
            />
          </Field>
        </div>

        {/* Dynamic Pattern Variables */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700">متغیرهای پترن (Attributes)</label>
            <button
              type="button"
              onClick={addAttrRow}
              className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              افزودن متغیر
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            می‌توانید در مقدار هر متغیر از{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-sky-700 font-mono">{'{name}'}</code> (نام)،{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-sky-700 font-mono">{'{phone}'}</code> (موبایل)،{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-amber-700 font-mono">{'{days}'}</code> (روز مانده اشتراک) و{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-indigo-700 font-mono">{'{plan}'}</code> (نام طرح) استفاده کنید.
          </p>
          {attrs.length > 0 && (
            <div className="space-y-2">
              {attrs.map((row) => (
                <div key={row.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={row.key}
                    onChange={(e) => updateAttrRow(row.id, 'key', e.target.value)}
                    placeholder="نام متغیر (مثلاً name)"
                    dir="ltr"
                    className="w-1/3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-mono text-slate-800 text-left focus:outline-none focus:border-sky-400"
                  />
                  <input
                    type="text"
                    value={row.value}
                    onChange={(e) => updateAttrRow(row.id, 'value', e.target.value)}
                    placeholder="مقدار (مثلاً {name} یا ۳۰ درصد)"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => removeAttrRow(row.id)}
                    aria-label="حذف متغیر"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recipient Mode Selector */}
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-700">انتخاب گیرندگان</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[
              { id: 'selected' as const, label: `کاربران منتخب (${selectedUserIds.length.toLocaleString('fa-IR')})` },
              { id: 'all' as const, label: `همه کاربران (${validUsers.length.toLocaleString('fa-IR')})` },
              { id: 'plan' as const, label: 'بر اساس اشتراک' },
              { id: 'expired' as const, label: `اشتراک منقضی‌شده (${expiredUsers.length.toLocaleString('fa-IR')})` },
              { id: 'expiring_soon' as const, label: `در حال انقضا (${expiringSoonUsers.length.toLocaleString('fa-IR')})` },
              { id: 'custom' as const, label: `شماره‌های دلخواه (${parsedCustomPhones.length.toLocaleString('fa-IR')})` },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTargetMode(opt.id);
                  setConfirmSend(false);
                }}
                className={`rounded-xl px-3 py-2.5 text-xs font-semibold transition-all border ${
                  targetMode === opt.id
                    ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Mode: Selected Users */}
          {targetMode === 'selected' && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="جستجوی نام یا شماره موبایل..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-xs text-slate-800 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="shrink-0 rounded-lg bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 transition-colors"
                >
                  {filteredUsers.length > 0 && filteredUsers.every((u) => selectedUserIds.includes(u.id))
                    ? 'لغو همه'
                    : 'انتخاب همه'}
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                {filteredUsers.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">کاربری یافت نشد.</p>
                ) : (
                  filteredUsers.map((u) => {
                    const checked = selectedUserIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleUser(u.id)}
                        className={`flex w-full items-center justify-between gap-3 px-2.5 py-2 text-right transition-colors ${
                          checked ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                              checked
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="h-3.5 w-3.5" />}
                          </span>
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {u.full_name || 'بدون نام'}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-slate-500 shrink-0" dir="ltr">
                          {u.phone}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Mode: By Plan */}
          {targetMode === 'plan' && (
            <div className="flex items-center gap-2 flex-wrap">
              {[
                { id: 'free' as const, label: 'طرح رایگان / آزمایشی' },
                { id: 'basic' as const, label: 'طرح پایه' },
                { id: 'pro' as const, label: 'طرح حرفه‌ای' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlanFilter(p.id)}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold border transition-colors ${
                    planFilter === p.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {/* Mode: Expired Subscriptions */}
          {targetMode === 'expired' && (
            <div className="rounded-xl border border-red-200/80 bg-red-50/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-red-700">
                  کاربرانی که اشتراک پولی داشته‌اند و منقضی شده ({expiredUsers.length.toLocaleString('fa-IR')} نفر)
                </p>
              </div>
              {expiredUsers.length === 0 ? (
                <p className="text-xs text-slate-500">در حال حاضر کاربر با اشتراک منقضی‌شده یافت نشد.</p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-red-100 rounded-lg bg-white border border-red-100">
                  {expiredUsers.map((u) => {
                    const pName = PLANS.find((p) => p.id === u.planId)?.name ?? u.planId;
                    return (
                      <div key={u.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">{u.fullName}</span>
                          <span className="text-[10px] text-red-600 mr-2">
                            ({pName} · انقضا: {jalaliFormatter.format(u.expiresAt)})
                          </span>
                        </div>
                        <span className="font-mono text-slate-500 shrink-0" dir="ltr">{u.phone}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Mode: Expiring Soon Subscriptions */}
          {targetMode === 'expiring_soon' && (
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-semibold text-amber-800">
                  اشتراک‌هایی که تا {expiringDays.toLocaleString('fa-IR')} روز آینده منقضی می‌شوند ({expiringSoonUsers.length.toLocaleString('fa-IR')} نفر)
                </p>
                <div className="flex items-center gap-1.5">
                  {[1, 3, 5, 7].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setExpiringDays(d)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        expiringDays === d
                          ? 'bg-amber-600 text-white'
                          : 'bg-white border border-amber-200 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      {d.toLocaleString('fa-IR')} روز
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={expiringDays}
                    onChange={(e) => setExpiringDays(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                    className="w-14 rounded-lg border border-amber-200 bg-white px-2 py-1 text-[11px] font-semibold text-center text-slate-800"
                    dir="ltr"
                  />
                </div>
              </div>
              {expiringSoonUsers.length === 0 ? (
                <p className="text-xs text-slate-500">
                  کاربری که اشتراکش در {expiringDays.toLocaleString('fa-IR')} روز آینده منقضی شود یافت نشد.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-amber-100 rounded-lg bg-white border border-amber-100">
                  {expiringSoonUsers.map((u) => {
                    const pName = PLANS.find((p) => p.id === u.planId)?.name ?? u.planId;
                    return (
                      <div key={u.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">{u.fullName}</span>
                          <span className="text-[10px] text-amber-700 mr-2">
                            ({pName} · {u.daysLeft.toLocaleString('fa-IR')} روز مانده · {jalaliFormatter.format(u.expiresAt)})
                          </span>
                        </div>
                        <span className="font-mono text-slate-500 shrink-0" dir="ltr">{u.phone}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Mode: Custom Phones */}
          {targetMode === 'custom' && (
            <div>
              <textarea
                value={customPhonesText}
                onChange={(e) => setCustomPhonesText(e.target.value)}
                rows={3}
                dir="ltr"
                placeholder={'09121234567\n09351234567'}
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-mono text-slate-800 text-left focus:outline-none focus:border-sky-400"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                شماره‌های موبایل (09xxxxxxxxx) را با خط جدید یا ویرگول جدا کنید. شماره‌های معتبر شناسایی‌شده: {parsedCustomPhones.length.toLocaleString('fa-IR')}
              </p>
            </div>
          )}
        </div>

        {/* Error */}
        {sendError && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-xs text-red-600">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{sendError}</span>
          </div>
        )}

        {/* Result report */}
        {sendResult && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              گزارش ارسال پیامک گروهی
            </div>
            <div className="flex items-center gap-4 text-xs flex-wrap">
              <span className="text-slate-700">کل: <strong>{sendResult.total.toLocaleString('fa-IR')}</strong></span>
              <span className="text-emerald-700">موفق: <strong>{sendResult.sent.toLocaleString('fa-IR')}</strong></span>
              <span className="text-red-600">ناموفق: <strong>{sendResult.failed.toLocaleString('fa-IR')}</strong></span>
            </div>
            {sendResult.errors.length > 0 && (
              <div className="mt-2 max-h-28 overflow-y-auto rounded-lg bg-white/80 p-2 text-[11px] text-red-600 space-y-1">
                {sendResult.errors.map((er, idx) => (
                  <p key={idx} dir="ltr" className="text-left font-mono">
                    {er.phone}: {er.error}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Send / Confirm button */}
        {confirmSend ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex-wrap">
            <p className="text-xs font-semibold text-amber-800">
              آیا از ارسال پیامک با پترن <code className="font-mono">{customPattern}</code> به {recipientCount.toLocaleString('fa-IR')} نفر مطمئن هستید؟
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmSend(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={executeBulkSend}
                disabled={sending}
                className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5 -scale-x-100" />}
                بله، ارسال کن
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={sending || !customPattern.trim() || (recipientCount === 0 && targetMode !== 'plan')}
            onClick={() => {
              if (recipientCount > 1 || targetMode === 'all' || targetMode === 'plan' || targetMode === 'expired' || targetMode === 'expiring_soon') {
                setConfirmSend(true);
              } else {
                void executeBulkSend();
              }
            }}
            className="flex items-center justify-center gap-2 rounded-xl bg-sky-600 text-white px-6 py-3 text-sm font-semibold hover:bg-sky-700 transition-colors shadow-lg shadow-sky-500/20 disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 -scale-x-100" />}
            {sending ? 'در حال ارسال گروهی...' : `ارسال پیامک گروهی (${recipientCount.toLocaleString('fa-IR')} نفر)`}
          </button>
        )}
      </div>

      {/* SMS Panel Settings */}
      <form onSubmit={handleSave} className="space-y-4 max-w-lg">
        <SettingsCard title="تنظیمات پنل پیامک (ایران‌پیامک / فراز)">
          <Field label="API Key" icon={KeyRound}>
            <input type="text" value={apiKey} onChange={(e) => setApiKey(e.target.value)} dir="ltr"
              className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 focus:outline-none text-left font-mono" />
          </Field>
          <Field label="کد الگوی ورود (OTP Pattern Code)" icon={BarChart3}>
            <input type="text" value={pattern} onChange={(e) => setPattern(e.target.value)} dir="ltr"
              className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 focus:outline-none text-left font-mono" />
          </Field>
          <Field label="شماره خط فرستنده" icon={Phone}>
            <input type="text" value={line} onChange={(e) => setLine(e.target.value)} dir="ltr"
              className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 focus:outline-none text-left font-mono" />
          </Field>
        </SettingsCard>
        <button type="submit" disabled={saving}
          className="flex items-center gap-2 rounded-xl bg-slate-900 text-white px-6 py-3 text-sm font-semibold hover:bg-slate-800 transition-colors disabled:opacity-50">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-4 w-4" />}
          ذخیره تنظیمات
        </button>
      </form>

      {toast && <Toast text={toast} />}
    </div>
  );
}

// ─── AI Settings Tab ───────────────────────────────────────────
function AiTab({ settings, onSave }: { settings: AdminSettings; onSave: () => Promise<void> }) {
  const initialProviders = (): AiProviderConfig[] => {
    if (Array.isArray(settings.ai_providers) && settings.ai_providers.length > 0) {
      return settings.ai_providers.map((p, idx) => ({
        id: p.id || `provider-${idx + 1}`,
        name: p.name || (idx === 0 ? 'سرویس اصلی' : `سرویس پشتیبان ${idx}`),
        api_url: p.api_url ?? '',
        api_key: p.api_key ?? '',
        models: p.models ?? '',
        enabled: p.enabled !== false,
      }));
    }
    return [
      {
        id: 'provider-1',
        name: 'سرویس اصلی',
        api_url: settings.ai_api_url || 'https://ai.parspack.com/v1',
        api_key: settings.ai_api_key || '',
        models: settings.ai_models || 'qwen/qwen3-32b',
        enabled: true,
      },
    ];
  };

  const [providers, setProviders] = useState<AiProviderConfig[]>(initialProviders);
  const [saving, setSaving] = useState(false);
  const [testingChain, setTestingChain] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [chainResult, setChainResult] = useState<AiTestResult | null>(null);
  const [providerResults, setProviderResults] = useState<Record<string, AiTestResult>>({});
  const [toast, setToast] = useState('');

  const buildSettingsPayload = (list: AiProviderConfig[]) => {
    const primary = list.find((p) => p.enabled && p.api_url.trim()) ?? list[0];
    return {
      ai_providers: list,
      ai_api_url: primary?.api_url.trim() ?? '',
      ai_api_key: primary?.api_key.trim() ?? '',
      ai_models: primary?.models.trim() ?? '',
    };
  };

  const updateProvider = (id: string, patch: Partial<AiProviderConfig>) => {
    setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const addProvider = () => {
    const nextIdx = providers.length + 1;
    setProviders((prev) => [
      ...prev,
      {
        id: `provider-${Date.now()}`,
        name: `سرویس پشتیبان ${(nextIdx - 1).toLocaleString('fa-IR')}`,
        api_url: '',
        api_key: '',
        models: '',
        enabled: true,
      },
    ]);
  };

  const removeProvider = (id: string) => {
    if (providers.length <= 1) return;
    setProviders((prev) => prev.filter((p) => p.id !== id));
  };

  const moveProvider = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= providers.length) return;
    setProviders((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.adminSettingsUpdate(buildSettingsPayload(providers));
      await onSave();
      setToast('تنظیمات سرویس‌های هوش مصنوعی ذخیره شد');
      setTimeout(() => setToast(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleTestChain = async () => {
    setTestingChain(true);
    setChainResult(null);
    try {
      await api.adminSettingsUpdate(buildSettingsPayload(providers));
      await onSave();
      const result = await api.aiTestApi();
      setChainResult(result);
    } catch (err) {
      setChainResult({ success: false, message: err instanceof Error ? err.message : 'خطا در اتصال' });
    } finally {
      setTestingChain(false);
    }
  };

  const handleTestSingle = async (provider: AiProviderConfig) => {
    setTestingId(provider.id);
    try {
      const result = await api.aiTestApi(provider);
      setProviderResults((prev) => ({ ...prev, [provider.id]: result }));
    } catch (err) {
      setProviderResults((prev) => ({
        ...prev,
        [provider.id]: { success: false, message: err instanceof Error ? err.message : 'خطا در اتصال' },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const enabledCount = providers.filter((p) => p.enabled && p.api_url.trim()).length;

  return (
    <form onSubmit={handleSave} className="space-y-4 max-w-2xl">
      {/* Info banner */}
      <div className="flex items-start gap-2.5 rounded-2xl bg-sky-50/80 border border-sky-200/70 px-4 py-3">
        <Sparkles className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
        <div className="text-xs text-sky-900 leading-relaxed">
          <p className="font-semibold mb-0.5">پشتیبانی از چند API و Failover خودکار</p>
          <p className="text-sky-700">
            درخواست‌ها به ترتیب اولویت (از بالا به پایین) ارسال می‌شوند. اگر مدل یا سرویس اول پاسخ ندهد یا خطا بدهد، سیستم به‌صورت خودکار سراغ مدل بعدی و سپس سرویس پشتیبان بعدی می‌رود. ({enabledCount.toLocaleString('fa-IR')} سرویس فعال)
          </p>
        </div>
      </div>

      {/* Providers list */}
      <div className="space-y-4">
        {providers.map((p, idx) => {
          const singleRes = providerResults[p.id];
          const isTestingThis = testingId === p.id;
          return (
            <div
              key={p.id}
              className={`glass rounded-2xl p-4 sm:p-5 space-y-3.5 border transition-all ${
                p.enabled
                  ? idx === 0
                    ? 'border-indigo-200/80 ring-1 ring-indigo-100'
                    : 'border-slate-200/80'
                  : 'border-slate-200/50 opacity-65'
              }`}
            >
              {/* Card Header */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                      idx === 0
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {idx === 0 ? 'اولویت ۱ (اصلی)' : `پشتیبان ${idx.toLocaleString('fa-IR')}`}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) => updateProvider(p.id, { enabled: e.target.checked })}
                      className="h-4 w-4 accent-indigo-600 rounded"
                    />
                    {p.enabled ? 'فعال' : 'غیرفعال'}
                  </label>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveProvider(idx, -1)}
                    title="افزایش اولویت"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 hover:border-indigo-200 disabled:opacity-35"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === providers.length - 1}
                    onClick={() => moveProvider(idx, 1)}
                    title="کاهش اولویت"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 hover:border-indigo-200 disabled:opacity-35"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isTestingThis || !p.api_url.trim()}
                    onClick={() => handleTestSingle(p)}
                    className="flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40"
                  >
                    {isTestingThis ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                    تست این سرویس
                  </button>
                  {providers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeProvider(p.id)}
                      title="حذف سرویس"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">نام سرویس</label>
                  <input
                    type="text"
                    value={p.name}
                    onChange={(e) => updateProvider(p.id, { name: e.target.value })}
                    placeholder="مثلاً: پارس‌پک، OpenRouter، AvalAI"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">آدرس API (Base URL)</label>
                  <input
                    type="text"
                    value={p.api_url}
                    onChange={(e) => updateProvider(p.id, { api_url: e.target.value })}
                    placeholder="https://api.example.com/v1"
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-mono text-left text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">API Key</label>
                  <input
                    type="text"
                    value={p.api_key}
                    onChange={(e) => updateProvider(p.id, { api_key: e.target.value })}
                    placeholder="sk-..."
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-mono text-left text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">مدل‌ها (با کاما جدا کنید — به ترتیب اولویت)</label>
                  <input
                    type="text"
                    value={p.models}
                    onChange={(e) => updateProvider(p.id, { models: e.target.value })}
                    placeholder="qwen/qwen3-32b, deepseek-chat"
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-mono text-left text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              {/* Single provider test result */}
              {singleRes && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    singleRes.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {singleRes.success ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />
                    )}
                    <span>{singleRes.message}</span>
                  </div>
                  {singleRes.response && (
                    <p className="mt-1.5 text-slate-700 bg-white/70 rounded-lg px-2.5 py-1.5 border border-slate-200/70">
                      {singleRes.response}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add new provider button */}
      <button
        type="button"
        onClick={addProvider}
        className="w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-600 hover:text-indigo-700 py-3 text-xs font-semibold transition-all"
      >
        <Plus className="h-4 w-4" />
        افزودن API / سرویس پشتیبان جدید
      </button>

      {/* Actions */}
      <div className="flex items-center gap-3 flex-wrap pt-1">
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 rounded-xl bg-sky-600 text-white px-6 py-3 text-sm font-semibold hover:bg-sky-700 transition-colors disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-4 w-4" />}
          ذخیره تنظیمات
        </button>
        <button
          type="button"
          onClick={handleTestChain}
          disabled={testingChain}
          className="flex items-center gap-2 rounded-xl bg-emerald-600 text-white px-6 py-3 text-sm font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-50"
        >
          {testingChain ? <Loader2 className="h-5 w-5 animate-spin" /> : <Zap className="h-4 w-4" />}
          تست زنجیره Failover
        </button>
      </div>

      {/* Full chain test result */}
      {chainResult && (
        <div
          className={`rounded-2xl border px-4 py-3.5 space-y-2 ${
            chainResult.success ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {chainResult.success ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
            )}
            <p className={`text-sm font-semibold ${chainResult.success ? 'text-emerald-800' : 'text-red-700'}`}>
              {chainResult.message}
            </p>
          </div>
          {chainResult.response && (
            <div className="rounded-xl bg-white/80 p-3 border border-slate-200">
              <p className="text-[11px] text-slate-500 mb-1">پاسخ هوش مصنوعی:</p>
              <p className="text-sm text-slate-800 leading-relaxed">{chainResult.response}</p>
            </div>
          )}
          {chainResult.attempts && chainResult.attempts.length > 1 && (
            <div className="space-y-1 pt-1 border-t border-slate-200/70">
              <p className="text-[11px] font-semibold text-slate-600">گزارش تلاش‌های Failover:</p>
              {chainResult.attempts.map((a, i) => (
                <p key={i} className={`text-[11px] ${a.ok ? 'text-emerald-700 font-semibold' : 'text-red-600'}`}>
                  {(i + 1).toLocaleString('fa-IR')}. {a.provider} ({a.model}): {a.ok ? 'موفق' : a.error}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {toast && <Toast text={toast} />}
    </form>
  );
}

// ─── Templates Management Tab ──────────────────────────────────
function isTemplateApproved(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  if (typeof val === 'string') return val === '1' || val.toLowerCase() === 'true';
  return false;
}

function getTemplateCategory(t: AdminTemplateRow): string {
  const lt = t.letter_type as { category?: string } | undefined;
  return lt?.category || 'other';
}

function getTemplateFields(t: AdminTemplateRow): { id?: string; label?: string; required?: boolean }[] {
  const lt = t.letter_type as { fields?: { id?: string; label?: string; required?: boolean }[] } | undefined;
  return Array.isArray(lt?.fields) ? lt.fields : [];
}

function TemplatesTab() {
  const [templates, setTemplates] = useState<AdminTemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'most_used' | 'highest_rated'>('newest');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [preview, setPreview] = useState<AdminTemplateRow | null>(null);
  const [editing, setEditing] = useState<AdminTemplateRow | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('other');
  const [editApproved, setEditApproved] = useState(true);
  const [editSample, setEditSample] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.adminTemplatesListApi();
      setTemplates(data);
    } catch {
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleApprove = async (id: string) => {
    setBusyId(id);
    try {
      await api.adminTemplateApproveApi(id);
      setTemplates((prev) => prev.map((t) => (t.id === id ? { ...t, is_approved: true } : t)));
      if (preview?.id === id) setPreview((p) => (p ? { ...p, is_approved: true } : null));
      showToast(true, 'قالب تأیید و منتشر شد');
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'خطا در تأیید قالب');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleApproval = async (t: AdminTemplateRow) => {
    const currentlyApproved = isTemplateApproved(t.is_approved);
    if (!currentlyApproved) {
      await handleApprove(t.id);
      return;
    }
    setBusyId(t.id);
    try {
      await api.adminTemplateUpdateApi(t.id, { is_approved: false });
      setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, is_approved: false } : x)));
      if (preview?.id === t.id) setPreview((p) => (p ? { ...p, is_approved: false } : null));
      showToast(true, 'قالب به حالت در انتظار تأیید منتقل شد');
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'تغییر وضعیت قالب ناموفق بود');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await api.adminTemplateRejectApi(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setConfirmDeleteId(null);
      if (preview?.id === id) setPreview(null);
      showToast(true, 'قالب با موفقیت حذف شد');
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'خطا در حذف قالب');
    } finally {
      setBusyId(null);
    }
  };

  const toggleSelectOne = (id: string) => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const deletedCount = await api.adminTemplatesBulkDeleteApi(selectedIds);
      const removed = new Set(selectedIds);
      setTemplates((prev) => prev.filter((t) => !removed.has(t.id)));
      if (preview && removed.has(preview.id)) setPreview(null);
      setSelectedIds([]);
      setConfirmBulkDelete(false);
      showToast(true, `${deletedCount.toLocaleString('fa-IR')} قالب با موفقیت حذف شد`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'حذف دسته‌جمعی ناموفق بود');
    } finally {
      setBulkDeleting(false);
    }
  };

  const openEditModal = (t: AdminTemplateRow) => {
    setEditing(t);
    setEditTitle(t.title ?? '');
    setEditCategory(getTemplateCategory(t));
    setEditApproved(isTemplateApproved(t.is_approved));
    setEditSample(t.sample_content ?? '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editTitle.trim()) return;
    setSavingEdit(true);
    try {
      await api.adminTemplateUpdateApi(editing.id, {
        title: editTitle.trim(),
        category: editCategory,
        is_approved: editApproved,
        sample_content: editSample,
      });
      await load();
      setEditing(null);
      showToast(true, 'تغییرات قالب ذخیره شد');
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'ذخیره تغییرات انجام نشد');
    } finally {
      setSavingEdit(false);
    }
  };

  const normalized = templates.map((t) => ({
    ...t,
    approvedBool: isTemplateApproved(t.is_approved),
    categoryKey: getTemplateCategory(t),
    usageNum: Number(t.usage_count ?? 0) || 0,
    ratingNum: Number(t.rating ?? 0) || 0,
    ratingCountNum: Number(t.rating_count ?? 0) || 0,
  }));

  const pendingCount = normalized.filter((t) => !t.approvedBool).length;
  const approvedCount = normalized.filter((t) => t.approvedBool).length;
  const totalUsage = normalized.reduce((sum, t) => sum + t.usageNum, 0);

  const filtered = normalized
    .filter((t) => {
      if (statusFilter === 'pending' && t.approvedBool) return false;
      if (statusFilter === 'approved' && !t.approvedBool) return false;
      if (categoryFilter !== 'all' && t.categoryKey !== categoryFilter) return false;
      const q = search.trim().toLowerCase();
      if (q) {
        const catLabel = (categoryLabels as Record<string, string>)[t.categoryKey] ?? '';
        const hay = `${t.title ?? ''} ${catLabel} ${t.creator_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Keep pending items prioritized when viewing 'all' sorted by newest
      if (sortBy === 'most_used') {
        if (b.usageNum !== a.usageNum) return b.usageNum - a.usageNum;
      } else if (sortBy === 'highest_rated') {
        if (b.ratingNum !== a.ratingNum) return b.ratingNum - a.ratingNum;
      }
      const da = parseApiDate(a.created_at)?.getTime() ?? 0;
      const db = parseApiDate(b.created_at)?.getTime() ?? 0;
      return db - da;
    });

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-sky-500" /></div>;
  }

  return (
    <div className="space-y-4">
      {/* Feedback banner */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold border ${
              toast.ok
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {toast.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="glass rounded-2xl p-3.5">
          <p className="text-xs text-slate-500 font-medium mb-1">کل قالب‌ها</p>
          <p className="text-xl font-bold text-slate-900">{normalized.length.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-3.5">
          <p className="text-xs text-amber-600 font-semibold mb-1">در انتظار تأیید</p>
          <p className="text-xl font-bold text-amber-700">{pendingCount.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-3.5">
          <p className="text-xs text-emerald-600 font-semibold mb-1">تأییدشده (منتشر)</p>
          <p className="text-xl font-bold text-emerald-700">{approvedCount.toLocaleString('fa-IR')}</p>
        </div>
        <div className="glass rounded-2xl p-3.5">
          <p className="text-xs text-indigo-600 font-semibold mb-1">مجموع استفاده‌ها</p>
          <p className="text-xl font-bold text-slate-900">{totalUsage.toLocaleString('fa-IR')}</p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی عنوان یا دسته‌بندی قالب..."
            className="w-full rounded-xl border border-slate-200 bg-white/80 py-2.5 pr-10 pl-3 text-xs text-slate-800 placeholder:text-slate-400 focus-ring"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'pending' | 'approved')}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="all">همه وضعیت‌ها</option>
          <option value="pending">در انتظار تأیید ({pendingCount.toLocaleString('fa-IR')})</option>
          <option value="approved">تأییدشده ({approvedCount.toLocaleString('fa-IR')})</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="all">همه دسته‌بندی‌ها</option>
          {Object.entries(categoryLabels).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'most_used' | 'highest_rated')}
          className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-700 focus-ring"
        >
          <option value="newest">جدیدترین</option>
          <option value="most_used">پراستفاده‌ترین</option>
          <option value="highest_rated">بیشترین امتیاز</option>
        </select>
        <button
          type="button"
          onClick={load}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          بروزرسانی
        </button>
      </div>

      {/* Bulk selection bar */}
      {filtered.length > 0 && (
        <div className="flex items-center justify-between gap-3 flex-wrap rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filtered.length > 0 && filtered.every((t) => selectedIds.includes(t.id))}
              onChange={() => {
                setConfirmBulkDelete(false);
                const allSel = filtered.every((t) => selectedIds.includes(t.id));
                if (allSel) {
                  const fSet = new Set(filtered.map((t) => t.id));
                  setSelectedIds((prev) => prev.filter((id) => !fSet.has(id)));
                } else {
                  setSelectedIds(Array.from(new Set([...selectedIds, ...filtered.map((t) => t.id)])));
                }
              }}
              className="h-4 w-4 accent-indigo-600 rounded"
            />
            <span>
              انتخاب همه ({filtered.length.toLocaleString('fa-IR')} قالب)
            </span>
          </label>

          {selectedIds.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                {selectedIds.length.toLocaleString('fa-IR')} قالب انتخاب شده
              </span>
              {!confirmBulkDelete ? (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(true)}
                    className="flex items-center gap-1 rounded-lg bg-red-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-red-700 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    حذف دسته‌جمعی
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="rounded-lg border border-slate-200 bg-white text-slate-600 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    لغو انتخاب
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-1.5">
                  <span className="text-xs font-semibold text-red-700">
                    حذف {selectedIds.length.toLocaleString('fa-IR')} قالب؟
                  </span>
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={handleBulkDelete}
                    className="flex items-center gap-1 rounded-lg bg-red-600 text-white px-3 py-1 text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                  >
                    {bulkDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    بله، حذف شوند
                  </button>
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() => setConfirmBulkDelete(false)}
                    className="rounded-lg bg-white border border-slate-200 text-slate-600 px-2.5 py-1 text-xs font-medium"
                  >
                    انصراف
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Templates List */}
      {filtered.length === 0 ? (
        <div className="glass rounded-2xl p-10 text-center">
          <FileText className="h-10 w-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600">قالبی با این فیلتر یافت نشد</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((t) => {
            const catLabel = (categoryLabels as Record<string, string>)[t.categoryKey] ?? 'عمومی';
            const fieldsCount = getTemplateFields(t).length;
            const dateStr = formatJalaliDate(t.created_at) ?? '—';
            const isBusy = busyId === t.id;
            const isSelected = selectedIds.includes(t.id);

            return (
              <div
                key={t.id}
                className={`glass rounded-2xl p-4 border transition-all ${
                  isSelected
                    ? 'border-indigo-300 bg-indigo-50/30 ring-1 ring-indigo-200'
                    : !t.approvedBool
                      ? 'border-amber-200/80 bg-amber-50/20'
                      : 'border-transparent'
                }`}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectOne(t.id)}
                      aria-label={`انتخاب ${t.title}`}
                      className="mt-2.5 h-4 w-4 shrink-0 accent-indigo-600 rounded cursor-pointer"
                    />
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        t.approvedBool
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-amber-100 text-amber-600'
                      }`}
                    >
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 truncate">{t.title}</p>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            t.approvedBool
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {t.approvedBool ? 'تأییدشده' : 'در انتظار تأیید'}
                        </span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                          {catLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap mt-1.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {t.ratingNum.toFixed(1)} ({t.ratingCountNum.toLocaleString('fa-IR')})
                        </span>
                        <span>{t.usageNum.toLocaleString('fa-IR')} استفاده</span>
                        <span>{fieldsCount.toLocaleString('fa-IR')} فیلد</span>
                        <span>تاریخ: {dateStr}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreview(t)}
                      title="پیش‌نمایش"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-sky-600 hover:border-sky-200 transition-colors"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(t)}
                      title="ویرایش قالب"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 hover:border-indigo-200 transition-colors"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleApproval(t)}
                      className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        t.approvedBool
                          ? 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {t.approvedBool ? 'لغو انتشار' : 'تأیید'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(confirmDeleteId === t.id ? null : t.id)}
                      title="حذف قالب"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Inline Delete Confirmation */}
                <AnimatePresence>
                  {confirmDeleteId === t.id && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden mt-3"
                    >
                      <div className="rounded-xl bg-red-50 border border-red-200 p-3 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-red-700">
                          این قالب برای همیشه حذف شود؟
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(t.id)}
                            className="flex items-center gap-1 rounded-lg bg-red-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                          >
                            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                            بله، حذف شود
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg bg-white border border-slate-200 text-slate-600 px-3 py-1.5 text-xs font-medium"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      <AnimatePresence>
        {preview && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
            onClick={() => setPreview(null)}
          >
            <div
              className="bg-white rounded-3xl p-6 shadow-2xl max-w-xl w-full max-h-[85vh] overflow-y-auto space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{preview.title}</h3>
                  <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {(categoryLabels as Record<string, string>)[getTemplateCategory(preview)] ?? 'عمومی'}
                    </span>
                    <span>{(Number(preview.usage_count ?? 0) || 0).toLocaleString('fa-IR')} استفاده</span>
                    <span className="inline-flex items-center gap-0.5 text-amber-600">
                      <Star className="h-3 w-3 fill-amber-400" />
                      {(Number(preview.rating) || 0).toFixed(1)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {getTemplateFields(preview).length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1.5">فیلدهای درخواستی از کاربر:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {getTemplateFields(preview).map((f, idx) => (
                      <span
                        key={f.id ?? idx}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100"
                      >
                        {f.label || f.id}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="paper rounded-2xl border border-slate-200/80 p-4 sm:p-5 overflow-x-auto">
                <div
                  className="kateb-letter-body text-xs sm:text-sm text-slate-800 leading-loose font-sans"
                  dir="rtl"
                  dangerouslySetInnerHTML={{
                    __html: renderTemplatePreviewHtml(preview.sample_content || ''),
                  }}
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                {!isTemplateApproved(preview.is_approved) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleApprove(preview.id);
                      setPreview(null);
                    }}
                    className="flex-1 rounded-xl bg-emerald-600 text-white py-2.5 text-sm font-semibold hover:bg-emerald-700 transition-colors"
                  >
                    تأیید و انتشار قالب
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = preview;
                    setPreview(null);
                    openEditModal(target);
                  }}
                  className="flex-1 rounded-xl bg-indigo-50 text-indigo-700 py-2.5 text-sm font-semibold hover:bg-indigo-100 transition-colors"
                >
                  ویرایش قالب
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Template Modal */}
      <AnimatePresence>
        {editing && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
            onClick={() => !savingEdit && setEditing(null)}
          >
            <form
              onSubmit={handleSaveEdit}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-6 shadow-2xl max-w-xl w-full max-h-[88vh] overflow-y-auto space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900">ویرایش قالب</h3>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditing(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">عنوان قالب</label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">دسته‌بندی</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus-ring"
                  >
                    {Object.entries(categoryLabels).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 cursor-pointer">
                <span className="text-xs font-semibold text-slate-700">تأیید و نمایش عمومی برای کاربران</span>
                <input
                  type="checkbox"
                  checked={editApproved}
                  onChange={(e) => setEditApproved(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600 rounded"
                />
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">متن پیش‌نمایش قالب (HTML / متن)</label>
                <textarea
                  rows={8}
                  value={editSample}
                  onChange={(e) => setEditSample(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 leading-relaxed focus-ring"
                  dir="rtl"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-indigo-600 text-white py-2.5 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingEdit ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  ذخیره تغییرات
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditing(null)}
                  className="rounded-xl border border-slate-200 text-slate-600 px-5 py-2.5 text-sm font-medium hover:bg-slate-50"
                >
                  انصراف
                </button>
              </div>
            </form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Shared UI ─────────────────────────────────────────────────
function Modal({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: string }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={onClose}>
      <motion.div initial={{ scale: 0.92, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.92, y: 20 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="glass rounded-3xl p-6 shadow-2xl max-w-md w-full"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <button onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl glass text-slate-500 hover:text-slate-900 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </motion.div>
    </motion.div>
  );
}

function Field({ label, icon: Icon, children }: { label: string; icon: typeof Phone; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1.5">{label}</label>
      <div className="relative flex items-center rounded-xl border border-slate-200 bg-white/80 focus-within:ring-2 focus-within:ring-sky-500/20 transition-all">
        <Icon className="absolute right-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
        {children}
      </div>
    </div>
  );
}

function SettingsCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="glass rounded-2xl p-5 space-y-4">
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
      {children}
    </div>
  );
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-3">
      <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
      <p className="text-xs text-red-600">{text}</p>
    </div>
  );
}

function Toast({ text }: { text: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-slate-900 text-white px-5 py-3 text-sm shadow-xl">
      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
      {text}
    </motion.div>
  );
}

// ─── Database Tab ──────────────────────────────────────────────
function DatabaseTab() {
  const [url, setUrl] = useState(getStoredApiUrl());
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setApiUrl(url.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleReset = () => {
    setApiUrl('');
    setUrl('https://app.kateb.site/api/index.php');
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(url.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ping' }),
      });
      if (res.ok) {
        setTestResult({ ok: true, message: 'اتصال با موفقیت برقرار شد.' });
      } else {
        setTestResult({ ok: false, message: `سرور پاسخ داد اما وضعیت ${res.status} بود.` });
      }
    } catch {
      setTestResult({ ok: false, message: 'اتصال برقرار نشد. آدرس را بررسی کنید.' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <SettingsCard title="تنظیمات اتصال به دیتابیس (PHP JSON API)">
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="آدرس فایل PHP API" icon={Database}>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/api/index.php"
              required
              dir="ltr"
              className="w-full bg-transparent py-3 pr-11 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none text-left"
            />
          </Field>

          <p className="text-xs text-slate-400 leading-relaxed">
            این آدرس برای تمام درخواست‌های دیتابیس ứng dụng استفاده می‌شود — شامل احراز هویت،
            پروفایل‌ها، مکتوب‌ها، پیش‌نویس‌ها، قالب‌ها و خرید سکه. تغییر این آدرس فقط روی این
            مرورگر اعمال می‌شود.
          </p>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl bg-sky-600 text-white px-5 py-2.5 text-sm font-medium hover:bg-sky-700 transition-colors shadow-sm"
            >
              <Save className="h-4 w-4" />
              ذخیره آدرس
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="rounded-xl bg-slate-100 text-slate-600 px-4 py-2.5 text-sm font-medium hover:bg-slate-200 transition-colors"
            >
              بازنشانی به پیش‌فرض
            </button>
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !url.trim()}
              className="flex items-center gap-2 rounded-xl bg-emerald-50 text-emerald-600 px-4 py-2.5 text-sm font-medium hover:bg-emerald-100 transition-colors disabled:opacity-50"
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              تست اتصال
            </button>
          </div>

          {saved && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <p className="text-xs text-emerald-600">آدرس دیتابیس ذخیره شد.</p>
            </div>
          )}

          {testResult && (
            <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-100'
                : 'bg-red-50 border-red-100'
            }`}>
              {testResult.ok
                ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                : <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />}
              <p className={`text-xs ${testResult.ok ? 'text-emerald-600' : 'text-red-600'}`}>
                {testResult.message}
              </p>
            </div>
          )}
        </form>
      </SettingsCard>
    </div>
  );
}
