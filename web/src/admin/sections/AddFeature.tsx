import { useRef, useState } from 'react';
import { PiPlusBold, PiXBold } from 'react-icons/pi';

export const MAX_FEATURES = 30;
const MAX_LENGTH = 60;

/** A plus button that turns into an input. The text is the parent's, so a form can also save what was not added yet. */
export function AddFeature({ text, onText, existing, onAdd }: { text: string; onText: (text: string) => void; existing: string[]; onAdd: (feature: string) => void }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const opener = useRef<HTMLButtonElement>(null);

  function add() {
    const feature = text.trim();
    if (!feature) return;
    if (existing.some((f) => f.toLowerCase() === feature.toLowerCase())) return setProblem(`${feature} is already added.`);
    if (existing.length >= MAX_FEATURES) return setProblem(`A property can have up to ${MAX_FEATURES} features.`);
    setProblem('');
    onAdd(feature);
  }

  function close() {
    onText('');
    setProblem('');
    setOpen(false);
    setTimeout(() => opener.current?.focus());
  }

  const round = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full';
  if (!open) {
    return (
      <button ref={opener} type="button" onClick={() => setOpen(true)} className="flex min-h-11 items-center gap-2 rounded-full border border-dashed border-[var(--muted)] px-4 text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--inner)]">
        <PiPlusBold aria-hidden className="h-3.5 w-3.5" />
        Add feature
      </button>
    );
  }
  return (
    <div className="w-full max-w-sm">
      <div className="flex min-h-11 items-center gap-1 rounded-full bg-[var(--inner)] pl-4 pr-1 ring-1 ring-inset ring-[var(--field-border)] focus-within:ring-[var(--accent)]">
        <input
          autoFocus
          aria-label="New feature"
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(e) => {
            onText(e.target.value);
            setProblem('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault(); // it would send the form around it
              add();
            } else if (e.key === 'Escape') {
              e.stopPropagation(); // it would close the window around it
              close();
            }
          }}
          placeholder="Type a feature"
          className="min-w-0 flex-1 border-0 !bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
        />
        <button type="button" aria-label="Add this feature" disabled={!text.trim()} onClick={add} className={`${round} bg-[var(--primary)] text-[var(--on-primary)] disabled:opacity-40`}>
          <PiPlusBold aria-hidden className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Close the input" onClick={close} className={`${round} bg-[#d93036] font-bold text-[#fff] transition-colors hover:bg-[#b9262c]`}>
          <PiXBold aria-hidden className="h-3.5 w-3.5" />
        </button>
      </div>
      {problem && <p role="alert" className="mt-1.5 px-4 text-sm text-[#d93036]">{problem}</p>}
    </div>
  );
}
