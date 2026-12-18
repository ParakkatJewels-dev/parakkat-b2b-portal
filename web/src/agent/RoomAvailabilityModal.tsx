import { useRef, useState, type FormEvent } from 'react';
import { PiCheckCircleDuotone, PiWarningCircleDuotone, PiXCircleDuotone } from 'react-icons/pi';
import * as bookingApi from '../api/booking.api';
import type { BrowseRoom, RoomCheck } from '../api/booking.api';
import { Button, Field, Input, Modal, inr } from '../components/ui/kit';
import { showAlert } from '../lib/alerts';
import { OccStepper } from './OccStepper';

export interface RoomStay {
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  extraBeds: number;
}

/** Live availability of one room type for dates and guests picked here. */
export function RoomAvailabilityModal({
  room,
  initial,
  minCheckIn,
  maxCheckIn,
  maxNights,
  addDays,
  onAdd,
  onClose,
}: {
  room: BrowseRoom;
  initial: RoomStay;
  minCheckIn: string;
  maxCheckIn: string;
  maxNights: number;
  addDays: (date: string, days: number) => string;
  onAdd: (priced: NonNullable<RoomCheck['room']>, stay: RoomStay) => void;
  onClose: () => void;
}) {
  // The property system lists some rooms without a guest limit. They can be checked, but not priced.
  const noGuestLimit = room.maxOccupancy < 1;
  const capacity = noGuestLimit ? 1 : room.maxOccupancy;
  const [stay, setStay] = useState<RoomStay>(() => {
    const adults = Math.min(initial.adults, room.maxAdults || capacity, capacity);
    const children = Math.min(initial.children, room.maxChildren ?? 0, capacity - adults);
    return { ...initial, adults, children, extraBeds: Math.min(initial.extraBeds, capacity - adults - children) };
  });
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<RoomCheck | null>(null);
  const closed = useRef(false);

  function change(patch: Partial<RoomStay>) {
    setResult(null); // it was for the previous choice
    setStay((s) => {
      const next = { ...s, ...patch };
      // Keep check-out after check-in when check-in moves past it.
      if (patch.checkIn && next.checkOut <= next.checkIn) next.checkOut = addDays(next.checkIn, 1);
      return next;
    });
  }

  function close() {
    closed.current = true;
    onClose();
  }

  async function check(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    try {
      const found = await bookingApi.checkRoom({
        resortId: room.resortId,
        roomTypeId: room.roomTypeId,
        checkIn: stay.checkIn,
        checkOut: stay.checkOut,
        guests: stay.adults + stay.children,
        adults: stay.adults,
        children: stay.children,
        extraBeds: stay.extraBeds,
      });
      setResult(found);
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      if (!closed.current) void showAlert('error', message ?? 'Please try again shortly.', 'Availability not checked');
    } finally {
      setChecking(false);
    }
  }

  const left = (used: number) => Math.max(0, capacity - used);
  const priced = result?.room;
  const count = result?.availableCount ?? 0;
  const plan = priced?.plans.reduce((a, b) => (a.priceTotal <= b.priceTotal ? a : b));

  return (
    <Modal title={room.roomTypeName} onClose={close}>
      <form onSubmit={check} className="pb-2">
        <p className="text-sm text-[var(--muted)]">{room.resortName}</p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Check-in">
            <Input type="date" required disabled={checking} min={minCheckIn} max={maxCheckIn} value={stay.checkIn} onChange={(e) => change({ checkIn: e.target.value })} />
          </Field>
          <Field label="Check-out">
            <Input
              type="date"
              required
              disabled={checking}
              min={stay.checkIn ? addDays(stay.checkIn, 1) : minCheckIn}
              max={stay.checkIn ? addDays(stay.checkIn, maxNights) : undefined}
              value={stay.checkOut}
              onChange={(e) => change({ checkOut: e.target.value })}
            />
          </Field>
        </div>
        {!noGuestLimit && (
          <div className="mt-4">
            <OccStepper label="Adults" hint="Includes children over 4" value={stay.adults} min={1} max={Math.max(1, Math.min(room.maxAdults ?? 20, left(stay.children + stay.extraBeds)))} disabled={checking} onChange={(adults) => change({ adults })} />
            <OccStepper label="Children" hint="Up to 4 years" value={stay.children} min={0} max={Math.min(room.maxChildren ?? 0, left(stay.adults + stay.extraBeds))} disabled={checking} onChange={(children) => change({ children })} />
            <OccStepper label="Extra beds" hint="Added to the room" value={stay.extraBeds} min={0} max={left(stay.adults + stay.children)} disabled={checking} onChange={(extraBeds) => change({ extraBeds })} />
          </div>
        )}

        <div aria-live="polite">
          {result && (
            <div className="mt-4 rounded-[18px] bg-[var(--inner)] p-4">
              <div className="flex items-center gap-3">
                {count === 0 ? (
                  <PiXCircleDuotone aria-hidden className="h-7 w-7 shrink-0 text-[#d93036]" />
                ) : priced ? (
                  <PiCheckCircleDuotone aria-hidden className="h-7 w-7 shrink-0 text-[#1f9d63]" />
                ) : (
                  <PiWarningCircleDuotone aria-hidden className="h-7 w-7 shrink-0 text-[#c98216]" />
                )}
                <p className="text-base font-semibold text-[var(--ink)]">
                  {count === 0 ? 'Sold out for these dates' : `${count} room${count === 1 ? '' : 's'} available`}
                </p>
              </div>
              {count === 0 && <p className="mt-2 text-sm text-[var(--muted)]">Try other dates.</p>}
              {count > 0 && !priced && (
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {noGuestLimit
                    ? 'This room can’t be booked until the hotel sets its guest limit.'
                    : 'This room can’t be sold for this stay and number of guests. Try other dates or fewer guests.'}
                </p>
              )}
              {priced && plan && (
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-[var(--field-border)] pt-3">
                  <div>
                    <p className="text-2xl font-bold leading-tight tabular-nums text-[var(--ink)]">{inr(plan.priceTotal)}</p>
                    <p className="text-sm text-[var(--muted)]">
                      {priced.nights} night{priced.nights === 1 ? '' : 's'} · {inr(plan.gst.totalWithGst)} with GST
                    </p>
                  </div>
                  <Button type="button" variant="primary" onClick={() => onAdd(priced, stay)}>Add to booking</Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" onClick={close}>Close</Button>
          <Button type="submit" variant={priced ? 'secondary' : 'primary'} disabled={checking}>
            {checking ? 'Checking…' : result ? 'Check again' : 'Check availability'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
