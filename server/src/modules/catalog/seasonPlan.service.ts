import { randomUUID } from 'node:crypto';
import { CHARTS, chartOf, roomsOf } from '../../lib/inventory/charts';
import type { NightPrices } from '../../lib/inventory/munnarRateChart';
import { loadRoomAdditions } from '../../lib/inventory/roomAdditions';
import { loadSeasonPlan, moveNights, nightsIn, seasonOf, seasonPlanSetting, seasonsOf, yearlySeasons, type AddedSeason, type Nights, type SeasonPlan } from '../../lib/inventory/seasonPlan';
import { ApiError } from '../../utils/apiError';
import { businessDateString } from '../../utils/businessDate';
import { clearAvailabilityCache } from './catalog.service';
import { canAddRooms } from './roomAdditions.service';
import { changeStored, type Actor } from './storedSetting';

type SeasonDetails = Omit<AddedSeason, 'id'>;

export interface NewSeasonDates extends Nights {
  /** The season these nights belong to: one that exists, or a new one. */
  season: { id: string } | SeasonDetails;
}

export interface SeasonEdit {
  /** The dates as they were shown, and as they should be. */
  was: Nights[];
  dates: Nights[];
  /** The season for nights that are taken out. */
  restSeasonId?: string;
  /** Only for a season an admin added. */
  details?: SeasonDetails;
}

export interface SeasonPrices {
  seasonId: string;
  roomTypeId: string;
  /** Null goes back to the season's standard prices. */
  prices: NightPrices | null;
}

const MAX_DATES = 200;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

function checkDates({ from, to }: Nights, today: string): void {
  if (to < from) throw ApiError.badRequest('The last night must not be before the first night');
  if (days(from, to) > 366) throw ApiError.badRequest('Choose dates of at most one year');
  if (days(today, to) > 3 * 366) throw ApiError.badRequest('Choose dates within the next three years');
}

function checkDetails(plan: SeasonPlan, { name, base }: SeasonDetails, ownId?: string): void {
  if (!yearlySeasons(plan).some((s) => s.id === base)) throw ApiError.badRequest('Choose a season of this property to start from');
  if (seasonsOf(plan).some((s) => s.id !== ownId && s.name.toLowerCase() === name.toLowerCase())) throw ApiError.conflict(`There is already a season called ${name}`);
}

function checkSeason(plan: SeasonPlan, id: string): void {
  if (!seasonsOf(plan).some((s) => s.id === id)) throw ApiError.notFound('Season not found');
}

function move(plan: SeasonPlan, moves: Parameters<typeof moveNights>[1]): SeasonPlan {
  const next = moveNights(plan, moves);
  if (next.dates.length > MAX_DATES) throw ApiError.conflict('There are too many changed dates');
  return next;
}

export function addDatesTo(plan: SeasonPlan, { from, to, season }: NewSeasonDates, today: string): SeasonPlan {
  checkDates({ from, to }, today);
  if (to < today) throw ApiError.badRequest('These dates are already over');
  const nights = nightsIn({ from, to });
  if ('id' in season) {
    checkSeason(plan, season.id);
    return move(plan, [{ nights, seasonId: season.id }]);
  }
  checkDetails(plan, season);
  const id = randomUUID();
  return move({ ...plan, seasons: [...plan.seasons, { id, ...season }] }, [{ nights, seasonId: id }]);
}

export function editSeasonIn(plan: SeasonPlan, id: string, { was, dates, restSeasonId, details }: SeasonEdit, today: string): SeasonPlan {
  checkSeason(plan, id);
  const known = new Set(was.map((d) => `${d.from} ${d.to}`));
  for (const d of dates) if (!known.has(`${d.from} ${d.to}`)) checkDates(d, today);
  const wanted = new Set(dates.flatMap(nightsIn));
  // Nights that someone else moved in the meantime stay where they are now.
  const out = was.flatMap(nightsIn).filter((night) => !wanted.has(night) && seasonOf(night, plan) === id);
  if (out.length > 0) {
    if (!restSeasonId || restSeasonId === id) throw ApiError.badRequest('Choose the season for the nights you take out');
    checkSeason(plan, restSeasonId);
  }
  let { seasons } = plan;
  if (details) {
    if (!seasons.some((s) => s.id === id)) throw ApiError.badRequest('Only a season added in this portal can get another name or price rule');
    checkDetails(plan, details, id);
    seasons = seasons.map((s) => (s.id === id ? { id, ...details } : s));
  }
  return move({ ...plan, seasons }, [{ nights: out, seasonId: restSeasonId ?? id }, { nights: [...wanted], seasonId: id }]);
}

/** Its nights go back to what the calendar says. */
export function removeSeasonFrom(plan: SeasonPlan, id: string): SeasonPlan {
  if (!plan.seasons.some((s) => s.id === id)) throw ApiError.notFound('Only a season added in this portal can be deleted');
  const { [id]: _prices, ...prices } = plan.prices;
  return { ...plan, seasons: plan.seasons.filter((s) => s.id !== id), dates: plan.dates.filter((d) => d.seasonId !== id), prices };
}

export function setPricesIn(plan: SeasonPlan, { seasonId, roomTypeId, prices }: SeasonPrices): SeasonPlan {
  checkSeason(plan, seasonId);
  const { [roomTypeId]: _old, ...others } = plan.prices[seasonId] ?? {};
  return { ...plan, prices: { ...plan.prices, [seasonId]: prices ? { ...others, [roomTypeId]: prices } : others } };
}

/** Without the prices set for a room type, so that a later one with the same name does not get them. */
export function withoutRoomType(plan: SeasonPlan, roomTypeId: string): SeasonPlan {
  const prices = Object.entries(plan.prices).map(([season, { [roomTypeId]: _gone, ...others }]) => [season, others]);
  return { ...plan, prices: Object.fromEntries(prices) };
}

async function change(resortId: string, update: (plan: SeasonPlan) => SeasonPlan, actor: Actor): Promise<void> {
  if (!canAddRooms()) throw ApiError.conflict('Prices are managed in the property system, not in this portal');
  await changeStored({ key: seasonPlanSetting(chartOf(resortId).resort.id), event: 'SEASON_PLAN_UPDATED', load: (db) => loadSeasonPlan(resortId, db), update, actor });
  clearAvailabilityCache();
}

export const addSeasonDates = (resortId: string, input: NewSeasonDates, actor: Actor) => change(resortId, (p) => addDatesTo(p, input, businessDateString()), actor);
export const editSeason = (resortId: string, id: string, input: SeasonEdit, actor: Actor) => change(resortId, (p) => editSeasonIn(p, id, input, businessDateString()), actor);
export const removeSeason = (resortId: string, id: string, actor: Actor) => change(resortId, (p) => removeSeasonFrom(p, id), actor);

export async function forgetRoomType(id: string, actor: Actor): Promise<void> {
  for (const { resort } of CHARTS) {
    if (Object.values((await loadSeasonPlan(resort.id)).prices).some((p) => p[id])) await change(resort.id, (p) => withoutRoomType(p, id), actor);
  }
}

export async function setSeasonPrices(input: SeasonPrices, actor: Actor): Promise<void> {
  const additions = await loadRoomAdditions();
  const chart = CHARTS.find((c) => roomsOf(c, additions).some((t) => t.id === input.roomTypeId));
  if (!chart) throw ApiError.notFound('Category not found');
  await change(chart.resort.id, (p) => setPricesIn(p, input), actor);
}
