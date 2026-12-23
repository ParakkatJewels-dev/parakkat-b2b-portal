/**
 * Riverescape By Parakkat: room types, room numbers and the "Rate Sheet 2026-2027" (December 2026).
 * Every night of the week has the same price. Season dates are in seasonPlan.ts.
 *
 * NET agency prices: never send this table to the browser.
 */
import { segmentFor, type ChartRoom, type NightPrices } from './munnarRateChart';

/** The rate sheet does not say where the property is, so the location is empty until the resort gives it. */
export const RIVERESCAPE_RESORT = { id: 'parakkat-riverescape', name: 'Riverescape By Parakkat', location: '' };

/** Munnar has rooms 101, 102 and A1 to A4 too. Photos and the reservation sheet go by number alone, so these get their own keys. */
export const RIVERESCAPE_ROOM_PREFIX = 'RE';

const EXTRA_BED = 1000;

type Tiers = [a: number, b: number, c: number];
/** [id, name, most guests, room numbers, Season A/B/C, Off-season A/B/C] */
type Row = [string, string, number, string[], Tiers, Tiers];

const ROWS: Row[] = [
  ['premium-pool-villa', 'Premium Pool Villa', 4, ['7010'], [16000, 17000, 18000], [12000, 12750, 13500]],
  ['heritage-pool-villa', 'Heritage Pool Villa', 3, ['101'], [8000, 8500, 9000], [6400, 6800, 7200]],
  ['heritage-suite', 'Heritage Suite', 3, ['102'], [4800, 5100, 5400], [4000, 4250, 4500]],
  ['premium-suite', 'Premium Suite', 3, ['7011', '7012', '7013', '7014', '7015'], [5600, 5950, 6300], [4800, 5100, 5400]],
  // The sheet counts 3 rooms and the list of numbers gives 7015 to 7017, but 7015 is a Premium Suite there as well.
  ['classic-suite', 'Classic Suite', 3, ['7016', '7017'], [4000, 4250, 4500], [3200, 3400, 3600]],
  ['aqua-vista-suite', 'Aqua Vista Suite', 3, ['A1', 'A4'], [5600, 5950, 6300], [4800, 5100, 5400]],
  ['tri-aqua-vista', 'Tri Aqua Vista', 4, ['A3'], [6400, 6800, 7200], [5600, 5950, 6300]],
  ['tri-aqua-vista-interconnected', 'Tri Aqua Vista Interconnected', 7, ['A2'], [8000, 8500, 9000], [7200, 7650, 8100]],
];

const everyNight = ([A, B, C]: Tiers): NightPrices => ({ weekday: { A, B, C }, weekend: { A, B, C } });

export const RIVERESCAPE_ROOMS: ChartRoom[] = ROWS.map(([id, name, guests, numbers, season, off]) => ({
  id: `riverescape-${id}`,
  name,
  segment: segmentFor(guests),
  totalRooms: numbers.length,
  adults: guests,
  children: 0,
  maxAdults: guests,
  extraBedCharge: EXTRA_BED,
  units: numbers.map((number) => ({ key: RIVERESCAPE_ROOM_PREFIX + number, code: number, features: [] })),
  prices: { SEASON: everyNight(season), OFF: everyNight(off) },
}));
