import { prisma } from '../prisma';
import { MUNNAR_RESORT, isWeekendNight, round100, type ChartRoom, type NightPrices, type Season, type TierPrices } from './munnarRateChart';
import { RIVERESCAPE_RESORT } from './riverescapeRateChart';

/**
 * Which season each night is in, and each season's prices, for each property. Its calendar repeats every year;
 * an admin can put single nights in another season, add seasons of their own and change prices. One SystemSetting
 * row for each property holds those changes. NET agency prices: only admins may get a whole plan.
 */
export const seasonPlanSetting = (resortId: string): string => (resortId === MUNNAR_RESORT.id ? 'seasonPlan' : `seasonPlan:${resortId}`);

/** A season an admin added: the prices of `base`, higher or lower by `changePct`, unless set by hand. */
export interface AddedSeason {
  id: string;
  name: string;
  base: Season;
  changePct: number;
}

/** Nights from `from` to `to`, both included (YYYY-MM-DD). */
export interface Nights {
  from: string;
  to: string;
}

/** Nights that are not in the season the calendar says. */
export interface MovedNights extends Nights {
  seasonId: string;
}

export interface SeasonPlan {
  /** The property, which decides the calendar; absent for Munnar. */
  resortId?: string;
  seasons: AddedSeason[];
  /** On a night that several cover, the last one counts. */
  dates: MovedNights[];
  /** Prices set by hand, by season id and room type id. */
  prices: Record<string, Record<string, NightPrices>>;
}

export const noPlan = (resortId: string = MUNNAR_RESORT.id): SeasonPlan => ({ ...(resortId !== MUNNAR_RESORT.id && { resortId }), seasons: [], dates: [], prices: {} });

/** Read on every use: another server instance may have saved since. */
export async function loadSeasonPlan(resortId: string, db: Pick<typeof prisma, 'systemSetting'> = prisma): Promise<SeasonPlan> {
  const row = await db.systemSetting.findUnique({ where: { key: seasonPlanSetting(resortId) } });
  return { ...noPlan(resortId), ...(row?.value as Partial<SeasonPlan> | undefined) };
}

const SEASONS: { id: Season; name: string }[] = [
  { id: 'OFF', name: 'Off-season' },
  { id: 'SEASON', name: 'Season' },
  { id: 'PEAK', name: 'Peak season' },
];

/** The seasons of the property's own calendar. */
export const yearlySeasons = ({ resortId }: SeasonPlan) => (resortId === RIVERESCAPE_RESORT.id ? SEASONS.filter((s) => s.id !== 'PEAK') : SEASONS);

export const seasonsOf = (plan: SeasonPlan): { id: string; name: string }[] => [...yearlySeasons(plan), ...plan.seasons.map(({ id, name }) => ({ id, name }))];

interface CalendarEntry {
  seasonId: Season;
  from: string;
  to: string;
  note?: string;
}

/** The resort's "Season Calendar 2026-27" for Munnar, as inclusive MM-DD ranges for every year. Together they cover the whole year. */
const CALENDAR: CalendarEntry[] = [
  { seasonId: 'OFF', from: '02-01', to: '03-31' },
  { seasonId: 'SEASON', from: '04-01', to: '04-30' },
  { seasonId: 'PEAK', from: '05-01', to: '05-31' },
  { seasonId: 'OFF', from: '06-01', to: '08-20' },
  { seasonId: 'SEASON', from: '08-21', to: '08-31', note: 'Onam' },
  { seasonId: 'SEASON', from: '09-01', to: '12-19' },
  { seasonId: 'PEAK', from: '12-20', to: '01-04' },
  { seasonId: 'SEASON', from: '01-05', to: '01-31' },
];

/** Riverescape's rate sheet has two seasons and no dates: these are Munnar's dates, with Peak as Season. To be confirmed by the resort. */
const RIVERESCAPE_CALENDAR: CalendarEntry[] = [
  { seasonId: 'OFF', from: '02-01', to: '03-31' },
  { seasonId: 'SEASON', from: '04-01', to: '05-31' },
  { seasonId: 'OFF', from: '06-01', to: '08-20' },
  { seasonId: 'SEASON', from: '08-21', to: '01-31' },
];

function calendarEntry(date: string, { resortId }: SeasonPlan): CalendarEntry {
  const calendar = resortId === RIVERESCAPE_RESORT.id ? RIVERESCAPE_CALENDAR : CALENDAR;
  const day = date.slice(5, 10);
  return calendar.find(({ from, to }) => (from <= to ? day >= from && day <= to : day >= from || day <= to))!;
}

type Entry = { seasonId: string; calendar?: CalendarEntry };

function entryOn(date: string, plan: SeasonPlan): Entry {
  const moved = plan.dates.filter((d) => date >= d.from && date <= d.to).at(-1);
  if (moved) return { seasonId: moved.seasonId };
  const calendar = calendarEntry(date, plan);
  return { seasonId: calendar.seasonId, calendar };
}

export const seasonOf = (date: string, plan: SeasonPlan = noPlan()): string => entryOn(date, plan).seasonId;

const nextDay = (date: string, days = 1) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function nightsIn({ from, to }: Nights): string[] {
  const out: string[] = [];
  for (let day = from; day <= to; day = nextDay(day)) out.push(day);
  return out;
}

/** The plan with these nights in other seasons. Nights that end up as the calendar says are not kept. */
export function moveNights(plan: SeasonPlan, moves: { nights: string[]; seasonId: string }[]): SeasonPlan {
  const moved = new Map(plan.dates.flatMap((d) => nightsIn(d).map((night) => [night, d.seasonId] as const)));
  for (const { nights, seasonId } of moves) for (const night of nights) moved.set(night, seasonId);
  const dates: MovedNights[] = [];
  for (const [night, seasonId] of [...moved].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (calendarEntry(night, plan).seasonId === seasonId) continue;
    const last = dates.at(-1);
    if (last?.seasonId === seasonId && nextDay(last.to) === night) last.to = night;
    else dates.push({ seasonId, from: night, to: night });
  }
  return { ...plan, dates };
}

export interface CalendarDates extends Nights {
  seasonId: string;
  note?: string;
}

/** A year of the calendar in date order, from the start of the dates that `date` is in, or longer when later nights were moved. */
export function calendarFrom(date: string, plan: SeasonPlan = noPlan()): CalendarDates[] {
  // Moved nights join the dates beside them; two dates of the calendar, such as Onam and the Season after it, stay apart.
  const same = (a: Entry, b: Entry) => a.seasonId === b.seasonId && (!a.calendar || !b.calendar || a.calendar === b.calendar);
  let start = date;
  while (same(entryOn(nextDay(start, -1), plan), entryOn(start, plan))) start = nextDay(start, -1);
  const yearLater = new Date(`${start}T00:00:00Z`);
  yearLater.setUTCFullYear(yearLater.getUTCFullYear() + 1);
  const last = [nextDay(yearLater.toISOString().slice(0, 10), -1), ...plan.dates.map((d) => d.to)].sort().at(-1)!;
  const out: CalendarDates[] = [];
  let entry: Entry | undefined;
  for (let day = start; ; day = nextDay(day)) {
    const now = entryOn(day, plan);
    const goesOn = entry !== undefined && same(entry, now);
    if (day > last && !goesOn) return out; // the last dates are given in full
    const current = out[out.length - 1];
    if (goesOn) {
      current.to = day;
      current.note ??= now.calendar?.note;
    } else out.push({ seasonId: now.seasonId, from: day, to: day, note: now.calendar?.note });
    entry = now;
  }
}

const changed = (t: TierPrices, pct: number): TierPrices => {
  const of = (n: number) => round100((n * (100 + pct)) / 100);
  return { A: of(t.A), B: of(t.B), C: of(t.C) };
};

/** A room type's prices in a season; undefined when it has none, so it is not sold on those nights. */
export function pricesIn(room: Pick<ChartRoom, 'id' | 'prices'>, seasonId: string, plan: SeasonPlan = noPlan()): NightPrices | undefined {
  const own = plan.prices[seasonId]?.[room.id];
  if (own) return own;
  const added = plan.seasons.find((s) => s.id === seasonId);
  if (!added) return room.prices[seasonId as Season];
  const base = pricesIn(room, added.base, plan);
  return base && { weekday: changed(base.weekday, added.changePct), weekend: changed(base.weekend, added.changePct) };
}

/** Tier prices for the night starting on `date` (YYYY-MM-DD), or null when that season has none. */
export function nightPrices(room: Pick<ChartRoom, 'id' | 'prices'>, date: string, plan: SeasonPlan = noPlan()): TierPrices | null {
  return pricesIn(room, seasonOf(date, plan), plan)?.[isWeekendNight(date) ? 'weekend' : 'weekday'] ?? null;
}
