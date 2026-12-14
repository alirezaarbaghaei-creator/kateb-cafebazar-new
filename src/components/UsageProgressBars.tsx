import { Zap, Gift } from 'lucide-react';

interface UsageProgressBarsProps {
  aiUsed: number;
  aiLimit: number;
  templateUsed: number;
  templateLimit: number;
  compact?: boolean;
}

function UsageBar({
  label,
  used,
  limit,
  icon: Icon,
  accent,
}: {
  label: string;
  used: number;
  limit: number;
  icon: typeof Zap;
  accent: 'cyan' | 'indigo';
}) {
  const safeLimit = Math.max(1, limit);
  const safeUsed = Math.max(0, Math.min(used, safeLimit));
  const remaining = Math.max(0, safeLimit - safeUsed);
  const remainingPct = Math.round((remaining / safeLimit) * 100);
  const usedPct = Math.round((safeUsed / safeLimit) * 100);

  const isCritical = remainingPct <= 10;
  const isLow = remainingPct <= 25 && !isCritical;

  const boxClass =
    accent === 'cyan'
      ? 'bg-cyan-50/70 border-cyan-100/90'
      : 'bg-indigo-50/70 border-indigo-100/90';

  const barGradient = isCritical
    ? 'from-red-500 to-rose-500'
    : isLow
      ? 'from-amber-400 to-orange-500'
      : accent === 'cyan'
        ? 'from-cyan-500 to-sky-600'
        : 'from-indigo-500 to-violet-600';

  const badgeClass = isCritical
    ? 'bg-red-100 text-red-700'
    : isLow
      ? 'bg-amber-100 text-amber-800'
      : accent === 'cyan'
        ? 'bg-cyan-100 text-cyan-800'
        : 'bg-indigo-100 text-indigo-800';

  const iconClass = accent === 'cyan' ? 'text-cyan-600' : 'text-indigo-600';

  return (
    <div className={`rounded-xl border p-3 ${boxClass}`}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Icon className={`h-3.5 w-3.5 shrink-0 ${iconClass}`} />
          <span className="text-xs font-bold text-slate-800 truncate">{label}</span>
        </div>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${badgeClass}`}>
          {remainingPct.toLocaleString('fa-IR')}٪ باقی‌مانده
        </span>
      </div>

      {/* Graphical progress bar */}
      <div className="h-2.5 w-full rounded-full bg-white/90 border border-slate-200/60 overflow-hidden shadow-inner">
        <div
          className={`h-full rounded-full bg-gradient-to-l ${barGradient} transition-all duration-500`}
          style={{ width: `${Math.max(remainingPct, remaining > 0 ? 4 : 0)}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5">
        <span>
          <strong className="text-slate-800">{remaining.toLocaleString('fa-IR')}</strong> از{' '}
          {safeLimit.toLocaleString('fa-IR')} باقی‌مانده
        </span>
        <span className="text-[10px] text-slate-400">
          {usedPct.toLocaleString('fa-IR')}٪ مصرف‌شده
        </span>
      </div>
    </div>
  );
}

export function UsageProgressBars({
  aiUsed,
  aiLimit,
  templateUsed,
  templateLimit,
}: UsageProgressBarsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <UsageBar
        label="دستیار هوشمند"
        used={aiUsed}
        limit={aiLimit}
        icon={Zap}
        accent="cyan"
      />
      <UsageBar
        label="قالب‌های آماده"
        used={templateUsed}
        limit={templateLimit}
        icon={Gift}
        accent="indigo"
      />
    </div>
  );
}
