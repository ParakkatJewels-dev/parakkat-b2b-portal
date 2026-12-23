import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiBedDuotone, PiCalendarBlank, PiKeyDuotone, PiUsersThree, PiUsersThreeDuotone, PiWallet } from 'react-icons/pi';
import { AppShell } from '../../components/layout/AppShell';
import { PageHeader, inr } from '../../components/ui/kit';
import { Link, useSearchParams } from '../../lib/router';
import { PhotoCardsSkeleton } from '../../components/ui/PageSkeletons';
import { FreeBadge } from '../../shared/FreeBadge';
import { Photo } from '../../shared/Photo';
import { FOUND_ROOM, showFoundRoom } from '../../shared/roomSearch';
import * as pricingApi from '../../api/pricing.api';
import type { CatalogResort, CatalogRoom } from '../../api/pricing.api';
import { ALL_TYPES, roomsOfType } from '../roomSegments';
import { RoomTypeBox } from '../../shared/RoomTypeFilter';
import { RoomFilters } from '../../shared/RoomFilters';
import { NO_FILTER, anyWanted, filterText, filterToLink, hasWanted, isFiltering, type RoomFilter } from '../../shared/roomFacts';
import { withoutAcNote } from '../../shared/AcBadge';
import { guestsPerRoom, outsideBudget, suggestRooms, type Budget, type Suggestion } from '../roomSuggestions';
import { StayDates } from '../../shared/StayDates';
import { BudgetFields, ChoiceBox, Counter, Message, Question, SearchHero } from '../../shared/StaySearch';
import { NO_BUDGET, budgetProblem, budgetText, count, nightsOf, shortDate, stayInLink, toBudget } from '../../shared/stay';
import { addDays, ymd } from '../roomStatus';

const TIERS = ['A', 'B', 'C'];
const placeName = (p: CatalogResort) => [p.name, p.location].filter(Boolean).join(', ');
interface Search {
  resortId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  rooms: number;
  tier: string;
  /** For all rooms and nights, with GST. */
  budget: Budget;
}

/** The property's own photo once it has one; until then the room that looks best behind white text. */
function heroPhoto(property: CatalogResort | undefined): string | undefined {
  const rooms = property?.rooms ?? [];
  return property?.images[0]?.url ?? rooms.find((r) => r.roomTypeId === 'exotic-cave-room')?.roomCoverUrl ?? rooms.find((r) => r.roomCoverUrl)?.roomCoverUrl;
}

function SuggestionCard({ suggestion: s, numbers, sheetRead, search, filter, room, best, picked }: { suggestion: Suggestion; /** The free rooms that have what was ticked. Empty when nothing was. */ numbers: string[]; /** The sheet was read, so a type without a number of free rooms is not in it. */ sheetRead: boolean; search: Search; filter: RoomFilter; room?: CatalogRoom; best: boolean; /** The category that the link to this page names. */ picked: boolean }) {
  const cover = room?.images[0]?.url ?? room?.roomCoverUrl;
  const nights = nightsOf(search);
  const outside = outsideBudget(s.total, search.budget);
  return (
    <li ref={picked ? showFoundRoom : undefined} className={`relative flex flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)] ${picked ? FOUND_ROOM : ''}`}>
      <div className="flex h-44 shrink-0 items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
        {cover ? <Photo src={cover} alt="" className="h-full w-full object-cover" /> : <PiBedDuotone aria-hidden className="h-10 w-10" />}
      </div>
      {best && <span className="absolute left-3 top-3 rounded-full bg-[#eef36b] px-3 py-1 text-xs text-[#141414]">Best for this budget</span>}
      <div className="flex flex-1 flex-col p-5">
        <FreeBadge free={s.free} unknownText={sheetRead ? 'Ask if free' : 'Check the sheet'} />
        <h3 className="text-lg font-semibold leading-snug">{s.name}</h3>
        <p className="mt-1 flex items-center gap-2 text-sm text-[var(--muted)]">
          <PiUsersThreeDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
          {room?.guestsText ?? `Up to ${count(s.maxGuests, 'guest')} in a room`}
        </p>
        {numbers.length > 0 && (
          <p className="mt-1 flex items-start gap-2 text-sm text-[var(--muted)]">
            <PiKeyDuotone aria-hidden className="mt-px h-[18px] w-[18px] shrink-0" />
            {numbers.join(', ')}
          </p>
        )}
        <div className="mt-auto pt-4">
          <dl className="flex items-baseline justify-between gap-3 border-t border-[var(--field-border)] pt-4 tabular-nums">
            <dt className="text-sm text-[var(--muted)]">Price for {search.rooms > 1 && `${count(search.rooms, 'room')}, `}{count(nights, 'night')}</dt>
            <dd className="text-2xl font-bold">{inr(s.total)}</dd>
          </dl>
          {outside !== 0 && (
            <p className="mt-3 text-sm text-[var(--muted)]">{outside > 0 ? `${inr(outside)} above the budget` : `${inr(-outside)} below the budget`}</p>
          )}
        </div>
        <Link
          to={`/admin/resorts/${search.resortId}?${new URLSearchParams({ room: s.roomTypeId, checkIn: search.checkIn, checkOut: search.checkOut, ...filterToLink(filter) })}`}
          aria-label={`View rooms, ${s.name}`}
          className="mt-4 flex min-h-11 w-full items-center justify-center rounded-full bg-[var(--primary)] px-4 text-sm text-[var(--on-primary)] hover:bg-[var(--primary-hover)]"
        >
          View rooms
        </Link>
      </div>
    </li>
  );
}

type Stay = Omit<Search, 'tier' | 'budget'>;

/** Prices for a stay, from the same list as the Pricing page. Shared by the budget suggestions and the results. */
function useQuote({ resortId, checkIn, checkOut, adults, children, rooms }: Stay, enabled = true) {
  const party = guestsPerRoom(adults, children, rooms);
  const quoteQ = useQuery({
    queryKey: ['admin-quote', resortId, checkIn, checkOut, party.adults, party.children],
    queryFn: () => pricingApi.getTierQuote({ resortId, checkIn, checkOut, guests: party.adults + party.children, ...party }),
    enabled,
    retry: false,
  });
  return { party, quoteQ };
}

/** What every room type costs for the stay, free or full. */
function useStayTotals(stay: Stay, tier: string, ready: boolean, shown: CatalogRoom[]): number[] | 'loading' | null {
  const { quoteQ } = useQuote(stay, ready);
  if (!ready || quoteQ.isError) return null;
  if (quoteQ.isLoading) return 'loading';
  return (quoteQ.data ?? []).flatMap((q) => (q.tiers[tier] && shown.some((r) => r.roomTypeId === q.roomTypeId) ? q.tiers[tier].total * stay.rooms : []));
}

function Results({ search, catalog, pickedType, roomType, filter }: { search: Search; catalog: CatalogRoom[]; pickedType: string | null; roomType: string; filter: RoomFilter }) {
  const { checkIn, checkOut, tier, rooms, budget } = search;
  const { party, quoteQ } = useQuote(search);
  const statusQ = useQuery({
    queryKey: ['room-status', checkIn, checkOut],
    queryFn: () => pricingApi.getRoomStatus({ checkIn, checkOut }),
    refetchInterval: 60_000,
    retry: false,
  });
  // The search panel fills the first screen, so the answer is brought into view once it is there.
  const heading = useRef<HTMLElement>(null);
  const loading = quoteQ.isLoading || statusQ.isLoading;
  useEffect(() => {
    if (!loading) heading.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [loading, search]);
  if (loading) return <PhotoCardsSkeleton label="Finding rooms" />;
  if (quoteQ.isError) {
    return <Message alert>{(quoteQ.error as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Prices could not be loaded. Please try again.'}</Message>;
  }

  // A reading that could not be refreshed may be out of date, so it is not used.
  const sheet = statusQ.isError ? undefined : statusQ.data;
  const filtering = isFiltering(filter);
  const inSheet = new Map((sheet?.categories ?? []).flatMap((c) => c.rooms).map((r) => [r.key, r]));
  const ofType = roomsOfType(catalog, roomType);
  const oneType = ofType.length < catalog.length;
  // The sheet may say more about a room than the catalogue: its note on the AC.
  const wanted = ofType.filter((r) => anyWanted(r.units?.map((u) => inSheet.get(u.key) ?? u), filter));
  const quotes = (quoteQ.data ?? []).filter((q) => (!oneType && !filtering) || wanted.some((r) => r.roomTypeId === q.roomTypeId));
  const status = sheet && filtering ? { ...sheet, categories: sheet.categories.map((c) => ({ ...c, rooms: c.rooms.filter((r) => hasWanted(r, filter)) })) } : sheet;
  const numbersOf = (roomTypeId: string) =>
    filtering ? (status?.categories ?? []).flatMap((c) => c.rooms).flatMap((r) => (r.roomTypeId === roomTypeId && r.nights.every((n) => n === 'free') ? withoutAcNote(r.code) : [])) : [];
  const { inBudget, nearest, full } = suggestRooms(quotes, status, { tier, rooms, budget });
  const shown = inBudget.length > 0 ? inBudget : nearest.slice(0, 3);
  const guests = count(search.adults, 'adult') + (search.children ? `, ${count(search.children, 'child', 'children')}` : '');
  return (
    <section ref={heading} aria-live="polite" className="scroll-mt-28">
      <h2 className="text-2xl text-[var(--ink)]">
        {inBudget.length > 0
          ? `${count(inBudget.length, 'category', 'categories')} ${budgetText(budget)}`
          : shown.length > 0
            ? `Nothing ${budgetText(budget)}. These are the closest`
            : 'No rooms found'}
      </h2>
      <p className="mb-4 mt-1 text-sm text-[var(--muted)]">
        {shortDate(checkIn)} to {shortDate(checkOut)}, {guests}, {count(rooms, 'room')}{filtering && `, ${filterText(filter)}`}, tier {tier} prices with GST
      </p>
      {statusQ.isError && <p role="alert" className="mb-4 rounded-2xl bg-amber-100 px-4 py-3 text-sm text-amber-900">The Google Sheet could not be read for these dates, so free rooms are not known. Check the sheet before you promise a room.</p>}
      {shown.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4">
          {shown.map((s, i) => (
            <SuggestionCard key={s.roomTypeId} suggestion={s} numbers={numbersOf(s.roomTypeId)} sheetRead={!statusQ.isError} search={search} filter={filter} room={catalog.find((r) => r.roomTypeId === s.roomTypeId)} best={i === 0 && budget.to != null && inBudget.length > 0} picked={s.roomTypeId === pickedType} />
          ))}
        </ul>
      ) : (
        <Message>
          {full.length > 0 ? 'The rooms that fit are taken on these dates. Try other dates.' : filtering ? 'No room for these guests is known to have everything you chose. Change a choice and look again.' : `No category takes ${count(party.adults + party.children, 'guest')} in one room on these dates. Try more rooms${oneType ? ' or another room type' : ''}.`}
        </Message>
      )}
      {full.length > 0 && (
        <p className="mt-4 text-sm text-[var(--muted)]">
          Not enough free rooms: {full.map((s) => s.name).join(', ')}
        </p>
      )}
    </section>
  );
}

/**
 * Admin booking search: dates, guests and a budget in, rooms to suggest out. It does not book: the
 * server lets only agencies and agents create bookings.
 */
export function QuickBookingPage() {
  const today = ymd(new Date());
  // A link from a room's availability check brings the property, its category and the dates.
  const [params] = useSearchParams();
  const linkedProperty = params.get('property') ?? '';
  const inLink = stayInLink(params);
  const linkedStay = linkedProperty && inLink && inLink.checkIn >= today ? inLink : null;
  const [pickedProperty, setPickedProperty] = useState(linkedProperty);
  const [checkIn, setCheckIn] = useState(linkedStay?.checkIn ?? today);
  const [checkOut, setCheckOut] = useState(linkedStay?.checkOut ?? addDays(today, 1));
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [rooms, setRooms] = useState(1);
  const [tier, setTier] = useState('A');
  const [roomType, setRoomType] = useState(ALL_TYPES);
  const [filter, setFilter] = useState(NO_FILTER);
  const [budgetChoice, setBudgetChoice] = useState(NO_BUDGET);
  const [problem, setProblem] = useState('');
  const [search, setSearch] = useState<Search | null>(
    linkedStay && { resortId: linkedProperty, ...linkedStay, adults: 2, children: 0, rooms: 1, tier: 'A', budget: toBudget(NO_BUDGET) },
  );

  const catalogQ = useQuery({ queryKey: ['admin-catalog'], queryFn: pricingApi.getAdminCatalog });
  const properties = catalogQ.data?.resorts ?? [];
  const resortId = pickedProperty || properties[0]?.id || '';
  const property = properties.find((p) => p.id === resortId);
  const ready = !!resortId && checkIn >= today && checkOut > checkIn && Math.ceil((adults + children) / rooms) <= 20;
  const typeRooms = roomsOfType(property?.rooms ?? [], roomType);
  const stayTotals = useStayTotals({ resortId, checkIn, checkOut, adults, children, rooms }, tier, ready, typeRooms.filter((r) => anyWanted(r.units, filter)));

  /** Every room needs an adult, so the number of rooms follows the adults down. */
  const changeAdults = (n: number) => {
    setAdults(n);
    if (rooms > n) setRooms(n);
  };

  /** Back to the form as it first opens, without results. */
  const clear = () => {
    setPickedProperty('');
    setRoomType(ALL_TYPES);
    setCheckIn(today);
    setCheckOut(addDays(today, 1));
    setAdults(2);
    setChildren(0);
    setRooms(1);
    setTier('A');
    setFilter(NO_FILTER);
    setBudgetChoice(NO_BUDGET);
    setProblem('');
    setSearch(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Search = { resortId, checkIn, checkOut, adults, children, rooms, tier, budget: toBudget(budgetChoice) };
    const wrong = !resortId
      ? 'Properties are not loaded yet. Try again in a moment.'
      : !checkIn || checkIn < today || !(checkOut > checkIn)
        ? 'Choose a check-out date after check-in.'
        : Math.ceil((adults + children) / rooms) > 20
          ? 'That is too many guests for one room. Add more rooms.'
          : budgetProblem(next.budget);
    setProblem(wrong);
    setSearch(wrong ? null : next);
  };

  return (
    <AppShell>
      <PageHeader title="Quick Booking" subtitle="Enter the stay and the budget to see which rooms to suggest." />

      <SearchHero
        photo={heroPhoto(property)}
        place={<p className="min-h-6 text-base font-bold">{property && placeName(property)}</p>}
      >
        <form onSubmit={submit} noValidate className="m-3 rounded-[24px] bg-[var(--surface)] p-2 font-bold sm:m-6 sm:p-3">
          {/* On a wide screen the budget is the third column, beside the boxes and the questions below them. */}
          <div className="grid gap-x-8 gap-y-6 px-3 pb-3 pt-3 sm:px-4 sm:pt-4 lg:grid-cols-2 xl:grid-cols-3 xl:grid-rows-[auto_auto_1fr]">
            <ChoiceBox label="Property" value={resortId} onChange={setPickedProperty}>
              {properties.length === 0 && <option value="">{catalogQ.isError ? 'Not loaded' : 'Loading...'}</option>}
              {properties.map((p) => <option key={p.id} value={p.id}>{placeName(p)}</option>)}
            </ChoiceBox>
            {/* Keeps its place in the grid when the property has no room types. */}
            <div className="max-xl:empty:hidden [&>*]:h-full"><RoomTypeBox rooms={property?.rooms ?? []} value={roomType} onChange={setRoomType} /></div>
            <Question icon={PiCalendarBlank} title="When is the stay?">
              <StayDates value={{ checkIn, checkOut }} min={today} onChange={(stay) => { setCheckIn(stay.checkIn); setCheckOut(stay.checkOut); }} />
            </Question>

            <Question icon={PiUsersThree} title="How many people?">
              <div className="divide-y divide-[var(--field-border)] rounded-2xl border border-[var(--field-border)]">
                <Counter label="Adults" value={adults} min={1} max={60} onChange={changeAdults} />
                <Counter label="Children" value={children} min={0} max={60} onChange={setChildren} />
                <Counter label="Rooms needed" value={rooms} min={1} max={adults} onChange={setRooms} />
              </div>
            </Question>

            <RoomFilters rooms={typeRooms.flatMap((r) => r.units ?? [])} value={filter} onChange={setFilter} className="lg:col-span-2" />

            <Question icon={PiWallet} title="What is the budget?" className="xl:col-start-3 xl:row-span-3 xl:row-start-1">
              <BudgetFields
                value={budgetChoice}
                totals={stayTotals}
                noneText={isFiltering(filter) ? 'No room for these guests is known to have everything you chose.' : undefined}
                onChange={setBudgetChoice}
              />
            </Question>
          </div>

          <div className="mx-3 mt-1 flex flex-col gap-4 border-t border-[var(--field-border)] py-4 sm:mx-4 md:flex-row md:items-center md:justify-between">
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <legend className="float-left text-base text-[var(--ink)]">Show prices for</legend>
              <div className="inline-flex rounded-full bg-[var(--inner)] p-1">
                {TIERS.map((t) => (
                  <label key={t} className={`flex h-10 cursor-pointer items-center justify-center rounded-full px-5 text-base transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--accent)] ${tier === t ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--ink)]'}`}>
                    <input type="radio" name="tier" value={t} checked={tier === t} onChange={() => setTier(t)} className="sr-only" />
                    Tier {t}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex items-center gap-3">
              <button type="button" onClick={clear} className="min-h-11 rounded-full border border-[var(--field-border)] px-8 text-base text-[var(--ink)] transition-colors hover:bg-[var(--inner)]">
                Clear
              </button>
              <button type="submit" className="min-h-11 flex-1 rounded-full bg-[var(--primary)] px-8 text-base text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)] sm:px-12 md:flex-none">
                Find rooms
              </button>
            </div>
          </div>
          {problem && <p role="alert" className="px-4 pb-4 text-base text-[#c4262c] dark:text-[#ff9a9d]">{problem}</p>}
        </form>
      </SearchHero>

      {catalogQ.isError ? (
        <Message alert>Properties could not be loaded. Refresh the page and try again.</Message>
      ) : (
        search && <Results search={search} pickedType={params.get('category')} roomType={roomType} filter={filter} catalog={properties.find((p) => p.id === search.resortId)?.rooms ?? []} />
      )}
    </AppShell>
  );
}
