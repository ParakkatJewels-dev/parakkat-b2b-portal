import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PiCalendarBlank, PiWarningCircleFill, PiCaretLeftBold, PiCaretRightBold } from 'react-icons/pi';
import { addDays, ymd } from '../admin/roomStatus';
import { count, hintClass, nightsOf, shortDate, weekday } from './stay';

interface Stay {
  checkIn: string;
  checkOut: string;
}
/** The date that the next click sets. */
type End = 'checkIn' | 'checkOut';

const LABEL: Record<End, string> = { checkIn: 'Check-in', checkOut: 'Check-out' };
const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const inWords = (d: string, options: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const fullDate = (d: string) => inWords(d, { day: 'numeric', month: 'short', year: 'numeric' });

/** Months are named by their first day. */
const monthOf = (d: string) => `${d.slice(0, 7)}-01`;
const addMonths = (month: string, n: number) => {
  const d = new Date(`${month}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
/** The same day in another month, or that month's last day. */
const sameDayIn = (day: string, n: number) => {
  const month = addMonths(monthOf(day), n);
  const last = addDays(addMonths(month, 1), -1);
  const same = month.slice(0, 8) + day.slice(8);
  return same > last ? last : same;
};

/**
 * The check-in and check-out dates, as two boxes that open one calendar. Both dates can be marked from either box: after
 * one is chosen, the next click sets the other.
 */
export function StayDates({ value, min, maxCheckIn, maxNights = 30, disabled, className = 'space-y-3', onChange }: {
  value: Stay;
  min: string;
  /** One year ahead when it is not given. */
  maxCheckIn?: string;
  maxNights?: number;
  disabled?: boolean;
  /** How the two boxes are placed. */
  className?: string;
  onChange: (stay: Stay) => void;
}) {
  /** Counts the openings, so that a click on the other box while it closes opens it again. 0 is closed. */
  const [opening, setOpening] = useState(0);
  const open = opening > 0;
  const [end, setEnd] = useState<End>('checkIn');
  /** The dates chosen since the calendar was opened. It closes when both are. */
  const [chosen, setChosen] = useState<End[]>([]);
  const [month, setMonth] = useState(monthOf(value.checkIn || min));
  /** The day that the arrow keys are on. */
  const [cursor, setCursor] = useState(value.checkIn || min);
  const [hover, setHover] = useState('');
  const boxes = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const moveFocus = useRef(false);
  // What is marked in the open calendar. The form gets it once both dates are right, so it never has half a stay.
  const [draft, setDraft] = useState<Stay>(value);
  const stay = open ? draft : value;
  const { checkIn, checkOut } = stay;
  /** What to know about the last click, or what was wrong with it. */
  const [note, setNote] = useState<{ text: string; wrong?: boolean } | null>(null);

  const lastDay = end === 'checkOut' && checkIn ? addDays(checkIn, maxNights) : maxCheckIn ?? addDays(min, 365);
  /** Why a day cannot be chosen now, or an empty text. */
  const problemWith = (d: string) =>
    d < min
      ? 'This date has passed. Choose today or a later date.'
      : d <= lastDay
        ? ''
        : end === 'checkOut' && checkIn
          ? `A stay can be ${count(maxNights, 'night')} at most. Choose a check-out up to ${fullDate(lastDay)}.`
          : `Check-in can be up to ${fullDate(lastDay)}.`;
  const canChoose = (d: string) => !problemWith(d);

  const show = (which: End, button: HTMLButtonElement) => {
    const day = value[which] || value.checkIn || min;
    opener.current = button;
    setDraft({ checkIn: value.checkIn, checkOut: value.checkOut });
    setNote(null);
    setEnd(which);
    setChosen([]);
    setCursor(day);
    setMonth(monthOf(window.matchMedia('(min-width: 768px)').matches && value.checkIn ? value.checkIn : day));
    setHover('');
    moveFocus.current = true;
    setOpening((n) => n + 1);
  };
  const close = () => {
    setOpening(0);
    opener.current?.focus({ preventScroll: true });
  };
  const save = (done: Stay) => {
    onChange(done);
    close();
  };

  const choose = (day: string) => {
    setCursor(day);
    setHover('');
    const wrong = problemWith(day) || (end === 'checkOut' && day === checkIn ? 'Check-out must be at least one night after check-in.' : '');
    if (wrong) return setNote({ text: wrong, wrong: true });
    // The check-out box, then a later day: the two clicks are the stay, in that order.
    if (end === 'checkIn' && chosen.includes('checkOut') && day > checkOut && day <= addDays(checkOut, maxNights)) return save({ checkIn: checkOut, checkOut: day });
    // A day before the check-in cannot be a check-out, so it starts the stay again.
    const asCheckIn = end === 'checkIn' || !checkIn || day < checkIn;
    const keepsCheckOut = end === 'checkIn' && checkOut > day && nightsOf({ checkIn: day, checkOut }) <= maxNights;
    const next = asCheckIn ? { checkIn: day, checkOut: keepsCheckOut ? checkOut : '' } : { checkIn, checkOut: day };
    const now: End[] = !asCheckIn ? [...chosen, 'checkOut'] : keepsCheckOut ? [...chosen, 'checkIn'] : ['checkIn'];
    if (now.includes('checkIn') && now.includes('checkOut')) return save(next);
    setDraft(next);
    setChosen(now);
    setNote(asCheckIn && end === 'checkOut' ? { text: `Check-in is now ${shortDate(day)}. Choose the check-out date.` } : null);
    setEnd(asCheckIn ? 'checkOut' : 'checkIn');
  };

  const finish = () => {
    if (checkIn && checkOut > checkIn) return save(draft);
    setEnd(checkIn ? 'checkOut' : 'checkIn');
    setNote({ text: `Choose the ${checkIn ? 'check-out' : 'check-in'} date first.`, wrong: true });
  };

  // Opens above everything, so that no card or window cuts it off: below the boxes, else beside or above them.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (!open) {
      if (el.matches(':popover-open')) el.hidePopover();
      return;
    }
    if (!el.matches(':popover-open')) el.showPopover();
    const place = () => {
      const box = boxes.current!.getBoundingClientRect();
      const [w, h, gap] = [el.offsetWidth, el.offsetHeight, 8];
      const [right, bottom] = [document.documentElement.clientWidth - gap, window.innerHeight - gap];
      const within = (n: number, most: number) => Math.max(gap, Math.min(n, most));
      // A phone has no room beside the boxes: the calendar rises from the bottom, full width.
      if (window.matchMedia('(max-width: 767px)').matches) {
        el.style.left = `${gap}px`;
        el.style.top = `${Math.max(gap, bottom - h)}px`;
        return;
      }
      let [x, y] = [box.left, box.bottom + gap];
      if (y + h > bottom) {
        if (box.right + gap + w <= right) [x, y] = [box.right + gap, box.top];
        else if (box.top - gap - h >= gap) y = box.top - gap - h;
      }
      el.style.left = `${within(x, right - w)}px`;
      el.style.top = `${within(y, bottom - h)}px`;
    };
    place();
    const size = new ResizeObserver(place);
    size.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      size.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, opening]);

  useEffect(() => {
    if (!open || !moveFocus.current) return;
    moveFocus.current = false;
    panel.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus({ preventScroll: true });
  }, [open, opening, cursor, month]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      // Only the calendar, not the window it may be in.
      e.preventDefault();
      e.stopPropagation();
      return close();
    }
    if (!(e.target as HTMLElement).dataset.day) return;
    const day = new Date(`${cursor}T00:00:00Z`).getUTCDay();
    const moves: Record<string, () => string> = { ArrowLeft: () => addDays(cursor, -1), ArrowRight: () => addDays(cursor, 1), ArrowUp: () => addDays(cursor, -7), ArrowDown: () => addDays(cursor, 7), Home: () => addDays(cursor, -day), End: () => addDays(cursor, 6 - day), PageUp: () => sameDayIn(cursor, -1), PageDown: () => sameDayIn(cursor, 1) };
    const to = moves[e.key]?.();
    if (!to) return;
    e.preventDefault();
    const next = to < min ? min : to > lastDay ? lastDay : to;
    const shown = panel.current?.querySelector<HTMLElement>(`[data-day="${next}"]`);
    if (!shown?.offsetParent) setMonth(monthOf(next));
    moveFocus.current = true;
    setCursor(next);
    setHover(next);
  };

  // While the check-out is being chosen, the stay is shown up to the day that is pointed at.
  const until = end === 'checkOut' && hover > checkIn && canChoose(hover) ? hover : checkOut;
  const nights = checkIn && checkOut > checkIn ? nightsOf(stay) : 0;
  const thisMonth = monthOf(ymd(new Date()));
  // Tab reaches one day: the one the keys are on, or the first that can be chosen when that one is out of sight.
  const tabDay = [month, addMonths(month, 1)].includes(monthOf(cursor)) ? cursor : month < min ? min : month;

  const grid = (first: string, className = '') => {
    const days = Array.from({ length: Number(addDays(addMonths(first, 1), -1).slice(8)) }, (_, i) => addDays(first, i));
    return (
      <div key={first} className={`w-[19.25rem] max-w-full ${className}`}>
        <p className="flex h-11 items-center justify-center text-base font-bold text-[var(--ink)]">{inWords(first, { month: 'long', year: 'numeric' })}</p>
        <div className="grid grid-cols-7">
          {WEEK.map((d) => <span key={d} aria-hidden className="flex h-9 items-center justify-center text-sm font-normal text-[var(--muted)]">{d}</span>)}
          {days.map((d, i) => {
            const isEnd = d === checkIn || d === until;
            const inStay = until > checkIn && d >= checkIn && d <= until;
            const problem = problemWith(d);
            const free = !problem;
            return (
              <div key={d} className="relative my-0.5 h-11" style={i === 0 ? { gridColumnStart: new Date(`${d}T00:00:00Z`).getUTCDay() + 1 } : undefined}>
                {inStay && <span aria-hidden className={`stay-band absolute inset-y-0 ${d === checkIn ? 'left-1/2 right-0' : d === until ? 'left-0 right-1/2' : 'inset-x-0'}`} />}
                <button
                  type="button"
                  data-day={d}
                  tabIndex={d === tabDay ? 0 : -1}
                  aria-disabled={!free}
                  aria-pressed={d === checkIn || d === checkOut}
                  aria-label={`${inWords(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${d === checkIn ? ', check-in' : d === checkOut ? ', check-out' : ''}`}
                  title={problem || undefined}
                  onClick={() => choose(d)}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(d)}
                  className={`relative mx-auto flex h-11 w-11 max-w-full items-center justify-center rounded-full text-base tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] ${
                    isEnd
                      ? 'bg-[var(--primary)] font-bold text-[var(--on-primary)]'
                      : free
                        ? `text-[var(--ink)] hover:ring-1 hover:ring-[var(--ink)] ${inStay ? 'font-bold' : 'font-normal'}`
                        : 'cursor-not-allowed font-normal text-[var(--muted)] line-through opacity-50'
                  }`}
                >
                  {Number(d.slice(8))}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };
  const arrow = (label: string, Icon: typeof PiCaretLeftBold, n: number, off: boolean, side: string) => (
    <button type="button" aria-label={label} disabled={off} onClick={() => setMonth(addMonths(month, n))} className={`absolute top-0 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--field-border)] text-[var(--ink)] transition-colors hover:bg-[var(--inner)] disabled:opacity-30 ${side}`}>
      <Icon aria-hidden className="h-4 w-4" />
    </button>
  );

  return (
    <div ref={boxes} className={className}>
      {(['checkIn', 'checkOut'] as const).map((which) => {
        const date = stay[which];
        return (
          <button
            key={which}
            type="button"
            disabled={disabled}
            aria-haspopup="dialog"
            aria-expanded={open && end === which}
            onClick={(e) => show(which, e.currentTarget)}
            className={`block w-full min-w-0 rounded-2xl border bg-[var(--surface)] px-4 py-3 text-left font-bold text-[var(--ink)] outline-none transition-colors hover:border-[var(--ink)] focus-visible:border-[var(--ink)] focus-visible:ring-1 focus-visible:ring-[var(--ink)] ${open && end === which ? 'border-[var(--ink)] ring-1 ring-[var(--ink)]' : 'border-[var(--field-border)]'}`}
          >
            <span className="flex justify-between gap-2 text-sm">
              {LABEL[which]}
              {date && <span className={hintClass}>{weekday(date)}{which === 'checkOut' && nights > 0 && `, ${count(nights, 'night')}`}</span>}
            </span>
            <span className="mt-1 flex min-h-7 items-center justify-between gap-2 text-base">
              {date ? fullDate(date) : 'Choose a date'}
              <PiCalendarBlank aria-hidden className="h-5 w-5 shrink-0" />
            </span>
          </button>
        );
      })}

      <div
        ref={panel}
        popover="auto"
        role="dialog"
        aria-label="Choose the check-in and check-out dates"
        onKeyDown={onKeyDown}
        // Closed by a click beside it. Read from the element: the event can come after it was opened again.
        onToggle={(e) => !e.currentTarget.matches(':popover-open') && setOpening(0)}
        className="stay-calendar fixed m-0 max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto rounded-[24px] border border-[var(--field-border)] bg-[var(--surface)] p-4 text-[var(--ink)] sm:p-5"
      >
        {open && (
          <>
            <div role="group" aria-label="Date to choose" className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--inner)] p-1">
              {(['checkIn', 'checkOut'] as const).map((which) => (
                <button key={which} type="button" aria-pressed={end === which} onClick={() => { setEnd(which); setChosen([]); setNote(null); }} className={`min-w-0 rounded-xl px-4 py-2 text-left transition-colors ${end === which ? 'bg-[var(--accent-fill)] text-[var(--on-accent)]' : 'text-[var(--ink)] hover:bg-[var(--line)]'}`}>
                  <span className="block text-sm font-normal">{LABEL[which]}</span>
                  <span className="block text-base font-bold">{stay[which] ? shortDate(stay[which]) : 'Choose a date'}</span>
                </button>
              ))}
            </div>
            <div className="relative mt-4 flex justify-center gap-8" onPointerLeave={() => setHover('')}>
              {arrow('Earlier month', PiCaretLeftBold, -1, month <= monthOf(min) || month <= thisMonth, 'left-0')}
              {arrow('Later month', PiCaretRightBold, 1, addMonths(month, 1) > lastDay, 'right-0')}
              {grid(month)}
              {grid(addMonths(month, 1), 'hidden md:block')}
            </div>
            <div className="mt-3 flex items-center justify-between gap-4 border-t border-[var(--field-border)] pt-4">
              {/* As high as two lines, so that the calendar does not move when a message comes. */}
              <div role="status" className="flex min-h-12 w-0 grow items-center text-base font-normal leading-6 text-[var(--ink)]">
                {note ? (
                  <p className={`flex items-start gap-2 ${note.wrong ? 'font-bold text-[#c4262c] dark:text-[#ff9a9d]' : ''}`}>
                    {note.wrong && <PiWarningCircleFill aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />}
                    {note.text}
                  </p>
                ) : (
                  <p>
                    {end === 'checkIn' ? 'Choose the check-in date' : 'Choose the check-out date'}
                    {nights > 0 && <span className="block text-sm text-[var(--muted)]">{shortDate(checkIn)} to {shortDate(checkOut)}, {count(nights, 'night')}</span>}
                  </p>
                )}
              </div>
              <button type="button" aria-disabled={nights === 0} onClick={finish} className="aria-disabled:opacity-50 min-h-11 shrink-0 rounded-full bg-[var(--primary)] px-7 text-base font-bold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]">Done</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
