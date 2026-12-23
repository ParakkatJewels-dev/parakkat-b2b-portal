import { useState, type FormEvent } from 'react';
import { PiCalendarCheckBold } from 'react-icons/pi';
import { addDays, ymd } from '../admin/roomStatus';
import { Button, Modal } from '../components/ui/kit';
import { Link } from '../lib/router';
import { StayDates } from './StayDates';
import { count, nightsOf, shortDate, weekday } from './stay';
import { CARD_OUTLINE_BUTTON } from './ShareRoom';

const MAX_ADVANCE_DAYS = 365;
const MAX_NIGHTS = 30;

export interface Stay {
  checkIn: string;
  checkOut: string;
}

export interface RoomAnswer {
  state: 'free' | 'taken' | 'unknown';
  /** More about the answer, such as the price or the nights that are taken. */
  note?: string;
  /** Free rooms of the same category, when this one is not. */
  others?: number;
}

const LOOK = {
  free: { label: 'Available', pill: 'bg-[#dff3e6] text-[#17603a]', title: 'This room is ready to book' },
  taken: { label: 'Not available', pill: 'bg-[#f6e7e2] text-[#8a3522]', title: 'This room is taken on these dates' },
  unknown: { label: 'To be confirmed', pill: 'bg-[#fbf0d5] text-[#7a5208]', title: 'This room needs a quick check' },
};

const PRIMARY = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-sm font-bold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]';

function StayDay({ label, date, end }: { label: string; date: string; end?: boolean }) {
  return (
    <div className={end ? 'text-right' : ''}>
      <p className="text-sm text-[var(--muted)]">{label}</p>
      <p className="mt-1 whitespace-nowrap text-2xl font-bold leading-tight text-[var(--ink)]">{shortDate(date)}</p>
      <p className="mt-0.5 text-sm text-[var(--muted)]">{weekday(date)}</p>
    </div>
  );
}

/** The stay as a summary, then the answer and what to do next. */
function Result({ stay, answer, next, othersTo, onChangeDates }: Pick<Props, 'next' | 'othersTo'> & { stay: Stay; answer: RoomAnswer; onChangeDates: () => void }) {
  const look = LOOK[answer.state];
  const onward = answer.state === 'free'
    ? { to: next.to(stay), label: next.label }
    : answer.others
      ? { to: othersTo(stay), label: `See ${count(answer.others, 'other free room')}` }
      : null;
  return (
    <div className="pb-3">
      <div className="overflow-hidden rounded-[20px] border border-[var(--field-border)]">
        <div className="flex items-center gap-3 bg-[var(--inner)] px-5 py-4">
          <StayDay label="Check-in" date={stay.checkIn} />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span aria-hidden className="h-px flex-1 bg-[var(--field-border)]" />
            <span className="whitespace-nowrap text-sm text-[var(--ink)]">{count(nightsOf(stay), 'night')}</span>
            <span aria-hidden className="h-px flex-1 bg-[var(--field-border)]" />
          </div>
          <StayDay label="Check-out" date={stay.checkOut} end />
        </div>
        <div className="px-5 py-6 text-center">
          <span className={`inline-block rounded-full px-4 py-1.5 text-sm font-bold ${look.pill}`}>{look.label}</span>
          {/* Takes the focus from the form that it replaces. */}
          <p ref={focusOnce} tabIndex={-1} className="mt-4 text-xl font-bold leading-snug text-[var(--ink)] outline-none">{look.title}</p>
          {answer.note && <p className="mx-auto mt-1.5 max-w-[34ch] text-base leading-relaxed text-[var(--muted)]">{answer.note}</p>}
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {onward && <Link to={onward.to} className={PRIMARY}>{onward.label}</Link>}
        <button type="button" onClick={onChangeDates} className={onward ? CARD_OUTLINE_BUTTON : PRIMARY}>{answer.state === 'free' ? 'Change dates' : 'Try other dates'}</button>
      </div>
    </div>
  );
}

const focusOnce = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

interface Props {
  /** e.g. "Room 101" */
  name: string;
  check: (stay: Stay) => Promise<RoomAnswer>;
  /** The button shown when the room is free, and where it leads. */
  next: { label: string; to: (stay: Stay) => string };
  /** Where the other free rooms of the category are. */
  othersTo: (stay: Stay) => string;
}

function RoomDatesModal({ name, check, next, othersTo, onClose }: Props & { onClose: () => void }) {
  const today = ymd(new Date());
  const [stay, setStay] = useState<Stay>({ checkIn: today, checkOut: addDays(today, 1) });
  const [answer, setAnswer] = useState<RoomAnswer | null>(null);
  const [problem, setProblem] = useState('');
  const [checking, setChecking] = useState(false);
  const { checkIn, checkOut } = stay;

  function change(to: Stay) {
    setProblem('');
    setStay(to);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const wrong = !checkIn || !checkOut
      ? 'Choose a check-in and a check-out date.'
      : checkIn < today
        ? 'Check-in cannot be in the past.'
        : checkIn > addDays(today, MAX_ADVANCE_DAYS)
          ? 'Check-in can be one year ahead at most.'
          : nightsOf(stay) > MAX_NIGHTS
            ? `Choose ${MAX_NIGHTS} nights or fewer.`
            : '';
    setProblem(wrong);
    if (wrong) return;
    setChecking(true);
    try {
      setAnswer(await check(stay));
    } catch (err) {
      setProblem((err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'The dates could not be checked. Please try again shortly.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <Modal title={answer ? name : `${name} availability`} onClose={onClose} closeOutside={false}>
      {answer ? <Result stay={stay} answer={answer} next={next} othersTo={othersTo} onChangeDates={() => setAnswer(null)} /> : (
      <form onSubmit={submit} noValidate className="pb-3">
        <StayDates value={stay} min={today} maxCheckIn={addDays(today, MAX_ADVANCE_DAYS)} maxNights={MAX_NIGHTS} disabled={checking} className="grid gap-3 sm:grid-cols-2" onChange={change} />
        {problem && <p role="alert" className="mt-3 text-sm text-[#c4262c] dark:text-[#ff9a9d]">{problem}</p>}
        <Button type="submit" variant="primary" disabled={checking} className="mt-4 min-h-11 w-full justify-center font-bold">
          {checking ? 'Checking...' : 'Check these dates'}
        </Button>
      </form>
      )}
    </Modal>
  );
}

/** Asks for dates and says whether one room is free on them. */
export function RoomDatesButton(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Check availability, ${props.name}`} className={PRIMARY}>
        <PiCalendarCheckBold aria-hidden className="h-[18px] w-[18px]" />
        Check availability
      </button>
      {open && <RoomDatesModal {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
