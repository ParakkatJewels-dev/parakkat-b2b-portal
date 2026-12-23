import type { ReactNode } from 'react';
import type { IconType } from 'react-icons';
import { PiArrowRightBold, PiMinusBold, PiPlusBold } from 'react-icons/pi';
import { outsideBudget, suggestBudgets, type PriceRange } from '../admin/roomSuggestions';
import { inr } from '../components/ui/kit';
import { Loading } from '../components/ui/PageSkeletons';
import { Skeleton } from '../components/ui/Skeleton';
import { Photo } from './Photo';
import { hintClass, type BudgetChoice } from './stay';

// The booking search of the admin (Quick Booking) and of agencies and agents (Search & Book).

const boxClass = 'rounded-2xl border border-[var(--field-border)] bg-[var(--surface)] transition-colors hover:border-[var(--ink)] focus-within:border-[var(--ink)] focus-within:ring-1 focus-within:ring-[var(--ink)]';
const inputClass = 'w-full border-0 !bg-transparent p-0 text-base font-bold text-[var(--ink)] outline-none';

/** One question of the search, with its fields below. */
export function Question({ icon: Icon, title, underlined, className = '', children }: { icon: IconType; title: string; underlined?: boolean; className?: string; children: ReactNode }) {
  return (
    <fieldset className={`min-w-0 ${className}`}>
      <legend className="mb-2 flex items-center gap-2 text-base font-bold text-[var(--ink)]">
        <Icon aria-hidden className="h-6 w-6 shrink-0" />
        <span className={underlined ? 'underline decoration-[var(--field-border)] decoration-2 underline-offset-[6px]' : undefined}>{title}</span>
      </legend>
      {children}
    </fieldset>
  );
}

/** A choice from a list in a box. The options are the children. */
export function ChoiceBox({ label, icon: Icon, value, onChange, children }: { label: string; /** For a choice that is one part of a larger box: shown before the label, and the choice has no border of its own. */ icon?: IconType; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className={`block min-w-0 cursor-pointer px-4 py-3 ${Icon ? '' : boxClass}`}>
      <span className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
        {Icon && <Icon aria-hidden className="h-5 w-5 shrink-0" />}
        {label}
      </span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} choice-select cursor-pointer truncate ${Icon ? 'mt-3' : 'mt-1'}`}>
        {children}
      </select>
    </label>
  );
}

/** One end of the budget. */
function AmountBox({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className={`flex h-14 min-w-0 flex-1 cursor-text items-center gap-1 !border-2 !border-[var(--ink)] px-3 text-sm ${boxClass}`}>
      {value && <span aria-hidden className="text-[var(--ink)]">₹</span>}
      <input inputMode="numeric" autoComplete="off" maxLength={8} aria-label={`${label} amount in rupees`} placeholder={label} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} className={`${inputClass} min-w-0 !text-sm placeholder:font-normal placeholder:text-[var(--muted)]`} />
    </label>
  );
}

/** A number changed with minus and plus buttons. */
export function Counter({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const button = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--inner)] text-lg text-[var(--ink)] transition-colors hover:bg-[var(--primary)] hover:text-[var(--on-primary)] disabled:pointer-events-none disabled:opacity-40';
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-3 px-4 py-2.5">
      <span className="text-sm text-[var(--ink)]">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}><PiMinusBold aria-hidden /></button>
        <output className="min-w-8 text-center text-lg tabular-nums text-[var(--ink)]">{value}</output>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={button}><PiPlusBold aria-hidden /></button>
      </div>
    </div>
  );
}

/** The dark panel with the photo, the headline and the search form. `place` names the property. */
export function SearchHero({ photo, place, children }: { photo?: string; place: ReactNode; children: ReactNode }) {
  return (
    <section aria-label="Find rooms" className="relative isolate mb-8 overflow-hidden rounded-[28px] bg-[#1b1713]">
      {photo && <Photo src={photo} alt="" eager sizes="100vw" className="absolute inset-0 -z-20 h-full w-full object-cover" />}
      {/* Keeps the white text readable on any photo. */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-black/65 via-black/35 to-black/50" />
      <div className="px-6 pb-2 pt-6 text-white sm:px-10 sm:pb-2 sm:pt-8">
        {place}
        <h2 className="mt-1 max-w-2xl text-4xl leading-tight !text-white sm:text-5xl">A room to suit every budget</h2>
      </div>
      {children}
    </section>
  );
}

/** One thing to tick, with how many there are in brackets. `unit` says what is counted. */
export function TickRow({ label, short, size, unit, checked, onChange }: { label: string; /** Only as wide as its words, to stand beside another. */ short?: boolean; size: number; unit: [one: string, many: string]; checked: boolean; onChange: () => void }) {
  return (
    <label className={`flex cursor-pointer items-center rounded-xl text-sm ${short ? 'min-h-8 gap-2 whitespace-nowrap' : 'min-h-10 gap-3'} text-[var(--ink)] hover:bg-[var(--inner)]`}>
      <input type="checkbox" checked={checked} onChange={onChange} className="h-6 w-6 shrink-0 cursor-pointer accent-[var(--primary)]" />
      <span className={`${short ? '' : 'flex-1'} tabular-nums ${checked ? 'font-bold' : 'font-normal'}`}>{label}</span>
      <span className="pr-1 text-sm font-normal tabular-nums text-[var(--muted)]">
        ({size}<span className="sr-only"> {size === 1 ? unit[0] : unit[1]}</span>)
      </span>
    </label>
  );
}

const sameRange = (a: PriceRange, b: PriceRange) => a.from === b.from && a.to === b.to;

/** Price ranges to tick, made from the real prices for the stay, with the number of categories in each. */
function PriceRanges({ totals, picks, noneText, onPick }: { totals: number[]; picks: PriceRange[]; noneText: string; onPick: (picks: PriceRange[]) => void }) {
  if (totals.length === 0 && picks.length === 0) return <p className={hintClass}>{noneText}</p>;
  const offered = suggestBudgets(totals).map((s) => s.budget);
  // The ranges follow the prices. One that was ticked before they changed stays in the list, so it can be seen and unticked.
  const ranges = [...offered, ...picks.filter((p) => !offered.some((o) => sameRange(o, p)))].sort((a, b) => (a.from ?? 0) - (b.from ?? 0) || (a.to ?? Infinity) - (b.to ?? Infinity));
  return (
    <>
      <ul>
        {ranges.map((range) => {
          const on = picks.some((p) => sameRange(p, range));
          const size = totals.filter((total) => outsideBudget(total, range) === 0).length;
          return (
            <li key={`${range.from}-${range.to}`}>
              <TickRow
                label={range.to == null ? `${inr(range.from!)}+` : `${inr(range.from ?? 0)} - ${inr(range.to)}`}
                size={size}
                unit={['category', 'categories']}
                checked={on}
                onChange={() => onPick(on ? picks.filter((p) => !sameRange(p, range)) : [...picks, range])}
              />
            </li>
          );
        })}
      </ul>
      {totals.length === 1 && <p className={`mt-1 ${hintClass}`}>Only one category fits this stay.</p>}
    </>
  );
}

/**
 * Price ranges to tick, or a lowest and highest amount to type; using one clears the other. The arrow sends the form.
 * `totals` are the prices of every category that takes the guests, free or full.
 */
export function BudgetFields({ value, totals, noneText = 'No category takes this many guests in one room. Try more rooms.', onChange }: { value: BudgetChoice; totals: number[] | 'loading' | null; noneText?: string; onChange: (value: BudgetChoice) => void }) {
  const type = (amounts: Partial<BudgetChoice>) => onChange({ ...value, ...amounts, picks: [] });
  return (
    <>
      {totals === 'loading' ? (
        <Loading label="Reading the prices for this stay">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="flex h-10 items-center"><Skeleton className="h-6 w-full" /></div>)}
        </Loading>
      ) : (
        totals && <PriceRanges totals={totals} picks={value.picks} noneText={noneText} onPick={(picks) => onChange({ picks, min: '', max: '' })} />
      )}
      <p className="mb-2 mt-3 text-sm font-bold text-[var(--ink)]">Your Budget</p>
      <div className="flex items-center gap-2">
        <AmountBox label="Min" value={value.min} onChange={(min) => type({ min })} />
        <span className="text-sm font-normal text-[var(--ink)]">to</span>
        <AmountBox label="Max" value={value.max} onChange={(max) => type({ max })} />
        <button type="submit" aria-label="Find rooms in this budget" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-fill)] text-xl text-[var(--on-accent)] transition hover:brightness-90">
          <PiArrowRightBold aria-hidden />
        </button>
      </div>
    </>
  );
}

export function Message({ children, alert }: { children: ReactNode; alert?: boolean }) {
  return <p role={alert ? 'alert' : undefined} className="rounded-2xl bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink)]">{children}</p>;
}
