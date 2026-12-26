import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiEnvelopeSimpleBold, PiPhoneBold, PiXBold, PiUsersThreeDuotone } from 'react-icons/pi';
import { Button } from '../components/ui/kit';
import { MAX_ROOMS_PER_BOOKING, getSalesContact } from '../api/booking.api';

const ROW = 'flex items-center gap-3 rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--inner)]';

/** Shown at checkout when more rooms are picked than can be booked here. */
export function GroupLimitModal({ rooms, onClose }: { rooms: number; onClose: () => void }) {
  const { data: contact, isLoading } = useQuery({ queryKey: ['sales-contact'], queryFn: getSalesContact, staleTime: 5 * 60_000 });
  // Esc closes it; a tap outside does not.
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-black/45 backdrop-blur-sm md:items-center md:justify-center md:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Group booking"
        className="portal max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-[var(--surface)] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 motion-safe:animate-[sheet-up_.28s_cubic-bezier(0.22,1,0.36,1)] md:max-w-md md:rounded-[28px] md:p-6"
      >
        <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--line)] md:hidden" />
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-bold text-[var(--ink)]">Group booking</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#d93036] text-white transition-colors hover:bg-[#b9262c]">
            <PiXBold aria-hidden className="h-4 w-4" />
          </button>
        </div>
      <div className="flex flex-col items-center text-center">
        <PiUsersThreeDuotone aria-hidden className="h-14 w-14 text-[var(--ink)]" />
        <p className="mt-3 text-base font-bold text-[var(--ink)]">You can&apos;t book more than {MAX_ROOMS_PER_BOOKING} rooms here</p>
        <p className="mt-1 text-sm text-[var(--muted)]">
          You already have {rooms} rooms in this booking. For {MAX_ROOMS_PER_BOOKING + 1} or more rooms, please contact your sales executive.
        </p>
      </div>

      <div className="mt-5 space-y-2">
        {isLoading ? (
          <div className="h-14 animate-pulse rounded-xl bg-[var(--inner)]" />
        ) : contact ? (
          <>
            <p className="text-xs font-semibold text-[var(--muted)]">Your sales executive</p>
            <p className="text-base font-bold text-[var(--ink)]">{contact.name || 'Parakkat sales team'}</p>
            {contact.phone && (
              <a href={`tel:${contact.phone}`} className={ROW}>
                <PiPhoneBold aria-hidden className="h-4 w-4" /> {contact.phone}
              </a>
            )}
            <a href={`mailto:${contact.email}`} className={ROW}>
              <PiEnvelopeSimpleBold aria-hidden className="h-4 w-4" /> {contact.email}
            </a>
          </>
        ) : (
          <p className="rounded-xl bg-[var(--inner)] px-4 py-3 text-center text-sm text-[var(--muted)]">
            No sales executive is assigned to your account yet. Please contact the Parakkat sales team.
          </p>
        )}
      </div>
        <Button onClick={onClose} className="mt-5 w-full justify-center">OK</Button>
      </div>
    </div>
  );
}
