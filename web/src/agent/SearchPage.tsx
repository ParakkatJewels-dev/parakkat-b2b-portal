import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../hooks/useAuth';
import { Badge, Button, Field, Input, PageHeader, Select, inr } from '../components/ui/kit';
import { Icons } from '../components/layout/icons';
import { PiXLight } from 'react-icons/pi';
import * as bookingApi from '../api/booking.api';
import * as agencyApi from '../api/agency.api';
import type { BrowseRoom } from '../api/booking.api';
import type { PriceLine, PricedRoomType, RatePlan } from '../types/booking';
import { formatDateRange } from '../shared/format';
import { PhotoCarousel } from '../shared/PhotoCarousel';
import { showAlert } from '../lib/alerts';
import { OccStepper } from './OccStepper';
import { RoomAvailabilityModal } from './RoomAvailabilityModal';
import { AlertMessage } from '../components/ui/AlertMessage';

const PLAN_ORDER: RatePlan[] = ['EP', 'CP', 'MAP', 'AP'];

// Search console fields (destination, dates, guests): each is its own visible box, like an input.
const SEGMENT =
  'relative min-w-0 flex-1 cursor-pointer rounded-xl border bg-[var(--inner)] px-4 py-2.5 transition-colors';
const SEGMENT_IDLE = 'border-[var(--field-border)] hover:border-[var(--field-border-focus)]';
const SEGMENT_OPEN = 'border-[var(--field-border-focus)]';
const SEGMENT_LABEL = 'block text-[10px] uppercase tracking-wider text-[var(--muted)]';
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
const CHECKOUT_HEADING = 'text-sm uppercase tracking-wider text-[var(--muted)]';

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

/** e.g. "2 Guests · 0 Extra Beds" (extra beds added to the room, not the room's own beds). */
function guestSummary(occ: { adults: number; children: number; extraBeds: number }): string {
  const guests = occ.adults + occ.children;
  const base = `${guests} Guest${guests === 1 ? '' : 's'}`;
  return `${base} · ${occ.extraBeds} Extra Bed${occ.extraBeds === 1 ? '' : 's'}`;
}
const PLAN_LABEL: Record<RatePlan, string> = { EP: 'EP · Room only', CP: 'CP · Breakfast', MAP: 'MAP · Half board', AP: 'AP · Full board' };
const GRADIENTS = ['from-sky-100 to-blue-100 dark:from-sky-950/30 dark:to-blue-950/30', 'from-emerald-100 to-green-100 dark:from-emerald-950/30 dark:to-green-950/30', 'from-amber-100 to-orange-100 dark:from-amber-950/30 dark:to-orange-950/30', 'from-violet-100 to-purple-100 dark:from-violet-950/30 dark:to-purple-950/30'];

function gradientFor(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}
const cheapestPlan = (rt: PricedRoomType): RatePlan => rt.plans.reduce((a, b) => (a.priceTotal <= b.priceTotal ? a : b)).plan;
const sortedPlans = (rt: PricedRoomType) => [...rt.plans].sort((a, b) => PLAN_ORDER.indexOf(a.plan) - PLAN_ORDER.indexOf(b.plan));

// Stay-date guardrails
const MAX_ADVANCE_DAYS = 365;
const MAX_STAY_NIGHTS = 30;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayStr = () => ymd(new Date());
function addDaysStr(base: string, days: number): string {
  const d = new Date(`${base}T00:00:00`);
  d.setDate(d.getDate() + days);
  return ymd(d);
}
function nightsBetweenStr(checkIn: string, checkOut: string): number {
  return Math.round((new Date(`${checkOut}T00:00:00`).getTime() - new Date(`${checkIn}T00:00:00`).getTime()) / 86400000);
}
function datesOverlapStr(s1: string, e1: string, s2: string, e2: string): boolean {
  return s1 < e2 && e1 > s2;
}

const roomKey = (resortId: string, roomTypeId: string) => `${resortId}::${roomTypeId}`;

interface Occupancy {
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  childAges: number[];
  extraBeds: number;
}

interface CartLine {
  key: string;
  resortId: string;
  resortName: string;
  roomTypeId: string;
  roomTypeName: string;
  plan: RatePlan;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  childAges: number[];
  extraBeds: number;
  nights: number;
  priceTotal: number;
  /** How priceTotal is made up, and the GST the invoice will add. */
  lines?: PriceLine[];
  gst?: { rate: number; amount: number; totalWithGst: number };
  /** Most guests (adults + children) the room type sleeps. */
  maxOccupancy?: number;
  maxAdults?: number;
  maxChildren?: number;
}

export function SearchPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const myBookingsPath = user?.role === 'AGENT' ? '/agent/bookings' : '/agency/bookings';

  const { data: rooms = [], isLoading, error: roomsError } = useQuery({ queryKey: ['browse-rooms'], queryFn: bookingApi.browseRooms });

  const [destination, setDestination] = useState('all');
  const [searchParams] = useSearchParams();
  const [searchText, setSearchText] = useState(searchParams.get('search') ?? '');

  useEffect(() => {
    const q = searchParams.get('search');
    if (q != null) {
      setSearchText(q);
    }
  }, [searchParams]);
  const [occ, setOcc] = useState<Occupancy>({ checkIn: '', checkOut: '', adults: 2, children: 0, childAges: [], extraBeds: 0 });

  // Availability result
  const [searched, setSearched] = useState<{ occ: Occupancy; avail: Record<string, PricedRoomType>; unchecked: string[] } | null>(null);
  const [searching, setSearching] = useState(false);
  // The room whose live availability is being checked in its own window.
  const [checkingRoom, setCheckingRoom] = useState<BrowseRoom | null>(null);
  const [chosenPlan, setChosenPlan] = useState<Record<string, RatePlan>>({});
  const [notice, setNotice] = useState<string | null>(null);

  // Cart / checkout
  const [cart, setCart] = useState<CartLine[]>([]);
  const [guest, setGuest] = useState({ name: '', phone: '', email: '', idType: '', idNumber: '' });
  const [result, setResult] = useState<bookingApi.GroupBookingResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // B2B resale layer — the agency default prefills the control; typing a value
  // overrides it for this booking only (empty = use the default).
  const { data: resaleDefault } = useQuery({ queryKey: ['resale-markup'], queryFn: agencyApi.getResaleMarkup });
  const [resalePctInput, setResalePctInput] = useState('');
  const defaultResalePct = Number(resaleDefault?.defaultResaleMarkupPct ?? 0);
  const parsedOverride = resalePctInput.trim() === '' ? null : Number(resalePctInput);
  const overrideValid = parsedOverride === null || (Number.isFinite(parsedOverride) && parsedOverride >= 0 && parsedOverride <= 500);
  const effectiveResalePct = overrideValid && parsedOverride !== null ? parsedOverride : defaultResalePct;

  // Occupancy counters popover state
  const [showOccPopover, setShowOccPopover] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Custom Calendar state
  const [showCalendarPopover, setShowCalendarPopover] = useState(false);
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const refreshAll = () => ['bookings', 'balance', 'invoices', 'agency-summary', 'agent-summary'].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));

  function updateOcc(patch: Partial<Occupancy>) {
    setOcc((o) => ({ ...o, ...patch }));
    setSearched(null);
    setNotice(null);
  }
  function setChildren(n: number) {
    const count = Math.max(0, Math.min(20, n));
    setOcc((o) => ({ ...o, children: count, childAges: Array.from({ length: count }, (_, i) => o.childAges[i] ?? DEFAULT_CHILD_AGE) }));
    setSearched(null);
  }

  const adjustAdults = (amount: number) => {
    const val = Math.max(1, Math.min(20, occ.adults + amount));
    updateOcc({ adults: val });
  };
  const adjustChildren = (amount: number) => {
    const val = Math.max(0, Math.min(20, occ.children + amount));
    setChildren(val);
  };
  const adjustExtraBeds = (amount: number) => {
    const val = Math.max(0, Math.min(10, occ.extraBeds + amount));
    updateOcc({ extraBeds: val });
  };

  const friendlyDate = (dateStr: string) => {
    if (!dateStr) return 'Choose date';
    const d = new Date(`${dateStr}T00:00:00`);
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const startDayOfWeek = (year: number, month: number) => new Date(year, month, 1).getDay();

  const handleDayClick = (dateStr: string) => {
    if (!occ.checkIn || (occ.checkIn && occ.checkOut)) {
      updateOcc({ checkIn: dateStr, checkOut: '' });
    } else {
      if (dateStr < occ.checkIn) {
        updateOcc({ checkIn: dateStr, checkOut: '' });
      } else if (dateStr === occ.checkIn) {
        setNotice('A stay needs at least 1 night. Check-out must be after check-in.');
      } else {
        updateOcc({ checkOut: dateStr });
        setShowCalendarPopover(false);
      }
    }
  };

  const renderCalendar = () => {
    const todayMidnight = new Date();
    todayMidnight.setHours(0,0,0,0);
    const maxDate = new Date();
    maxDate.setDate(maxDate.getDate() + MAX_ADVANCE_DAYS);
    maxDate.setHours(0,0,0,0);

    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const days = [];
    const totalDays = daysInMonth(calYear, calMonth);
    const startOfWeek = startDayOfWeek(calYear, calMonth);

    const prevMonthDays = daysInMonth(calYear, calMonth - 1);
    for (let i = startOfWeek - 1; i >= 0; i--) {
      const pDay = prevMonthDays - i;
      const prevDate = new Date(calYear, calMonth - 1, pDay);
      days.push({ date: prevDate, isCurrentMonth: false, label: pDay });
    }

    for (let d = 1; d <= totalDays; d++) {
      const currentDate = new Date(calYear, calMonth, d);
      days.push({ date: currentDate, isCurrentMonth: true, label: d });
    }

    const prevMonth = () => {
      if (calMonth === 0) {
        setCalMonth(11);
        setCalYear(calYear - 1);
      } else {
        setCalMonth(calMonth - 1);
      }
    };

    const nextMonth = () => {
      if (calMonth === 11) {
        setCalMonth(0);
        setCalYear(calYear + 1);
      } else {
        setCalMonth(calMonth + 1);
      }
    };

    return (
      <div className="w-80 p-4 bg-white dark:bg-slate-950 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3 border-b border-slate-100 dark:border-slate-805 pb-2">
          <button type="button" onClick={prevMonth} className="p-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-500">
            <Icons.chevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-bold text-slate-850 dark:text-white">
            {monthNames[calMonth]} {calYear}
          </span>
          <button type="button" onClick={nextMonth} className="p-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-500">
            <Icons.chevronDown className="h-4 w-4 -rotate-90" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 mb-1">
          {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(w => (
            <div key={w} className="py-1">{w}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {days.map((item, index) => {
            const dateStr = ymd(item.date);
            const isToday = dateStr === today;
            const isBeforeToday = item.date < todayMidnight;
            const isAfterMax = item.date > maxDate;
            const isDisabled = !item.isCurrentMonth || isBeforeToday || isAfterMax;

            const isCheckIn = occ.checkIn === dateStr;
            const isCheckOut = occ.checkOut === dateStr;
            const isSelected = isCheckIn || isCheckOut;
            
            let inRange = false;
            if (occ.checkIn && occ.checkOut) {
              inRange = dateStr > occ.checkIn && dateStr < occ.checkOut;
            } else if (occ.checkIn && hoveredDate) {
              inRange = dateStr > occ.checkIn && dateStr <= hoveredDate;
            }

            return (
              <button
                key={index}
                type="button"
                disabled={isDisabled}
                onClick={() => handleDayClick(dateStr)}
                onMouseEnter={() => !occ.checkOut && setHoveredDate(dateStr)}
                className={`py-1.5 rounded-lg flex items-center justify-center font-semibold transition-all relative ${
                  isDisabled
                    ? 'text-slate-200 dark:text-slate-700 cursor-not-allowed font-normal'
                    : isSelected
                      ? 'bg-blue-600 text-white shadow-sm z-10'
                      : inRange
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 rounded-none'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-105 dark:hover:bg-slate-800'
                } ${isToday && !isSelected ? 'border border-blue-400/40 text-blue-600' : ''}`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 border-t border-slate-100 dark:border-slate-800 pt-2 flex justify-between items-center text-[10px] text-slate-400">
          <div>
            {occ.checkIn ? (
              <span className="font-semibold text-slate-650 dark:text-slate-300">
                In: {friendlyDate(occ.checkIn)}
              </span>
            ) : 'Select check-in'}
          </div>
          <div>
            {occ.checkOut ? (
              <span className="font-semibold text-slate-650 dark:text-slate-300">
                Out: {friendlyDate(occ.checkOut)}
              </span>
            ) : 'Select check-out'}
          </div>
        </div>
      </div>
    );
  };

  const renderOccupancyPopoverContent = () => (

    <div onClick={(e) => e.stopPropagation()} className="cursor-default text-left">
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2 mb-3">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-450">Occupancy Details</span>
        <button type="button" onClick={() => setShowOccPopover(false)} className="text-xs font-semibold text-blue-650 dark:text-blue-400">Apply</button>
      </div>
      <div className="space-y-4">
        {/* Adults Counter */}
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Adults</div>
            <div className="text-[10px] text-slate-450">Ages 18+</div>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => adjustAdults(-1)} className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center font-bold text-slate-650 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-900">-</button>
            <span className="text-sm font-bold text-slate-800 dark:text-white w-4 text-center">{occ.adults}</span>
            <button type="button" onClick={() => adjustAdults(1)} className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center font-bold text-slate-650 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-900">+</button>
          </div>
        </div>

        {/* Children Counter */}
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Children</div>
            <div className="text-[10px] text-slate-450">Ages 0-17</div>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => adjustChildren(-1)} className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center font-bold text-slate-650 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-900">-</button>
            <span className="text-sm font-bold text-slate-800 dark:text-white w-4 text-center">{occ.children}</span>
            <button type="button" onClick={() => adjustChildren(1)} className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center font-bold text-slate-650 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-900">+</button>
          </div>
        </div>

        {/* Extra Beds Counter */}
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Extra Beds</div>
            <div className="text-[10px] text-slate-450">Rollaway setup</div>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => adjustExtraBeds(-1)} className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center font-bold text-slate-650 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-900">-</button>
            <span className="text-sm font-bold text-slate-800 dark:text-white w-4 text-center">{occ.extraBeds}</span>
            <button type="button" onClick={() => adjustExtraBeds(1)} className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center font-bold text-slate-650 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-900">+</button>
          </div>
        </div>

        {occ.children > 0 && (
          <div className="mt-2 border-t border-slate-100 dark:border-slate-800 pt-3">
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Child ages (pricing factor)</div>
            <div className="grid grid-cols-2 gap-2 max-h-24 overflow-y-auto custom-scrollbar">
              {occ.childAges.map((age, i) => (
                <div key={i} className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-slate-500">Child {i + 1}</span>
                  <input
                    type="number"
                    min={0}
                    max={17}
                    value={age}
                    onChange={(e) => updateOcc({ childAges: occ.childAges.map((a, j) => (j === i ? Number(e.target.value) : a)) })}
                    className="w-10 rounded border border-slate-200 dark:border-slate-800 px-1 py-0.5 text-center text-xs bg-transparent"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const today = todayStr();
  const maxCheckIn = addDaysStr(today, MAX_ADVANCE_DAYS);
  const nights = occ.checkIn && occ.checkOut ? nightsBetweenStr(occ.checkIn, occ.checkOut) : 0;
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
      [...new Map(rooms.map((r) => [r.resortId, r.location ? `${r.resortName} · ${r.location}` : r.resortName]))]
        .map(([id, label]) => ({ id, label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [rooms],
  );
  const destinationLabel = destinations.find((x) => x.id === destination)?.label ?? 'All Destinations';
  const visibleRooms = useMemo(
    () =>
      rooms
        .filter((r) => destination === 'all' || r.resortId === destination)
        .filter((r) => [r.roomTypeName, r.resortName, r.location].some((f) => f.toLowerCase().includes(searchText.toLowerCase()))),
    [rooms, destination, searchText],
  );

  function nudgeDates() {
    setNotice('Please pick your check-in and check-out dates to see availability.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    (document.getElementById('search-checkin') as HTMLInputElement | null)?.focus();
  }

  async function runSearch() {
    if (!datesValid) { nudgeDates(); return; }
    setSearching(true);
    setNotice(null);
    const everyResort = [...new Set(rooms.map((r) => r.resortId))];
    const resortIds = destination === 'all' ? everyResort : [destination];
    const q = countOlderChildrenAsAdults(occ);
    const settled = await Promise.allSettled(
      resortIds.map((id) =>
        bookingApi.searchAvailability({ resortId: id, checkIn: q.checkIn, checkOut: q.checkOut, guests: q.adults + q.children, adults: q.adults, children: q.children, childAges: q.childAges, extraBeds: q.extraBeds }),
      ),
    );
    const avail: Record<string, PricedRoomType> = {};
    resortIds.forEach((id, i) => {
      const s = settled[i];
      if (s.status === 'fulfilled') for (const rt of s.value) avail[roomKey(id, rt.roomTypeId)] = rt;
    });
    // A property that wasn't asked, or didn't answer, is not sold out: its rooms stay open to another try.
    const failed = resortIds.filter((_, i) => settled[i].status === 'rejected');
    const unchecked = everyResort.filter((id) => !resortIds.includes(id) || failed.includes(id));
    setSearched(failed.length < resortIds.length ? { occ: { ...q }, avail, unchecked } : null);
    setSearching(false);
    if (failed.length > 0) {
      const names = failed.map((id) => rooms.find((r) => r.resortId === id)?.resortName).join(', ');
      void showAlert('error', `We couldn’t check which rooms are free at ${names}. Please try again shortly.`, 'Availability not checked');
    }
  }

  function addRoom(room: BrowseRoom, priced: PricedRoomType, o: Occupancy) {
    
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
        maxOccupancy: priced.maxOccupancy,
        maxAdults: priced.maxAdults,
        maxChildren: priced.maxChildren,
      },
    ]);
    setNotice(`Added ${priced.roomTypeName} at ${room.resortName} to booking.`);
    setIsCartOpen(true);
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
      const roomTypes = await bookingApi.searchAvailability({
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
      setCart((c) => c.map((l) => (l.key === key ? { ...next, nights: rt.nights, priceTotal: price.priceTotal, lines: price.lines, gst: price.gst } : l)));
    } catch (err) {
      setLineErrors((e) => ({ ...e, [key]: extractError(err) }));
    } finally {
      setRequotingKey(null);
    }
  }
  const cartTotal = cart.reduce((s, l) => s + l.priceTotal, 0);
  // GST is added on each room's invoice; the dialog shows it so the payable amount is clear.
  const cartGst = Math.round(cart.reduce((s, l) => s + (l.gst?.amount ?? 0), 0) * 100) / 100;
  const cartHasGst = cart.every((l) => l.gst);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const customerPrice = round2(cart.reduce((s, l) => s + l.priceTotal * (1 + effectiveResalePct / 100), 0));
  const customerGst = round2(cart.reduce((s, l) => s + (l.priceTotal * (1 + effectiveResalePct / 100) * (l.gst?.rate ?? 0)) / 100, 0));
  const availableCount = searched ? visibleRooms.filter((r) => searched.avail[roomKey(r.resortId, r.roomTypeId)]).length : 0;

  async function confirmGroup() {
    setError(null);
    setBusy(true);
    try {
      const guestPayload = { name: guest.name, phone: guest.phone, email: guest.email, idType: guest.idType || undefined, idNumber: guest.idNumber || undefined };
      const res = await bookingApi.createGroupBooking(
        cart.map((l) => ({ resortId: l.resortId, roomTypeId: l.roomTypeId, checkIn: l.checkIn, checkOut: l.checkOut, guests: l.adults + l.children, adults: l.adults, children: l.children, childAges: l.childAges.length ? l.childAges : undefined, extraBeds: l.extraBeds, plan: l.plan, resaleMarkupPct: overrideValid && parsedOverride !== null ? parsedOverride : undefined, guest: guestPayload })),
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
    setResalePctInput('');
    setError(null);
  }

  function renderCheckoutPanel() {
    const awaitingPayment = result?.bookings.some((b) => b.state === 'AWAITING_PAYMENT');
    // Every lead-guest field must be filled in, in a valid format, before the booking can be placed.
    const guestErrors = leadGuestErrors(guest);
    const isFormValid = Object.keys(guestErrors).length === 0;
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
          <div className="space-y-5 text-[var(--ink)]">
            <div className="flex items-center justify-between">
              <span className={CHECKOUT_HEADING}>Selected rooms</span>
              <button onClick={() => setCart([])} className="text-sm text-red-600 hover:underline dark:text-red-400">Clear all</button>
            </div>

            <div className="custom-scrollbar max-h-[26rem] space-y-3 overflow-y-auto pr-1">
              {cart.map((l, index) => (
                <div key={l.key} className="rounded-xl border border-[var(--field-border)] bg-[var(--inner)] p-4">
                  {/* Header: room number, resort and room type on the left; price and Remove on the right. */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      {cart.length > 1 && (
                        <span className="mb-1.5 inline-block rounded-md bg-[var(--primary)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--on-primary)]">
                          Room {index + 1}
                        </span>
                      )}
                      <div className="truncate text-lg font-semibold text-[var(--ink)]">{l.resortName}</div>
                      <div className="truncate text-sm font-medium text-[var(--ink)]">{l.roomTypeName}</div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      {capacityOf(l) !== undefined && (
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
                      <span className="text-lg font-bold tabular-nums text-[var(--ink)]">{requotingKey === l.key ? 'Updating…' : inr(l.priceTotal)}</span>
                      <button
                        onClick={() => removeLine(l.key)}
                        className="rounded-lg border border-[var(--field-border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition hover:border-red-400 hover:text-red-600"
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
                    <div className="mt-4 rounded-xl border border-[var(--field-border)] bg-[var(--surface)] px-4 py-3">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink)]">Price breakdown</div>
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
                          <span className="font-semibold text-[var(--ink)]">Room total</span>
                          <span className="tabular-nums font-semibold text-[var(--ink)]">{inr(l.priceTotal)}</span>
                        </div>
                        {l.gst && (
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
                  <div className="mt-4 divide-y divide-[var(--line)] rounded-xl border border-[var(--field-border)] bg-[var(--surface)] px-4">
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

            <div className="space-y-2 rounded-xl border border-[var(--field-border)] bg-[var(--inner)] px-4 py-3.5">
              <div className="flex items-center justify-between">
                <span className="text-base">Total price{cartHasGst ? ' (before GST)' : ''}</span>
                <span className="text-xl font-semibold tabular-nums">{inr(cartTotal)}</span>
              </div>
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

            {/* B2B resale layer — the agent's own markup and profit preview. */}
            <div className="space-y-3 rounded-xl border border-[#d9de4f] bg-[#eef36b]/25 px-4 py-4 dark:border-[#eef36b]/40 dark:bg-[#eef36b]/10">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-base text-[var(--ink)]">Your markup</div>
                  <div className="text-xs text-[var(--muted)]">Added on top of the total for your customer</div>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={500}
                    step="0.5"
                    value={resalePctInput}
                    onChange={(e) => setResalePctInput(e.target.value)}
                    placeholder={String(defaultResalePct)}
                    aria-label="Your markup percent"
                    className="markup-input h-11 w-24 rounded-lg text-right text-base font-semibold"
                  />
                  <span className="text-base text-[var(--ink)]">%</span>
                </div>
              </div>
              {!overrideValid && <div className="text-sm text-red-600">Markup must be between 0 and 500.</div>}
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--ink)]">Customer price{cartHasGst ? ' (before GST)' : ''}</span>
                <span className="text-base font-semibold tabular-nums">{inr(customerPrice)}</span>
              </div>
              {cartHasGst && (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[var(--ink)]">GST</span>
                    <span className="tabular-nums font-medium text-[var(--ink)]">{inr(customerGst)}</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#151515]/10 pt-2 dark:border-white/10">
                    <span className="text-base font-semibold text-[var(--ink)]">Customer pays</span>
                    <span className="text-lg font-bold tabular-nums text-[var(--ink)]">{inr(customerPrice + customerGst)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--ink)]">Your profit</span>
                <span className="text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{inr(customerPrice - cartTotal)}</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--muted)]">
                {cartHasGst
                  ? 'You pay the total payable above; your customer pays the amount shown here. GST is collected and passed on, so your profit is the difference before GST.'
                  : 'You pay the total price above; your customer pays the customer price.'}{' '}
                Leave blank for the agency default ({defaultResalePct}%).
              </p>
            </div>

            <div className="border-t border-[var(--line)] pt-5">
              <span className={CHECKOUT_HEADING}>Lead guest details</span>
              <div className="mt-3 grid grid-cols-1 gap-4">
                <Field label="Guest Name *">
                  <Input
                    value={guest.name}
                    onChange={(e) => setGuest({ ...guest, name: e.target.value })}
                    placeholder="Full name"
                    className="h-11 w-full rounded-lg text-sm"
                    required
                  />
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Mobile *">
                    <Input
                      value={guest.phone}
                      onChange={(e) => setGuest({ ...guest, phone: e.target.value })}
                      placeholder="10-digit mobile"
                      inputMode="tel"
                      className="h-11 w-full rounded-lg text-sm"
                      required
                    />
                    {showError('phone') && <p className="mt-1 text-xs text-red-600">{showError('phone')}</p>}
                  </Field>
                  <Field label="Email *">
                    <Input
                      type="email"
                      value={guest.email}
                      onChange={(e) => setGuest({ ...guest, email: e.target.value })}
                      placeholder="guest@example.com"
                      className="h-11 w-full rounded-lg text-sm"
                      required
                    />
                    {showError('email') && <p className="mt-1 text-xs text-red-600">{showError('email')}</p>}
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="ID Type *">
                    <Select
                      value={guest.idType}
                      onChange={(v) => setGuest({ ...guest, idType: v })}
                      className="h-11 w-full cursor-pointer rounded-lg bg-[var(--inner)] px-3 text-sm text-[var(--ink)]"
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
                    <Input
                      value={guest.idNumber}
                      onChange={(e) => setGuest({ ...guest, idNumber: e.target.value })}
                      placeholder="Last 4 or more"
                      className="h-11 w-full rounded-lg text-sm"
                      required
                    />
                    {showError('idNumber') && <p className="mt-1 text-xs text-red-600">{showError('idNumber')}</p>}
                  </Field>
                </div>
              </div>
            </div>

            <Button
              variant="primary"
              disabled={busy || cart.length === 0 || !isFormValid}
              title={isFormValid ? undefined : 'Fill in all lead guest details to book'}
              onClick={confirmGroup}
              className="mt-2 h-12 w-full justify-center rounded-xl text-base shadow-md disabled:opacity-40"
            >
              {busy ? 'Processing Booking...' : `Book ${cart.length} Room${cart.length === 1 ? '' : 's'}`}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Search & Book"
        subtitle="Search destinations, check live inventories, and secure bookings instantly."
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

      <div className="mb-4 rounded-2xl border border-slate-200/50 bg-white dark:border-slate-800/40 p-4 shadow-sm relative">
        {/* DESKTOP SEARCH CONSOLE */}
        <div className="relative hidden items-stretch gap-2 lg:flex">
          
          {/* Destination Segment */}
          <div className={`${SEGMENT} ${SEGMENT_IDLE}`}>
            <span className={SEGMENT_LABEL}>Destination</span>
            <div className="font-semibold text-slate-850 dark:text-slate-200 text-xs sm:text-sm mt-0.5 truncate">
              {destinationLabel}
            </div>
            <select
              aria-label="Destination"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            >
              <option value="all">All Destinations</option>
              {destinations.map((x) => (
                <option key={x.id} value={x.id}>{x.label}</option>
              ))}
            </select>
          </div>

          {/* Check-in Date Segment */}
          <div className={`${SEGMENT} ${showCalendarPopover ? SEGMENT_OPEN : SEGMENT_IDLE}`} onClick={() => { setShowCalendarPopover(!showCalendarPopover); setShowOccPopover(false); }}>
            <span className={SEGMENT_LABEL}>Check-in</span>
            <div className="font-semibold text-slate-850 dark:text-slate-255 text-xs sm:text-sm mt-0.5 truncate">
              {occ.checkIn ? friendlyDate(occ.checkIn) : 'Choose date'}
            </div>
            
            {showCalendarPopover && (
              <div className="absolute left-0 top-full mt-2.5 z-50" onClick={(e) => e.stopPropagation()}>
                {renderCalendar()}
              </div>
            )}
          </div>

          {/* Check-out Date Segment */}
          <div className={`${SEGMENT} ${showCalendarPopover ? SEGMENT_OPEN : SEGMENT_IDLE}`} onClick={() => { setShowCalendarPopover(!showCalendarPopover); setShowOccPopover(false); }}>
            <span className={SEGMENT_LABEL}>Check-out</span>
            <div className="font-semibold text-slate-855 dark:text-slate-255 text-xs sm:text-sm mt-0.5 truncate">
              {occ.checkOut ? friendlyDate(occ.checkOut) : 'Choose date'}
            </div>
          </div>

          {/* Guests & Beds Segment */}
          <div className={`${SEGMENT} ${showOccPopover ? SEGMENT_OPEN : SEGMENT_IDLE}`} onClick={() => { setShowOccPopover(!showOccPopover); setShowCalendarPopover(false); }}>
            <span className={SEGMENT_LABEL}>Guests &amp; Extra Beds</span>
            <div className="font-semibold text-slate-800 dark:text-slate-200 text-xs sm:text-sm mt-0.5 truncate">
              {guestSummary(occ)}
            </div>
            
            {showOccPopover && (
              <div className="absolute right-0 top-full mt-2.5 z-50 w-72 rounded-2xl border border-slate-200 dark:border-slate-800/60 bg-white dark:bg-slate-950 p-4 shadow-xl animate-fade-up">
                {renderOccupancyPopoverContent()}
              </div>
            )}
          </div>

          {/* Search Button Segment */}
          <div className="flex shrink-0 items-center pl-1">
            <Button
              variant="primary"
              disabled={searching}
              onClick={() => { runSearch(); setShowOccPopover(false); setShowCalendarPopover(false); }}
              className="flex h-full min-h-[52px] items-center gap-1.5 rounded-xl px-6 text-sm shadow-sm"
            >
              <Icons.search className="h-4 w-4" />
              {searching ? 'Checking…' : 'Search'}
            </Button>
          </div>

        </div>

        {/* MOBILE VIEWPORTS SEARCH CONSOLE */}
        <div className="lg:hidden flex flex-col gap-3">
          {/* Destination Slot */}
          <div className={`${SEGMENT} ${SEGMENT_IDLE} flex items-center justify-between`}>
            <div>
              <span className={SEGMENT_LABEL}>Destination</span>
              <div className="font-semibold text-slate-850 dark:text-slate-200 text-sm mt-0.5">
                {destinationLabel}
              </div>
            </div>
            <Icons.chevronDown className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Destination"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            >
              <option value="all">All Destinations</option>
              {destinations.map((x) => (
                <option key={x.id} value={x.id}>{x.label}</option>
              ))}
            </select>
          </div>

          {/* Dates grid */}
          <div className="relative grid grid-cols-2 gap-3">
            <div className={`${SEGMENT} ${showCalendarPopover ? SEGMENT_OPEN : SEGMENT_IDLE}`} onClick={() => { setShowCalendarPopover(!showCalendarPopover); setShowOccPopover(false); }}>
              <span className={SEGMENT_LABEL}>Check-in</span>
              <div className="font-semibold text-slate-855 dark:text-slate-250 text-xs sm:text-sm mt-0.5">
                {occ.checkIn ? friendlyDate(occ.checkIn) : 'Choose date'}
              </div>
            </div>

            <div className={`${SEGMENT} ${showCalendarPopover ? SEGMENT_OPEN : SEGMENT_IDLE}`} onClick={() => { setShowCalendarPopover(!showCalendarPopover); setShowOccPopover(false); }}>
              <span className={SEGMENT_LABEL}>Check-out</span>
              <div className="font-semibold text-slate-855 dark:text-slate-250 text-xs sm:text-sm mt-0.5">
                {occ.checkOut ? friendlyDate(occ.checkOut) : 'Choose date'}
              </div>
            </div>

            {showCalendarPopover && (
              <div className="absolute left-0 right-0 top-full mt-2.5 z-50 flex justify-center" onClick={(e) => e.stopPropagation()}>
                {renderCalendar()}
              </div>
            )}
          </div>

          {/* Guests & Beds dropdown wrapper */}
          <div className={`${SEGMENT} ${SEGMENT_IDLE} flex items-center justify-between`} onClick={() => { setShowOccPopover(!showOccPopover); setShowCalendarPopover(false); }}>
            <div>
              <span className={SEGMENT_LABEL}>Guests &amp; Extra Beds</span>
              <div className="font-semibold text-slate-855 dark:text-slate-200 text-sm mt-0.5">
                {guestSummary(occ)}
              </div>
            </div>
            <Icons.chevronDown className="h-4 w-4 text-slate-400" />
            
            {showOccPopover && (
              <div className="absolute left-0 right-0 top-full mt-2.5 z-50 rounded-2xl border border-slate-200 dark:border-slate-800/60 bg-white dark:bg-slate-950 p-4 shadow-xl animate-fade-up">
                {renderOccupancyPopoverContent()}
              </div>
            )}
          </div>

          {/* Search Trigger Button */}
          <Button variant="primary" type="button" disabled={searching} onClick={() => { runSearch(); setShowOccPopover(false); setShowCalendarPopover(false); }} className="w-full justify-center py-2.5 font-bold shadow-sm mt-1 rounded-xl">
            <Icons.search className="h-4 w-4" />
            {searching ? 'Checking Availability…' : 'Search available rooms'}
          </Button>
        </div>

        {dateError && <p className="mt-3 rounded-xl bg-red-50 dark:bg-red-950/20 px-3 py-2 text-xs text-red-655 border border-red-100 dark:border-red-900/30">{dateError}</p>}
      </div>

      <div className="mb-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900/30 border border-slate-200/40 dark:border-slate-800/40 p-3 rounded-2xl shadow-sm">
        <div className="w-full sm:w-80 relative flex items-center">
          <Input value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Filter hotel or room type..." className="w-full pr-8 rounded-xl" />
          {searchText && (
            <button onClick={() => setSearchText('')} className="absolute right-3.5 text-slate-400 hover:text-slate-600 text-xs">Clear</button>
          )}
        </div>
        {searched ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
            <span className="text-sm text-[var(--muted)]">
              {availableCount} of {visibleRooms.length} rooms available
            </span>
            {/* The searched stay, highlighted so it's clear which dates the prices are for. */}
            <span className="inline-flex items-center gap-2 rounded-full border border-[#151515]/15 bg-[#eef36b] px-4 py-2 text-sm text-[#151515]">
              <Icons.bookings className="h-4 w-4" />
              {friendlyDate(searched.occ.checkIn)} → {friendlyDate(searched.occ.checkOut)}
              <span className="text-[#151515]/60">
                · {nightsBetweenStr(searched.occ.checkIn, searched.occ.checkOut)} night
                {nightsBetweenStr(searched.occ.checkIn, searched.occ.checkOut) === 1 ? '' : 's'}
              </span>
            </span>
          </div>
        ) : (
          <div className="shrink-0 text-sm text-[var(--muted)]">{visibleRooms.length} room types cataloged · Select dates to view rates</div>
        )}
      </div>

      <AlertMessage type="info" message={notice} onClose={() => setNotice(null)} />

      {/* Main double-column desktop / collapsible mobile panel workflow */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Side: Room list */}
        <div className="w-full">
          {isLoading || searching ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="animate-pulse rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"><div className="h-32 rounded-t-2xl bg-slate-100 dark:bg-slate-800" /><div className="space-y-2.5 p-4"><div className="h-4 w-2/3 rounded bg-slate-100 dark:bg-slate-800" /><div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800" /></div></div>
              ))}
            </div>
          ) : roomsError && rooms.length === 0 ? (
            <div role="alert" className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Rooms could not be loaded. {extractError(roomsError)}
            </div>
          ) : visibleRooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500 dark:text-slate-400">
              <Icons.search className="h-8 w-8 mx-auto text-slate-300 mb-2" />
              No room types match your search filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 pb-28 sm:grid-cols-2 xl:grid-cols-3">
              {visibleRooms.map((r, i) => {
                const key = roomKey(r.resortId, r.roomTypeId);
                const priced = searched?.avail[key];
                // The property system lists this room without a guest limit, so it can't be priced for any dates.
                const noGuestLimit = r.maxOccupancy < 1;
                const unavailable = !!searched && !priced && !searched.unchecked.includes(r.resortId);
                const plan = priced ? chosenPlan[key] ?? cheapestPlan(priced) : 'EP';
                const planPrice = priced?.plans.find((p) => p.plan === plan) ?? priced?.plans[0];
                
                const overlappingInCart = searched && priced
                  ? cart.filter((l) =>
                      l.roomTypeId === priced.roomTypeId &&
                      datesOverlapStr(l.checkIn, l.checkOut, searched.occ.checkIn, searched.occ.checkOut)
                    ).length
                  : 0;
                const isLimitReached = priced ? overlappingInCart >= priced.availableCount : false;
                // Rooms still free for these dates after the ones already in this booking.
                const roomsLeft = priced ? Math.max(0, priced.availableCount - overlappingInCart) : 0;
                
                return (
                  <div key={key} className={`animate-fade-up overflow-hidden rounded-2xl border bg-white dark:bg-slate-900 transition-all duration-300 ${unavailable ? 'border-slate-200 dark:border-slate-800/60 opacity-55' : 'border-slate-200 dark:border-slate-800/40 hover:shadow-md hover:-translate-y-0.5'}`} style={{ animationDelay: `${i * 30}ms` }}>
                    {/* Header Image Illustration */}
                    <div className={`relative flex h-44 items-center justify-center bg-gradient-to-br ${gradientFor(r.roomTypeId)} text-blue-500 dark:text-blue-400`}>
                      {r.images.length > 0 ? (
                        <PhotoCarousel images={r.images} alt={r.roomTypeName} />
                      ) : (
                        <Icons.resorts className="h-10 w-10 opacity-80" />
                      )}
                      <span className="absolute right-3 top-3">
                        {priced ? <Badge tone={roomsLeft === 0 ? 'red' : roomsLeft <= 3 ? 'amber' : 'green'}>{roomsLeft === 0 ? 'All added' : `${roomsLeft} left`}</Badge>
                          : noGuestLimit ? <Badge tone="slate">Not bookable yet</Badge>
                          : unavailable ? <Badge tone="red">Sold out</Badge>
                            : null}
                      </span>
                    </div>

                    <div className="p-4">
                      <div className="font-bold text-slate-800 dark:text-white leading-tight">{r.roomTypeName}</div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">{[r.resortName, r.location].filter(Boolean).join(' · ')}</div>
                      <div className="mt-2 inline-flex items-center gap-1.5 text-sm text-[var(--muted)]">
                        <Icons.agents className="h-4 w-4" />
                        Max occupancy: <span className="text-[var(--ink)]">{noGuestLimit ? 'not set' : `${r.maxOccupancy} guest${r.maxOccupancy === 1 ? '' : 's'}`}</span>
                        {!noGuestLimit && r.maxChildren !== undefined && (
                          <span>
                            · up to <span className="text-[var(--ink)]">{r.maxChildren} child{r.maxChildren === 1 ? '' : 'ren'}</span>
                          </span>
                        )}
                      </div>
                      {priced && (
                        <div className="mt-3 text-sm">
                          <div className="flex items-center gap-2">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${roomsLeft === 0 ? 'bg-red-500' : roomsLeft <= 3 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                            <span className="text-[var(--ink)]">
                              {priced.availableCount} room{priced.availableCount === 1 ? '' : 's'} available
                            </span>
                          </div>
                          {overlappingInCart > 0 && (
                            <div className="mt-0.5 pl-4 text-[var(--muted)]">
                              {overlappingInCart} in your booking · {roomsLeft === 0 ? 'none left' : `${roomsLeft} left`}
                            </div>
                          )}
                        </div>
                      )}

                      {priced ? (
                        <>
                          {/* Segmented plan pricing selector */}
                          <div className="mt-4 flex gap-1 rounded-xl bg-[var(--inner)] p-1">
                            {sortedPlans(priced).map((p) => {
                              const on = p.plan === plan;
                              return (
                                <button
                                  key={p.plan}
                                  onClick={() => setChosenPlan((s) => ({ ...s, [key]: p.plan }))}
                                  className={`min-w-0 flex-1 rounded-lg px-1 py-2 text-center transition-all ${
                                    on
                                      ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                                      : 'text-[var(--ink)] hover:bg-[var(--line)]'
                                  }`}
                                >
                                  <div className={`text-[11px] uppercase tracking-wide ${on ? 'opacity-70' : 'text-[var(--muted)]'}`}>{p.plan}</div>
                                  <div className="mt-0.5 text-[13px] tabular-nums">{inr(p.priceTotal)}</div>
                                </button>
                              );
                            })}
                          </div>
                          
                          <div className="mt-4 flex items-end justify-between border-t border-slate-100 dark:border-slate-800 pt-3">
                            <div>
                              <div className="text-lg tabular-nums text-[var(--ink)]">{inr(planPrice!.priceTotal)}</div>
                              <div className="text-xs text-[var(--muted)]">
                                {priced.nights === 1
                                  ? 'Total for 1 night'
                                  : `${inr(planPrice!.pricePerNight)} per night × ${priced.nights} nights`}
                              </div>
                            </div>
                            {isLimitReached ? (
                              // Every free room of this type is already in the booking: go finish it.
                              <Button variant="primary" onClick={() => setIsCartOpen(true)} className="rounded-xl px-4 py-2 font-bold text-xs shadow-sm">
                                Review &amp; Book →
                              </Button>
                            ) : (
                              <Button variant="primary" onClick={() => addRoom(r, priced, searched!.occ)} className="rounded-xl px-4 py-2 font-bold text-xs shadow-sm">
                                + Add room
                              </Button>
                            )}
                          </div>
                        </>
                      ) : noGuestLimit ? (
                        <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                          <div className="flex items-end justify-between gap-3">
                            <div>
                              <div className="text-[9px] text-slate-400 uppercase tracking-wider">Indicative rate</div>
                              <div className="text-base font-extrabold text-slate-850 dark:text-white">{inr(r.indicativePricePerNight)}</div>
                              <div className="text-[9px] text-slate-400">per night base</div>
                            </div>
                            <Button variant="secondary" onClick={() => setCheckingRoom(r)} aria-label={`Check availability of ${r.roomTypeName}`} className="rounded-xl text-xs font-bold py-2 px-3.5">
                              Check availability
                            </Button>
                          </div>
                          <div className="mt-2 text-xs text-[var(--muted)]">Can’t be booked until the hotel sets a guest limit.</div>
                        </div>
                      ) : unavailable ? (
                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-3">
                          <div className="text-[11px] text-slate-400">Not available for these dates.</div>
                          <Button variant="secondary" onClick={() => setCheckingRoom(r)} aria-label={`Try other dates for ${r.roomTypeName}`} className="rounded-xl text-xs py-1.5 px-3">Try other dates</Button>
                        </div>
                      ) : (
                        <div className="mt-4 flex items-end justify-between border-t border-slate-100 dark:border-slate-800 pt-3">
                          <div>
                            <div className="text-[9px] text-slate-400 uppercase tracking-wider">Indicative rate</div>
                            <div className="text-base font-extrabold text-slate-850 dark:text-white">{inr(r.indicativePricePerNight)}</div>
                            <div className="text-[9px] text-slate-400">per night base</div>
                          </div>
                          <Button variant="primary" onClick={() => setCheckingRoom(r)} aria-label={`Check availability of ${r.roomTypeName}`} className="rounded-xl text-xs font-bold py-2 px-3.5 shadow-sm">
                            Check availability
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>

      {checkingRoom && (
        <RoomAvailabilityModal
          room={checkingRoom}
          initial={{
            // The dates from the search bar when they are usable, else tomorrow for one night.
            checkIn: datesValid ? occ.checkIn : addDaysStr(today, 1),
            checkOut: datesValid ? occ.checkOut : addDaysStr(today, 2),
            adults: occ.adults,
            children: occ.children,
            extraBeds: occ.extraBeds,
          }}
          minCheckIn={today}
          maxCheckIn={maxCheckIn}
          maxNights={MAX_STAY_NIGHTS}
          addDays={addDaysStr}
          onClose={() => setCheckingRoom(null)}
          onAdd={(priced, stay) => {
            addRoom(checkingRoom, priced, { ...stay, childAges: Array.from({ length: stay.children }, () => DEFAULT_CHILD_AGE) });
            setCheckingRoom(null);
          }}
        />
      )}

      {/* Booking dialog: opens when a room is added. Centred on desktop, a bottom sheet on phones. */}
      {isCartOpen && cart.length > 0 && (
        <div className="fixed inset-0 z-50 lg:flex lg:items-center lg:justify-center lg:p-6">
          <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs" onClick={() => setIsCartOpen(false)} />
          <div className="modal-text absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white dark:bg-slate-950 shadow-2xl animate-slide-up border-t border-slate-200/50 dark:border-slate-850/60 flex flex-col pb-6 lg:relative lg:inset-auto lg:w-[560px] lg:rounded-3xl lg:border lg:pb-2 lg:animate-pop-in">
            <div className="sticky top-0 bg-white dark:bg-slate-950 px-5 py-4 border-b border-slate-100 dark:border-slate-800/50 flex items-center justify-between z-10">
              <div>
                <h3 className="text-xl text-[var(--ink)]">Review &amp; Book</h3>
                <span className="text-sm text-[var(--muted)]">{cart.length} room{cart.length === 1 ? '' : 's'} · {inr(cartTotal)}</span>
              </div>
              <button
                onClick={() => setIsCartOpen(false)}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--field-border)] text-[var(--ink)] transition-colors hover:bg-[var(--inner)]"
              >
                <PiXLight className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
              {renderCheckoutPanel()}
            </div>
          </div>
        </div>
      )}

      {/* Booking result (after booking): same dialog shape */}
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
