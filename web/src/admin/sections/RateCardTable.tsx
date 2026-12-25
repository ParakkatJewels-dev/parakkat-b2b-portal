import { Fragment, useState } from 'react';
import { HiPencil } from 'react-icons/hi2';
import { Badge, Button, inr } from '../../components/ui/kit';
import { EditAllPricesModal } from './SeasonPrices';
import type { RateCard, TierRates } from '../../api/pricing.api';
import { groupBySegment } from '../roomSegments';

const dayMonth = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** What agents and agencies pay: the typed price plus 5%, as the server works it out. */
const AGENCY_ADDED_PCT = 5;
const withAdded = (price: number) => Math.round(price * (1 + AGENCY_ADDED_PCT / 100));

/** Each tier's typed price, with what agents and agencies pay for it below in small green text. */
function Prices({ rates }: { rates?: TierRates | null }) {
  if (!rates) return <span className="text-[var(--muted)]">No price</span>;
  return (
    <dl className="space-y-1.5">
      {Object.entries(rates).map(([tier, price]) => (
        <div key={tier} className="flex gap-2 whitespace-nowrap">
          <dt className="w-3 text-base text-[var(--muted)]" aria-label={`Tier ${tier}`}>{tier}</dt>
          <dd className="tabular-nums">
            <span className="block text-base font-bold text-[var(--ink)]">{inr(price)}</span>
            <span className="block text-sm font-semibold text-emerald-700 dark:text-emerald-400" title={`What agents and agencies pay: this price plus ${AGENCY_ADDED_PCT}%`}>
              {inr(withAdded(price))}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The tier letters a room has prices for, in order. */
const tiersOf = (room: RateCard['rooms'][number]) => {
  const all = [room.onDate, ...Object.values(room.prices).flatMap((p) => [p.weekday, p.weekend])].filter(Boolean) as TierRates[];
  return [...new Set(all.flatMap((r) => Object.keys(r)))].sort();
};

/** Phones: one night type per row, a tier per column, what agents and agencies pay in green below. */
function MobileRow({ label, sub, rates, tiers, strong }: { label: string; sub: string; rates?: TierRates | null; tiers: string[]; strong?: boolean }) {
  return (
    <tr className={strong ? 'bg-[#eef36b]/20' : ''}>
      <th scope="row" className="border-t border-[var(--field-border)] px-2.5 py-2 align-top">
        <span className="block truncate text-xs font-bold text-[var(--ink)]">{label}</span>
        <span className="block truncate text-[11px] font-normal text-[var(--muted)]">{sub}</span>
      </th>
      {tiers.map((t) => {
        const price = rates?.[t as keyof TierRates];
        return (
          <td key={t} className="border-l border-t border-[var(--field-border)] px-2 py-2 text-right align-top tabular-nums">
            {price == null ? (
              <span className="text-xs text-[var(--muted)]">-</span>
            ) : (
              <>
                <span className="block text-xs font-bold text-[var(--ink)]">{inr(price)}</span>
                <span className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{inr(withAdded(price))}</span>
              </>
            )}
          </td>
        );
      })}
    </tr>
  );
}

/** One row per room type: the chosen date's prices, then each season's. Every price cell lists all tiers. */
export function RateCardTable({ card, isToday }: { card: RateCard; isToday: boolean }) {
  const current = card.seasons.find((s) => s.id === card.season);
  const [editing, setEditing] = useState<RateCard['rooms'][number] | null>(null);
  const head = 'px-4 py-5 text-left align-top font-normal';
  const edge = 'border-l border-[var(--field-border)]';
  return (
    <>
    {/* Phones: one card per room instead of the wide table. */}
    <div className="space-y-4 md:hidden">
      <p className="text-xs text-[var(--muted)]">
        {isToday ? 'Today' : 'Chosen date'}: {fullDate(card.date)} · {current?.name}, {card.weekend ? 'weekend' : 'weekday'} price. Green is what agents and agencies pay.
      </p>
      {groupBySegment(card.rooms).map((group) => (
        <section key={group.title || 'rooms'} className="space-y-3">
          {group.title && <h3 className="text-base font-bold text-[var(--ink)]">{group.title}</h3>}
          {group.rooms.map((room) => (
            <article key={room.roomTypeId} className="rounded-2xl border border-[var(--field-border)] bg-[var(--surface)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-[var(--ink)]">{room.roomTypeName}</div>
                  {current && room.changed.includes(current.id) && <span className="mt-1 inline-block"><Badge tone="blue">Changed</Badge></span>}
                </div>
                {current && (
                  <Button className="shrink-0" aria-label={`Edit prices of ${room.roomTypeName}`} onClick={() => setEditing(room)}>
                    <HiPencil aria-hidden className="h-4 w-4" />
                    Edit
                  </Button>
                )}
              </div>
              <table className="sheet-table mt-3 w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-xl border border-[var(--field-border)] text-left">
                <thead>
                  <tr className="bg-[var(--inner)]">
                    <th scope="col" className="w-[34%] px-2.5 py-2 text-[11px] font-bold text-[var(--muted)]">Night</th>
                    {tiersOf(room).map((t) => (
                      <th key={t} scope="col" className="border-l border-[var(--field-border)] px-2 py-2 text-right text-[11px] font-bold text-[var(--ink)]">Tier {t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <MobileRow label={isToday ? 'Today' : 'Chosen date'} sub={card.weekend ? 'Weekend' : 'Weekday'} rates={room.onDate} tiers={tiersOf(room)} strong />
                  {card.seasons.map((s) => (
                    <Fragment key={s.id}>
                      <MobileRow label={s.name} sub="Weekday" rates={room.prices[s.id]?.weekday} tiers={tiersOf(room)} />
                      <MobileRow label={s.name} sub="Weekend" rates={room.prices[s.id]?.weekend} tiers={tiersOf(room)} />
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </article>
          ))}
        </section>
      ))}
    </div>
    <div className="hidden overflow-x-auto md:block rounded-2xl border border-[var(--field-border)] bg-[var(--surface)]">
      <table className="w-full min-w-[1080px] text-sm">
        <thead className="text-[var(--ink)]">
          <tr>
            <th scope="col" rowSpan={2} className={head}><span className="block text-xl font-bold">Room type</span></th>
            <th scope="col" rowSpan={2} className={`${head} ${edge} bg-[var(--inner)]`}>
              <span className="block text-xl font-bold">{isToday ? 'Today' : 'Chosen date'}</span>
              <span className="mt-1 block whitespace-nowrap text-sm text-[var(--muted)]">{fullDate(card.date)}</span>
              <span className="mt-1 block whitespace-nowrap text-sm text-[var(--muted)]">{current?.name}, {card.weekend ? 'weekend' : 'weekday'} price</span>
            </th>
            {card.seasons.map((s) => (
              <th key={s.id} scope="colgroup" colSpan={2} className={`${head} ${edge}`}>
                <span className="block text-xl font-bold">{s.name}</span>
                <span className="mt-1 block text-sm text-[var(--muted)]">{s.dates.map(([from, to], i) => <Fragment key={from}><span className="whitespace-nowrap">{dayMonth(from)} to {dayMonth(to)}{i < s.dates.length - 1 && ','}</span> </Fragment>)}</span>
              </th>
            ))}
          </tr>
          <tr className="text-[var(--ink)]">
            {card.seasons.map((s) => (
              <Fragment key={s.id}>
                <th scope="col" className={`whitespace-nowrap px-4 py-3 text-left !text-base !font-bold ${edge}`} title="Sunday to Thursday nights">Weekday</th>
                <th scope="col" className="whitespace-nowrap px-4 py-3 text-left !text-base !font-bold" title="Friday and Saturday nights">Weekend</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        {groupBySegment(card.rooms).map((group) => (
          <tbody key={group.title}>
            {group.title && (
              <tr>
                <th scope="rowgroup" colSpan={2 + card.seasons.length * 2} className="border-t border-[var(--field-border)] bg-[var(--inner)] px-4 py-3 text-left text-base !font-bold text-[var(--ink)]">
                  {group.title}
                </th>
              </tr>
            )}
            {group.rooms.map((room) => (
              <tr key={room.roomTypeId} className="border-t border-[var(--field-border)] align-top">
                <th scope="row" className="border-b border-[var(--field-border)] px-4 py-3 text-left !font-bold text-[var(--ink)]">
                  {room.roomTypeName}
                  <span className="block text-xs font-normal text-[var(--muted)]">{room.guestsText ?? `Up to ${room.maxGuests} guests`}</span>
                  {current && room.changed.includes(current.id) && <span className="mt-2 block font-normal"><Badge tone="blue">Changed</Badge></span>}
                  {current && (
                    <Button className="mt-3" aria-label={`Edit prices of ${room.roomTypeName}`} onClick={() => setEditing(room)}>
                      <HiPencil aria-hidden className="h-4 w-4" />
                      Edit price
                    </Button>
                  )}
                </th>
                <td className={`bg-[var(--inner)] px-4 py-3 ${edge}`}><Prices rates={room.onDate} /></td>
                {card.seasons.map((s) => (
                  <Fragment key={s.id}>
                    <td className={`px-4 py-3 ${edge}`}><Prices rates={room.prices[s.id]?.weekday} /></td>
                    <td className="px-4 py-3"><Prices rates={room.prices[s.id]?.weekend} /></td>
                  </Fragment>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
      {editing && current && (
        <EditAllPricesModal
          room={editing}
          card={card}
          today={editing.onDate ? { label: `Price now, ${fullDate(card.date)}, ${current.name}, ${card.weekend ? 'weekend' : 'weekday'}`, rates: editing.onDate } : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
