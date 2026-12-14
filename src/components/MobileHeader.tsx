import { PenLine, User, Shield } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useAppStore } from '@/store/appStore';
import { CreditBadge } from '@/components/CreditBadge';

export function MobileHeader() {
  const user = useAuthStore((s) => s.user);
  const currentPage = useAppStore((s) => s.currentPage);
  const setPage = useAppStore((s) => s.setPage);
  const displayName = user?.full_name || user?.phone || 'کاربر';
  const accountTarget = user?.is_admin ? 'admin' : 'account';
  const isAccountActive = currentPage === accountTarget;

  return (
    <header className="lg:hidden sticky top-0 z-30 bg-white/85 backdrop-blur-xl border-b border-slate-200/70 pt-[env(safe-area-inset-top)]">
      <div className="flex items-center justify-between px-4 py-2.5">
        {/* Clickable Logo + Title */}
        <button
          type="button"
          onClick={() => setPage('dashboard')}
          className="flex items-center gap-2.5 text-right"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-600 shadow-md shadow-indigo-500/25">
            <PenLine className="h-[18px] w-[18px] text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold leading-none text-slate-900">کاتب</h1>
            <p className="mt-0.5 text-[10px] text-slate-500">دستیار هوشمند نگارش</p>
          </div>
        </button>

        {/* Credit badge + Account/Admin shortcut */}
        <div className="flex items-center gap-2">
          <CreditBadge compact />
          <button
            type="button"
            onClick={() => setPage(accountTarget)}
            className={`flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 transition-all ${
              isAccountActive
                ? 'bg-indigo-50 ring-1 ring-indigo-200'
                : 'hover:bg-slate-100/80'
            }`}
            aria-label={user?.is_admin ? 'پنل مدیریت' : 'حساب کاربری'}
          >
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white text-xs font-bold ${
                isAccountActive
                  ? 'bg-indigo-600'
                  : 'bg-gradient-to-br from-slate-700 to-slate-900'
              }`}
            >
              {displayName.trim().charAt(0).toUpperCase() || 'ک'}
            </div>
            <div className="min-w-0 text-right hidden sm:block">
              <p className="max-w-[92px] truncate text-xs font-semibold text-slate-700">{displayName}</p>
              <p className="max-w-[110px] truncate text-[10px] text-slate-400" dir="ltr">
                {user?.is_admin ? 'پنل مدیریت' : (user?.phone || 'حساب کاربری')}
              </p>
            </div>
            {user?.is_admin ? (
              <Shield className={`h-4 w-4 shrink-0 ${isAccountActive ? 'text-indigo-600' : 'text-slate-400'}`} />
            ) : (
              <User className={`h-4 w-4 shrink-0 ${isAccountActive ? 'text-indigo-600' : 'text-slate-400'}`} />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
