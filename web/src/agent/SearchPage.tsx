import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../hooks/useAuth';
import { Button, Field, Input, PageHeader, Select, inr } from '../components/ui/kit';
import { Icons } from '../components/layout/icons';
import { PiArrowLeft, PiCaretDownBold, PiPencilSimpleBold, PiXBold, PiBedDuotone, PiCalendarBlank, PiKeyDuotone, PiUsersThree, PiUsersThreeDuotone, PiWallet, PiCheckCircleFill, PiPlusBold, PiCheckBold, PiTrashBold } from 'react-icons/pi';
import { outsideBudget, type Budget } from '../admin/roomSuggestions';
import { ALL_TYPES, groupBySegment, roomsOfType } from '../admin/roomSegments';
import { addDays, ymd } from '../admin/roomStatus';
import * as bookingApi from '../api/booking.api';
import * as couponsApi from '../api/coupons.api';
import type { BrowseRoom } from '../api/booking.api';
import type { FreeRoom, PriceLine, PricedRoomType, RatePlan } from '../types/booking';
import { formatDateRange } from '../shared/format';
import { PhotoCardsSkeleton } from '../components/ui/PageSkeletons';
import { FreeBadge } from '../shared/FreeBadge';
import { PhotoCarousel } from '../shared/PhotoCarousel';
import { RoomTags, RoomView, withoutAcNote } from '../shared/AcBadge';
import { CARD_OUTLINE_BUTTON, ShareButton } from '../shared/ShareRoom';
import { DownloadButton } from '../shared/DownloadAssets';
import { FOUND_ROOM, showFoundRoom } from '../shared/roomSearch';
import { RoomTypeBox } from '../shared/RoomTypeFilter';
import { RoomFilters } from '../shared/RoomFilters';
import { NO_FILTER, anyWanted, filterText, hasWanted, isFiltering } from '../shared/roomFacts';
import { StayDates } from '../shared/StayDates';
import { BudgetFields, ChoiceBox, Counter, Message, Question, SearchHero } from '../shared/StaySearch';
import { NO_BUDGET, budgetProblem, budgetText, count, hintClass, nightsOf, roomKey, roomName, shortDate, stayInLink, toBudget } from '../shared/stay';
import { showAlert } from '../lib/alerts';
import { OccStepper } from './OccStepper';
import { RoomAvailabilityModal } from './RoomAvailabilityModal';
import { AlertMessage } from '../components/ui/AlertMessage';

const PLAN_ORDER: RatePlan[] = ['EP', 'CP', 'MAP', 'AP'];

// Children older than this count as adults (matches the server's CHILD_RATE_MAX_AGE).
const CHILD_RATE_MAX_AGE = 4;
// Age a newly added child starts at: the oldest age that still counts as a child.
const DEFAULT_CHILD_AGE = CHILD_RATE_MAX_AGE;

/** Moves children older than CHILD_RATE_MAX_AGE into the adult count. */
function countOlderChildrenAsAdults<T extends { adults: number; children: number; childAges: number[] }>(o: T): T {
  const young = o.childAges.filter((a) => a <= CHILD_RATE_MAX_AGE);
  const older = o.childAges.length - young.length;
  if (older === 0) return o;
  return { ...o, adults: o.adults + older, children: young.length, childAges: young };
}
// Section headings inside the booking dialog.
/** Where the picked rooms are kept while the tab is open. */
const CART_KEY = 'search-book-cart';
const CHECKOUT_HEADING = 'text-lg font-bold text-[var(--ink)]';

/** The number of a checkout step, in a small dark circle. */

/** Problems with the lead-guest form, by field; empty when everything is filled in correctly. */
function leadGuestErrors(g: { name: string; phone: string; email: string; idType: string; idNumber: string }) {
  const errors: Partial<Record<keyof typeof g, string>> = {};
  if (g.name.trim().length < 2) errors.name = 'Enter the guest name';
  // Indian mobile: 10 digits starting 6–9, optionally written with +91 / 0 and spaces or dashes.
  const digits = g.phone.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
  if (!/^[6-9]\d{9}$/.test(digits)) errors.phone = 'Enter a 10-digit mobile number';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(g.email.trim())) errors.email = 'Enter a valid email';
  if (!g.idType) errors.idType = 'Choose an ID type';
  if (g.idNumber.replace(/\s/g, '').length < 4) errors.idNumber = 'Enter at least the last 4 characters';
  return errors;
}

const PLAN_LABEL: Record<RatePlan, string> = { EP: 'EP · Room only', CP: 'CP · Breakfast', MAP: 'MAP · Half board', AP: 'AP · Full board' };
const cheapestPlan = (rt: PricedRoomType): RatePlan => rt.plans.reduce((a, b) => (a.priceTotal <= b.priceTotal ? a : b)).plan;
const sortedPlans = (rt: PricedRoomType) => [...rt.plans].sort((a, b) => PLAN_ORDER.indexOf(a.plan) - PLAN_ORDER.indexOf(b.plan));

// Stay-date guardrails
const MAX_ADVANCE_DAYS = 365;
const MAX_STAY_NIGHTS = 30;
function datesOverlapStr(s1: string, e1: string, s2: string, e2: string): boolean {
  return s1 < e2 && e1 > s2;
}


interface Occupancy {
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  childAges: number[];
  extraBeds: number;
}

/** Rooms open for a stay, by roomKey, and the totals of the types that are full. `failed` are the properties that did not answer. */
interface StayRooms {
  avail: Record<string, PricedRoomType>;
  full: Record<string, number>;
  failed: string[];
}

async function findStayRooms(resortIds: string[], o: Occupancy): Promise<StayRooms> {
  const settled = await Promise.allSettled(
    resortIds.map((id) =>
      bookingApi.searchAvailability({ resortId: id, checkIn: o.checkIn, checkOut: o.checkOut, guests: o.adults + o.children, adults: o.adults, children: o.children, childAges: o.childAges, extraBeds: o.extraBeds }),
    ),
  );
  const avail: StayRooms['avail'] = {};
  const full: StayRooms['full'] = {};
  resortIds.forEach((id, i) => {
    const s = settled[i];
    if (s.status === 'rejected') return;
    for (const rt of s.value.roomTypes) avail[roomKey(id, rt.roomTypeId)] = rt;
    for (const rt of s.value.full) full[roomKey(id, rt.roomTypeId)] = rt.priceTotal;
  });
  return { avail, full, failed: resortIds.filter((_, i) => settled[i].status === 'rejected') };
}

/** The total of a room's cheapest plan, which is what a budget is compared with. */
const fromTotal = (rt: PricedRoomType) => Math.min(...rt.plans.map((p) => p.priceTotal));

interface CartLine {
  key: string;
  resortId: string;
  resortName: string;
  roomTypeId: string;
  roomTypeName: string;
  /** The room the agent picked, when rooms are known by number. The resort gets it as a request. */
  unit?: FreeRoom;
  plan: RatePlan;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  childAges: number[];
  extraBeds: number;
  nights: number;
  priceTotal: number;
  /** How priceTotal is made up, and its GST: part of priceTotal when `included`, else added by the invoice. */
  lines?: PriceLine[];
  gst?: { rate: number; amount: number; totalWithGst: number; included?: boolean };
  /** Its price with a coupon code, when a code lowers it. */
  withCoupon?: { priceTotal: number; gstAmount: number; totalWithGst: number };
  /** Most guests (adults + children) the room type sleeps. */
  maxOccupancy?: number;
  maxAdults?: number;
  maxChildren?: number;
}

const CARD_GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4';
const CARD_BUTTON = 'mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-[var(--primary)] px-4 text-sm font-bold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]';

/** e.g. "19 Dec to 20 Dec, 2 adults, 1 child, prices with GST" */
const stayText = (o: Occupancy) =>
  [
    `${shortDate(o.checkIn)} to ${shortDate(o.checkOut)}`,
    count(o.adults, 'adult'),
    ...(o.children ? [count(o.children, 'child', 'children')] : []),
    ...(o.extraBeds ? [count(o.extraBeds, 'extra bed')] : []),
    'prices with GST',
  ].join(', ');

function PriceRow({ label, amount }: { label: string; amount: number }) {
  return (
    <dl className="flex items-baseline justify-between gap-3 border-t border-[var(--field-border)] pt-4 tabular-nums">
      <dt className="text-sm text-[var(--muted)]">{label}</dt>
      <dd className="text-2xl font-bold">{inr(amount)}</dd>
    </dl>
  );
}

/** Photo, name and guest limit of a room type, or of one room of it (`unit`), with its price and button as children. */
function RoomCard({ room: r, unit, picked, place, best, badge, free, children }: { room: BrowseRoom; unit?: FreeRoom; /** The room that the link to this page names. */ picked?: boolean; place: boolean; best?: boolean; badge?: { text: string; tone: 'green' | 'amber' }; /** Free rooms of the category, shown in place of a badge. */ free?: number; children: ReactNode }) {
  const images = unit?.images.length ? unit.images : r.images;
  const name = unit ? roomName(withoutAcNote(unit.code)) : r.roomTypeName;
  return (
    <li ref={picked ? showFoundRoom : undefined} className={`relative flex flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)] ${picked ? FOUND_ROOM : ''}`}>
      <div className="relative flex h-44 shrink-0 items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
        {images.length > 0 ? <PhotoCarousel images={images} videos={unit?.videos} alt={name} /> : <PiBedDuotone aria-hidden className="h-10 w-10" />}
      </div>
      {best && <span className="absolute left-3 top-3 rounded-full bg-[#eef36b] px-3 py-1 text-xs text-[#141414]">Best for this budget</span>}
      {badge && <span className={`absolute right-3 top-3 rounded-full px-3 py-1 text-xs ${badge.tone === 'green' ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>{badge.text}</span>}
      <div className="flex flex-1 flex-col p-5">
        {free != null && <FreeBadge free={free} />}
        {unit ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 aria-label={name} className="flex items-center gap-2 text-3xl font-bold leading-tight tabular-nums">
                <PiKeyDuotone aria-hidden className="h-7 w-7 shrink-0" />
                {withoutAcNote(unit.code)}
              </h3>
              <RoomTags ac={unit.ac} pets={unit.pets} />
            </div>
            <p className="mb-2 mt-3 flex w-fit max-w-full items-center gap-2 rounded-full bg-[#eef36b] px-3 py-1.5 text-sm font-bold text-[#141414]">
              <PiBedDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
              {r.roomTypeName}
            </p>
          </>
        ) : (
          <h3 className="text-lg font-semibold leading-snug">{name}</h3>
        )}
        {place && <p className="mt-1 text-sm text-[var(--muted)]">{[r.resortName, r.location].filter(Boolean).join(', ')}</p>}
        {r.maxOccupancy > 0 && (
          <p className="mt-2 flex w-fit max-w-full items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-sm font-bold text-sky-900 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-100">
            <PiUsersThreeDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
            {r.guestsText ?? `Up to ${count(r.maxOccupancy, 'guest')} in a room${r.maxChildren ? ` (${count(r.maxChildren, 'child', 'children')} at most)` : ''}`}
          </p>
        )}
        {unit && <RoomView view={unit.view} />}
        <div className="mt-auto pt-4">
          {children}
          {unit && <DownloadButton resortId={r.resortId} roomTypeId={r.roomTypeId} room={unit.key} number={withoutAcNote(unit.code)} name={name} hasPhotos={unit.images.length > 0} className="mt-2" />}
          <ShareButton resortId={r.resortId} roomTypeId={r.roomTypeId} room={unit?.key} name={name} className="mt-2" />
        </div>
      </div>
    </li>
  );
}

export function SearchPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const myBookingsPath = user?.role === 'AGENT' ? '/agent/bookings' : '/agency/bookings';

  const { data: rooms = [], isLoading, error: roomsError } = useQuery({ queryKey: ['browse-rooms'], queryFn: bookingApi.browseRooms });

  const [searchParams, setSearchParams] = useSearchParams();
  // The chosen property, '' until one is chosen. A link to a category names its property.
  const [destination, setDestination] = useState(searchParams.get('category')?.split('::')[0] ?? '');
  const [roomType, setRoomType] = useState(ALL_TYPES);
  // 'all', or the roomKey of one category.
  const [category, setCategory] = useState(searchParams.get('category') ?? 'all');
  const [searchText, setSearchText] = useState(searchParams.get('search') ?? '');

  useEffect(() => {
    const q = searchParams.get('search');
    if (q != null) {
      setSearchText(q);
    }
  }, [searchParams]);
  const today = ymd(new Date());
  const linkedStay = stayInLink(searchParams);
  const firstOcc: Occupancy = { checkIn: today, checkOut: addDays(today, 1), adults: 2, children: 0, childAges: [], extraBeds: 0 };
  const [occ, setOcc] = useState<Occupancy>({ ...firstOcc, ...linkedStay });
  const [filter, setFilter] = useState(NO_FILTER);
  const filtering = isFiltering(filter);
  const [budgetChoice, setBudgetChoice] = useState(NO_BUDGET);
  const [problem, setProblem] = useState('');

  // Availability result
  const [searched, setSearched] = useState<{ occ: Occupancy; resortIds: string[]; budget: Budget; avail: StayRooms['avail']; unchecked: string[] } | null>(null);
  // The roomKey of the category whose rooms are shown. Until one is opened, the answer is a list of categories.
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const resultsRef = useRef<HTMLElement>(null);
  // After a search the form is folded away; Edit brings it back with the same answers.
  const [editingSearch, setEditingSearch] = useState(false);
  const [sheet, setSheet] = useState<null | 'budget' | 'type' | 'category' | 'features'>(null);
  const [sheetProblem, setSheetProblem] = useState('');
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheet(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);
  const [searching, setSearching] = useState(false);
  // The room whose live availability is being checked in its own window.
  const [checkingRoom, setCheckingRoom] = useState<BrowseRoom | null>(null);
  const [chosenPlan, setChosenPlan] = useState<Record<string, RatePlan>>({});
  const [notice, setNotice] = useState<string | null>(null);
  /** The room just added, shown inside the booking dialog (a pop-up would cover the dialog). */
  const [justAdded, setJustAdded] = useState<string | null>(null);

  // Cart / checkout
  const [cart, setCart] = useState<CartLine[]>([]);
  // The picked rooms outlive a reload of the page (this tab only).
  const cartLoaded = useRef(false);
  useEffect(() => {
    if (!cartLoaded.current) {
      cartLoaded.current = true;
      try {
        const saved = JSON.parse(sessionStorage.getItem(CART_KEY) ?? '[]') as CartLine[];
        if (Array.isArray(saved) && saved.length) setCart(saved);
      } catch {
        // A damaged copy is ignored.
      }
      return;
    }
    if (cart.length) sessionStorage.setItem(CART_KEY, JSON.stringify(cart));
    else sessionStorage.removeItem(CART_KEY);
  }, [cart]);
  const [guest, setGuest] = useState({ name: '', phone: '', email: '', idType: '', idNumber: '' });
  const [result, setResult] = useState<bookingApi.GroupBookingResult | null>(null);
  // The coupon code typed on checkout, and the one the server accepted.
  const [referralText, setReferralText] = useState('');
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [referralProblem, setReferralProblem] = useState<string | null>(null);
  const [checkingReferral, setCheckingReferral] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);


  // Review & Book is a page of its own (?step=checkout), so the browser's Back returns to the rooms.
  const isCartOpen = searchParams.get('step') === 'checkout';
  const listScroll = useRef(0);
  const setIsCartOpen = (open: boolean) => {
    if (open === isCartOpen) return;
    if (open) {
      listScroll.current = window.scrollY;
      setSearchParams((p) => {
        p.set('step', 'checkout');
        return p;
      });
      window.scrollTo(0, 0);
    } else {
      setSearchParams((p) => {
        p.delete('step');
        return p;
      }, { replace: true });
      // Back to where the list was left. The list is drawn again first, so try for a moment until it is long enough.
      const started = Date.now();
      const restore = () => {
        window.scrollTo(0, listScroll.current);
        if (Math.abs(window.scrollY - listScroll.current) > 2 && Date.now() - started < 1500) requestAnimationFrame(restore);
      };
      requestAnimationFrame(restore);
    }
  };

  const refreshAll = () => ['bookings', 'balance', 'invoices', 'agency-summary', 'agent-summary'].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));

  const updateOcc = (patch: Partial<Occupancy>) => setOcc((o) => ({ ...o, ...patch }));
  const setChildren = (n: number) =>
    setOcc((o) => ({ ...o, children: n, childAges: Array.from({ length: n }, (_, i) => o.childAges[i] ?? DEFAULT_CHILD_AGE) }));

  const maxCheckIn = addDays(today, MAX_ADVANCE_DAYS);
  const nights = occ.checkIn && occ.checkOut ? nightsOf(occ) : 0;
  const dateError =
    !occ.checkIn
      ? null
      : occ.checkIn < today
        ? 'Check-in cannot be in the past.'
        : occ.checkIn > maxCheckIn
          ? `Check-in cannot be more than ${MAX_ADVANCE_DAYS} days ahead.`
          : !occ.checkOut
            ? null
            : nights <= 0
              ? 'Check-out must be after check-in.'
              : nights > MAX_STAY_NIGHTS
                ? `A single booking cannot exceed ${MAX_STAY_NIGHTS} nights.`
                : null;
  const datesValid = !!occ.checkIn && !!occ.checkOut && !dateError;

  // One entry per property, by name. Not every property system gives a location, so it is only added when known.
  const destinations = useMemo(
    () =>
      [...new Map(rooms.map((r) => [r.resortId, r.location ? `${r.resortName}, ${r.location}` : r.resortName]))]
        .map(([id, label]) => ({ id, label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [rooms],
  );
  // With one property it is always the chosen one. The room filters and budgets wait until a property is chosen.
  const chosenResort = destinations.length === 1 ? destinations[0].id : destinations.some((d) => d.id === destination) ? destination : '';
  const propertyRooms = useMemo(() => (chosenResort ? rooms.filter((r) => r.resortId === chosenResort) : rooms), [rooms, chosenResort]);
  const typeRooms = useMemo(() => roomsOfType(propertyRooms, roomType), [propertyRooms, roomType]);
  // All categories of the room type, also when the chosen one is not part of it or of the chosen property.
  const categoryRooms = useMemo(() => {
    const chosen = typeRooms.filter((r) => roomKey(r.resortId, r.roomTypeId) === category);
    return chosen.length > 0 ? chosen : typeRooms;
  }, [typeRooms, category]);
  const oneCategory = categoryRooms.length < typeRooms.length;
  const oneType = typeRooms.length < propertyRooms.length;
  const changeRoomType = (type: string) => {
    setRoomType(type);
    setCategory('all');
  };
  const hasText = (...fields: string[]) => fields.some((f) => f.toLowerCase().includes(searchText.trim().toLowerCase()));
  const wantedRooms = categoryRooms.filter((r) => anyWanted(r.rooms, filter));
  const visibleRooms = wantedRooms.filter((r) => hasText(r.roomTypeName, r.resortName, r.location));

  const everyResort = useMemo(() => [...new Set(rooms.map((r) => r.resortId))], [rooms]);
  const resortIds = useMemo(() => (chosenResort ? [chosenResort] : []), [chosenResort]);
  const stayQuery = (o: Occupancy, ids = resortIds) => {
    const asked = countOlderChildrenAsAdults(o);
    return { queryKey: ['stay-rooms', ids, asked], queryFn: () => findStayRooms(ids, asked) };
  };

  // Prices behind the budget suggestions. They wait until the guest counters stop moving.
  const [settledOcc, setSettledOcc] = useState(occ);
  useEffect(() => {
    const timer = setTimeout(() => setSettledOcc(occ), 400);
    return () => clearTimeout(timer);
  }, [occ]);
  const settling = settledOcc !== occ;
  const pricesQ = useQuery({ ...stayQuery(settledOcc), enabled: datesValid && !settling && resortIds.length > 0, staleTime: 60_000 });
  const stayTotals = !datesValid || resortIds.length === 0
    ? null
    : settling || pricesQ.isLoading
      ? 'loading'
      : pricesQ.data && pricesQ.data.failed.length < resortIds.length
        ? wantedRooms.flatMap((r) => {
            const { avail, full } = pricesQ.data;
            const key = roomKey(r.resortId, r.roomTypeId);
            return avail[key] ? fromTotal(avail[key]) : full[key] ?? [];
          })
        : null;

  /** Back to the form as it first opens, without results. Rooms already in the booking stay. */
  function clearSearch() {
    setDestination('');
    changeRoomType(ALL_TYPES);
    setOcc(firstOcc);
    setFilter(NO_FILTER);
    setBudgetChoice(NO_BUDGET);
    setProblem('');
    setSearchText('');
    setSearched(null);
    setOpenCategory(null);
    setEditingSearch(false);
  }

  async function runSearch(e?: FormEvent) {
    e?.preventDefault();
    const budget = toBudget(budgetChoice);
    const wrong = rooms.length === 0
      ? 'Rooms are not loaded yet. Try again in a moment.'
      : !chosenResort
      ? 'Choose a property first.'
      : !datesValid
        ? dateError ?? 'Choose a check-in and a check-out date.'
        : budgetProblem(budget);
    setProblem(wrong);
    if (wrong) return;
    setSearching(true);
    setNotice(null);
    // A link that names a category goes straight to its rooms.
    setOpenCategory(e ? null : searchParams.get('category'));
    // Always asked again here: the prices behind the suggestions may be a minute old.
    const { avail, failed } = await queryClient.fetchQuery({ ...stayQuery(occ), staleTime: 0 });
    // A property that wasn't asked, or didn't answer, is not sold out: its rooms stay open to another try.
    const unchecked = everyResort.filter((id) => !resortIds.includes(id) || failed.includes(id));
    setSearched(failed.length < resortIds.length ? { occ: countOlderChildrenAsAdults(occ), resortIds, budget, avail, unchecked } : null);
    setEditingSearch(false);
    setSearching(false);
    if (failed.length > 0) {
      const names = failed.map((id) => rooms.find((r) => r.resortId === id)?.resortName).join(', ');
      void showAlert('error', `We couldn’t check which rooms are free at ${names}. Please try again shortly.`, 'Availability not checked');
    }
  }

  // A link with dates shows its rooms at once.
  const linkOpened = useRef(false);
  useEffect(() => {
    if (linkOpened.current || !linkedStay || rooms.length === 0) return;
    linkOpened.current = true;
    void runSearch();
  });

  // Free rooms change while the page is open, so the answer is read again every minute.
  const liveQ = useQuery({ ...stayQuery(searched?.occ ?? occ, searched?.resortIds), enabled: !!searched, staleTime: 60_000, refetchInterval: 60_000 });
  const availNow = liveQ.data && liveQ.data.failed.length === 0 ? liveQ.data.avail : searched?.avail ?? {};

  // The search panel fills the first screen, so the answer is brought into view once it is there.
  useEffect(() => {
    if (searched) resultsRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [searched, openCategory]);

  /** Adds a room to the booking. `open`: also open the booking dialog (Book now); without it more rooms can be picked first. */
  function addRoom(room: BrowseRoom, priced: PricedRoomType, o: Occupancy, unit?: FreeRoom, open = true) {
    const overlappingInCart = cart.filter((l) =>
      l.roomTypeId === priced.roomTypeId &&
      datesOverlapStr(l.checkIn, l.checkOut, o.checkIn, o.checkOut)
    ).length;

    if (overlappingInCart >= priced.availableCount) {
      setNotice(`Cannot add more rooms of this type. Only ${priced.availableCount} room(s) available.`);
      return;
    }

    const key = roomKey(room.resortId, priced.roomTypeId);
    const plan = chosenPlan[key] ?? cheapestPlan(priced);
    const price = priced.plans.find((p) => p.plan === plan) ?? priced.plans[0];
    setCart((c) => [
      ...c,
      {
        key: `${priced.roomTypeId}-${plan}-${Math.round(Math.random() * 1e6)}`,
        resortId: room.resortId,
        resortName: room.resortName,
        roomTypeId: priced.roomTypeId,
        roomTypeName: priced.roomTypeName,
        unit,
        plan,
        checkIn: o.checkIn,
        checkOut: o.checkOut,
        adults: o.adults,
        children: o.children,
        childAges: o.childAges,
        extraBeds: o.extraBeds,
        nights: priced.nights,
        priceTotal: price.priceTotal,
        lines: price.lines,
        gst: price.gst,
        withCoupon: price.withCoupon,
        maxOccupancy: priced.maxOccupancy,
        maxAdults: priced.maxAdults,
        maxChildren: priced.maxChildren,
      },
    ]);
    setJustAdded(open ? `Added ${unit ? `${roomName(unit.code)}, ` : ''}${priced.roomTypeName} at ${room.resortName}.` : null);
    if (open) setIsCartOpen(true);
  }

  const removeLine = (key: string) => setCart((c) => c.filter((l) => l.key !== key));
  /** A line's capacity: saved on the line, else looked up from the room catalogue. */
  const capacityOf = (l: CartLine): number | undefined =>
    l.maxOccupancy ?? rooms.find((r) => r.resortId === l.resortId && r.roomTypeId === l.roomTypeId)?.maxOccupancy;
  const catalogueRoom = (l: CartLine) => rooms.find((r) => r.resortId === l.resortId && r.roomTypeId === l.roomTypeId);
  const childLimitOf = (l: CartLine): number | undefined => l.maxChildren ?? catalogueRoom(l)?.maxChildren;
  const adultLimitOf = (l: CartLine): number | undefined => l.maxAdults ?? catalogueRoom(l)?.maxAdults;

  // Per-room guests: changing a room's occupancy re-prices just that room for its own stay.
  const [requotingKey, setRequotingKey] = useState<string | null>(null);
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  async function updateLineOccupancy(
    key: string,
    change: Partial<Pick<CartLine, 'adults' | 'children' | 'childAges' | 'extraBeds'>>,
  ) {
    const line = cart.find((l) => l.key === key);
    if (!line) return;
    const next = { ...line, ...change };
    if (change.children !== undefined) {
      next.childAges = Array.from({ length: change.children }, (_, i) => line.childAges[i] ?? DEFAULT_CHILD_AGE);
    }
    Object.assign(next, countOlderChildrenAsAdults(next));
    setRequotingKey(key);
    setLineErrors((e) => ({ ...e, [key]: '' }));
    try {
      const { roomTypes } = await bookingApi.searchAvailability({
        resortId: next.resortId,
        checkIn: next.checkIn,
        checkOut: next.checkOut,
        guests: next.adults + next.children,
        adults: next.adults,
        children: next.children,
        childAges: next.childAges,
        extraBeds: next.extraBeds,
      });
      const rt = roomTypes.find((r) => r.roomTypeId === next.roomTypeId);
      const price = rt?.plans.find((p) => p.plan === next.plan);
      if (!rt || !price) {
        const guests = next.adults + next.children;
        const beds = next.extraBeds > 0 ? ` and ${next.extraBeds} extra bed${next.extraBeds === 1 ? '' : 's'}` : '';
        setLineErrors((e) => ({ ...e, [key]: `${line.roomTypeName} can't take ${guests} guest${guests === 1 ? '' : 's'}${beds}. Kept the previous selection.` }));
        return;
      }
      setCart((c) => c.map((l) => (l.key === key ? { ...next, nights: rt.nights, priceTotal: price.priceTotal, lines: price.lines, gst: price.gst, withCoupon: price.withCoupon } : l)));
    } catch (err) {
      setLineErrors((e) => ({ ...e, [key]: extractError(err) }));
    } finally {
      setRequotingKey(null);
    }
  }
  const fullTotal = cart.reduce((s, l) => s + l.priceTotal, 0);
  // A coupon code books each room at the typed price, without the 5% agents and agencies pay on top.
  const withCode = (l: CartLine) => (referralCode && l.withCoupon) || null;
  const cartTotal = cart.reduce((s, l) => s + (withCode(l)?.priceTotal ?? l.priceTotal), 0);
  const couponSaving = Math.round((fullTotal - cartTotal) * 100) / 100;
  // The price chart's prices include GST: the total is what is paid, and the GST in it is shown.
  const gstIncluded = cart.length > 0 && cart.every((l) => l.gst?.included);
  // Otherwise GST is added on each room's invoice; the dialog shows it so the payable amount is clear.
  const cartGst = Math.round(cart.reduce((s, l) => s + (withCode(l)?.gstAmount ?? l.gst?.amount ?? 0), 0) * 100) / 100;
  const cartHasGst = !gstIncluded && cart.every((l) => l.gst);

  // The answer to a search: the best room the budget can buy first.
  const open = searched
    ? wantedRooms
        .flatMap((room) => {
          const priced = availNow[roomKey(room.resortId, room.roomTypeId)];
          if (!priced) return [];
          const byType = visibleRooms.includes(room);
          // The filter also finds a room by its number.
          const units = priced.freeRooms?.filter((u) => (byType || hasText(roomName(u.code))) && hasWanted(u, filter));
          return (filtering && units ? units.length > 0 : byType || units?.length) ? [{ room, priced, units, byNumber: !byType, total: fromTotal(priced) }] : [];
        })
        .sort((a, b) => Number(!!a.priced.availabilityUnknown) - Number(!!b.priced.availabilityUnknown) || b.total - a.total)
    : [];
  const awayFromBudget = (total: number) => (searched ? Math.abs(outsideBudget(total, searched.budget)) : 0);
  const inBudget = open.filter((r) => awayFromBudget(r.total) === 0);
  const shown = inBudget.length > 0 ? inBudget : [...open].sort((a, b) => awayFromBudget(a.total) - awayFromBudget(b.total)).slice(0, 3);
  // Rooms found by their number only, which are listed without their category.
  const numberedRooms = inBudget.every((r) => r.byNumber) ? inBudget.reduce((n, r) => n + (r.units?.length ?? 0), 0) : 0;
  const opened = open.find((r) => r.units && roomKey(r.room.resortId, r.room.roomTypeId) === openCategory);
  const notAsked = searched ? visibleRooms.filter((r) => searched.unchecked.includes(r.resortId)) : [];
  const unavailable = searched ? visibleRooms.filter((r) => !open.some((o) => o.room === r) && !searched.unchecked.includes(r.resortId)) : [];

  async function confirmGroup() {
    setError(null);
    setBusy(true);
    try {
      const guestPayload = { name: guest.name, phone: guest.phone, email: guest.email, idType: guest.idType || undefined, idNumber: guest.idNumber || undefined };
      const res = await bookingApi.createGroupBooking(
        cart.map((l) => ({ resortId: l.resortId, roomTypeId: l.roomTypeId, checkIn: l.checkIn, checkOut: l.checkOut, guests: l.adults + l.children, adults: l.adults, children: l.children, childAges: l.childAges.length ? l.childAges : undefined, extraBeds: l.extraBeds, plan: l.plan, couponCode: referralCode ?? undefined, guest: l.unit ? { ...guestPayload, specialRequests: `${roomName(l.unit.code)} requested` } : guestPayload })),
      );
      setResult(res);
      setCart([]);
      refreshAll();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  async function payGroup() {
    if (!result?.groupId) return;
    setBusy(true);
    try {
      const res = await bookingApi.payGroup(result.groupId);
      setResult({ groupId: result.groupId, bookings: res.bookings });
      refreshAll();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  function closeCheckout() {
    setIsCartOpen(false);
    setResult(null);
    setGuest({ name: '', phone: '', email: '', idType: '', idNumber: '' });
    clearReferral();
    setError(null);
  }

  function clearReferral() {
    setReferralText('');
    setReferralCode(null);
    setReferralProblem(null);
  }

  async function applyReferral() {
    const text = referralText.trim();
    if (!text) return setReferralProblem('Type the coupon code first.');
    setReferralProblem(null);
    setCheckingReferral(true);
    try {
      const res = await couponsApi.checkCoupon(text);
      if (res.valid && res.code) {
        setReferralCode(res.code);
        setReferralText(res.code);
      } else {
        setReferralProblem('This code is not valid. Check it with the person who gave it to you.');
      }
    } catch (err) {
      setReferralProblem(extractError(err));
    } finally {
      setCheckingReferral(false);
    }
  }

  function renderCheckoutPanel() {
    const awaitingPayment = result?.bookings.some((b) => b.state === 'AWAITING_PAYMENT');
    // Every lead-guest field must be filled in, in a valid format, before the booking can be placed.
    const guestErrors = leadGuestErrors(guest);
    const isFormValid = Object.keys(guestErrors).length === 0;
    // A typed code that was not applied would be lost: apply it or clear it first.
    const referralPending = referralText.trim() !== '' && !referralCode;
    // Only point out a format problem once something has been typed in that field.
    const showError = (field: keyof typeof guest) => (guest[field].trim() !== '' ? guestErrors[field] : undefined);

    return (
      <div className="space-y-4">
        <AlertMessage message={error} onClose={() => setError(null)} />

        {result ? (
          <div className="space-y-4 animate-fade-up">
            <div className="flex flex-col items-center text-center p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30">
              <div className="p-2.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 mb-2">
                <Icons.shield className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-bold text-emerald-800 dark:text-emerald-400">
                {awaitingPayment ? 'Booking Held Successfully' : 'Booking Confirmed!'}
              </h3>
              <p className="text-xs text-emerald-600 dark:text-emerald-500 mt-1 leading-relaxed">
                {awaitingPayment ? 'Rooms held. Please pay to finalize reservation.' : 'All bookings pushed directly to CRS.'}
              </p>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
              {result.bookings.map((b) => (
                <div key={b.id} className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-3 text-xs flex justify-between items-center gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 dark:text-slate-200 truncate">{b.resortName}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{b.roomTypeName}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                      {b.ratePlan} · {formatDateRange(b.checkIn, b.checkOut)}
                      {b.crsBookingRef && ` · Ref: ${b.crsBookingRef}`}
                    </div>
                  </div>
                  <div className="font-bold text-slate-700 dark:text-slate-350 shrink-0">{inr(Number(b.agencyPrice))}</div>
                </div>
              ))}
            </div>

            {result.groupId && (
              <div className="text-[10px] text-slate-450 dark:text-slate-550 text-center">
                Group ID: <span className="font-mono font-semibold">{result.groupId.slice(0, 12)}</span>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2">
              {awaitingPayment ? (
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={payGroup}
                  className="w-full justify-center py-2.5 font-bold shadow-md rounded-xl"
                >
                  {busy ? 'Processing payment...' : `Pay Total: ${inr(result.bookings.reduce((s, b) => s + Number(b.agencyPrice), 0))}`}
                </Button>
              ) : (
                <Button variant="primary" onClick={closeCheckout} className="w-full justify-center py-2.5 font-bold rounded-xl">
                  Done
                </Button>
              )}
              <Link to={myBookingsPath} className="w-full">
                <Button variant="secondary" className="w-full justify-center py-2.5 rounded-xl">
                  View My Bookings
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="modal-text grid items-start gap-6 text-[var(--ink)] xl:grid-cols-[minmax(0,1fr)_28rem]">
          <div className="min-w-0 space-y-5 rounded-3xl bg-[var(--surface)] p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <span className={CHECKOUT_HEADING}>Selected rooms</span>
              <button onClick={() => setCart([])} className="text-sm text-red-600 hover:underline dark:text-red-400">Clear all</button>
            </div>
            {justAdded && (
              <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                <PiCheckCircleFill aria-hidden className="h-5 w-5 shrink-0" />
                {justAdded}
              </p>
            )}

            <div className="space-y-3">
              {cart.map((l, index) => (
                <div key={l.key} className="rounded-2xl border border-[var(--line)] p-5">
                  {/* Header: room number, resort and room type on the left; price and Remove on the right. */}
                  <div className="flex items-start justify-between gap-4">
                    {/* The room's own photo, else its category's. */}
                    {(() => {
                      const photo = l.unit?.images[0] ?? catalogueRoom(l)?.images[0];
                      return (
                        <div className="relative hidden h-32 w-44 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[var(--line)] text-[var(--muted)] sm:flex">
                          {photo ? <img src={photo} alt={l.unit ? roomName(withoutAcNote(l.unit.code)) : l.roomTypeName} loading="lazy" className="h-full w-full object-cover" /> : <PiBedDuotone aria-hidden className="h-10 w-10" />}
                          {cart.length > 1 && (
                            <span className="absolute left-2 top-2 rounded-md bg-[var(--primary)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--on-primary)]">Room {index + 1}</span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="min-w-0 flex-1">
                      {cart.length > 1 && (
                        <span className="mb-1.5 inline-block rounded-md bg-[var(--primary)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--on-primary)] sm:hidden">
                          Room {index + 1}
                        </span>
                      )}
                      {l.unit ? (
                        <p className="flex items-center gap-2 text-3xl !font-bold leading-tight tabular-nums text-[var(--ink)]">
                          <PiKeyDuotone aria-hidden className="h-7 w-7 shrink-0" />
                          {withoutAcNote(l.unit.code)}
                        </p>
                      ) : (
                        <p className="text-sm text-[var(--muted)]">Room number given by the resort</p>
                      )}
                      <p className="mt-2 flex w-fit max-w-full items-center gap-2 rounded-full bg-[#eef36b] px-3 py-1.5 text-sm font-bold text-[#141414]">
                        <PiBedDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
                        <span className="truncate">{l.roomTypeName}</span>
                      </p>
                      <p className="mt-2 truncate text-sm text-[var(--muted)]">{l.resortName}</p>
                      {catalogueRoom(l)?.guestsText && (
                        <p className="mt-2 flex w-fit max-w-full items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-sm font-bold text-sky-900 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-100">
                          <PiUsersThreeDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
                          {catalogueRoom(l)?.guestsText}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      {capacityOf(l) !== undefined && !catalogueRoom(l)?.guestsText && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink)] ring-1 ring-inset ring-black/25 dark:ring-white/30">
                          <Icons.agents className="h-3.5 w-3.5" />
                          Max {capacityOf(l)}
                          {adultLimitOf(l) !== undefined && (
                            <span className="font-normal normal-case tracking-normal">
                              {' '}· {Math.min(adultLimitOf(l)!, capacityOf(l) ?? adultLimitOf(l)!)} adult
                              {Math.min(adultLimitOf(l)!, capacityOf(l) ?? adultLimitOf(l)!) === 1 ? '' : 's'}
                            </span>
                          )}
                          {childLimitOf(l) !== undefined && (
                            <span className="font-normal normal-case tracking-normal"> · {childLimitOf(l)} child{childLimitOf(l) === 1 ? '' : 'ren'}</span>
                          )}
                        </span>
                      )}
                      <span className="stat-value text-2xl !font-bold tabular-nums text-[var(--ink)]">{requotingKey === l.key ? 'Updating…' : inr(l.priceTotal)}</span>
                      <button
                        onClick={() => removeLine(l.key)}
                        className="text-sm font-semibold text-[var(--muted)] underline-offset-4 transition hover:text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {/* Details: label left, value right, so every line reads in the same place. */}
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-[var(--muted)]">Plan</dt>
                    <dd className="font-medium text-[var(--ink)]">{PLAN_LABEL[l.plan]}</dd>
                    <dt className="text-[var(--muted)]">Dates</dt>
                    <dd className="font-medium text-[var(--ink)]">
                      {formatDateRange(l.checkIn, l.checkOut)}
                      <span className="font-normal text-[var(--muted)]"> · {l.nights} night{l.nights === 1 ? '' : 's'}</span>
                    </dd>
                    <dt className="text-[var(--muted)]">Guests</dt>
                    <dd className="font-medium text-[var(--ink)]">
                      {l.adults} adult{l.adults === 1 ? '' : 's'}
                      <span className="text-[var(--muted)]"> · </span>
                      {l.children} child{l.children === 1 ? '' : 'ren'}
                      {l.extraBeds > 0 && (
                        <>
                          <span className="text-[var(--muted)]"> · </span>
                          {l.extraBeds} extra bed{l.extraBeds === 1 ? '' : 's'}
                        </>
                      )}
                    </dd>
                  </dl>

                  {/* Full price breakdown for this room (agency prices). */}
                  {l.lines && l.lines.length > 0 && (
                    <div className="mt-5 border-t border-[var(--line)] pt-4">
                      <div className="mb-2 text-sm font-semibold text-[var(--muted)]">Price breakdown</div>
                      <div className="space-y-1.5 text-sm">
                        {l.lines.map((pl) => (
                          <div key={pl.label} className="flex items-baseline justify-between gap-3">
                            <div className="min-w-0">
                              <span className="font-medium text-[var(--ink)]">{pl.label}</span>
                              {pl.detail && <span className="ml-2 text-xs text-[var(--muted)]">{pl.detail}</span>}
                            </div>
                            <span className="shrink-0 tabular-nums font-medium text-[var(--ink)]">{inr(pl.amount)}</span>
                          </div>
                        ))}
                        <div className="flex items-baseline justify-between gap-3 border-t border-[var(--line)] pt-1.5">
                          <span className="font-semibold text-[var(--ink)]">Room total{l.gst?.included ? ' (with GST)' : ''}</span>
                          <span className="tabular-nums font-semibold text-[var(--ink)]">{inr(l.priceTotal)}</span>
                        </div>
                        {l.gst?.included && l.gst.amount > 0 && (
                          <div className="flex items-baseline justify-between gap-3 text-xs text-[var(--muted)]">
                            <span>Includes GST ({l.gst.rate}%)</span>
                            <span className="tabular-nums">{inr(l.gst.amount)}</span>
                          </div>
                        )}
                        {l.gst && !l.gst.included && (
                          <>
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="text-[var(--ink)]">GST ({l.gst.rate}%)</span>
                              <span className="tabular-nums text-[var(--ink)]">{inr(l.gst.amount)}</span>
                            </div>
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="font-semibold text-[var(--ink)]">Payable for this room</span>
                              <span className="tabular-nums font-bold text-[var(--ink)]">{inr(l.gst.totalWithGst)}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Guests for THIS room — each room in a multi-room booking can differ. */}
                  <div className="mt-4 divide-y divide-[var(--line)] rounded-2xl bg-[var(--inner)] px-4">
                    <OccStepper label="Adults" hint="Includes children over 4" value={l.adults} min={1} max={Math.max(1, Math.min(adultLimitOf(l) ?? 20, (capacityOf(l) ?? 20) - l.children - l.extraBeds))} disabled={busy || requotingKey !== null} onChange={(v) => updateLineOccupancy(l.key, { adults: v })} />
                    <OccStepper label="Children" hint="Up to 4 years · older children count as adults" value={l.children} min={0} max={Math.max(0, Math.min(childLimitOf(l) ?? 20, (capacityOf(l) ?? 20) - l.adults - l.extraBeds))} disabled={busy || requotingKey !== null} onChange={(v) => updateLineOccupancy(l.key, { children: v })} />
                    <OccStepper label="Extra beds" hint="Added to the room" value={l.extraBeds} min={0} max={Math.max(0, Math.min(10, (capacityOf(l) ?? 20) - l.adults - l.children))} disabled={busy || requotingKey !== null} onChange={(v) => updateLineOccupancy(l.key, { extraBeds: v })} />
                  </div>
                  {l.children > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-[var(--ink)]">Child ages</span>
                      {l.childAges.map((age, i) => (
                        <select
                          key={i}
                          value={age}
                          disabled={busy || requotingKey !== null}
                          onChange={(e) => {
                            const ages = [...l.childAges];
                            ages[i] = Number(e.target.value);
                            updateLineOccupancy(l.key, { childAges: ages });
                          }}
                          aria-label={`Age of child ${i + 1}`}
                          className="h-9 rounded-lg bg-[var(--surface)] px-2 text-sm text-[var(--ink)]"
                        >
                          {Array.from({ length: 18 }, (_, a) => (
                            <option key={a} value={a}>{a} yr{a === 1 ? '' : 's'}</option>
                          ))}
                        </select>
                      ))}
                    </div>
                  )}
                  {lineErrors[l.key] && <p className="mt-2 text-sm text-red-600">{lineErrors[l.key]}</p>}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-5 rounded-3xl bg-[var(--surface)] p-5 sm:p-6 xl:sticky xl:top-6">
            <div>
              <span className={CHECKOUT_HEADING}>Booking summary</span>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {[
                  count(cart.length, 'room'),
                  count(cart.reduce((n, l) => n + l.adults + l.children, 0), 'guest'),
                  ...(new Set(cart.map((l) => l.checkIn + l.checkOut)).size === 1 && cart[0]
                    ? [count(cart[0].nights, 'night'), formatDateRange(cart[0].checkIn, cart[0].checkOut)]
                    : []),
                ].join(' · ')}
              </p>
            </div>
            <div className="space-y-2 rounded-2xl bg-[var(--inner)] px-5 py-5">
              {couponSaving > 0 && (
                <>
                  <div className="flex items-center justify-between text-sm text-[var(--muted)]">
                    <span>Price</span>
                    <span className="tabular-nums line-through">{inr(fullTotal)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-bold text-emerald-700 dark:text-emerald-400">
                    <span>Coupon {referralCode}</span>
                    <span className="tabular-nums">− {inr(couponSaving)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-lg !font-bold">{gstIncluded ? 'Total payable' : `Total price${cartHasGst ? ' (before GST)' : ''}`}</span>
                <span className="stat-value text-3xl !font-bold tabular-nums">{inr(cartTotal)}</span>
              </div>
              {gstIncluded && (
                <div className="flex items-center justify-between text-sm text-[var(--muted)]">
                  <span>Includes GST</span>
                  <span className="tabular-nums">{inr(cartGst)}</span>
                </div>
              )}
              {cartHasGst && (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[var(--ink)]">GST</span>
                    <span className="tabular-nums font-medium text-[var(--ink)]">{inr(cartGst)}</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--line)] pt-2">
                    <span className="text-base font-semibold">Total payable</span>
                    <span className="text-xl font-bold tabular-nums">{inr(cartTotal + cartGst)}</span>
                  </div>
                </>
              )}
            </div>

            <div className="border-t border-[var(--line)] pt-5">
              <span className={CHECKOUT_HEADING}>Lead guest details</span>
              <p className="mt-1 text-sm text-[var(--muted)]">Name as on the ID shown at check-in.</p>
              <div className="mt-3 grid grid-cols-1 gap-4">
                <Field label="Guest Name *">
                  <Input value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} placeholder="Full name" className="h-12 w-full rounded-xl text-sm" required />
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Mobile *">
                    <Input value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} placeholder="10-digit mobile" inputMode="tel" className="h-12 w-full rounded-xl text-sm" required />
                    {showError('phone') && <p className="mt-1 text-xs text-red-600">{showError('phone')}</p>}
                  </Field>
                  <Field label="Email *">
                    <Input type="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} placeholder="guest@example.com" className="h-12 w-full rounded-xl text-sm" required />
                    {showError('email') && <p className="mt-1 text-xs text-red-600">{showError('email')}</p>}
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="ID Type *">
                    <Select
                      value={guest.idType}
                      onChange={(v) => setGuest({ ...guest, idType: v })}
                      className="h-12 w-full cursor-pointer rounded-xl bg-[var(--inner)] px-3 text-sm text-[var(--ink)]"
                      options={[
                        { value: '', label: 'Select' },
                        { value: 'Aadhaar', label: 'Aadhaar' },
                        { value: 'Passport', label: 'Passport' },
                        { value: 'Driving Licence', label: 'DL' },
                        { value: 'Voter ID', label: 'Voter ID' },
                      ]}
                    />
                  </Field>
                  <Field label="ID Number *">
                    <Input value={guest.idNumber} onChange={(e) => setGuest({ ...guest, idNumber: e.target.value })} placeholder="Last 4 or more" className="h-12 w-full rounded-xl text-sm" required />
                    {showError('idNumber') && <p className="mt-1 text-xs text-red-600">{showError('idNumber')}</p>}
                  </Field>
                </div>
              </div>
            </div>

            <div className="border-t border-[var(--line)] pt-5">
              <label htmlFor="coupon-code" className={CHECKOUT_HEADING}>Coupon code <span className="text-sm font-normal text-[var(--muted)]">(optional)</span></label>
              {referralCode ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-2 text-base font-bold">
                    <PiCheckCircleFill aria-hidden className="h-5 w-5" /> {referralCode} applied{couponSaving > 0 && <span className="font-semibold">· you save {inr(couponSaving)}</span>}
                  </span>
                  <button type="button" onClick={clearReferral} className="text-sm font-bold text-red-700 underline-offset-4 hover:underline dark:text-red-400">
                    Remove
                  </button>
                </div>
              ) : (
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void applyReferral();
                  }}
                >
                  <Input
                    id="coupon-code"
                    value={referralText}
                    maxLength={30}
                    autoComplete="off"
                    onChange={(e) => {
                      setReferralText(e.target.value.toUpperCase());
                      setReferralProblem(null);
                    }}
                    placeholder="Enter code"
                    className="h-12 w-full min-w-0 rounded-xl font-mono text-base uppercase tracking-wider"
                  />
                  <Button type="submit" variant="secondary" disabled={checkingReferral} className="!h-12 shrink-0 rounded-xl px-6 text-base !font-bold">
                    {checkingReferral ? 'Checking…' : 'Apply'}
                  </Button>
                </form>
              )}
              {referralProblem && <p role="alert" className="mt-2 text-sm text-red-600">{referralProblem}</p>}
              {referralPending && !referralProblem && <p className="mt-2 text-sm text-[var(--muted)]">Press Apply to use this code, or clear the box.</p>}
              <p className="mt-2 text-xs text-[var(--muted)]">The code lowers the price and is saved with the booking.</p>
            </div>

            <Button
              variant="primary"
              disabled={busy || cart.length === 0 || !isFormValid || referralPending}
              title={!isFormValid ? 'Fill in all lead guest details to book' : referralPending ? 'Apply or clear the coupon code' : undefined}
              onClick={confirmGroup}
              className="mt-4 !h-14 w-full justify-center rounded-full !text-lg !font-bold disabled:opacity-40"
            >
              {busy ? 'Processing Booking...' : `Book ${cart.length} Room${cart.length === 1 ? '' : 's'} · ${inr(cartHasGst ? cartTotal + cartGst : cartTotal)}`}
            </Button>
            {!busy && cart.length > 0 && (!isFormValid || referralPending) && (
              <p className="-mt-2 text-center text-sm text-[var(--muted)]">{referralPending ? 'Apply or clear the coupon code to book.' : 'Fill in the lead guest details to book.'}</p>
            )}
          </div>
          </div>
        )}
      </div>
    );
  }

  /** A room with its starting price, before its dates are checked. */
  const renderBrowseCard = (r: BrowseRoom) => {
    // The property system lists this room without a guest limit, so it can't be priced for any dates.
    const noGuestLimit = r.maxOccupancy < 1;
    return (
      <RoomCard key={roomKey(r.resortId, r.roomTypeId)} room={r} place={destinations.length > 1} badge={noGuestLimit ? { text: 'Not bookable yet', tone: 'amber' } : undefined}>
        <PriceRow label="From, per night" amount={r.indicativePricePerNight} />
        {noGuestLimit && <p className="mt-3 text-sm text-[var(--muted)]">Can’t be booked until the hotel sets a guest limit.</p>}
        <button type="button" onClick={() => setCheckingRoom(r)} aria-label={`Check availability, ${r.roomTypeName}`} className={CARD_BUTTON}>Check availability</button>
      </RoomCard>
    );
  };

  /** A category that is free for the searched stay. Its button shows the free rooms. */
  const renderCategoryCard = (r: BrowseRoom, priced: PricedRoomType, units: FreeRoom[], best: boolean) => {
    const { occ: stay, budget } = searched!;
    const key = roomKey(r.resortId, r.roomTypeId);
    const total = fromTotal(priced);
    const outside = outsideBudget(total, budget);
    const added = cart.filter((l) => l.resortId === r.resortId && l.roomTypeId === r.roomTypeId && datesOverlapStr(l.checkIn, l.checkOut, stay.checkIn, stay.checkOut));
    const left = units.filter((u) => !added.some((l) => l.unit?.key === u.key)).length;
    return (
      <RoomCard key={key} room={r} place={destinations.length > 1} best={best} free={left || undefined} badge={left > 0 ? undefined : { text: 'All added', tone: 'amber' }}>
        <PriceRow label={`${priced.plans.length > 1 ? 'From, for' : 'Price for'} ${count(priced.nights, 'night')}`} amount={total} />
        {outside !== 0 && (
          <p className="mt-3 text-sm text-[var(--muted)]">{outside > 0 ? `${inr(outside)} above the budget` : `${inr(-outside)} below the budget`}</p>
        )}
        {added.length > 0 && <p className="mt-3 text-sm text-[var(--ink)]">{count(added.length, 'room')} in your booking</p>}
        <button type="button" onClick={() => setOpenCategory(key)} aria-label={`View rooms, ${r.roomTypeName}`} className={CARD_BUTTON}>View rooms</button>
      </RoomCard>
    );
  };

  /** A free room (`unit`), or a room type whose rooms are not known by number, with its price for the searched stay. */
  const renderPricedCard = (r: BrowseRoom, priced: PricedRoomType, best: boolean, unit?: FreeRoom) => {
    const { occ: stay, budget } = searched!;
    const key = roomKey(r.resortId, r.roomTypeId);
    const plan = chosenPlan[key] ?? cheapestPlan(priced);
    const price = priced.plans.find((p) => p.plan === plan) ?? priced.plans[0];
    const added = cart.filter((l) => l.roomTypeId === priced.roomTypeId && (!unit || l.unit?.key === unit.key) && datesOverlapStr(l.checkIn, l.checkOut, stay.checkIn, stay.checkOut)).length;
    // Rooms still open for these dates after the ones already in this booking.
    const left = Math.max(0, (unit ? 1 : priced.availableCount) - added);
    const badge: { text: string; tone: 'green' | 'amber' } = left === 0
      ? { text: unit ? 'In your booking' : 'All added', tone: 'amber' }
      : priced.availabilityUnknown
        ? { text: 'Ask the resort', tone: 'amber' }
        : { text: unit ? 'Free' : `${left} free`, tone: 'green' };
    const name = unit ? `${roomName(unit.code)}, ${r.roomTypeName}` : r.roomTypeName;
    const outside = outsideBudget(price.priceTotal, budget);
    return (
      <RoomCard key={unit ? `${key}::${unit.key}` : key} room={r} unit={unit} picked={!!unit && unit.key === searchParams.get('no')} place={destinations.length > 1} best={best} badge={badge}>
        {priced.plans.length > 1 && (
          <div className="mb-4 flex gap-1 rounded-2xl bg-[var(--inner)] p-1">
            {sortedPlans(priced).map((p) => (
              <button
                key={p.plan}
                type="button"
                aria-pressed={p.plan === plan}
                title={PLAN_LABEL[p.plan]}
                onClick={() => setChosenPlan((c) => ({ ...c, [key]: p.plan }))}
                className={`min-w-0 flex-1 rounded-xl px-1 py-2 text-center text-sm tabular-nums transition-colors ${p.plan === plan ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--ink)] hover:bg-[var(--line)]'}`}
              >
                <span className="block text-xs">{p.plan}</span>
                {inr(p.priceTotal)}
              </button>
            ))}
          </div>
        )}
        <PriceRow label={`Price for ${count(priced.nights, 'night')}`} amount={price.priceTotal} />
        {outside !== 0 && (
          <p className="mt-3 text-sm text-[var(--muted)]">{outside > 0 ? `${inr(outside)} above the budget` : `${inr(-outside)} below the budget`}</p>
        )}
        {added === 0 ? (
          <>
            <button type="button" onClick={() => addRoom(r, priced, stay, unit)} aria-label={`Book now, ${name}`} className={CARD_BUTTON}>Book now</button>
            <button type="button" onClick={() => addRoom(r, priced, stay, unit, false)} aria-label={`Add to booking, ${name}`} className={`mt-2 ${CARD_OUTLINE_BUTTON}`}>
              <PiPlusBold aria-hidden className="h-4 w-4" />
              Add to booking
            </button>
          </>
        ) : (
          // Already in the booking: a second click must not add another room by mistake.
          <>
            <p className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-full bg-emerald-50 px-4 text-sm font-bold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
              <PiCheckBold aria-hidden className="h-4 w-4" />
              {unit ? 'Added to booking' : `${count(added, 'room')} added to booking`}
            </p>
            {left > 0 && (
              <button type="button" onClick={() => addRoom(r, priced, stay, undefined, false)} aria-label={`Add one more, ${r.roomTypeName}`} className={`mt-2 ${CARD_OUTLINE_BUTTON}`}>
                <PiPlusBold aria-hidden className="h-4 w-4" />
                Add one more
              </button>
            )}
            {unit && (
              <button
                type="button"
                onClick={() => setCart((c) => c.filter((l) => !(l.unit?.key === unit.key && l.roomTypeId === priced.roomTypeId)))}
                aria-label={`Remove from booking, ${name}`}
                className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-red-50 px-4 text-sm font-bold text-red-700 transition-colors hover:bg-red-100 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20"
              >
                <PiTrashBold aria-hidden className="h-4 w-4" />
                Remove from booking
              </button>
            )}
          </>
        )}
      </RoomCard>
    );
  };

  // Review & Book, the page.
  if (isCartOpen) {
    const leave = () => {
      setIsCartOpen(false);
      setJustAdded(null);
    };
    return (
      // The portal's Back button returns to the room list, like the browser's Back.
      <AppShell onBack={result ? closeCheckout : leave}>
        <PageHeader
          title="Review & Book"
          subtitle={result ? 'Your booking' : cart.length ? `${count(cart.length, 'room')} · ${inr(cartTotal)} with GST` : 'No rooms selected yet.'}
          actions={
            !result && (
              <Button variant="secondary" onClick={leave} className="rounded-xl font-semibold">
                <PiArrowLeft aria-hidden className="h-4 w-4" />
                {cart.length ? 'Add more rooms' : 'Find rooms'}
              </Button>
            )
          }
        />
        <div className="pb-10">
          {result ? (
            <div className="mx-auto max-w-xl rounded-3xl bg-[var(--surface)] p-6">{renderCheckoutPanel()}</div>
          ) : cart.length ? (
            renderCheckoutPanel()
          ) : (
            <Message>Pick rooms on Search &amp; Book, then come back here to book them.</Message>
          )}
        </div>
      </AppShell>
    );
  }

  const editSearch = () => {
    setSheet(null);
    setEditingSearch(true);
    window.scrollTo({ top: 0 });
  };
  const openSheet = (id: NonNullable<typeof sheet>) => {
    setSheetProblem('');
    setSheet((s) => (s === id ? null : id));
  };
  function applyBudget() {
    const budget = toBudget(budgetChoice);
    const wrong = budgetProblem(budget);
    if (wrong) {
      setSheetProblem(wrong);
      return;
    }
    setSearched((s) => s && { ...s, budget });
    setSheet(null);
  }
  function clearFilters() {
    changeRoomType(ALL_TYPES);
    setFilter(NO_FILTER);
    setBudgetChoice(NO_BUDGET);
    setSearched((s) => s && { ...s, budget: toBudget(NO_BUDGET) });
    setSheet(null);
  }
  const placeName = (destinations.length === 1 ? destinations[0] : destinations.find((d) => d.id === chosenResort))?.label ?? '';
  const stayLine = (o: Occupancy) =>
    [
      `${shortDate(o.checkIn)} – ${shortDate(o.checkOut)}`,
      count(nightsOf(o), 'night'),
      [count(o.adults, 'adult'), ...(o.children ? [count(o.children, 'child', 'children')] : [])].join(', '),
    ].join(' · ');
  const budgetSet = !!searched && (searched.budget.from != null || searched.budget.to != null || !!searched.budget.ranges?.length);
  const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const typeGroups = groupBySegment(propertyRooms);
  const chosenCategory = oneCategory ? categoryRooms[0]?.roomTypeName : undefined;
  const chips = [
    { id: 'budget' as const, title: 'Budget', label: budgetSet && searched ? capital(budgetText(searched.budget)) : 'Budget', active: budgetSet },
    ...(typeGroups.length > 1 ? [{ id: 'type' as const, title: 'Room type', label: oneType ? roomType : 'Room type', active: oneType }] : []),
    { id: 'category' as const, title: 'Category', label: chosenCategory ?? 'Category', active: oneCategory },
    { id: 'features' as const, title: 'Room features', label: filtering ? capital(filterText(filter)) : 'AC, view & pets', active: filtering },
  ];
  const categoryBox = (
    <ChoiceBox label="Category" value={oneCategory ? category : 'all'} onChange={setCategory}>
      <option value="all">All categories</option>
      {groupBySegment(typeRooms).map((g, _, groups) => {
        const options = g.rooms.map((r) => {
          const key = roomKey(r.resortId, r.roomTypeId);
          return <option key={key} value={key}>{r.roomTypeName}</option>;
        });
        return g.title && groups.length > 1 ? (
          <optgroup key={g.title} label={g.title}>{options}</optgroup>
        ) : options;
      })}
    </ChoiceBox>
  );

  return (
    <AppShell>
      <PageHeader
        title="Search & Book"
        subtitle="Enter the stay and the budget to see which rooms to book."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Reopens the booking dialog once rooms are selected. */}
            {cart.length > 0 && (
              <Button variant="primary" onClick={() => setIsCartOpen(true)} className="rounded-xl font-semibold">
                Review &amp; Book ({cart.length})
              </Button>
            )}
            <Link to={myBookingsPath}>
              <Button variant="secondary" className="rounded-xl font-semibold">My Bookings</Button>
            </Link>
          </div>
        }
      />

      {(!searched || editingSearch) && (
      <SearchHero
        photo={(rooms.find((r) => r.roomTypeId === 'exotic-cave-room' && r.images[0]) ?? rooms.find((r) => r.images[0]))?.images[0]}
        place={<p className="text-base font-bold empty:hidden">{(destinations.length === 1 ? destinations[0] : destinations.find((d) => d.id === destination))?.label}</p>}
      >
        <form onSubmit={runSearch} noValidate className="m-3 rounded-[24px] bg-[var(--surface)] p-2 font-bold sm:m-6 sm:p-3">
          <div className="grid gap-x-8 gap-y-3 px-3 pb-2 pt-3 sm:px-4 sm:pt-4 lg:grid-cols-2 xl:grid-cols-3">
            <ChoiceBox
              label="Property"
              value={chosenResort}
              onChange={(id) => {
                setDestination(id);
                changeRoomType(ALL_TYPES);
                setFilter(NO_FILTER);
                setBudgetChoice(NO_BUDGET);
                setProblem('');
              }}
            >
              {!chosenResort && <option value="" disabled>Choose a property</option>}
              {destinations.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </ChoiceBox>
            {chosenResort ? (
              <>
            <RoomTypeBox rooms={propertyRooms} value={roomType} onChange={changeRoomType} />
            {categoryBox}
              </>
            ) : (
              <p className={`self-center px-1 lg:col-span-1 xl:col-span-2 ${hintClass}`}>Choose a property to see its room types, categories, room features and budgets.</p>
            )}
          </div>
          {/* On a wide screen the budget is the third column, beside the questions and the ticks below them. */}
          <div className="grid gap-x-8 gap-y-6 px-3 pb-3 pt-3 sm:px-4 lg:grid-cols-2 xl:grid-cols-3 xl:grid-rows-[auto_1fr]">
            <Question icon={PiCalendarBlank} title="When is the stay?">
              <StayDates value={occ} min={today} maxCheckIn={maxCheckIn} maxNights={MAX_STAY_NIGHTS} onChange={updateOcc} />
            </Question>

            <Question icon={PiUsersThree} title="How many people?">
              <div className="divide-y divide-[var(--field-border)] rounded-2xl border border-[var(--field-border)]">
                <Counter label="Adults" value={occ.adults} min={1} max={20} onChange={(adults) => updateOcc({ adults })} />
                <Counter label="Children" value={occ.children} min={0} max={20} onChange={setChildren} />
                <Counter label="Extra beds" value={occ.extraBeds} min={0} max={10} onChange={(extraBeds) => updateOcc({ extraBeds })} />
              </div>
              {occ.children > 0 && (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                  {occ.childAges.map((age, i) => (
                    <label key={i} className="flex items-center gap-2 text-sm font-normal text-[var(--ink)]">
                      Child {i + 1}
                      <select
                        aria-label={`Age of child ${i + 1}`}
                        value={age}
                        onChange={(e) => updateOcc({ childAges: occ.childAges.map((a, j) => (j === i ? Number(e.target.value) : a)) })}
                        className="h-10 rounded-xl bg-[var(--inner)] px-2 text-sm text-[var(--ink)]"
                      >
                        {Array.from({ length: 18 }, (_, a) => <option key={a} value={a}>{count(a, 'year')}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <p className={`mt-2 ${hintClass}`}>
                For one room. You can book more rooms after the search.{occ.children > 0 && ` Children over ${CHILD_RATE_MAX_AGE} count as adults.`}
              </p>
            </Question>

            {chosenResort && <RoomFilters rooms={categoryRooms.flatMap((r) => r.rooms ?? [])} value={filter} onChange={setFilter} className="lg:col-span-2" />}

            {chosenResort && (
            <Question icon={PiWallet} title="What is the budget?" className="xl:col-start-3 xl:row-span-2 xl:row-start-1">
              <BudgetFields
                value={budgetChoice}
                totals={stayTotals}
                noneText={filtering ? 'No room for these guests is known to have everything you chose.' : oneCategory ? 'This category does not take these guests in one room. Try fewer guests or another category.' : oneType ? 'No room of this type takes these guests in one room. Try fewer guests or another room type.' : 'No category takes these guests in one room. Try fewer guests or extra beds.'}
                onChange={setBudgetChoice}
              />
            </Question>
            )}
          </div>

          <div className="mx-3 mt-1 flex flex-col gap-4 border-t border-[var(--field-border)] py-4 sm:mx-4 md:flex-row md:items-center md:justify-between">
            <p className={hintClass}>These are your agency prices.</p>
            <div className="flex items-center gap-3">
              {searched && editingSearch && (
                <button type="button" onClick={() => setEditingSearch(false)} className="min-h-11 rounded-full px-4 text-base text-[var(--ink)] underline-offset-4 hover:underline">
                  Back to results
                </button>
              )}
              <button type="button" disabled={searching} onClick={clearSearch} className="min-h-11 rounded-full border border-[var(--field-border)] px-8 text-base text-[var(--ink)] transition-colors hover:bg-[var(--inner)] disabled:opacity-60">
                Clear
              </button>
              <button type="submit" disabled={searching} className="min-h-11 flex-1 md:flex-none rounded-full bg-[var(--primary)] px-8 sm:px-12 text-base text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)] disabled:opacity-60">
                {searching ? 'Finding rooms...' : 'Find rooms'}
              </button>
            </div>
          </div>
          {problem && <p role="alert" className="px-4 pb-4 text-base text-[#c4262c] dark:text-[#ff9a9d]">{problem}</p>}
        </form>
      </SearchHero>
      )}

      {/* After a search the form folds into a bar with the stay and a row of filters, as on travel sites. */}
      {searched && !editingSearch && (
        <div className="sticky top-0 z-30 -mx-1 mb-5 bg-[var(--canvas)] px-1 pb-2 pt-1">
          <div className="flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1.5 pr-2 sm:gap-3 sm:p-2 sm:pr-3">
            <button type="button" aria-label="Back to the search" onClick={editSearch} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink)] hover:bg-[var(--inner)]">
              <PiArrowLeft aria-hidden className="h-5 w-5" />
            </button>
            <button type="button" onClick={editSearch} className="min-w-0 flex-1 text-left">
              <span className="block truncate text-base font-bold text-[var(--ink)]">{placeName || 'All properties'}</span>
              <span className="block truncate text-sm font-normal text-[var(--muted)]">{stayLine(searched.occ)}</span>
            </button>
            <button type="button" onClick={editSearch} className="flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-[var(--ink)] hover:bg-[var(--inner)]">
              <PiPencilSimpleBold aria-hidden className="h-4 w-4" /> Edit
            </button>
          </div>

          <div className="relative mt-3">
            <div role="toolbar" aria-label="Filters" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {chips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-expanded={sheet === c.id}
                  onClick={() => openSheet(c.id)}
                  className={`flex h-11 max-w-[16rem] shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-bold text-[var(--ink)] transition-colors ${
                    c.active ? 'border-[#d9de4f] bg-[#eef36b]/40' : 'border-[var(--field-border)] bg-[var(--surface)] hover:bg-[var(--inner)]'
                  }`}
                >
                  <span className="truncate">{c.label}</span>
                  <PiCaretDownBold aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform ${sheet === c.id ? 'rotate-180' : ''}`} />
                </button>
              ))}
              {chips.some((c) => c.active) && (
                <button type="button" onClick={clearFilters} className="flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-bold text-[var(--ink)] underline-offset-4 hover:underline">
                  Clear all
                </button>
              )}
            </div>

            {sheet && (
              <>
                {/* On a phone the filter slides up from the bottom; on a wider screen it drops down under the chips. */}
                <div aria-hidden className="fixed inset-0 z-40 bg-black/40 sm:hidden" />
                <div
                  role="dialog"
                  aria-label={chips.find((c) => c.id === sheet)?.title}
                  className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col rounded-t-[28px] bg-[var(--surface)] shadow-2xl sm:absolute sm:bottom-auto sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:max-h-[70vh] sm:w-[420px] sm:rounded-[24px] sm:border sm:border-[var(--line)]"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
                    <h2 className="text-lg font-bold text-[var(--ink)]">{chips.find((c) => c.id === sheet)?.title}</h2>
                    <button type="button" aria-label="Close" onClick={() => setSheet(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--inner)] text-[var(--ink)]">
                      <PiXBold aria-hidden className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 font-bold">
                    {sheet === 'budget' && (
                      <>
                        <BudgetFields value={budgetChoice} totals={stayTotals} onChange={(b) => { setBudgetChoice(b); setSheetProblem(''); }} />
                        {sheetProblem && <p role="alert" className="mt-3 text-sm text-[#c4262c] dark:text-[#ff9a9d]">{sheetProblem}</p>}
                      </>
                    )}
                    {sheet === 'type' && <RoomTypeBox rooms={propertyRooms} value={roomType} onChange={changeRoomType} />}
                    {sheet === 'category' && categoryBox}
                    {sheet === 'features' && <RoomFilters rooms={categoryRooms.flatMap((r) => r.rooms ?? [])} value={filter} onChange={setFilter} />}
                  </div>
                  <div className="flex gap-3 border-t border-[var(--line)] px-5 py-4">
                    {sheet === 'budget' ? (
                      <>
                        <Button onClick={() => setBudgetChoice(NO_BUDGET)} className="flex-1 justify-center">Clear</Button>
                        <Button variant="primary" onClick={applyBudget} className="flex-1 justify-center">Apply</Button>
                      </>
                    ) : (
                      <Button variant="primary" onClick={() => setSheet(null)} className="flex-1 justify-center">Show rooms</Button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}


      <AlertMessage type="info" message={notice} onClose={() => setNotice(null)} />

      {/* Rooms are listed only as the answer to a search: this form, or the search box at the top of the page. */}
      {!editingSearch && (searched || searching || searchText || (roomsError && rooms.length === 0)) && (
        <section ref={resultsRef} aria-live="polite" className="scroll-mt-28 pb-10">
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              {opened && !searching && (
                <button type="button" onClick={() => setOpenCategory(null)} className="mb-4 flex min-h-11 items-center gap-2 rounded-full border border-[var(--field-border)] bg-[var(--surface)] px-5 text-base text-[var(--ink)] transition-colors hover:bg-[var(--inner)]">
                  <PiArrowLeft aria-hidden className="h-5 w-5" />
                  All categories
                </button>
              )}
              <h2 className="text-2xl text-[var(--ink)]">
                {searching
                  ? 'Finding rooms'
                  : !searched
                  ? 'Rooms by name'
                  : opened
                  ? `${opened.room.roomTypeName}, ${count(opened.units!.length, 'free room')}`
                  : inBudget.length > 0
                    ? `${numberedRooms > 0 ? count(numberedRooms, 'room') : count(inBudget.length, 'category', 'categories')} ${budgetText(searched.budget)}`
                    : shown.length > 0
                      ? `Nothing ${budgetText(searched.budget)}. These are the closest`
                      : 'No rooms found'}
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">{searching ? 'Checking rooms and prices for your dates.' : searched ? [stayText(searched.occ), filterText(filter)].filter(Boolean).join(', ') : 'Starting prices for one night. Search above for the price of your dates.'}</p>
            </div>
          </div>

          {!searching && shown.length > 0 && shown.every((r) => r.priced.availabilityUnknown) && (
            <p role="alert" className="mb-4 rounded-2xl bg-amber-100 px-4 py-3 text-sm text-amber-900">We can’t see which rooms are free for these dates. Ask the resort before you promise a room.</p>
          )}
          {isLoading || searching ? (
            <PhotoCardsSkeleton label={searching ? 'Finding rooms' : 'Loading rooms'} />
          ) : roomsError && rooms.length === 0 ? (
            <Message alert>Rooms could not be loaded. {extractError(roomsError)}</Message>
          ) : visibleRooms.length === 0 && open.length === 0 ? (
            <Message>No rooms match your filter.</Message>
          ) : !searched ? (
            <ul className={CARD_GRID}>{visibleRooms.map(renderBrowseCard)}</ul>
          ) : opened ? (
            <ul className={CARD_GRID}>{opened.units!.map((unit) => renderPricedCard(opened.room, opened.priced, false, unit))}</ul>
          ) : (
            <>
              {shown.length > 0 ? (
                <ul className={CARD_GRID}>{shown.flatMap(({ room, priced, units, byNumber }, i) => {
                  const best = i === 0 && searched.budget.to != null && inBudget.length > 0;
                  if (!units) return [renderPricedCard(room, priced, best)];
                  // Someone who typed a room number wants that room, not its category.
                  return byNumber ? units.map((unit, j) => renderPricedCard(room, priced, best && j === 0, unit)) : [renderCategoryCard(room, priced, units, best)];
                })}</ul>
              ) : (
                unavailable.length > 0 && <Message>No room fits this stay. {filtering ? 'Change what the room should have, or try' : 'Try'} other dates, {oneCategory ? 'another category, ' : oneType && 'another room type, '}or fewer guests in one room.</Message>
              )}
              {unavailable.length > 0 && shown.length > 0 && (
                <p className="mt-4 text-sm text-[var(--muted)]">Not available for this stay: {unavailable.map((r) => r.roomTypeName).join(', ')}</p>
              )}
              {notAsked.length > 0 && (
                <>
                  <h3 className="mb-4 mt-8 text-xl text-[var(--ink)]">Not checked for these dates</h3>
                  <ul className={CARD_GRID}>{notAsked.map(renderBrowseCard)}</ul>
                </>
              )}
            </>
          )}
        </section>
      )}

      {checkingRoom && (
        <RoomAvailabilityModal
          room={checkingRoom}
          initial={{
            // The dates from the search bar when they are usable, else tomorrow for one night.
            checkIn: datesValid ? occ.checkIn : addDays(today, 1),
            checkOut: datesValid ? occ.checkOut : addDays(today, 2),
            adults: occ.adults,
            children: occ.children,
            extraBeds: occ.extraBeds,
          }}
          minCheckIn={today}
          maxCheckIn={maxCheckIn}
          maxNights={MAX_STAY_NIGHTS}
          addDays={addDays}
          onClose={() => setCheckingRoom(null)}
          onAdd={(priced, stay) => {
            addRoom(checkingRoom, priced, { ...stay, childAges: Array.from({ length: stay.children }, () => DEFAULT_CHILD_AGE) });
            setCheckingRoom(null);
          }}
        />
      )}

      {/* Booking result (after booking): same dialog shape */}
      {/* The rooms picked so far, while more are being added. The spacer keeps the last cards clear of the bar. */}
      {cart.length > 0 && <div aria-hidden className="h-24" />}
      {cart.length > 0 && !isCartOpen && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-3">
          <div role="status" className="pointer-events-auto flex w-full max-w-2xl items-center gap-4 rounded-full bg-[var(--primary)] py-2 pl-6 pr-2 text-[var(--on-primary)] shadow-2xl">
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold">{count(cart.length, 'room')} selected</p>
              <p className="truncate text-sm opacity-80">{inr(cartTotal)} with GST</p>
            </div>
            <button type="button" onClick={() => setIsCartOpen(true)} className="min-h-11 shrink-0 rounded-full bg-[var(--accent-fill)] px-6 text-sm font-bold text-[#151515] transition-opacity hover:opacity-90">
              Review &amp; Book
            </button>
          </div>
        </div>
      )}

      {!cart.length && result && (
        <div className="fixed inset-0 z-50 lg:flex lg:items-center lg:justify-center lg:p-6">
          <div className="absolute inset-0 bg-slate-950/40" onClick={closeCheckout} />
          <div className="modal-text absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white dark:bg-slate-950 p-5 shadow-2xl animate-slide-up lg:relative lg:inset-auto lg:w-[560px] lg:rounded-3xl lg:animate-pop-in">
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Success Details</span>
              <button onClick={closeCheckout} className="text-xs font-bold text-slate-400">Close</button>
            </div>
            {renderCheckoutPanel()}
          </div>
        </div>
      )}
    </AppShell>
  );
}

function extractError(err: unknown): string {
  return (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Something went wrong';
}
