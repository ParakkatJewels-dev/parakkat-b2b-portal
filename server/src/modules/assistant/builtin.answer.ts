import type { Role } from '@prisma/client';
import type { NightStatus } from '../../lib/allocation/allocationSheet';
import { getInventoryClient } from '../../lib/inventory';
import type { RateCard } from '../../lib/inventory/inventory.types';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { businessDateString } from '../../utils/businessDate';
import { CHARTS, findChart, keyIn, type PropertyChart } from '../../lib/inventory/charts';
import { MUNNAR_RESORT } from '../../lib/inventory/munnarRateChart';
import { RIVERESCAPE_RESORT } from '../../lib/inventory/riverescapeRateChart';
import { getRateCard, quoteByTier, quoteForAgency, searchAvailability } from '../catalog/catalog.service';
import { canAddRooms } from '../catalog/roomAdditions.service';
import { getAgencyBalance } from '../finance/finance.service';
import { freeRoomsByType, getRoomStatus, type RoomStatus } from '../catalog/roomStatus.service';
import { businessTools, countBookings, searchBookings, searchUnpaidInvoices } from './assistant.business';
import type { ChatMessage } from './assistant.service';
import { stayOf, understand, type Question } from './builtin.parse';

export interface BuiltinReply {
  reply: string;
  /** False when the question was not understood. */
  understood: boolean;
}

const MAX_NIGHTS = 31;
const ROWS = 10;
const UNREADABLE = 'I cannot read which rooms are free just now. Please try again in a minute, or ask the resort.';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(',', '');
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const nightsOf = (s: Stay) => Math.round((Date.parse(s.checkOut) - Date.parse(s.checkIn)) / 86_400_000);
const list = (rows: string[], max = ROWS) => [...rows.slice(0, max).map((r) => `- ${r}`), ...(rows.length > max ? [`and ${rows.length - max} more.`] : [])].join('\n');
const tiersText = (prices: Record<string, number>) => Object.entries(prices).map(([tier, price]) => `tier ${tier} ${inr(price)}`).join(', ');
const roomName = (code: string) => (/^annex/i.test(code) ? code : `Room ${code}`);

type Stay = { checkIn: string; checkOut: string };
type Type = RateCard['rooms'][number];
/** Who asks. An agency or an agent gets only its own price, bookings and money. */
export interface Viewer {
  id: string;
  role: Role;
  agencyId: string | null;
}
/** Set for everyone but an admin. */
interface Own {
  agencyId: string;
  /** Set for an agent, who sees only the bookings they made. */
  agentId?: string;
  tier: string;
}
interface Context {
  own?: Own;
  q: Question;
  today: string;
  resortId: string;
  /** Set when the question is about another property than Munnar, the only one in the reservation sheet. */
  other?: PropertyChart;
  types: Type[];
  /** The types the question names, or all of them. */
  chosen: Type[];
}

/** The season prices. For an agency, the prices of other tiers are taken out here, before anything else sees them. */
async function loadCard(date: string, own?: Own, property?: string): Promise<{ resortId: string; rateCard: RateCard | null }> {
  const { resortId, rateCard } = await getRateCard(property, date);
  if (!rateCard || !own) return { resortId, rateCard };
  const only = (prices: Record<string, number>) => (prices[own.tier] === undefined ? {} : { [own.tier]: prices[own.tier] });
  return {
    resortId,
    rateCard: {
      ...rateCard,
      rooms: rateCard.rooms.map((r) => ({
        ...r,
        onDate: r.onDate && only(r.onDate),
        prices: Object.fromEntries(Object.entries(r.prices).map(([id, p]) => [id, { weekday: only(p.weekday), weekend: only(p.weekend) }])),
      })),
    },
  };
}

const notInSheet = (other: PropertyChart) => `${other.resort.name} has no reservation sheet in this portal. Please ask the property.`;

const stayText = (s: Stay) => (nightsOf(s) === 1 ? `the night of ${day(s.checkIn)}` : `${day(s.checkIn)} to ${day(s.checkOut)} (${count(nightsOf(s), 'night')})`);

function checkStay(stay: Stay): void {
  const nights = nightsOf(stay);
  if (nights < 1 || nights > MAX_NIGHTS) throw ApiError.badRequest(`Please ask about 1 to ${MAX_NIGHTS} nights at a time.`);
}

// --- Rooms ---------------------------------------------------------------

const allRooms = (status: RoomStatus) => status.categories.flatMap((c) => c.rooms.map((r) => ({ ...r, category: c.name })));
const isFree = (nights: NightStatus[]) => nights.every((n) => n === 'free');

async function oneRoom({ q, today, types, own, resortId, other }: Context): Promise<string> {
  const key = other ? keyIn(other, q.room!.key) : q.room!.key;
  const listed = (await getInventoryClient().listRoomTypes(resortId)).find((t) => t.units?.some((u) => u.key === key));
  const type = types.find((t) => t.roomTypeId === listed?.roomTypeId);
  const number = roomName(other ? q.room!.key : key);
  const name = type ? `${number} (${type.roomTypeName})` : number;
  const unlisted = `${name} is not in the room list.`;
  if (q.topic === 'price') return type ? `${name}\n\n${await priceOf({ q, types: [type], today, own, resortId })}` : unlisted;
  if (own && !type) return unlisted;
  if (other) return type ? `I do not know if ${name} is free. ${notInSheet(other)}` : unlisted;
  const stay = stayOf(q.when, today);
  checkStay(stay);
  const status = await getRoomStatus(stay.checkIn, stay.checkOut);
  const room = allRooms(status).find((r) => r.key === key);
  if (!room) return type ? `I do not know if ${name} is free. ${own ? 'Please ask the resort.' : 'It is not in the reservation sheet.'}` : unlisted;
  const title = `${roomName(room.code)} (${room.category})`;
  const free = status.nights.filter((_, i) => room.nights[i] === 'free');
  if (own && free.length === status.nights.length) {
    // Free in the sheet, but the resort may have closed it for this agency.
    const open = await searchAvailability({ resortId, ...stay, guests: 1, adults: 1, children: 0 }, own.agencyId);
    if (!open.some((t) => t.freeRooms?.some((r) => r.key === room.key))) return `No, ${title} is not free for ${stayText(stay)}.`;
  }
  if (free.length === status.nights.length) return `Yes, ${title} is free for ${stayText(stay)}.`;
  if (free.length === 0) return `No, ${title} is not free for ${stayText(stay)}.`;
  return `${title} is free on ${free.length} of ${count(status.nights.length, 'night')}, ${day(stay.checkIn)} to ${day(stay.checkOut)}. Free nights:\n${list(free.map(day), MAX_NIGHTS)}`;
}

async function freeRooms(c: Context): Promise<string> {
  const { q, today, chosen, own, other } = c;
  if (other) return `I do not know which rooms are free at ${other.resort.name}. ${notInSheet(other)}`;
  const stay = stayOf(q.when, today);
  checkStay(stay);
  if (own && q.when?.kind !== 'span') return freeForAgency(c, own, stay);
  const status = await getRoomStatus(stay.checkIn, stay.checkOut);
  const named = !!q.roomTypeIds;
  const rooms = allRooms(status).filter((r) => (!named && !own) || chosen.some((t) => t.roomTypeId === r.roomTypeId));
  const scope = named && chosen.length === 1 ? chosen[0].roomTypeName : named ? chosen.map((t) => t.roomTypeName).join(', ') : 'All rooms';
  if (rooms.length === 0) return own ? `I do not know if ${scope} is free. Please ask the resort.` : `The reservation sheet lists no rooms for ${scope}, so I cannot say if one is free.`;

  // Over a week or a month, the number for each night says more than the few rooms free on all of them.
  if (q.when?.kind === 'span' && status.nights.length > 1) {
    const rows = status.nights.map((night, i) => `${day(night)}: ${rooms.filter((r) => r.nights[i] === 'free').length} free`);
    return `${scope}: free rooms for each night${own ? '' : `, out of ${rooms.length}`}.\n${list(rows, MAX_NIGHTS)}`;
  }
  const free = rooms.filter((r) => isFree(r.nights));
  const head = `${scope}: ${free.length} of ${count(rooms.length, 'room')} free for ${stayText(stay)}${named ? '' : ` (${Math.round(100 - (100 * free.length) / rooms.length)}% taken)`}.`;
  if (free.length === 0) return head;
  const groups = new Map<string, string[]>();
  for (const r of free) groups.set(r.category, [...(groups.get(r.category) ?? []), r.code]);
  if (named && groups.size === 1) return `${head}\nFree: ${[...groups.values()][0].join(', ')}`;
  return `${head}\n${list([...groups].map(([name, codes]) => `${name}: ${codes.join(', ')}`), 40)}`;
}

/** The rooms an agency could book, as on its search page. How many exist or are taken is not told. */
async function freeForAgency({ q, resortId, chosen }: Context, own: Own, stay: Stay): Promise<string> {
  const open = (await searchAvailability({ resortId, ...stay, guests: 1, adults: 1, children: 0 }, own.agencyId)).filter((t) => chosen.some((x) => x.roomTypeId === t.roomTypeId));
  const known = open.filter((t) => !t.availabilityUnknown);
  if (open.length > 0 && known.length === 0) return q.roomTypeIds ? `I do not know if ${chosen.map((t) => t.roomTypeName).join(', ')} is free. Please ask the resort.` : UNREADABLE;
  const scope = q.roomTypeIds && chosen.length === 1 ? `${chosen[0].roomTypeName}: ` : '';
  if (known.length === 0) return `${scope}${scope ? 'no' : 'No'} room is free for ${stayText(stay)}.`;
  const total = known.reduce((sum, t) => sum + t.availableCount, 0);
  const head = `${scope}${count(total, 'room')} free for ${stayText(stay)}.`;
  if (scope) return `${head}${known[0].freeRooms?.length ? `\nFree: ${known[0].freeRooms.map((r) => r.code).join(', ')}` : ''}`;
  return `${head}\n${list(known.map((t) => `${t.roomTypeName}: ${t.freeRooms?.map((r) => r.code).join(', ') || t.availableCount}`), 40)}`;
}

/** Prices and free rooms for a group in one room, by type. Null: not known. */
async function offers({ q, resortId, own }: Context, query: Stay & { guests: number; adults: number; children: number }) {
  if (own) {
    const found = await searchAvailability({ resortId, ...query }, own.agencyId);
    return {
      unread: found.length > 0 && found.every((r) => r.availabilityUnknown),
      rows: found.map((r) => ({ id: r.roomTypeId, name: r.roomTypeName, price: q.withGst ? r.plans[0].gst.totalWithGst : r.agencyPriceTotal, free: r.availabilityUnknown ? null : r.availableCount })),
    };
  }
  const [quotes, free] = await Promise.all([quoteByTier({ resortId, ...query }), getRoomStatus(query.checkIn, query.checkOut).then(freeRoomsByType, () => null)]);
  return {
    unread: free === null,
    rows: quotes.flatMap((r) => {
      const price = r.tiers[q.tier ?? 'A'];
      return price ? [{ id: r.roomTypeId, name: r.roomTypeName, price: q.withGst ? price.totalWithGst : price.total, free: free?.get(r.roomTypeId)?.length ?? null }] : [];
    }),
  };
}

async function findRooms(c: Context): Promise<string> {
  const { q, today, chosen, own, other } = c;
  const stay = stayOf(q.when, today);
  checkStay(stay);
  const adults = q.adults ?? 1;
  const children = q.children ?? 0;
  const people = adults + children;
  const rooms = q.rooms ?? Math.max(1, Math.min(people, ...chosen.map((t) => Math.max(Math.ceil(people / t.maxGuests), Math.ceil(adults / (t.maxAdults ?? t.maxGuests))))));
  if (rooms > 60 || people > 200) return 'That is a large group. Please ask for up to 200 guests and 60 rooms.';
  if (rooms > adults) return 'Every room needs at least one adult. Please ask for fewer rooms.';
  // The fullest room when guests are spread evenly, as on the Quick Booking page.
  const guests = Math.ceil(people / rooms);
  const adultsHere = Math.min(Math.ceil(adults / rooms), guests);
  const found = await offers(c, { ...stay, guests, adults: adultsHere, children: guests - adultsHere });
  const perNight = q.budget?.perNight ? nightsOf(stay) : 1;
  const priced = found.rows
    .filter((r) => chosen.some((t) => t.roomTypeId === r.id))
    .map((r) => ({ name: r.name, total: r.price * rooms, free: r.free }))
    .filter((r) => r.total / perNight <= (q.budget?.max ?? Infinity) && r.total / perNight >= (q.budget?.min ?? 0));
  const open = priced.filter((r) => r.free === null || r.free >= rooms).sort((a, b) => (q.sort === 'dearest' ? b.total - a.total : a.total - b.total));

  const { min, max } = q.budget ?? {};
  const budget = !q.budget ? '' : `, ${min !== undefined && max !== undefined ? `${inr(min)} to ${inr(max)}` : max !== undefined ? `up to ${inr(max)}` : `from ${inr(min!)}`}${q.budget.perNight ? ' per night' : ''}`;
  const group = q.adults || q.children ? `${count(adults, 'adult')}${children ? ` and ${count(children, 'child', 'children')}` : ''}, ` : '';
  const what = `${group}${group || rooms > 1 ? `${count(rooms, 'room')}, ` : ''}${stayText(stay)}${budget}`;
  const unread = other ? `\nI do not know which are free. ${notInSheet(other)}` : found.unread ? `\n${own ? UNREADABLE : 'The reservation sheet could not be read, so I do not know which are free.'}` : '';
  if (open.length === 0) return `Nothing fits: ${what}.${priced.length > 0 ? ` ${count(priced.length, 'room type')} would fit, but not enough rooms are free.` : ' Try another budget, other dates, or more rooms.'}${unread}`;
  const rows = open.map((r) => `${r.name}: ${inr(r.total)}${r.free === null ? (other || found.unread ? '' : own ? ' (ask the resort if free)' : ' (check the sheet)') : ` (${r.free} free)`}`);
  return `${count(open.length, 'room type fits', 'room types fit')}: ${what}.\n${list(rows)}\n\nTotal for the stay${own ? ' at your agency price' : `, tier ${q.tier ?? 'A'}`}, with GST.${unread}`;
}

async function countRooms({ q, resortId, types, chosen }: Context): Promise<string> {
  const total = new Map((await getInventoryClient().listRoomTypes(resortId)).map((t) => [t.roomTypeId, t.totalRooms ?? 0]));
  const of = (t: Type) => total.get(t.roomTypeId) ?? 0;
  if (q.roomTypeIds) return list(chosen.map((t) => `${t.roomTypeName}: ${count(of(t), 'room')}`));
  return `The property has ${count(types.reduce((sum, t) => sum + of(t), 0), 'room')} of ${count(types.length, 'type')}:\n${list(types.map((t) => `${t.roomTypeName}: ${of(t)}`), 60)}`;
}

// --- Prices --------------------------------------------------------------

async function priceOf({ q, types, today, own, resortId }: { resortId: string; q: Question; types: Type[]; today: string; own?: Own }): Promise<string> {
  const few = types.length <= 4;
  const when = q.when;
  // The price chart's prices include GST.
  const note = 'With GST.';
  const title = (text: string, every: boolean) => (own ? `Your agency price ${text}` : `Price ${text}${every ? '' : `, tier ${q.tier ?? 'A'}`}`);

  // Prices with GST exist only for a stay, because the GST rate depends on the price of its nights.
  if (!q.season && (when?.kind === 'range' || q.withGst)) {
    const stay = stayOf(when?.kind === 'span' ? { kind: 'day', from: when.from, to: when.from } : when, today);
    checkStay(stay);
    const query = { resortId, ...stay, guests: 1, adults: 1, children: 0 };
    const all = own ? (await quoteForAgency(query, own.agencyId)).map((r) => ({ ...r, tiers: { [own.tier]: r } })) : await quoteByTier(query);
    const quotes = all.filter((r) => types.some((t) => t.roomTypeId === r.roomTypeId));
    const rows = quotes.map((r) => {
      const prices = Object.fromEntries(Object.entries(r.tiers).map(([tier, p]) => [tier, q.withGst ? p.totalWithGst : p.total]));
      const shown = few && !q.tier ? tiersText(prices) : prices[q.tier ?? 'A'] === undefined ? 'no price' : inr(prices[q.tier ?? 'A']);
      return `${r.roomTypeName}: ${shown}`;
    });
    return `${title(`of one room for ${stayText(stay)}`, few && !q.tier)}:\n${list(rows, 40)}\n\n${note}`;
  }

  const card = (await loadCard(when?.from ?? today, own, resortId)).rateCard;
  if (!card) return 'This portal has no season price list.';
  const last = when && when.to !== when.from ? (await loadCard(when.to, own, resortId)).rateCard : null;
  const now = new Map(card.rooms.map((r) => [r.roomTypeId, r]));
  const shown = types.map((t) => now.get(t.roomTypeId)).filter((r): r is Type => !!r);

  if (when?.kind === 'day' && !q.season) {
    const rows = shown.map((r) => `${r.roomTypeName}: ${!r.onDate ? 'no price' : few && !q.tier ? tiersText(r.onDate) : inr(r.onDate[q.tier ?? 'A'] ?? 0)}`.replace(': ₹0', ': no price'));
    return `${title(`for the night of ${day(when.from)}`, few && !q.tier)}:\n${list(rows, 40)}\n\n${note}`;
  }

  const seasonName = (id: string) => card.seasons.find((s) => s.id === id)?.name ?? id;
  const seasons = q.season ? [q.season] : when ? [...new Set([card.season, last?.season ?? card.season])] : few ? card.seasons.map((s) => s.id) : [card.season];
  const parts = seasons.map((id) => {
    const rows = shown.map((r) => {
      const p = r.prices[id];
      if (!p) return `${few ? '' : `${r.roomTypeName}: `}no price`;
      if (few && !q.tier) return `${shown.length > 1 ? `${r.roomTypeName}, ` : ''}Sunday to Thursday: ${tiersText(p.weekday)}\n- ${shown.length > 1 ? `${r.roomTypeName}, ` : ''}Friday and Saturday: ${tiersText(p.weekend)}`;
      const tier = q.tier ?? 'A';
      return `${shown.length > 1 ? `${r.roomTypeName}: ` : ''}${p.weekday[tier] === undefined ? 'no price' : `${shown.length > 1 ? '' : 'Sunday to Thursday '}${inr(p.weekday[tier])}, Friday and Saturday ${inr(p.weekend[tier])}`}`;
    });
    return `${seasonName(id)}${id === card.season && !when && !q.season ? ' (now)' : ''}\n${list(rows, 40)}`;
  });
  const head = `${shown.length === 1 ? `${shown[0].roomTypeName}\n` : ''}${title('for one night', few && !q.tier)}`;
  return `${head}\n\n${parts.join('\n\n')}\n\n${note}`;
}

async function seasonsText({ today, resortId }: Context): Promise<string> {
  const card = (await getRateCard(resortId, today)).rateCard;
  if (!card) return 'This portal has no season price list.';
  const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const weekends = card.rooms.some((r) => Object.values(r.prices).some((p) => JSON.stringify(p.weekday) !== JSON.stringify(p.weekend)));
  return `Today is in ${card.seasons.find((s) => s.id === card.season)?.name ?? card.season}. The dates:\n${list(card.seasons.map((s) => `${s.name}: ${s.dates.map(([a, b]) => `${short(a)} to ${short(b)}`).join(', ')}`))}${weekends ? '\n\nFriday and Saturday nights cost more in every season.' : ''}`;
}

// --- Bookings, agencies and money ----------------------------------------

/** The first rows, and how many of all matches are not shown. */
const listOf = (matches: number, rows: string[], max: number) => `${list(rows.slice(0, max))}${matches > Math.min(max, rows.length) ? `\nand ${matches - Math.min(max, rows.length)} more.` : ''}`;

/** Runs one of the look-ups that the AI assistant uses too. Throws the problem when it reports one. */
async function look<T>(name: string, input: object): Promise<T> {
  const tool = businessTools.find((t) => t.name === name)! as unknown as { run: (input: object) => Promise<string> };
  const result = JSON.parse(await tool.run(input)) as T & { problem?: string };
  if (result.problem) throw ApiError.serviceUnavailable(result.problem);
  return result;
}

const STATUS_NAMES: Record<string, string> = { confirmed: 'confirmed', waiting_for_payment: 'waiting for payment', draft: 'draft', cancelled: 'cancelled', expired: 'expired' };
const period = (from: string, to: string) => (from === to ? day(from) : `${day(from)} to ${day(to)}`);
/** The days a question about records covers; the month so far when it names none. */
const recordDays = ({ q, today }: Context) => (q.when ? { from: q.when.from, to: q.when.to } : { from: `${today.slice(0, 8)}01`, to: today });

interface Summary {
  period: { bookingsMade: Record<string, { count: number; value: number }>; moneyReceived: number; topAgencies: { name?: string; bookings: number; value: number }[] };
  now: { owedByAgencies: number; overdueInvoices: number; applicationsWaitingForApproval: number; openSupportTickets: number };
}
async function summary(c: Context): Promise<string> {
  const { from, to } = recordDays(c);
  const { period: p, now } = await look<Summary>('get_business_summary', { from, to });
  const waiting = [`Agency applications waiting for approval: ${now.applicationsWaitingForApproval}`, `Open support tickets: ${now.openSupportTickets}`];
  if (c.q.topic === 'waiting') return list(waiting);
  const made = Object.entries(p.bookingsMade).map(([status, b]) => `Bookings ${STATUS_NAMES[status] ?? status}: ${b.count}, ${inr(b.value)}`);
  const top = p.topAgencies.length > 0 ? `\n\nTop agencies\n${list(p.topAgencies.map((a) => `${a.name ?? 'Unknown'}: ${count(a.bookings, 'booking')}, ${inr(a.value)}`))}` : '';
  return `${period(from, to)}, in this portal\n${list([...(made.length > 0 ? made : ['No bookings were made']), `Money received: ${inr(p.moneyReceived)}`])}${top}\n\nNow\n${list([`Agencies owe: ${inr(now.owedByAgencies)}`, `Overdue invoices: ${now.overdueInvoices}`, ...waiting])}`;
}

async function bookings(c: Context): Promise<string> {
  const { q, today } = c;
  // Bookings for a day still to come are asked about by arrival; for a past day, by when they were made.
  const byArrival = q.byArrival || (!!q.when && q.when.from > today);
  const days = byArrival && !q.when ? { from: today, to: today } : recordDays(c);
  const type = q.roomTypeIds?.length === 1 ? c.chosen[0].roomTypeName : undefined;
  const found = await look<{ matches: number; totalValue: number; bookings: { bookingId: string; agency: string; roomType: string; checkIn: string; checkOut: string; price: number; status: string }[] }>('find_bookings', {
    ...(q.agency && { agency: q.agency }),
    ...(q.status && { status: q.status }),
    ...(type && { roomType: type }),
    ...(byArrival ? { stayFrom: days.from, stayTo: days.to } : { madeFrom: days.from, madeTo: days.to }),
  });
  const what = `${q.status ? `${STATUS_NAMES[q.status]} ` : ''}${found.matches === 1 ? 'booking' : 'bookings'} ${byArrival ? 'with check-in' : 'made'} ${days.from === days.to ? 'on' : 'from'} ${period(days.from, days.to)}${q.agency ? `, agency ${q.agency}` : ', all agencies'}${type ? `, ${type}` : ''}`;
  const note = 'These are bookings made in this portal. The reservation sheet can hold more.';
  if (found.matches === 0) return `No ${what}.\n\n${note}`;
  const rows = found.bookings.map((b) => `${b.bookingId}: ${b.agency}, ${b.roomType}, ${day(b.checkIn)} to ${day(b.checkOut)}, ${inr(b.price)}, ${STATUS_NAMES[b.status] ?? b.status}`);
  return `${found.matches} ${what}. Total ${inr(found.totalValue)}.\n${listOf(found.matches, rows, 8)}\n\n${note}`;
}

async function agencies({ q }: Context): Promise<string> {
  const owing = q.topic === 'owing' && !q.agency;
  const found = await look<{ matches: number; totalOwed: number; agencies: { name: string; status: string; tier: string | null; pays: string | null; creditLimit: number; owes: number; creditLeft: number; agents: number; bookings: number }[] }>('find_agencies', {
    ...(q.agency && { name: q.agency }),
    ...(owing && { owingOnly: true }),
  });
  if (owing) return found.matches === 0 ? 'No agency owes money now.' : `${count(found.matches, 'agency owes', 'agencies owe')} ${inr(found.totalOwed)} in total.\n${list(found.agencies.map((a) => `${a.name}: ${inr(a.owes)}`), 25)}`;
  if (found.matches === 1) {
    const a = found.agencies[0];
    const credit = a.creditLimit > 0 || a.owes > 0 ? [`Owes: ${inr(a.owes)}`, `Credit limit: ${inr(a.creditLimit)}`, `Credit left: ${inr(a.creditLeft)}`] : ['No credit limit, and owes nothing'];
    return `${a.name}\n${list([`Status: ${a.status.toLowerCase()}`, `Price tier: ${a.tier ?? 'not set'}`, ...credit, `Agents: ${a.agents}`, `Bookings: ${a.bookings}`])}`;
  }
  return found.matches === 0 ? 'No agency was found.' : `${count(found.matches, 'agency', 'agencies')}\n${list(found.agencies.map((a) => `${a.name}: ${a.status.toLowerCase()}, tier ${a.tier ?? 'not set'}, owes ${inr(a.owes)}`), 25)}`;
}

async function invoices({ q }: Context): Promise<string> {
  const found = await look<{ matches: number; totalLeftToPay: number; invoices: { number: string; agency: string; leftToPay: number; dueOn: string | null; overdue: boolean }[] }>('find_unpaid_invoices', {
    ...(q.agency && { agency: q.agency }),
    ...(q.overdueOnly && { overdueOnly: true }),
  });
  const kind = q.overdueOnly ? 'overdue' : 'unpaid';
  const who = q.agency ? ` for ${q.agency}` : '';
  if (found.matches === 0) return `There are no ${kind} credit invoices${who}.`;
  const rows = found.invoices.map((i) => `${i.number}: ${i.agency}, ${inr(i.leftToPay)}${i.dueOn ? `, due ${day(i.dueOn)}` : ''}${i.overdue ? ', overdue' : ''}`);
  return `${count(found.matches, `${kind} credit invoice`)}${who}. Left to pay: ${inr(found.totalLeftToPay)}, before GST.\n${listOf(found.matches, rows, ROWS)}`;
}

// --- The answer ----------------------------------------------------------

const CAN_DO = `- Which rooms are free tonight?
- Is room 4002 free tomorrow?
- Price of Tree House from 24 to 26 December
- Rooms for 4 adults this weekend, up to ₹30,000
- How were bookings this month?
- Which agencies owe money?`;
const HELP = `I can look up rooms, prices, bookings, agencies and unpaid invoices. You can ask, for example:\n${CAN_DO}`;
const OWN_CAN_DO = `- Which rooms are free tonight?
- Is room 4002 free tomorrow?
- Price of Tree House from 24 to 26 December
- Rooms for 4 adults this weekend, up to ₹30,000
- Bookings this month`;
const CREDIT_EXAMPLE = '\n- How much credit is left?\n- Unpaid invoices';
const ownHelp = (own: Own) => `I can look up rooms, your agency price and ${own.agentId ? 'your bookings' : "your agency's bookings, credit and unpaid invoices"}. You can ask, for example:\n${OWN_CAN_DO}${own.agentId ? '' : CREDIT_EXAMPLE}`;
const ownOnlyRead = (own: Own) => `I can only look things up. I cannot book, cancel or change anything. To book, open ${own.agentId ? 'Search & Book' : 'Property Search'}. For your bookings, open Booking Management.`;
const NOT_UNDERSTOOD = `I did not understand that. Please use short questions, for example:\n${CAN_DO}`;
const ONLY_READ = `I can only look things up. I cannot book, cancel or change anything. These pages can:
- Quick Booking, Property Management and Pricing Management, under Properties & Pricing
- Booking Management, under Operations
- Agency Management, under Agencies & Agents
- Finance & Ledger, under Finance & Analytics`;

/** Bookings and money of the one who asks. Undefined: not a question about records. */
async function ownRecords(c: Context, own: Own): Promise<string | undefined> {
  const { q, today } = c;
  const { agencyId, agentId } = own;
  const scope = { agencyId, ...(agentId && { agentId }) };
  const whose = agentId ? 'your' : "your agency's";
  const money = 'Credit and invoices are shown only to your agency. Please ask the agency.';
  switch (q.topic) {
    case 'help': return ownHelp(own);
    case 'write': return ownOnlyRead(own);
    case 'waiting': return 'I cannot look up tickets or applications. Please open the support page in the menu.';
    case 'agencies': return 'I can only show your own agency. Please open Profile & Company in the menu.';
    case 'owing': {
      if (agentId) return money;
      const b = await getAgencyBalance(agencyId);
      return `Your agency's credit\n${list([`Owed now: ${inr(b.outstanding)}`, `Credit limit: ${inr(b.creditLimit)}`, `Credit left: ${inr(b.available)}`])}`;
    }
    case 'invoices': {
      if (agentId) return money;
      const found = await searchUnpaidInvoices({ overdueOnly: q.overdueOnly }, { agencyId });
      const kind = q.overdueOnly ? 'overdue' : 'unpaid';
      if (found.matches === 0) return `Your agency has no ${kind} credit invoices.`;
      const rows = found.invoices.map((i) => `${i.number}: ${inr(i.leftToPay)}${i.dueOn ? `, due ${day(i.dueOn)}` : ''}${i.overdue ? ', overdue' : ''}`);
      return `${count(found.matches, `${kind} credit invoice`)}. Left to pay: ${inr(found.totalLeftToPay)}, before GST.\n${listOf(found.matches, rows, ROWS)}`;
    }
    case 'summary': {
      const { from, to } = recordDays(c);
      const made = Object.entries(await countBookings(from, to, scope)).map(([status, b]) => `${STATUS_NAMES[status] ?? status}: ${count(b.count, 'booking')}, ${inr(b.value)}`);
      return made.length === 0 ? `None of ${whose} bookings were made ${from === to ? 'on' : 'from'} ${period(from, to)}.` : `Bookings made ${from === to ? 'on' : 'from'} ${period(from, to)}, ${whose} own\n${list(made)}`;
    }
    case 'bookings': {
      const byArrival = q.byArrival || (!!q.when && q.when.from > today);
      const days = byArrival && !q.when ? { from: today, to: today } : recordDays(c);
      const roomType = q.roomTypeIds?.length === 1 ? c.chosen[0].roomTypeName : undefined;
      const found = await searchBookings({ status: q.status, roomType, ...(byArrival ? { stayFrom: days.from, stayTo: days.to } : { madeFrom: days.from, madeTo: days.to }) }, scope);
      const what = `${q.status ? `${STATUS_NAMES[q.status]} ` : ''}${found.matches === 1 ? 'booking' : 'bookings'} ${byArrival ? 'with check-in' : 'made'} ${days.from === days.to ? 'on' : 'from'} ${period(days.from, days.to)}${roomType ? `, ${roomType}` : ''}`;
      if (found.matches === 0) return `No ${what}. I looked only at ${whose} bookings.`;
      const rows = found.bookings.map((b) => `${b.bookingId}: ${b.roomType}, ${day(b.checkIn)} to ${day(b.checkOut)}, ${inr(b.price)}, ${STATUS_NAMES[b.status] ?? b.status}`);
      return `${found.matches} ${what}, only ${whose} own. Total ${inr(found.totalValue)}.\n${listOf(found.matches, rows, 8)}`;
    }
    default: return undefined;
  }
}

async function respond(c: Context): Promise<string> {
  const { q, own } = c;
  if (own) {
    const answer = await ownRecords(c, own);
    if (answer !== undefined) return answer;
  }
  if (q.room && (q.topic === 'free' || q.topic === 'price')) return oneRoom(c);
  switch (q.topic) {
    case 'help': return HELP;
    case 'write': return ONLY_READ;
    case 'no-such-day': return 'That date does not exist. Please check it and ask again.';
    case 'free': return freeRooms(c);
    case 'find': return findRooms(c);
    case 'price': return priceOf({ ...c, types: c.chosen });
    case 'seasons': return seasonsText(c);
    case 'rooms': return countRooms(c);
    case 'capacity': return `Most guests in one room:\n${list(c.chosen.map((t) => `${t.roomTypeName}: ${t.guestsText ?? t.maxGuests}`), 40)}`;
    case 'room-type': return Promise.all([freeRooms(c), priceOf({ ...c, types: c.chosen })]).then((parts) => parts.join('\n\n'));
    case 'summary':
    case 'waiting': return summary(c);
    case 'bookings': return bookings(c);
    case 'owing':
    case 'agencies': return agencies(c);
    case 'invoices': return invoices(c);
    default: return NOT_UNDERSTOOD;
  }
}

/** What the one who asks is limited to; undefined only for an admin. */
async function ownOf(viewer: Viewer): Promise<Own | undefined> {
  if (viewer.role === 'ADMIN') return undefined;
  if (!viewer.agencyId) throw ApiError.forbidden('Only agency users can ask');
  const config = await prisma.commercialConfiguration.findFirst({ where: { agencyId: viewer.agencyId, isCurrent: true }, select: { tier: true } });
  if (!config) throw ApiError.conflict('Your agency has no prices yet. Please ask the resort.');
  return { agencyId: viewer.agencyId, ...(viewer.role === 'AGENT' && { agentId: viewer.id }), tier: config.tier.toUpperCase() };
}

const ABOUT_PROPERTY = new Set<Question['topic']>(['free', 'find', 'price', 'seasons', 'rooms', 'capacity', 'room-type']);

const RIVERESCAPE = /\b(?:(?:at|in|of|for) )?river ?e?scapes?(?: by parakkat)?\b/gi;
const withoutProperty = (text: string) => text.replace(RIVERESCAPE, ' ').trim() || text;

/** The property the conversation is about, when it is not Munnar: the one last named, or whose category was. */
function propertyOf(messages: ChatMessage[]): PropertyChart | undefined {
  if (!canAddRooms()) return undefined; // the inventory source has other properties
  let other: PropertyChart | undefined;
  for (const { text } of messages.filter((m) => m.role === 'user')) {
    const said = text.toLowerCase();
    if (text.search(RIVERESCAPE) >= 0) other = findChart(RIVERESCAPE_RESORT.id);
    else if (/\bmunnar\b/.test(said)) other = undefined;
    else {
      const named = CHARTS.filter((c) => c.rooms.some((r) => said.includes(r.name.toLowerCase())));
      if (named.length === 1) other = named[0].resort.id === MUNNAR_RESORT.id ? undefined : named[0];
    }
  }
  return other;
}

/** Answers the last message from the portal's own data. Nothing leaves the portal, and nothing is guessed. */
export async function answerBuiltin(messages: ChatMessage[], viewer: Viewer, today = businessDateString()): Promise<BuiltinReply> {
  const own = await ownOf(viewer);
  const other = propertyOf(messages);
  const [{ resortId, rateCard }, agencyRows] = await Promise.all([loadCard(today, own, other?.resort.id), own ? [] : prisma.agency.findMany({ select: { legalName: true } })]);
  const types = rateCard?.rooms ?? [];
  const names = { roomTypes: types.map((t) => ({ id: t.roomTypeId, name: t.roomTypeName })), agencies: agencyRows.map((a) => a.legalName) };

  // Each question may continue the one before it.
  let q: Question | null = null;
  for (const m of messages) if (m.role === 'user') q = understand(withoutProperty(m.text), names, today, q ?? undefined);
  if (!q) return { reply: own ? `I did not understand that. Please use short questions, for example:\n${OWN_CAN_DO}` : NOT_UNDERSTOOD, understood: false };
  if (own) {
    if (q.tier) return { reply: 'I can only show your own agency price.', understood: true };
    q.tier = own.tier;
  }

  const chosen = q.roomTypeIds ? types.filter((t) => q.roomTypeIds!.includes(t.roomTypeId)) : types;
  try {
    const reply = await respond({ own, q, today, resortId, other, types, chosen });
    return { reply: other && ABOUT_PROPERTY.has(q.topic) ? `${other.resort.name}\n\n${reply}` : reply, understood: true };
  } catch (err) {
    // The reasons that are known are told as an answer; trying again would not change most of them.
    // For an agency, why a look-up failed is the resort's own matter.
    if (err instanceof ApiError) return { reply: own && err.statusCode !== 400 ? UNREADABLE : err.message, understood: true };
    logger.error('[assistant] the built-in answer failed', { err: (err as Error).message });
    throw ApiError.serviceUnavailable('This could not be looked up just now. Please try again.');
  }
}
