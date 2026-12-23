import type { ReactNode } from 'react';

type Accent = 'blue' | 'green' | 'amber' | 'violet' | 'sky';

/**
 * A KPI tile in the portal style: label, a large figure and an optional hint. `highlight` draws the
 * one tile that matters most on a page in solid indigo, like the reference's accent card.
 */
export function StatCard({
  label,
  value,
  icon,
  accent: _accent = 'blue',
  hint,
  highlight = false,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  accent?: Accent;
  hint?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex min-h-[148px] min-w-0 flex-col justify-between rounded-[22px] p-4 ${
        highlight ? 'bg-[var(--accent-fill)] text-[#151515]' : 'bg-[var(--surface)] text-[var(--ink)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={`text-base font-semibold leading-snug ${highlight ? 'text-[#151515]/80' : 'text-[var(--ink)] opacity-75'}`}>{label}</div>
        <span className={`[&>svg]:h-5 [&>svg]:w-5 ${highlight ? 'text-[#151515]/70' : 'text-[var(--muted)]'}`}>{icon}</span>
      </div>
      <div>
        <div className="stat-value break-words text-[26px] font-bold leading-tight tabular-nums sm:text-[32px] 2xl:text-[38px]">{value}</div>
        {hint && <div className={`mt-1.5 text-sm ${highlight ? 'text-[#151515]/70' : 'text-[var(--muted)]'}`}>{hint}</div>}
      </div>
    </div>
  );
}

export function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}
