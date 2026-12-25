/* The ⋮ row menus and status badges of Agency Management and Agent Management share one look. */

/** The round ⋮ button. */
export const MENU_BUTTON =
  'inline-flex h-10 w-8 items-center justify-center rounded-lg bg-transparent text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800';
/** The menu itself: a white panel with full-width rows split by lines. */
export const MENU_PANEL =
  'fixed z-50 w-60 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900';
export const MENU_ITEM = 'flex w-full items-center gap-2.5 px-4 py-3 text-left text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45';
export const MENU_NEUTRAL = 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800';
export const MENU_DANGER = 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30';
export const MENU_WARN = 'text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30';
export const MENU_GOOD = 'text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30';

/** Active in green, anything else (suspended, disabled) in red: a bordered pill. */
export function StatusBadge({ status, offLabel = 'Suspended' }: { status: string; offLabel?: string }) {
  const cls =
    status === 'ACTIVE'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
      : 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-400';
  return (
    <span className={`inline-block w-fit rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${cls}`}>
      {status === 'ACTIVE' ? 'Active' : status === 'SUSPENDED' ? offLabel : status}
    </span>
  );
}
