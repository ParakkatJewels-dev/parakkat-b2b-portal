import type { ReactNode } from 'react';
import { PiCheckBold } from 'react-icons/pi';
import { Modal } from '../components/ui/kit';

/**
 * A pop-up that fills in a record one step at a time: numbered steps at the top, the current step's
 * fields, and Back / Next (Create on the last step) at the bottom. A click beside it does not close it,
 * so typed details are never lost by accident.
 */
export function StepModal({
  title,
  steps,
  step,
  onClose,
  onBack,
  onNext,
  busy,
  error,
  onClearError,
  submitLabel,
  children,
}: {
  title: string;
  steps: string[];
  step: number;
  onClose: () => void;
  onBack: () => void;
  /** Checks the step, then moves on; on the last step it saves. */
  onNext: () => void;
  busy: boolean;
  error: string | null;
  onClearError: () => void;
  submitLabel: string;
  children: ReactNode;
}) {
  const last = step === steps.length - 1;
  const footer = (
    <div className="flex w-full items-center justify-between gap-2">
      {step > 0 ? (
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="h-11 rounded-full border border-[#cbd5e1] bg-[#e2e8f0] px-5 text-sm font-bold text-[var(--ink)] hover:bg-[#cbd5e1] disabled:opacity-50 dark:border-[#475569] dark:bg-[#334155] dark:hover:bg-[#475569]"
        >
          ← Back
        </button>
      ) : (
        <button type="button" onClick={onClose} className="h-11 rounded-full border border-[var(--field-border)] px-5 text-sm font-bold text-[var(--ink)] hover:bg-[var(--inner)]">
          Cancel
        </button>
      )}
      <button
        type="button"
        onClick={onNext}
        disabled={busy}
        className="h-11 rounded-full bg-[var(--primary)] px-6 text-sm font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
      >
        {busy ? 'Saving…' : last ? submitLabel : 'Next →'}
      </button>
    </div>
  );

  return (
    <Modal title={title} onClose={onClose} wide closeOutside={false} footer={footer}>
      <ol className="mb-5 flex items-start gap-2">
        {steps.map((name, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={name} className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className={`h-1.5 rounded-full ${done || current ? 'bg-[var(--ink)]' : 'bg-[var(--line)]'}`} />
              <span className={`flex items-center gap-1.5 text-xs ${current ? 'font-bold text-[var(--ink)]' : 'text-[var(--muted)]'}`}>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    done ? 'bg-[var(--ink)] text-[var(--surface)]' : current ? 'border-2 border-[var(--ink)] text-[var(--ink)]' : 'border border-[var(--field-border)]'
                  }`}
                >
                  {done ? <PiCheckBold className="h-3 w-3" /> : i + 1}
                </span>
                <span className="truncate">{name}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {error && (
        <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-200">
          <span>{error}</span>
          <button type="button" onClick={onClearError} aria-label="Hide message" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-100 text-xs font-bold text-red-700 transition-colors hover:bg-red-200 dark:bg-red-400/20 dark:text-red-200">✕</button>
        </div>
      )}
      {children}
    </Modal>
  );
}
