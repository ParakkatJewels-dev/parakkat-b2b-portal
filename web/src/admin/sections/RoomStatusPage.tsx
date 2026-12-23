import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '../../components/layout/AppShell';
import { Field, Input, PageHeader } from '../../components/ui/kit';
import { RoomStatusSkeleton } from '../../components/ui/PageSkeletons';
import * as pricingApi from '../../api/pricing.api';
import type { NightStatus } from '../../api/pricing.api';
import { STATUS_LOOK as LOOK, addDays, ymd } from '../roomStatus';

/** A room is free for a stay only when every night is free. */
const stayStatus = (nights: NightStatus[]): NightStatus =>
  nights.every((n) => n === 'free') ? 'free' : nights.includes('named') ? 'named' : 'marked';

/** Admin: rooms free for a stay, read from the reservation team's sheet about once a minute. */
export function RoomStatusPage() {
  const today = ymd(new Date());
  const [checkIn, setCheckIn] = useState(today);
  const [checkOut, setCheckOut] = useState(addDays(today, 1));
  const datesOk = !!checkIn && checkOut > checkIn && checkOut <= addDays(checkIn, 31);
  const statusQ = useQuery({
    queryKey: ['room-status', checkIn, checkOut],
    queryFn: () => pricingApi.getRoomStatus({ checkIn, checkOut }),
    enabled: datesOk,
    refetchInterval: 60_000,
    retry: false,
  });
  // After a failed refresh the earlier rooms are hidden: they may have been booked since.
  const data = statusQ.isError ? undefined : statusQ.data;
  const categories = (data?.categories ?? []).map((c) => ({
    name: c.name,
    rooms: c.rooms.map((r) => ({ code: r.code, status: stayStatus(r.nights) })),
  }));
  const rooms = categories.flatMap((c) => c.rooms);
  const free = rooms.filter((r) => r.status === 'free').length;

  const changeCheckIn = (value: string) => {
    setCheckIn(value);
    if (value && checkOut <= value) setCheckOut(addDays(value, 1));
  };

  return (
    <AppShell>
      <PageHeader title="Room Status" subtitle="Rooms free for your dates, from the reservation team's Google Sheet." />

      <div className="mb-3 flex flex-wrap items-end gap-3 rounded-2xl bg-[var(--surface)] p-4">
        <Field label="Check-in"><Input type="date" value={checkIn} onChange={(e) => changeCheckIn(e.target.value)} /></Field>
        <Field label="Check-out"><Input type="date" min={checkIn ? addDays(checkIn, 1) : undefined} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></Field>
        {data && (
          <p className="text-sm text-[var(--ink)]">
            <span className="block text-lg font-semibold">{free} of {rooms.length} rooms free</span>
            Sheet read at {new Date(data.readAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </p>
        )}
      </div>

      {!datesOk ? (
        <p className="rounded-2xl bg-[var(--surface)] p-10 text-center text-sm text-[var(--muted)]">Choose a stay of 1 to 31 nights.</p>
      ) : statusQ.isError ? (
        <p role="alert" className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--ink)]">
          {(statusQ.error as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'The rooms could not be loaded. Please try again.'}
        </p>
      ) : !data ? (
        <RoomStatusSkeleton />
      ) : (
        <>
          <ul className="mb-3 flex flex-wrap gap-2 text-xs">
            {Object.values(LOOK).map((l) => <li key={l.label} className={`rounded-full px-3 py-1 ${l.className}`}>{l.label}</li>)}
          </ul>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {categories.map((c) => (
              <section key={c.name} className="rounded-2xl bg-[var(--surface)] p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-semibold text-[var(--ink)] first-letter:uppercase">{c.name}</h2>
                  <span className="shrink-0 text-sm text-[var(--muted)]">{c.rooms.filter((r) => r.status === 'free').length} of {c.rooms.length} free</span>
                </div>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {c.rooms.map((r) => (
                    <li key={r.code} title={LOOK[r.status].label} className={`rounded-lg px-2.5 py-1 text-sm ${LOOK[r.status].className}`}>
                      {r.code}<span className="sr-only">: {LOOK[r.status].label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </AppShell>
  );
}
