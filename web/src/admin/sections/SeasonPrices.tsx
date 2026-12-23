import { Fragment, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PiCalendarPlusDuotone, PiPencilSimpleDuotone, PiPlusBold, PiTrashDuotone } from 'react-icons/pi';
import { Badge, Button, Field, Input, PageHeader, Select, inr } from '../../components/ui/kit';
import { SeasonsSkeleton } from '../../components/ui/PageSkeletons';
import * as pricingApi from '../../api/pricing.api';
import type { CalendarDates, Nights, RateCard, SeasonDetails, TierPrices } from '../../api/pricing.api';
import { groupBySegment } from '../roomSegments';
import { ymd } from '../roomStatus';
import { FormModal, TierPriceInputs, readTierPrices, useRemove, type PriceInputs } from './AddRoomModals';

const day = (date: string, year = true) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC' }).replace('Sept', 'Sep');
/** "1 May – 31 May 2027", with both years only when they differ. */
const range = ({ from, to }: { from: string; to: string }) => (from === to ? day(from) : `${day(from, from.slice(0, 4) !== to.slice(0, 4))} – ${day(to)}`);

const DOT: Record<string, string> = { OFF: 'bg-[#3b82f6]', SEASON: 'bg-[#22a06b]', PEAK: 'bg-[#e0a33a]' };
const dot = (seasonId: string) => DOT[seasonId] ?? 'bg-[#8b5cf6]';

const FORM_SELECT = 'h-10 w-full cursor-pointer rounded-xl border-0 bg-[var(--inner)] px-3.5 text-sm text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent focus:ring-[var(--accent)]';
const NEW = 'new';

type Season = RateCard['seasons'][number];
type DetailInputs = { name: string; base: string; change: string };

/** The name and price rule as typed in, or what is wrong with them. */
function readDetails({ name, base, change }: DetailInputs): string | SeasonDetails {
  const changePct = Number(change);
  if (name.trim().length < 2) return 'Enter the name of the season.';
  if (change.trim() === '' || !(changePct >= -50 && changePct <= 200)) return 'Enter the price change as a number from -50 to 200.';
  return { name: name.trim(), base, changePct };
}

function DetailFields({ seasons, value, onChange }: { seasons: Season[]; value: DetailInputs; onChange: (value: DetailInputs) => void }) {
  return (
    <>
      <Field label="Name of the season">
        <Input maxLength={40} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="Christmas week" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Start from the prices of">
          <Select className={FORM_SELECT} value={value.base} onChange={(base) => onChange({ ...value, base })} options={seasons.filter((s) => !s.added).map((s) => ({ value: s.id, label: s.name }))} />
        </Field>
        <Field label="Change them by %" hint="10 is 10% more, -10 is 10% less.">
          <Input value={value.change} onChange={(e) => onChange({ ...value, change: e.target.value })} />
        </Field>
      </div>
    </>
  );
}

function AddSeasonModal({ resortId, seasons, onClose }: { resortId: string; seasons: RateCard['seasons']; onClose: () => void }) {
  // The last of the calendar's own seasons is the dearest one.
  const dearest = seasons.filter((s) => !s.added).at(-1)!.id;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [seasonId, setSeasonId] = useState(dearest);
  const [details, setDetails] = useState<DetailInputs>({ name: '', base: dearest, change: '0' });

  function save(): string | Promise<void> {
    if (!from || !to) return 'Choose the first and the last night.';
    if (to < from) return 'The last night must not be before the first night.';
    if (seasonId !== NEW) return pricingApi.addSeasonDates({ resortId, from, to, season: { id: seasonId } });
    const read = readDetails(details);
    return typeof read === 'string' ? read : pricingApi.addSeasonDates({ resortId, from, to, season: read });
  }

  return (
    <FormModal title="Add season dates" action="Add season" done="Season added" onClose={onClose} onSave={save}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="First night"><Input type="date" min={ymd(new Date())} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Last night"><Input type="date" min={from || ymd(new Date())} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Field label="Season">
        <Select className={FORM_SELECT} value={seasonId} onChange={setSeasonId} options={[...seasons.map((s) => ({ value: s.id, label: s.name })), { value: NEW, label: 'New season...' }]} />
      </Field>
      {seasonId === NEW && <DetailFields seasons={seasons} value={details} onChange={setDetails} />}
      <p className="text-sm text-[var(--muted)]">These nights get this season&apos;s prices, in place of the season they are in now.</p>
    </FormModal>
  );
}

function nightsIn({ from, to }: Nights): string[] {
  const out: string[] = [];
  for (const d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

const filledIn = (d: Nights) => !!d.from && !!d.to && d.from <= d.to && Date.parse(d.to) - Date.parse(d.from) < 2000 * 86_400_000;

function EditSeasonModal({ resortId, season, seasons, was, onClose }: { resortId: string; season: Season; seasons: Season[]; was: Nights[]; onClose: () => void }) {
  const [dates, setDates] = useState(() => was.map(({ from, to }, key) => ({ key, from, to })));
  const [rest, setRest] = useState('');
  const [details, setDetails] = useState<DetailInputs>({ name: season.name, base: season.added?.base ?? '', change: String(season.added?.changePct ?? 0) });
  const remove = useRemove();
  const wanted = new Set(dates.filter(filledIn).flatMap(nightsIn));
  const takenOut = was.flatMap(nightsIn).filter((night) => !wanted.has(night)).length;
  const change = (key: number, part: Partial<Nights>) => setDates(dates.map((d) => (d.key === key ? { ...d, ...part } : d)));

  function save(): string | Promise<void> {
    if (dates.some((d) => !d.from || !d.to)) return 'Choose the first and the last night of every row.';
    if (dates.some((d) => d.to < d.from)) return 'The last night must not be before the first night.';
    if (takenOut > 0 && !rest) return 'Choose the season for the nights you take out.';
    const read = season.added ? readDetails(details) : undefined;
    if (typeof read === 'string') return read;
    const plain = ({ from, to }: Nights) => ({ from, to });
    return pricingApi.editSeason(season.id, { resortId, was: was.map(plain), dates: dates.map(plain), restSeasonId: takenOut > 0 ? rest : undefined, details: read });
  }

  async function removeSeason() {
    if (await remove(season.name, () => pricingApi.removeSeason(resortId, season.id), 'Its nights go back to the season they have in the yearly calendar.')) onClose();
  }

  return (
    <FormModal title={`Edit ${season.name}`} action="Save" done="Season saved" onClose={onClose} onSave={save}>
      {season.added && <DetailFields seasons={seasons} value={details} onChange={setDetails} />}
      <fieldset className="min-w-0">
        <legend className="text-sm text-[var(--ink)]">Dates, first night to last night</legend>
        <ul className="mt-2 space-y-2">
          {dates.map((d, i) => (
            <li key={d.key} className="flex items-center gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                <Input type="date" aria-label={`First night, row ${i + 1}`} value={d.from} onChange={(e) => change(d.key, { from: e.target.value })} className="min-w-0 !px-2.5" />
                <Input type="date" aria-label={`Last night, row ${i + 1}`} min={d.from || undefined} value={d.to} onChange={(e) => change(d.key, { to: e.target.value })} className="min-w-0 !px-2.5" />
              </div>
              <button
                type="button"
                aria-label={`Remove row ${i + 1}`}
                disabled={dates.length === 1}
                onClick={() => setDates(dates.filter((other) => other !== d))}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#d93036] hover:bg-[var(--inner)] disabled:opacity-30"
              >
                <PiTrashDuotone aria-hidden className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
        <Button type="button" className="mt-3" onClick={() => setDates([...dates, { key: Math.max(-1, ...dates.map((d) => d.key)) + 1, from: '', to: '' }])}>
          <PiPlusBold aria-hidden className="h-3.5 w-3.5" />
          Add dates
        </Button>
      </fieldset>
      {takenOut > 0 && (
        <Field label={`Season for the ${takenOut === 1 ? 'night' : `${takenOut} nights`} you take out`}>
          <Select className={FORM_SELECT} value={rest} onChange={setRest} options={[{ value: '', label: 'Choose a season' }, ...seasons.filter((s) => s.id !== season.id).map((s) => ({ value: s.id, label: s.name }))]} />
        </Field>
      )}
      <p className="text-sm text-[var(--muted)]">Changes count for these dates only. Later years follow the yearly calendar.</p>
      {season.added && (
        <Button type="button" variant="danger" onClick={() => void removeSeason()}>
          <PiTrashDuotone aria-hidden className="h-4 w-4" />
          Delete this season
        </Button>
      )}
    </FormModal>
  );
}

type Room = RateCard['rooms'][number];

/** `today` is the price on one date, shown above the form so it can be compared. */
export function EditPricesModal({ room, season, today, onClose }: { room: Room; season: { id: string; name: string }; today?: { label: string; rates: Record<string, number> }; onClose: () => void }) {
  const now = room.prices[season.id];
  const [prices, setPrices] = useState<PriceInputs>(() =>
    Object.fromEntries((['weekday', 'weekend'] as const).flatMap((d) => Object.entries(now?.[d] ?? {}).map(([tier, price]) => [d + tier, String(price)]))),
  );
  const [standard, setStandard] = useState(false);
  const save = (body: { weekday: TierPrices; weekend: TierPrices } | null) => pricingApi.setSeasonPrices({ seasonId: season.id, roomTypeId: room.roomTypeId, prices: body });
  return (
    <FormModal
      title={room.roomTypeName}
      action="Save prices"
      done="Prices saved"
      onClose={onClose}
      onSave={() => {
        if (standard) return save(null);
        const read = readTierPrices(prices);
        return typeof read === 'string' ? read : save(read);
      }}
    >
      {today && (
        <div className="rounded-2xl bg-[var(--inner)] p-4">
          <p className="text-sm text-[var(--muted)]">{today.label}</p>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {Object.entries(today.rates).map(([tier, price]) => (
              <div key={tier}>
                <dt className="text-xs text-[var(--muted)]">Tier {tier}</dt>
                <dd className="text-lg font-bold tabular-nums text-[var(--ink)]">{inr(price)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <p className="text-sm text-[var(--muted)]">{season.name} price per night in ₹, with GST. It counts on all dates of this season, and agencies and agents see it at once.</p>
      {!standard && <TierPriceInputs prices={prices} onChange={setPrices} />}
      {room.changed.includes(season.id) && (
        <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--ink)]">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={standard} onChange={(e) => setStandard(e.target.checked)} />
          Go back to the standard prices
        </label>
      )}
    </FormModal>
  );
}

const TIER_IDS = ['A', 'B', 'C'] as const;
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** Date ranges in order, with ranges that follow on from each other joined: 21 Aug – 31 Aug and 1 Sep – 19 Dec become 21 Aug – 19 Dec. */
function joinedRanges(dates: [from: string, to: string][]): Nights[] {
  const out: Nights[] = [];
  for (const [from, to] of [...dates].sort((a, b) => a[0].localeCompare(b[0]))) {
    const last = out.at(-1);
    if (last && from <= nextDay(last.to)) last.to = to > last.to ? to : last.to;
    else out.push({ from, to });
  }
  return out;
}
const DAY_TYPES = [['weekday', 'Weekday', 'Sunday to Thursday'], ['weekend', 'Weekend', 'Friday and Saturday']] as const;
const inputsOf = (rates?: { weekday: Record<string, number>; weekend: Record<string, number> }): PriceInputs =>
  Object.fromEntries(DAY_TYPES.flatMap(([d]) => Object.entries(rates?.[d] ?? {}).map(([tier, price]) => [d + tier, String(price)])));

/** Every season's weekday and weekend prices of one room, for all three tiers, edited together. `today` is the price on one date. */
export function EditAllPricesModal({ room, card, today, onClose }: { room: Room; card: RateCard; today?: { label: string; rates: Record<string, number> }; onClose: () => void }) {
  const [prices, setPrices] = useState<Record<string, PriceInputs>>(() => Object.fromEntries(card.seasons.map((s) => [s.id, inputsOf(room.prices[s.id])])));
  const [standard, setStandard] = useState<string[]>([]);

  function save(): string | Promise<void> {
    const sends: (() => Promise<void>)[] = [];
    for (const s of card.seasons) {
      if (standard.includes(s.id)) {
        sends.push(() => pricingApi.setSeasonPrices({ seasonId: s.id, roomTypeId: room.roomTypeId, prices: null }));
        continue;
      }
      const was = inputsOf(room.prices[s.id]);
      const now = prices[s.id];
      if (Object.keys({ ...was, ...now }).every((k) => (was[k] ?? '').trim() === (now[k] ?? '').trim())) continue;
      const read = readTierPrices(now);
      if (typeof read === 'string') return `${s.name}: ${read}`;
      sends.push(() => pricingApi.setSeasonPrices({ seasonId: s.id, roomTypeId: room.roomTypeId, prices: read }));
    }
    if (!sends.length) return 'No price was changed.';
    return sends.reduce((done, send) => done.then(send), Promise.resolve());
  }

  return (
    <FormModal title={`${room.roomTypeName} prices`} action="Save prices" done="Prices saved" wide onClose={onClose} onSave={save}>
      {today && (
        <div className="rounded-2xl bg-[var(--inner)] p-4">
          <p className="text-sm text-[var(--muted)]">{today.label}</p>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {Object.entries(today.rates).map(([tier, price]) => (
              <div key={tier}>
                <dt className="text-xs text-[var(--muted)]">Tier {tier}</dt>
                <dd className="text-lg font-bold tabular-nums text-[var(--ink)]">{inr(price)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <p className="text-sm text-[var(--muted)]">Agency price per night in ₹, with GST. The price of a season counts on all its dates, and agencies and agents see it at once.</p>
      <div className="space-y-3">
        {card.seasons.map((s) => {
          const back = standard.includes(s.id);
          return (
            <section key={s.id} className={`rounded-2xl border p-4 ${s.id === card.season ? 'border-[#d9de4f] bg-[#eef36b]/25 dark:border-[#eef36b]/40 dark:bg-[#eef36b]/10' : 'border-[var(--field-border)]'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${dot(s.id)}`} />
                <h3 className="stat-value text-lg !font-bold text-[var(--ink)]">{s.name}</h3>
                {s.id === card.season && <Badge tone="green">Now</Badge>}
                {room.changed.includes(s.id) && <Badge tone="blue">Changed</Badge>}
              </div>
              {s.dates.length > 0 && (
                <ul aria-label={`${s.name} dates`} className="mt-2 flex flex-wrap gap-1.5">
                  {joinedRanges(s.dates).map((r) => (
                    <li key={r.from} className="rounded-full border border-[var(--field-border)] bg-[var(--surface)] px-3 py-1 text-xs tabular-nums text-[var(--ink)]">{range(r)}</li>
                  ))}
                </ul>
              )}
              {back ? (
                <p className="mt-3 text-sm text-[var(--ink)]">Goes back to the standard prices.</p>
              ) : (
                <div className="mt-3 grid grid-cols-[8.5rem_repeat(3,minmax(0,1fr))] items-end gap-x-2 gap-y-2">
                  <span />
                  {TIER_IDS.map((tier) => <span key={tier} className="text-sm font-bold text-[var(--ink)]">Tier {tier}</span>)}
                  {DAY_TYPES.map(([day, label, nights]) => (
                    <Fragment key={day}>
                      <span className="self-center text-base font-bold text-[var(--ink)]">{label}<span className="block text-xs font-normal text-[var(--muted)]">{nights}</span></span>
                      {TIER_IDS.map((tier) => (
                        <Input
                          key={tier}
                          inputMode="numeric"
                          aria-label={`${s.name}, ${label}, tier ${tier}`}
                          value={prices[s.id]?.[day + tier] ?? ''}
                          onChange={(e) => setPrices((p) => ({ ...p, [s.id]: { ...p[s.id], [day + tier]: e.target.value } }))}
                        />
                      ))}
                    </Fragment>
                  ))}
                </div>
              )}
              {room.changed.includes(s.id) && (
                <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm text-[var(--ink)]">
                  <input type="checkbox" className="h-5 w-5 shrink-0" checked={back} onChange={(e) => setStandard((list) => (e.target.checked ? [...list, s.id] : list.filter((id) => id !== s.id)))} />
                  Go back to the standard prices
                </label>
              )}
            </section>
          );
        })}
      </div>
    </FormModal>
  );
}

/** One season with all its dates. Every date of a season has the same prices, so the whole card is picked. */
function SeasonCard({ season, dates, now, selected, onSelect, onEdit }: { season: Season; dates: CalendarDates[]; now?: CalendarDates; selected: boolean; onSelect: () => void; onEdit: () => void }) {
  return (
    <li className={`relative rounded-[20px] bg-[var(--surface)] p-5 ring-inset ${selected ? 'ring-[3px] ring-[var(--ink)]' : ''}`}>
      <div className="flex items-center justify-between gap-3">
        {/* The button's hit area covers the whole card. */}
        <button type="button" aria-pressed={selected} aria-label={`Show ${season.name} prices`} onClick={onSelect} className="flex items-center gap-2.5 text-left text-xl font-bold text-[var(--ink)] after:absolute after:inset-0 after:rounded-[20px]">
          <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${dot(season.id)}`} />
          <span className="break-words">{season.name}</span>
        </button>
        <Button className="relative z-10 shrink-0" aria-label={`Edit ${season.name}`} onClick={onEdit}>
          <PiPencilSimpleDuotone aria-hidden className="h-4 w-4" />
          Edit
        </Button>
      </div>
      <ul aria-label={`${season.name} dates`} className="mt-3 divide-y divide-[var(--line)]">
        {dates.map((d) => (
          <li key={d.from} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="text-base font-semibold text-[var(--ink)]">{range(d)}</span>
            {d.note && <span className="text-sm text-[var(--muted)]">{d.note}</span>}
            {d === now && <Badge tone="green">Now</Badge>}
          </li>
        ))}
        {dates.length === 0 && <li className="py-3 text-sm text-[var(--muted)]">No dates</li>}
      </ul>
    </li>
  );
}

function PriceTable({ card, season, onEdit }: { card: RateCard; season: { id: string; name: string }; onEdit: (room: Room) => void }) {
  const head = 'px-4 py-3 text-left !text-base !font-bold text-[var(--ink)]';
  return (
    <div className="relative overflow-x-auto rounded-2xl border border-[var(--field-border)] bg-[var(--surface)]">
      <table className="w-full min-w-[900px] text-base">
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className={head}>Category</th>
            <th scope="colgroup" colSpan={3} className={head}>Weekday</th>
            <th scope="colgroup" colSpan={3} className={head}>Weekend</th>
            <th scope="col" rowSpan={2} className={head}><span className="sr-only">Edit</span></th>
          </tr>
          <tr>
            {['weekday', 'weekend'].flatMap((d) => ['A', 'B', 'C'].map((t) => <th key={d + t} scope="col" className="whitespace-nowrap px-4 py-2.5 text-left text-sm text-[var(--ink)]">Tier {t}</th>))}
          </tr>
        </thead>
        {groupBySegment(card.rooms).map((group) => (
          <tbody key={group.title}>
            {group.title && (
              <tr>
                <th scope="rowgroup" colSpan={8} className="bg-[var(--inner)] px-4 py-3 text-left !font-bold text-[var(--ink)]">{group.title}</th>
              </tr>
            )}
            {group.rooms.map((room) => {
              const prices = room.prices[season.id];
              return (
                <tr key={room.roomTypeId}>
                  <th scope="row" className="border-t border-[var(--line)] px-4 py-3 text-left !font-bold text-[var(--ink)]">
                    {room.roomTypeName}
                    {room.changed.includes(season.id) && <span className="ml-2 inline-block align-middle font-normal"><Badge tone="blue">Changed</Badge></span>}
                    {room.guestsText && <span className="block text-sm font-normal text-[var(--muted)]">{room.guestsText}</span>}
                  </th>
                  {prices ? (
                    (['weekday', 'weekend'] as const).flatMap((d) =>
                      ['A', 'B', 'C'].map((t) => <td key={d + t} className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-[var(--ink)]">{inr(prices[d][t])}</td>),
                    )
                  ) : (
                    <td colSpan={6} className="px-4 py-3 text-sm text-[var(--muted)]">No price, so it is not sold on these dates</td>
                  )}
                  <td className="px-4 py-3 text-right">
                    <Button aria-label={`Edit prices of ${room.roomTypeName}`} onClick={() => onEdit(room)}>
                      <PiPencilSimpleDuotone aria-hidden className="h-4 w-4" />
                      Edit
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** Admin: which season each date is in, and the prices on the dates picked. */
export function SeasonPrices({ resortId, resortName }: { resortId: string; resortName: string }) {
  const today = ymd(new Date());
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['rate-card', resortId, today],
    queryFn: () => pricingApi.getRateCard({ resortId, date: today }),
    placeholderData: keepPreviousData,
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<{ season: Season; was: Nights[] } | null>(null);
  const [editing, setEditing] = useState<Room | null>(null);

  const card = data?.rateCard;
  const now = card?.calendar.find((c) => today >= c.from && today <= c.to);
  const seasons = (card?.seasons ?? [])
    .map((season) => ({ season, dates: card!.calendar.filter((c) => c.seasonId === season.id) }))
    .filter((s) => s.dates.length > 0 || s.season.added);
  const chosen = (seasons.find((s) => s.season.id === picked) ?? seasons.find((s) => s.season.id === now?.seasonId))?.season;

  return (
    <>
      <PageHeader
        title="Season and price management"
        subtitle={resortName}
        actions={
          card && (
            <Button variant="primary" className="min-h-11" onClick={() => setAdding(true)}>
              <PiCalendarPlusDuotone aria-hidden className="h-[18px] w-[18px]" />
              Add season
            </Button>
          )
        }
      />
      {isLoading ? (
        <SeasonsSkeleton />
      ) : !card || !chosen ? (
        <p role="alert" className="rounded-[24px] bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--muted)]">
          Prices could not be loaded. <button type="button" onClick={() => void refetch()} className="underline underline-offset-2">Try again</button>
        </p>
      ) : (
        <>
          <section aria-labelledby="season-dates">
            <h2 id="season-dates" className="text-xl text-[var(--ink)]">Season dates</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Choose a season to see its prices.</p>
            <ul className={`mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 ${seasons.length > 3 ? 'min-[1600px]:grid-cols-4' : ''}`}>
              {seasons.map(({ season, dates }) => (
                <SeasonCard
                  key={season.id}
                  season={season}
                  dates={dates}
                  now={now}
                  selected={season === chosen}
                  onSelect={() => setPicked(season.id)}
                  onEdit={() => setChanging({ season, was: dates })}
                />
              ))}
            </ul>
          </section>
          <section aria-labelledby="season-prices" className="pt-8">
            <h2 id="season-prices" className="text-xl text-[var(--ink)]">{chosen.name} prices</h2>
            <p className="mb-4 mt-1 text-sm text-[var(--muted)]">Agency price per night, with GST.</p>
            <PriceTable card={card} season={chosen} onEdit={setEditing} />
          </section>
          {adding && <AddSeasonModal resortId={resortId} seasons={card.seasons} onClose={() => setAdding(false)} />}
          {changing && <EditSeasonModal resortId={resortId} season={changing.season} seasons={card.seasons} was={changing.was} onClose={() => setChanging(null)} />}
          {editing && <EditPricesModal room={editing} season={chosen} onClose={() => setEditing(null)} />}
        </>
      )}
    </>
  );
}
