import { useEffect, useRef, useState } from 'react';
import { PiArrowsDownUpBold, PiCheckBold } from 'react-icons/pi';

export type SortOrder = 'recommended' | 'low' | 'high';

const OPTIONS: { value: SortOrder; label: string }[] = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'low', label: 'Price: low to high' },
  { value: 'high', label: 'Price: high to low' },
];

/** Puts items in the chosen order by their price; 'recommended' keeps them as they came. */
export function sortByPrice<T>(items: T[], order: SortOrder, price: (item: T) => number): T[] {
  if (order === 'recommended') return items;
  return [...items].sort((a, b) => (order === 'low' ? price(a) - price(b) : price(b) - price(a)));
}

/** A square "Sort" button beside Filters, opening a short menu of orders. */
export function SortButton({ value, onChange }: { value: SortOrder; onChange: (order: SortOrder) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-label="Sort"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-[58px] w-[58px] flex-col items-center justify-center gap-1 rounded-[18px] bg-[var(--surface)] text-[var(--ink)] shadow-[0_2px_8px_rgba(0,0,0,0.06)] transition-colors hover:bg-[var(--inner)]"
      >
        <PiArrowsDownUpBold aria-hidden className="h-5 w-5" />
        <span className="text-[11px] font-bold leading-none md:text-xs">Sort</span>
        {value !== 'recommended' && <span aria-hidden className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[var(--canvas)] bg-[var(--primary)]" />}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={value === o.value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-[var(--ink)] transition-colors hover:bg-[var(--inner)] ${value === o.value ? 'font-bold' : ''}`}
            >
              {o.label}
              {value === o.value && <PiCheckBold aria-hidden className="h-4 w-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
