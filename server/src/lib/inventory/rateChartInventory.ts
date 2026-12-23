import { ApiError } from '../../utils/apiError';
import { businessDateString } from '../../utils/businessDate';
import { logger } from '../logger';
import { CHARTS, findChart, roomsOf } from './charts';
import { isWeekendNight, type ChartRoom } from './munnarRateChart';
import { noAdditions, type RoomAdditions } from './roomAdditions';
import { calendarFrom, nightPrices, noPlan, pricesIn, seasonOf, seasonsOf, type SeasonPlan } from './seasonPlan';
import type {
  AvailabilityQuery,
  CreateReservationResult,
  DailyRate,
  InventoryClient,
  RateCard,
  RatesQuery,
  Resort,
  RoomTypeAvailability,
  RoomTypeRates,
} from './inventory.types';

/** What agents and agencies pay on top of the price typed in Pricing Management: ₹1,000 there is
 *  ₹1,050 at booking. Only the room price; the extra-bed charge is as typed. */
export const AGENCY_ADDED_PCT = 5;
export const withAdded = (price: number): number => Math.round(price * (1 + AGENCY_ADDED_PCT / 100));
const tiersWithAdded = (tiers: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(tiers).map(([tier, price]) => [tier, withAdded(price)]));

function nightsBetween(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  const end = new Date(`${checkOut}T00:00:00Z`);
  for (const d = new Date(`${checkIn}T00:00:00Z`); d < end; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

/** Every night's price, or null when any night of the stay has none. */
function dailyRates(room: ChartRoom, checkIn: string, checkOut: string, plan: SeasonPlan): DailyRate[] | null {
  const rates: DailyRate[] = [];
  for (const date of nightsBetween(checkIn, checkOut)) {
    const tiers = nightPrices(room, date, plan);
    if (!tiers) return null;
    const priced = tiersWithAdded(tiers);
    rates.push({ date, rate: priced.A, tierRates: priced, typedTierRates: { ...tiers } });
  }
  return rates.length ? rates : null;
}

/** Adults and the small children beside them, or only adults up to the limit. */
const mostGuests = (room: ChartRoom) => Math.max(room.adults + room.children, room.maxAdults);

/** Who fits, as it is shown everywhere. The resort asked to leave out the child's age and the adults-only number. */
function guestsText({ adults, children }: ChartRoom): string | undefined {
  if (children === 0) return undefined;
  return `${adults} adult${adults === 1 ? '' : 's'} + ${children === 1 ? '1 child' : `${children} children`}`;
}

function toRoomType(room: ChartRoom, plan: SeasonPlan): RoomTypeAvailability {
  // The "from" price is this season's weekday price. An added type may have only off-season prices, or none yet.
  const from = (pricesIn(room, seasonOf(businessDateString(), plan), plan) ?? pricesIn(room, 'OFF', plan))?.weekday;
  return {
    roomTypeId: room.id,
    roomTypeName: room.name,
    availableCount: room.totalRooms,
    totalRooms: room.totalRooms,
    units: room.units,
    segment: room.segment,
    added: room.added,
    maxOccupancy: mostGuests(room),
    guestsText: guestsText(room),
    baseRatePerNight: from?.A ? withAdded(from.A) : 0,
    tierBaseRates: from && tiersWithAdded(from),
    // The chart has no charge for an adult beyond the usual number, so a third adult in a room for two
    // costs nothing extra until the resort gives one. A small child may also take an adult's place.
    occupancy: {
      baseOccupancy: room.adults,
      maxAdults: room.maxAdults,
      maxChildren: mostGuests(room) - 1,
      maxOccupancy: mostGuests(room),
      extraAdultCharge: 0,
      childCharge: 0,
      extraBedCharge: room.extraBedCharge ?? 0,
    },
  };
}

/**
 * The rate charts of the resort's own properties (charts.ts). They have prices but NO live availability:
 * `availableCount` is the number of rooms that exist, not the number free. This client therefore reports
 * itself unhealthy for booking, so the booking flow blocks rather than overselling.
 */
export class RateChartInventoryClient implements InventoryClient {
  readonly countsExistingRooms = true;

  /** `additions` gives the room types and rooms added in this portal; `seasonPlan` a property's changed season dates and prices. */
  constructor(
    private readonly additions: () => Promise<RoomAdditions> = async () => noAdditions(),
    private readonly seasonPlan: (resortId: string) => Promise<SeasonPlan> = async (resortId) => noPlan(resortId),
  ) {}

  /** A property's room types and seasons, or null when there is no such property. */
  private async load(resortId: string): Promise<{ rooms: ChartRoom[]; plan: SeasonPlan } | null> {
    const chart = findChart(resortId);
    if (!chart) return null;
    const [additions, plan] = await Promise.all([this.additions(), this.seasonPlan(resortId)]);
    return { rooms: roomsOf(chart, additions), plan };
  }

  private async find(resortId: string, roomTypeId: string): Promise<{ room: ChartRoom; plan: SeasonPlan } | null> {
    const property = await this.load(resortId);
    const room = property?.rooms.find((r) => r.id === roomTypeId);
    return property && room ? { room, plan: property.plan } : null;
  }

  async healthCheck(): Promise<boolean> {
    return false;
  }

  async listResorts(): Promise<Resort[]> {
    return CHARTS.map((c) => ({ ...c.resort }));
  }

  async listRoomTypes(resortId: string): Promise<RoomTypeAvailability[]> {
    const property = await this.load(resortId);
    return property ? property.rooms.map((room) => toRoomType(room, property.plan)) : [];
  }

  async searchAvailability(query: AvailabilityQuery): Promise<RoomTypeAvailability[]> {
    const property = query.stayType === 'DAY_USE' ? null : await this.load(query.resortId); // no day-use prices
    if (!property) return [];
    const { rooms, plan } = property;
    const guests = query.adults != null ? query.adults + (query.children ?? 0) : query.guests;
    return rooms.flatMap((room) => {
      const rates = mostGuests(room) >= guests ? dailyRates(room, query.checkIn, query.checkOut, plan) : null;
      return rates ? [{ ...toRoomType(room, plan), ratePlans: [{ plan: 'EP' as const, dailyRates: rates }] }] : [];
    });
  }

  async getRoomType(resortId: string, roomTypeId: string): Promise<RoomTypeAvailability | null> {
    const found = await this.find(resortId, roomTypeId);
    return found && toRoomType(found.room, found.plan);
  }

  async getRoomTypeRates(query: RatesQuery): Promise<RoomTypeRates | null> {
    const found = query.stayType === 'DAY_USE' ? null : await this.find(query.resortId, query.roomTypeId);
    if (!found) return null;
    const { room, plan } = found;
    const rates = dailyRates(room, query.checkIn, query.checkOut, plan);
    if (!rates) return null;
    return {
      roomTypeId: room.id,
      roomTypeName: room.name,
      occupancy: toRoomType(room, plan).occupancy!,
      ratePlans: [{ plan: 'EP', dailyRates: rates }],
      restrictions: { minNights: 1, closedToArrival: false, closedToDeparture: false, stopSell: false },
    };
  }

  async getRateCard(resortId: string, date: string): Promise<RateCard | null> {
    const property = await this.load(resortId);
    if (!property) return null;
    const { rooms, plan } = property;
    const calendar = calendarFrom(date, plan);
    const seasons = seasonsOf(plan);
    return {
      date,
      season: seasonOf(date, plan),
      weekend: isWeekendNight(date),
      seasons: seasons.map(({ id, name }) => ({ id, name, dates: calendar.flatMap((c): [string, string][] => (c.seasonId === id ? [[c.from, c.to]] : [])), added: plan.seasons.filter((s) => s.id === id).map(({ base, changePct }) => ({ base, changePct }))[0] })),
      calendar,
      rooms: rooms.map((room) => ({
        roomTypeId: room.id,
        roomTypeName: room.name,
        segment: room.segment,
        maxGuests: mostGuests(room),
        maxAdults: room.maxAdults,
        guestsText: guestsText(room),
        onDate: nightPrices(room, date, plan),
        onDateForAgencies: ((t) => (t ? tiersWithAdded(t) : null))(nightPrices(room, date, plan)),
        prices: Object.fromEntries(seasons.flatMap(({ id }) => { const prices = pricesIn(room, id, plan); return prices ? [[id, prices]] : []; })) as RateCard['rooms'][number]['prices'],
        changed: seasons.map((s) => s.id).filter((id) => plan.prices[id]?.[room.id]),
      })),
    };
  }

  async createReservation(): Promise<CreateReservationResult> {
    throw ApiError.serviceUnavailable('Online booking is not available yet for this property');
  }

  async cancelReservation(crsBookingRef: string): Promise<void> {
    logger.warn('[rate-chart] cancellation not sent: the rate chart takes no reservations', { crsBookingRef });
  }
}
