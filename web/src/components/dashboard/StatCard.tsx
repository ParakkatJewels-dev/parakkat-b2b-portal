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
      className={`flex min-h-[132px] min-w-0 flex-col justify-between rounded-[22px] p-4 ${
        highlight ? 'bg-[var(--accent-fill)] text-[#151515]' : 'bg-[var(--surface)] text-[var(--ink)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={`text-sm ${highlight ? 'text-[#151515]/70' : 'text-[var(--muted)]'}`}>{label}</div>
        <span className={`[&>svg]:h-4 [&>svg]:w-4 ${highlight ? 'text-[#151515]/70' : 'text-[var(--muted)]'}`}>{icon}</span>
      </div>
      <div>
        <div className="break-words text-[22px] font-bold leading-none tabular-nums sm:text-[30px]">{value}</div>
        {hint && <div className={`mt-2 text-xs ${highlight ? 'text-[#151515]/70' : 'text-[var(--muted)]'}`}>{hint}</div>}
      </div>
    </div>
  );
}

export function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}
