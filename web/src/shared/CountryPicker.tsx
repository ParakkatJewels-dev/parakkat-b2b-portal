import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { PiCaretDownLight, PiCheckLight, PiMagnifyingGlassLight } from 'react-icons/pi';
import { COUNTRIES, type Country, INDIA } from './countries';

// India first, as most partners are there; the rest by name.
const LISTED = [INDIA, ...COUNTRIES.filter((c) => c !== INDIA)];

/** Room the open list needs: the search box and six rows. */
const LIST_HEIGHT = 320;

/** A picture rather than an emoji: Windows has no flag emojis. */
function Flag({ iso }: { iso: string }) {
  return (
    <img
      src={`/flags/${iso}.svg`}
      alt=""
      width={24}
      height={16}
      loading="lazy"
      className="h-4 w-6 shrink-0 rounded-[3px] object-cover ring-1 ring-black/10 dark:ring-white/15"
    />
  );
}

/** A dropdown of countries with flags and a search box. `show` picks what the closed box displays. */
export function CountryPicker({
  value,
  onChange,
  show,
  label,
  className,
  onClose,
  ...buttonProps
}: {
  value: Country | undefined;
  onChange: (country: Country) => void;
  show: 'name' | 'dial';
  /** Read out by screen readers. */
  label: string;
  className: string;
  onClose?: () => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const [open, setOpen] = useState(false);
  const [opensUp, setOpensUp] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const matches = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return LISTED;
    const digits = text.replace(/^\+/, '');
    if (/^\d+$/.test(digits)) return LISTED.filter((c) => c.dial.startsWith(digits));
    // Names that start with the search come before names that only contain it.
    const starts = LISTED.filter((c) => c.name.toLowerCase().startsWith(text));
    return [...starts, ...LISTED.filter((c) => !starts.includes(c) && c.name.toLowerCase().includes(text))];
  }, [query]);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function openList() {
    setQuery('');
    setActive(Math.max(0, value ? LISTED.indexOf(value) : 0));
    const box = buttonRef.current?.getBoundingClientRect();
    // The list always opens below; with too little room, scroll the page up first.
    if (box && window.innerHeight - box.bottom < LIST_HEIGHT + 16) window.scrollBy({ top: LIST_HEIGHT + 16 - (window.innerHeight - box.bottom) });
    setOpensUp(false);
    setOpen(true);
  }

  function close(refocus: boolean) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
    onClose?.();
  }

  function pick(country: Country) {
    onChange(country);
    close(true);
  }

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = active + (e.key === 'ArrowDown' ? 1 : -1);
      setActive(Math.max(0, Math.min(matches.length - 1, next)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (matches[active]) pick(matches[active]);
    } else if (e.key === 'Escape') {
      close(true);
    }
  }

  return (
    <div
      className={show === 'dial' ? 'relative shrink-0' : 'relative'}
      onBlur={(e) => {
        if (open && !e.currentTarget.contains(e.relatedTarget)) close(false);
      }}
    >
      <button
        {...buttonProps}
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${value ? `${value.name}${show === 'dial' ? ` +${value.dial}` : ''}` : 'not chosen'}`}
        onClick={() => (open ? close(true) : openList())}
        className={`flex items-center gap-2 text-left ${className}`}
      >
        {value && <Flag iso={value.iso} />}
        <span className="min-w-0 flex-1 truncate">
          {value ? (show === 'dial' ? `+${value.dial}` : value.name) : 'Select country'}
        </span>
        <PiCaretDownLight className="h-4 w-4 shrink-0" />
      </button>

      {open && (
        <div
          className={`absolute left-0 z-30 overflow-hidden rounded-xl border border-[#cbd5e1] bg-[#fff] dark:border-[#475569] dark:bg-[#1e293b] ${opensUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${
            show === 'dial' ? 'w-72 max-w-[calc(100vw-4rem)]' : 'w-full'
          }`}
        >
          <div className="flex items-center gap-2 border-b border-[#e2e8f0] px-3 dark:border-[#475569]">
            <PiMagnifyingGlassLight className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={matches[active] ? `${listId}-${matches[active].iso}` : undefined}
              aria-label="Search country"
              autoComplete="off"
              placeholder="Search country or code"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onSearchKey}
              className="h-11 w-full min-w-0 !bg-transparent text-base dark:!bg-[#1e293b] text-[#0f172a] outline-none placeholder:text-[#8b95a5] dark:text-[#f8fafc] dark:!placeholder-[#94a3b8]"
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto py-1">
            {matches.map((c, i) => (
              <li
                key={c.iso}
                id={`${listId}-${c.iso}`}
                role="option"
                aria-selected={c === value}
                // Keeps the cursor in the search box, so the list isn't closed before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                onMouseMove={() => i !== active && setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-base text-[#0f172a] dark:text-[#f8fafc] ${
                  i === active ? 'bg-[#f1f5f9] dark:bg-[#334155]' : ''
                }`}
              >
                <Flag iso={c.iso} />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                {c === value && <PiCheckLight className="h-4 w-4 shrink-0" />}
                <span className="shrink-0 text-sm tabular-nums text-[#64748b] dark:text-[#94a3b8]">+{c.dial}</span>
              </li>
            ))}
          </ul>
          {matches.length === 0 && (
            <p className="px-3 pb-3 text-base text-[#64748b] dark:text-[#94a3b8]">No country found.</p>
          )}
        </div>
      )}
    </div>
  );
}
