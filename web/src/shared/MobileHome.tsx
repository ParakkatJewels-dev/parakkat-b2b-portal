import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiBedDuotone, PiCaretRightBold, PiClockBold, PiMagnifyingGlassBold, PiPercentBold, PiXBold } from 'react-icons/pi';
import { Link, useNavigate } from '../lib/router';
import * as bookingApi from '../api/booking.api';
import type { AgencySummary } from '../types/dashboard';
import type { BookingState } from '../types/booking';
import { formatDate } from './format';
import { HeartButton } from './Wishlist';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

const CONFIRMED: BookingState[] = ['CONFIRMED_ON_CREDIT', 'PAID', 'CONFIRMED', 'COMMITTED'];
const PENDING: BookingState[] = ['DRAFT', 'AWAITING_PAYMENT'];
const CANCELLED: BookingState[] = ['CANCELLED', 'EXPIRED'];

const STATE_LABEL: Partial<Record<BookingState, string>> = {
  DRAFT: 'Draft',
  AWAITING_PAYMENT: 'Awaiting payment',
  CONFIRMED_ON_CREDIT: 'Confirmed',
  PAID: 'Paid',
  CONFIRMED: 'Confirmed',
  COMMITTED: 'Confirmed',
  COMMIT_FAILED: 'Needs attention',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

const TOAST_KEY = 'mobile-home-checkin-toast';

/**
 * The phone home for agents and agencies, laid out like a booking app:
 * a search pill, a coupon row, a swipeable row of rooms,
 * booking chips, recent bookings and a small reminder above the tab bar.
 */
export function MobileHome({ data, bookingsPath }: { data: AgencySummary; bookingsPath: string }) {
  const navigate = useNavigate();
  const { data: rooms = [] } = useQuery({ queryKey: ['browse-rooms'], queryFn: bookingApi.browseRooms, staleTime: 5 * 60_000 });
  const withPhotos = rooms.filter((r) => r.images.length > 0);
  const slides = withPhotos.filter((r) => r.resortName === withPhotos[0]?.resortName).slice(0, 10);


  const [toast, setToast] = useState(false);
  useEffect(() => {
    setToast(data.kpis.upcomingCheckIns > 0 && sessionStorage.getItem(TOAST_KEY) !== 'closed');
  }, [data.kpis.upcomingCheckIns]);
  const closeToast = () => {
    sessionStorage.setItem(TOAST_KEY, 'closed');
    setToast(false);
  };

  const count = (states: BookingState[]) =>
    data.bookingsByStatus.filter((s) => states.includes(s.state)).reduce((n, s) => n + s.count, 0);
  const chips = [
    { label: 'Upcoming check-ins', value: data.kpis.upcomingCheckIns },
    { label: 'Confirmed', value: count(CONFIRMED) },
    { label: 'Pending', value: count(PENDING) },
    { label: 'Cancelled', value: count(CANCELLED) },
    { label: 'All bookings', value: data.kpis.totalBookings },
  ];

  return (
    <div className="-mx-3 -mt-6 md:mx-0 md:mt-0">
      <div className="flex flex-col gap-7 px-3 pt-4 md:gap-9 md:px-0 md:pt-0">
        {/* Search, like Search & Book */}
        <section className="md:mx-auto md:w-full md:max-w-2xl lg:hidden">
          <button
            type="button"
            onClick={() => navigate('/book?find=1')}
            className="flex min-h-14 w-full items-center justify-center gap-3 rounded-full border border-[var(--line)] bg-[var(--surface)] px-5 text-[var(--ink)]"
          >
            <PiMagnifyingGlassBold className="h-5 w-5 shrink-0" aria-hidden />
            <span className="truncate text-base font-bold">Start your search</span>
          </button>
          <Link
            to="/book"
            className="mt-3 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--ink)]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-fill)] text-[#151515]">
              <PiPercentBold className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">Have a sales coupon?</span>
              <span className="block text-xs text-[var(--muted)]">Save 5% at checkout</span>
            </span>
            <PiCaretRightBold className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
          </Link>
        </section>

        {/* Rooms to swipe */}
        {slides.length > 0 && (
          <section aria-label="Rooms">
            <h2 className="mb-3 text-lg font-bold text-[var(--ink)]">Stay at {slides[0].resortName}</h2>
            <ul className="-mx-3 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pb-1 [scrollbar-width:none] md:mx-0 md:scroll-px-0 md:px-0 [&::-webkit-scrollbar]:hidden">
              {slides.map((r) => (
                <li key={`${r.resortId}-${r.roomTypeId}`} className="relative w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-[22%] xl:w-[17%]">
                  <Link to="/book" className="block text-[var(--ink)]">
                    <div className="aspect-square overflow-hidden rounded-[20px] bg-[var(--line)]">
                      <img src={r.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </div>
                    <p className="mt-2 truncate text-sm font-bold">{r.roomTypeName}</p>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {r.indicativePricePerNight > 0 ? `From ${inr(r.indicativePricePerNight)} a night` : ''}
                    </p>
                  </Link>
                  <HeartButton room={{ resortId: r.resortId, roomTypeId: r.roomTypeId, name: r.roomTypeName, resortName: r.resortName, image: r.images[0] ?? null }} className="absolute right-1.5 top-1.5" />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Booking chips */}
        <section className="lg:order-first">
          <h2 className="text-xl font-bold text-[var(--ink)]">Your bookings at a glance</h2>
          <div className="-mx-3 mt-3 flex gap-2.5 overflow-x-auto px-3 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-5 md:gap-3 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
            {chips.map((c) => (
              <Link
                key={c.label}
                to={bookingsPath}
                className="flex min-w-[118px] shrink-0 flex-col items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-center transition-colors hover:bg-[var(--inner)] md:min-w-0 md:py-5"
              >
                <span className="text-2xl font-bold tabular-nums text-[var(--ink)]">{c.value.toLocaleString('en-IN')}</span>
                <span className="mt-0.5 text-xs font-semibold text-[var(--muted)]">{c.label}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Recent bookings */}
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-[var(--ink)]">Recent bookings</h2>
            <Link to={bookingsPath} className="text-sm font-bold text-[var(--ink)]">See all</Link>
          </div>
          {data.recentBookings.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
              No bookings yet. Your first one will show here.
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {data.recentBookings.slice(0, 5).map((b) => (
                <li key={b.id}>
                  <Link to={bookingsPath} className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--inner)] text-[var(--ink)]">
                      <PiBedDuotone className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[var(--ink)]">{b.roomTypeName}</span>
                      <span className="block truncate text-xs text-[var(--muted)]">
                        {formatDate(b.checkIn, { year: false })} to {formatDate(b.checkOut, { year: false })} · {STATE_LABEL[b.state] ?? b.state}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-[var(--ink)]">{inr(b.agencyPrice)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Reminder above the tab bar */}
      {toast && (
        <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-96 overflow-hidden rounded-2xl border border-white/10 bg-[#242424] text-white">
          <div className="flex items-center gap-2 px-4 pt-3 text-xs font-bold text-white/90">
            <PiClockBold className="h-4 w-4 text-[#eef36b]" aria-hidden />
            Guests arriving soon
          </div>
          <div className="flex items-center gap-3 p-3 pt-2">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eef36b] text-[#151515]">
              <PiBedDuotone className="h-5 w-5" aria-hidden />
            </span>
            <Link to={bookingsPath} className="min-w-0 flex-1">
              <span className="block text-xs text-white/60">Upcoming check-ins</span>
              <span className="block truncate text-sm font-bold">
                {data.kpis.upcomingCheckIns} {data.kpis.upcomingCheckIns === 1 ? 'booking' : 'bookings'} to check in
              </span>
            </Link>
            <button
              type="button"
              onClick={closeToast}
              aria-label="Hide reminder"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white/80"
            >
              <PiXBold className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
