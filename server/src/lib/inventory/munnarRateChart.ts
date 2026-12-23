/**
 * Parakkat Nature Resort, Munnar: room types and the 2026-27 B2B rate chart.
 *
 * Off-season prices are copied from the sheet "PNR MUNNAR FINAL ALL RATES 2026-27" (OFF-SEASON tab).
 * Season dates are in seasonPlan.ts. The Season "direct" prices come from the resort's own room system.
 * Guest limits come from the resort's occupancy list (19 December 2026).
 * The rooms of each type come from the resort's list of room numbers (munnarRooms.ts). Season tier
 * prices are worked out from the direct price with the rule printed on the sheet, and match its SEASON
 * tab for every room and tier (checked 19 December 2026). Peak is Season + 20%; B and C still need
 * checking against the PEAK-SEASON tab, and so does every Peak price of the Double Bedroom Pool Villa.
 *
 * NET agency prices: never send this table to the browser.
 */
import type { RoomUnit } from './inventory.types';
import { ROOM_NUMBERS, roomAc } from './munnarRooms';

export type Tier = 'A' | 'B' | 'C';
export type Season = 'OFF' | 'SEASON' | 'PEAK';
export type TierPrices = Record<Tier, number>;
/** Prices for one night: Friday and Saturday nights are `weekend`. */
export interface NightPrices {
  weekday: TierPrices;
  weekend: TierPrices;
}

export interface ChartRoom {
  id: string;
  name: string;
  /** The group on the rate sheet; absent when the sheet has no groups. */
  segment?: 'Family / Group' | 'Couples / Single';
  totalRooms: number;
  /** Guests the room is meant for: so many adults and, beside them, so many children below 5. */
  adults: number;
  children: number;
  /** Most adults, when nobody brings a small child. */
  maxAdults: number;
  units: RoomUnit[];
  /** For one extra bed and night; absent when the chart has no such charge. */
  extraBedCharge?: number;
  /** A season with no confirmed price is absent: the room is not sold on those nights. */
  prices: Partial<Record<Season, NightPrices>>;
  /** True for a type an admin added in this portal (roomAdditions.ts). */
  added?: boolean;
}

export const round100 = (n: number) => Math.round(n / 100) * 100;

/** Sheet rule: Direct = OTA - 15%; B2B A = OTA - 35%, B = OTA - 30%, C = OTA - 25%, to the nearest 100. */
export function tierPricesFromDirect(direct: number): TierPrices {
  const ota = round100(direct / 0.85);
  return { A: round100((ota * 65) / 100), B: round100((ota * 70) / 100), C: round100((ota * 75) / 100) };
}

type Pair = [weekday: number, weekend: number];
const fromDirect = ([weekday, weekend]: Pair): NightPrices => ({
  weekday: tierPricesFromDirect(weekday),
  weekend: tierPricesFromDirect(weekend),
});

/** Peak is Season + 20%, to the nearest 100, as in the resort's room system. */
const peakFrom = ({ weekday, weekend }: NightPrices): NightPrices => {
  const up = (t: TierPrices): TierPrices => ({ A: round100((t.A * 12) / 10), B: round100((t.B * 12) / 10), C: round100((t.C * 12) / 10) });
  return { weekday: up(weekday), weekend: up(weekend) };
};

/** [adults, children below 5 beside them, most adults] */
type Guests = [number, number, number];
/** [id, name, guests, off-season A/B/C pairs, Season direct] */
type Row = [string, string, Guests, [Pair, Pair, Pair], Pair];

const FAMILY: Row[] = [
  // Season from the sheet's SEASON tab: the room system's agency price is above its public price.
  ['double-bedroom-pool-villa', 'Double Bedroom Pool Villa', [4, 1, 4], [[16800, 18300], [18100, 19700], [19400, 21200]], [25000, 27000]],
  ['presidential-suite', 'Presidential Suite', [4, 1, 4], [[15300, 16800], [16500, 18100], [17600, 19400]], [22500, 25000]],
  ['mini-pool-villa', 'Mini Pool Villa', [4, 1, 4], [[14600, 16100], [15700, 17300], [16800, 18500]], [21000, 23000]],
  ['mini-presidential-suite', 'Mini Presidential Suite', [4, 1, 4], [[13400, 15300], [14400, 16500], [15500, 17600]], [20000, 22000]],
  ['jacuzzi-family-room', 'Jacuzzi Family Room', [3, 1, 4], [[10700, 12200], [11600, 13200], [12400, 14100]], [16500, 18500]],
  ['family-club-suite', 'Family Club Suite', [4, 1, 4], [[9900, 11400], [10700, 12300], [11500, 13200]], [16000, 18000]],
  ['premium-octave-family-room', 'Premium Octave Family Room', [6, 2, 7], [[10700, 12200], [11600, 13200], [12400, 14100]], [16000, 18000]],
  ['premium-quadra-family-room', 'Premium Quadra Family Room', [4, 1, 4], [[8400, 9900], [9000, 10700], [9700, 11500]], [13000, 15000]],
  ['family-twin-bed-superior', 'Family Twin Bed Superior', [4, 1, 4], [[6100, 6900], [6600, 7400], [7100, 8000]], [10000, 12000]],
  ['family-snow-valley-series', 'Family Snow Valley Series', [3, 1, 4], [[4600, 5300], [5000, 5700], [5300, 6200]], [7500, 8500]],
];

const COUPLES: Row[] = [
  ['exotic-cave-room', 'Exotic Cave Room', [2, 1, 3], [[13800, 15300], [14800, 16500], [15900, 17600]], [21000, 24000]],
  ['single-bedroom-pool-villa', 'Single Bedroom Pool Villa', [2, 1, 3], [[9900, 11400], [10700, 12300], [11500, 13200]], [16000, 18000]],
  ['180-degree-jacuzzi-suite', '180° Jacuzzi Suite', [2, 1, 3], [[9900, 11400], [10700, 12300], [11500, 13200]], [18000, 20000]],
  ['premium-cave-room', 'Premium Cave Room Non-AC', [2, 1, 2], [[6100, 7700], [6600, 8300], [7100, 8900]], [10000, 12000]],
  ['honeymoon-suite', 'Honeymoon Suite', [2, 1, 3], [[8800, 10300], [9500, 11100], [10100, 11900]], [15000, 17500]],
  ['180-degree-view-club-suite', '180° View Club Suite', [2, 1, 3], [[9600, 10300], [10300, 11100], [11000, 11900]], [16000, 18000]],
  ['jacuzzi-club-suite', 'Jacuzzi Club Suite', [2, 1, 3], [[8800, 10300], [9500, 11100], [10100, 11900]], [15000, 17500]],
  ['90-degree-view-club-suite', '90° View Club Suite', [2, 1, 3], [[7700, 9200], [8300, 9900], [8900, 10600]], [13000, 15000]],
  ['hidden-cave', 'Hidden Cave', [2, 1, 3], [[11400, 13000], [12300, 14000], [13200, 15000]], [17000, 20000]],
  ['tree-house', 'Tree House', [2, 1, 3], [[6100, 6900], [6600, 7400], [7100, 8000]], [10000, 12000]],
  ['premium-room', 'Premium Room', [2, 1, 3], [[6500, 6900], [7000, 7400], [7500, 8000]], [10000, 12000]],
  ['jungle-room', 'Jungle Room', [2, 1, 3], [[5700, 6500], [6200, 7000], [6600, 7500]], [8500, 10000]],
  ['superior-room', 'Superior Room', [2, 1, 3], [[5700, 6100], [6200, 6600], [6600, 7100]], [8000, 9500]],
  ['classic-room', 'Classic Room', [2, 1, 2], [[4200, 4600], [4600, 5000], [4900, 5300]], [6500, 7500]],
  ['deluxe-non-ac-room', 'Deluxe Non-AC Room', [2, 1, 2], [[3400, 3800], [3700, 4100], [4000, 4400]], [5000, 6000]],
  ['couple-snow-valley-series', 'Couple Snow Valley Series', [2, 1, 2], [[3100, 3400], [3300, 3700], [3500, 4000]], [4500, 5000]],
];

/** The group of a room type outside Munnar's own rate sheet. Every family room on that sheet takes 4 guests or more, and no other room does. */
export const segmentFor = (maxGuests: number): NonNullable<ChartRoom['segment']> => (maxGuests >= 4 ? 'Family / Group' : 'Couples / Single');

/** Views that the category's own name tells. Other rooms' views are entered in the portal. */
const VIEW_IN_NAME: Record<string, string> = { '180-degree-view-club-suite': '180° view', '90-degree-view-club-suite': '90° view' };

const toRoom =
  (segment: ChartRoom['segment']) =>
  ([id, name, [adults, children, maxAdults], [a, b, c], season]: Row): ChartRoom => ({
    id,
    name,
    segment,
    totalRooms: ROOM_NUMBERS[id].length,
    adults,
    children,
    maxAdults,
    units: ROOM_NUMBERS[id].map((number) => ({ key: number, code: number, features: [], ac: roomAc(number), view: VIEW_IN_NAME[id] })),
    prices: {
      OFF: { weekday: { A: a[0], B: b[0], C: c[0] }, weekend: { A: a[1], B: b[1], C: c[1] } },
      SEASON: fromDirect(season),
      PEAK: peakFrom(fromDirect(season)),
    },
  });

export const MUNNAR_RESORT = { id: 'parakkat-munnar', name: 'Parakkat Nature Resort', location: 'Munnar, Kerala' };
export const MUNNAR_ROOMS: ChartRoom[] = [...FAMILY.map(toRoom('Family / Group')), ...COUPLES.map(toRoom('Couples / Single'))];

/** True for a Friday or Saturday night, which has the weekend price. */
export function isWeekendNight(date: string): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weekday === 5 || weekday === 6;
}
