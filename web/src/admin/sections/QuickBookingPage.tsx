import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiCaretLeft, PiMagnifyingGlass, PiArrowRightBold, PiBedDuotone, PiKeyDuotone, PiMagnifyingGlassBold, PiSlidersHorizontalBold, PiUsersThreeDuotone, PiXBold } from 'react-icons/pi';
import { AppShell } from '../../components/layout/AppShell';
import { inr } from '../../components/ui/kit';
import { Link, useSearchParams } from '../../lib/router';
import { PhotoCardsSkeleton } from '../../components/ui/PageSkeletons';
import { Skeleton } from '../../components/ui/Skeleton';
import { FreeBadge } from '../../shared/FreeBadge';
import { Photo } from '../../shared/Photo';
import { FOUND_ROOM, showFoundRoom } from '../../shared/roomSearch';
import * as pricingApi from '../../api/pricing.api';
import type { CatalogResort, CatalogRoom } from '../../api/pricing.api';
import { ALL_TYPES, groupBySegment, roomsOfType } from '../roomSegments';
import { RoomFilters } from '../../shared/RoomFilters';
import { NO_FILTER, anyWanted, filterText, filterToLink, hasWanted, isFiltering, type RoomFilter } from '../../shared/roomFacts';
import { withoutAcNote } from '../../shared/AcBadge';
import { guestsPerRoom, outsideBudget, suggestRooms, type Budget, type Suggestion } from '../roomSuggestions';
import { StayDates } from '../../shared/StayDates';
import { BudgetFields, Message } from '../../shared/StaySearch';
import { NO_BUDGET, budgetProblem, budgetText, count, nightsOf, shortDate, stayInLink, toBudget } from '../../shared/stay';
import { addDays, ymd } from '../roomStatus';
import { propertyPhotos } from '../property';
import { SortButton, sortByPrice, type SortOrder } from '../../shared/SortButton';
import { NoRooms, PhoneCounter, PropertyPicker, Step, TypeTabs } from '../../shared/QuickSearch';

const TIERS = ['A', 'B', 'C'];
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


function SuggestionCard({ suggestion: s, numbers, sheetRead, search, filter, room, best, picked }: { suggestion: Suggestion; /** The free rooms that have what was ticked. Empty when nothing was. */ numbers: string[]; /** The sheet was read, so a type without a number of free rooms is not in it. */ sheetRead: boolean; search: Search; filter: RoomFilter; room?: CatalogRoom; best: boolean; /** The category that the link to this page names. */ picked: boolean }) {
  const cover = room?.images[0]?.url ?? room?.roomCoverUrl;
  const nights = nightsOf(search);
  const outside = outsideBudget(s.total, search.budget);
  return (
    <li ref={picked ? showFoundRoom : undefined} className={`relative flex flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)] ${picked ? FOUND_ROOM : ''}`}>
      <div className="flex h-72 shrink-0 items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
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
          className="mt-4 flex min-h-11 w-full items-center justify-center rounded-full bg-[var(--primary)] px-4 text-sm text-[var(--on-primary)] after:absolute after:inset-0 hover:bg-[var(--primary-hover)]"
        >
          View rooms
        </Link>
      </div>
    </li>
  );
}

type Stay = Omit<Search, 'tier' | 'budget'>;


/** The property's room categories in a row to swipe, each opening its rooms. */
/** One strip per room group of every property, the chosen property first, like the rows of a travel app. */
function RoomStrips({ properties, firstId }: { properties: CatalogResort[]; firstId?: string }) {
  const ordered = [...properties].sort((a, b) => Number(b.id === firstId) - Number(a.id === firstId));
  return (
    <>
      {ordered.map((p) => <RoomStrip key={p.id} property={p} title={`Stay at ${p.name}`} rooms={p.rooms} />)}
    </>
  );
}

function RoomStrip({ property, title, rooms }: { property: CatalogResort; title: string; rooms: CatalogResort['rooms'] }) {
  if (rooms.length === 0) return null;
  const path = `/admin/resorts/${encodeURIComponent(property.id)}`;
  return (
    <section aria-label={title} className="mt-8">
      <Link to={path} className="mb-3 flex items-center justify-between gap-3 text-[var(--ink)]">
        <h2 className="text-lg font-bold">{title}</h2>
        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--inner)]"><PiArrowRightBold className="h-4 w-4" /></span>
      </Link>
      <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:none]">
        {rooms.map((r) => {
          const cover = r.images[0]?.url ?? r.roomCoverUrl;
          return (
            <li key={r.roomTypeId} className="w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-[22%] xl:w-[17%]">
              <Link to={`${path}?${new URLSearchParams({ room: r.roomTypeId })}`} className="block text-[var(--ink)]">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-[20px] bg-[var(--line)] text-[var(--muted)]">
                  {cover ? <Photo src={cover} alt="" sizes="45vw" className="h-full w-full object-cover" /> : <PiBedDuotone aria-hidden className="h-8 w-8" />}
                </div>
                <p className="mt-2 truncate text-sm font-bold">{r.roomTypeName}</p>
                <p className="truncate text-xs text-[var(--muted)]">{r.tierRates?.A ? `From ${inr(r.tierRates.A)} a night` : (r.guestsText ?? '')}</p>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The room strip's shape while the properties load. */
function RoomStripSkeleton() {
  return (
    <div role="status" aria-label="Loading rooms" className="mt-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-9 w-9 rounded-full" />
      </div>
      <div className="flex gap-3 overflow-hidden pb-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="w-[44%] shrink-0 sm:w-[30%] lg:w-[22%] xl:w-[17%]">
            <Skeleton className="aspect-square w-full rounded-[20px]" />
            <Skeleton className="mt-2 h-4 w-3/4" />
            <Skeleton className="mt-1.5 h-3 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}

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

function Results({ search, catalog, pickedType, roomType, filter, sortOrder }: { search: Search; catalog: CatalogRoom[]; pickedType: string | null; roomType: string; filter: RoomFilter; sortOrder: SortOrder }) {
  const { checkIn, checkOut, tier, rooms, budget } = search;
  const { quoteQ } = useQuote(search);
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
  const shown = sortByPrice(inBudget.length > 0 ? inBudget : nearest.slice(0, 3), sortOrder, (r) => r.total);
  const guests = count(search.adults, 'adult') + (search.children ? `, ${count(search.children, 'child', 'children')}` : '');
  return (
    <section ref={heading} aria-live="polite" className="mt-6 scroll-mt-28 md:mt-0">
      <h2 className="text-2xl !leading-tight text-[var(--ink)]">
        {inBudget.length > 0
          ? `${count(inBudget.length, 'category', 'categories')} ${budgetText(budget)}`
          : shown.length > 0
            ? `Nothing ${budgetText(budget)}. These are the closest`
            : 'No rooms found'}
      </h2>
      <p className="mb-4 mt-0 text-sm md:mt-1 text-[var(--muted)]">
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
        <NoRooms text={full.length > 0 ? 'All matching rooms are taken. Try other dates.' : filtering ? 'No room has everything you chose. Try fewer choices.' : 'No room fits this many guests. Try more rooms.'} />
      )}
    </section>
  );
}

/**
 * Admin booking search: dates, guests and a budget in, rooms to suggest out. It does not book: the
 * server lets only agencies and agents create bookings.
 */
const NO_PROPERTY = 'Choose a property first.';

export function QuickBookingPage() {
  const today = ymd(new Date());
  // A link from a room's availability check brings the property, its category and the dates.
  const [params] = useSearchParams();
  // The order of the results, from the Sort button.
  const [sortOrder, setSortOrder] = useState<SortOrder>('recommended');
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
  const [sheetOpen, setSheetOpen] = useState(false);
  const [step, setStep] = useState('where');
  /** The phone pop-up shows either the search (where, when, who) or the filters. */
  const [sheetMode, setSheetMode] = useState<'search' | 'filters'>('search');
  useEffect(() => {
    if (!sheetOpen) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', onKey); };
  }, [sheetOpen]);
  const [search, setSearch] = useState<Search | null>(
    linkedStay && { resortId: linkedProperty, ...linkedStay, adults: 2, children: 0, rooms: 1, tier: 'A', budget: toBudget(NO_BUDGET) },
  );

  const catalogQ = useQuery({ queryKey: ['admin-catalog'], queryFn: pricingApi.getAdminCatalog });
  const properties = catalogQ.data?.resorts ?? [];
  const resortId = pickedProperty || properties[0]?.id || '';
  const property = properties.find((p) => p.id === resortId);
  /** The property the search is for: one picked, or the only one there is. */
  const chosenProperty = properties.length === 1 ? properties[0].id : properties.some((p) => p.id === pickedProperty) ? pickedProperty : '';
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

  // With results on screen the page has its own top bar (back, the stay, filters), so the portal bar hides on a phone.
  useEffect(() => {
    if (!search) return;
    document.body.dataset.ownTopbar = '';
    return () => {
      delete document.body.dataset.ownTopbar;
    };
  }, [search]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Search = { resortId, checkIn, checkOut, adults, children, rooms, tier, budget: toBudget(budgetChoice) };
    const wrong = !resortId
      ? 'Properties are not loaded yet. Try again in a moment.'
      : !chosenProperty
      ? NO_PROPERTY
      : !checkIn || checkIn < today || !(checkOut > checkIn)
        ? 'Choose a check-out date after check-in.'
        : Math.ceil((adults + children) / rooms) > 20
          ? 'That is too many guests for one room. Add more rooms.'
          : budgetProblem(next.budget);
    setProblem(wrong);
    const at = problemStep(wrong);
    if (at === 'where' || at === 'when' || at === 'who') setStep(at);
    setSearch(wrong ? null : next);
    if (!wrong) setSheetOpen(false);
  };

  // The parts of the form, laid out as one panel on a wide screen and as steps on a phone.
  const dates = <StayDates value={{ checkIn, checkOut }} min={today} onChange={(stay) => { setCheckIn(stay.checkIn); setCheckOut(stay.checkOut); }} />;
  const roomFilters = (className?: string) => <RoomFilters rooms={typeRooms.flatMap((r) => r.units ?? [])} value={filter} onChange={setFilter} className={className} />;
  const budget = (
    <BudgetFields
      value={budgetChoice}
      totals={stayTotals}
      noneText={isFiltering(filter) ? 'No room for these guests is known to have everything you chose.' : undefined}
      onChange={setBudgetChoice}
    />
  );
  const tiers = (
    <div className="inline-flex rounded-full bg-[var(--inner)] p-1">
      {TIERS.map((t) => (
        <label key={t} className={`flex h-10 cursor-pointer items-center justify-center rounded-full px-5 text-base transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--accent)] ${tier === t ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--ink)]'}`}>
          <input type="radio" name="tier" value={t} checked={tier === t} onChange={() => setTier(t)} className="sr-only" />
          Tier {t}
        </label>
      ))}
    </div>
  );
  /** The step a problem belongs to, so it can be shown right under that step. */
  function problemStep(p: string): string | undefined {
    if (!p) return undefined;
    if (p === NO_PROPERTY) return 'where';
    if (p.startsWith('Choose a check-out')) return 'when';
    if (p.startsWith('That is too many guests')) return 'who';
    if (p === budgetProblem(toBudget(budgetChoice))) return 'budget';
    return undefined;
  }
  const problemLine = problem && <p role="alert" className="px-4 pb-4 text-base text-[#c4262c] dark:text-[#ff9a9d]">{problem}</p>;

  const guestText = count(adults, 'adult') + (children ? `, ${count(children, 'child', 'children')}` : '');
  const chosenBudget = toBudget(budgetChoice);
  const budgetSummary = chosenBudget.ranges || chosenBudget.from != null || chosenBudget.to != null ? budgetText(chosenBudget).replace(/^./, (c) => c.toUpperCase()) : 'Any budget';
  const steps: { id: string; label: string; title: string; summary: string; body: ReactNode }[] = [
    { id: 'where', label: 'Where', title: 'Where?', summary: (chosenProperty && property?.name) || 'Choose', body: <PropertyPicker properties={properties.map((p) => ({ id: p.id, name: p.name, location: p.location, photo: propertyPhotos(p)[0], categories: p.rooms.length }))} value={chosenProperty} onChange={(id) => { setPickedProperty(id); setProblem(''); setStep('when'); }} /> },
    { id: 'when', label: 'When', title: 'When is the stay?', summary: `${shortDate(checkIn)} – ${shortDate(checkOut)}`, body: dates },
    {
      id: 'who',
      label: 'Who',
      title: 'Who?',
      summary: `${guestText} · ${count(rooms, 'room')}`,
      body: (
        <div className="divide-y divide-[var(--line)]">
          <PhoneCounter label="Adults" hint="Ages 13 or above" value={adults} min={1} max={60} onChange={changeAdults} />
          <PhoneCounter label="Children" hint="Ages 12 or below" value={children} min={0} max={60} onChange={setChildren} />
          <PhoneCounter label="Rooms" hint="Rooms needed" value={rooms} min={1} max={adults} onChange={setRooms} />
        </div>
      ),
    },
    { id: 'rooms', label: 'Room choices', title: 'Room choices', summary: isFiltering(filter) ? filterText(filter) : 'Any', body: roomFilters() },
    { id: 'budget', label: 'Budget', title: 'What is the budget?', summary: budgetSummary, body: budget },
    { id: 'tier', label: 'Prices', title: 'Show prices for', summary: `Tier ${tier}`, body: tiers },
  ];
  const shownSteps = steps.filter((st, i) => (sheetMode === 'search' ? i < 3 : i >= 3) && (st.id !== 'rooms' || typeRooms.some((r) => (r.units?.length ?? 0) > 0)));
  const problemAt = problemStep(problem);
  const filterCount = [isFiltering(filter), budgetSummary !== 'Any budget', tier !== 'A'].filter(Boolean).length;
  const searchSummary = search ? `${shortDate(search.checkIn)} – ${shortDate(search.checkOut)} · ${count(search.adults + search.children, 'guest')}` : null;

  return (
    <AppShell>
        <>
          <h1 className={`!leading-tight text-[var(--ink)] ${search ? "sr-only lg:not-sr-only lg:mb-5" : "mb-4 md:mb-5"}`}>Quick Booking</h1>
          <div className={`mx-auto flex max-w-2xl items-center gap-2 ${search ? 'z-30 bg-[var(--canvas)] max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:h-[76px] max-md:px-3 max-md:bg-[#e8eaee] max-md:shadow-[0_1px_0_rgba(0,0,0,0.05)] dark:max-md:bg-[#1c1d21] md:sticky md:top-0 md:py-4' : ''}`}>
          {search ? (
            <div className="flex h-[58px] min-w-0 flex-1 items-center rounded-[22px] bg-[var(--surface)] shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
              <button type="button" aria-label="Back" onClick={() => { setSearch(null); window.scrollTo({ top: 0 }); }} className="flex h-full w-11 shrink-0 items-center justify-center rounded-l-[22px] pl-1.5 text-[var(--ink)] transition-colors hover:bg-[var(--inner)]">
                <PiCaretLeft aria-hidden className="h-6 w-6" />
              </button>
              <button type="button" onClick={() => { setSheetMode('search'); setStep('where'); setSheetOpen(true); }} aria-label="Change the search" className="flex h-full min-w-0 flex-1 items-center gap-1 rounded-r-[22px] pr-1 text-left">
                <span className="min-w-0 flex-1 pl-1">
                  <span className="block truncate text-[13px] font-bold leading-[18px] md:text-base md:leading-6 text-[var(--ink)]">{properties.find((p) => p.id === search.resortId)?.name ?? 'Your search'}</span>
                  {searchSummary && <span className="block truncate text-[11px] leading-4 md:text-sm md:leading-5 text-[var(--muted)]">{searchSummary}</span>}
                </span>
                <span aria-hidden className="h-9 w-px shrink-0 bg-black/15 dark:bg-white/20" />
                <span aria-hidden className="flex h-10 w-11 shrink-0 items-center justify-center text-[var(--ink)]"><PiMagnifyingGlass className="h-6 w-6" /></span>
              </button>
            </div>
          ) : (
          <button type="button" onClick={() => { setSheetMode('search'); setStep('where'); setSheetOpen(true); }} className="flex min-h-14 min-w-0 flex-1 items-center justify-center gap-3 rounded-full border border-[var(--line)] bg-[var(--surface)] px-5 text-[var(--ink)]">
            <PiMagnifyingGlassBold aria-hidden className="h-5 w-5 shrink-0" />
            <span className="block truncate text-base font-bold">Start your search</span>
          </button>
          )}
            <button type="button" onClick={() => { setSheetMode('filters'); setSheetOpen(true); }} aria-label="Filters" className={search ? 'relative flex h-[58px] w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-[18px] bg-[var(--surface)] text-[var(--ink)] shadow-[0_2px_8px_rgba(0,0,0,0.06)] transition-colors hover:bg-[var(--inner)]' : 'relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'}>
              <PiSlidersHorizontalBold aria-hidden className="h-5 w-5" />
              {search && <span className="text-[11px] font-bold leading-none md:text-xs">Filters</span>}
              {filterCount > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--primary)] px-1 text-[11px] font-bold text-[var(--on-primary)]">{filterCount}</span>}
            </button>
            {search && <SortButton value={sortOrder} onChange={setSortOrder} />}
          </div>
          {!search && <RoomStrips properties={properties} firstId={resortId} />}
          {!search && catalogQ.isLoading && <RoomStripSkeleton />}
          {sheetOpen && (
            <div className="fixed inset-0 z-[60] flex items-end bg-black/45 backdrop-blur-sm md:items-center md:justify-center md:p-6">
            <div role="dialog" aria-modal="true" aria-label="Find rooms" className="portal flex h-[calc(100dvh-40px)] w-full flex-col overflow-hidden rounded-t-[28px] md:h-auto md:max-h-[calc(100dvh-48px)] md:max-w-[560px] md:rounded-[28px] bg-[var(--canvas)] motion-safe:animate-[sheet-up_.28s_cubic-bezier(0.22,1,0.36,1)]">
              <div className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-4 md:pt-7">
                <h2 className="sr-only">Find rooms</h2>
                <span aria-hidden className="w-9 shrink-0" />
                {sheetMode === 'filters' ? <p className="flex-1 text-center text-lg font-bold text-[var(--ink)]">Filters</p> : (property?.rooms.length ?? 0) > 0 && groupBySegment(property!.rooms).length > 1 ? <TypeTabs rooms={property!.rooms} value={roomType} onChange={setRoomType} /> : <p className="flex-1 text-center text-lg font-bold text-[var(--ink)]">Find rooms</p>}
                <button type="button" onClick={() => setSheetOpen(false)} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#d93036] text-white">
                  <PiXBold className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pb-4 md:pb-6 md:pt-2">
                  {shownSteps.map((st) => (
                    <Step key={st.id} label={st.label} title={st.title} summary={st.summary} open={sheetMode === 'filters' || step === st.id} onOpen={() => setStep(st.id)} error={st.id === problemAt ? problem : undefined}>{st.body}</Step>
                  ))}
                </div>
                {!shownSteps.some((st) => st.id === problemAt) && problemLine}
                <div className="flex shrink-0 items-center justify-between gap-4 px-5 py-3 pb-[max(16px,env(safe-area-inset-bottom))] md:pb-7">
                  <button type="button" onClick={clear} className="min-h-11 text-base font-bold text-[var(--ink)] underline underline-offset-4">Clear all</button>
                  <button type="submit" className="flex min-h-12 items-center gap-2 rounded-full bg-[var(--primary)] px-6 text-base font-bold text-[var(--on-primary)]">
                    <PiMagnifyingGlassBold aria-hidden className="h-5 w-5" />
                    Find rooms
                  </button>
                </div>
              </form>
            </div>
            </div>
          )}
        </>

      {catalogQ.isError ? (
        <Message alert>Properties could not be loaded. Refresh the page and try again.</Message>
      ) : (
        search && <Results search={search} pickedType={params.get('category')} roomType={roomType} filter={filter} sortOrder={sortOrder} catalog={properties.find((p) => p.id === search.resortId)?.rooms ?? []} />
      )}

    </AppShell>
  );
}
