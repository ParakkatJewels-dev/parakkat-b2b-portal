import { PiMinusBold, PiPlusBold } from 'react-icons/pi';

/** One guest-picker row: label and hint on the left, round − / + around the count on the right. */
export function OccStepper({
  label,
  hint,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const btn =
    'flex h-9 w-9 items-center justify-center rounded-full border border-black/25 text-[var(--ink)] transition-all dark:border-white/30 hover:border-[var(--field-border-focus)] hover:bg-[var(--inner)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-[var(--field-border)] disabled:hover:bg-transparent';
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <div className="text-base font-semibold text-[var(--ink)]">{label}</div>
        {hint && <div className="text-xs font-medium text-[var(--ink)] opacity-60">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} className={btn} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
          <PiMinusBold className="h-3.5 w-3.5" />
        </button>
        <span className="w-6 text-center text-lg font-bold tabular-nums text-[var(--ink)]">{value}</span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} className={btn} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
          <PiPlusBold className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
