import { describe, expect, it, vi } from 'vitest';
import { MUNNAR_RESORT, MUNNAR_ROOMS, tierPricesFromDirect } from '../../../src/lib/inventory/munnarRateChart';
import { nightPrices, seasonOf } from '../../../src/lib/inventory/seasonPlan';
import { ROOM_NUMBERS, roomKey } from '../../../src/lib/inventory/munnarRooms';
import { RateChartInventoryClient, withAdded } from '../../../src/lib/inventory/rateChartInventory';

/** Agents and agencies pay the sheet price plus 5%. */
const added = (tiers: Record<string, number>) => Object.fromEntries(Object.entries(tiers).map(([t, p]) => [t, withAdded(p)]));
import { coverPhotos } from '../../../src/modules/catalog/roomPhotos.service';
import { pricePlansFromAxis, ratesForAgency } from '../../../src/modules/pricing/pricing.service';

// The "Inventory" column of the resort's list of room numbers, in its order.
const INVENTORY: Record<string, number> = {
  'double-bedroom-pool-villa': 1, 'presidential-suite': 1, 'mini-pool-villa': 1, 'mini-presidential-suite': 1, 'jacuzzi-family-room': 1,
  'family-club-suite': 4, 'premium-octave-family-room': 2, 'premium-quadra-family-room': 2, 'family-twin-bed-superior': 2, 'family-snow-valley-series': 14,
  'exotic-cave-room': 2, 'single-bedroom-pool-villa': 2, '180-degree-jacuzzi-suite': 2, 'premium-cave-room': 2, 'honeymoon-suite': 3,
  '180-degree-view-club-suite': 2, 'jacuzzi-club-suite': 2, '90-degree-view-club-suite': 4, 'hidden-cave': 1, 'tree-house': 3, 'premium-room': 10,
  'jungle-room': 2, 'superior-room': 7, 'classic-room': 21, 'deluxe-non-ac-room': 6, 'couple-snow-valley-series': 12,
};

describe('individual rooms', () => {
  it('has as many rooms of each type as the resort counts, and each number once', () => {
    expect(Object.fromEntries(MUNNAR_ROOMS.map((r) => [r.id, r.totalRooms]))).toEqual(INVENTORY);
    const numbers = MUNNAR_ROOMS.flatMap((r) => r.units.map((u) => u.key));
    expect(numbers).toHaveLength(110);
    // No two numbers on the list may look the same to the portal, such as 004 and 4.
    expect(numbers.map(roomKey)).toEqual(numbers);
    expect(new Set(numbers).size).toBe(110);
  });

  it('gives every type of the chart its rooms', () => {
    expect(Object.keys(ROOM_NUMBERS)).toEqual(MUNNAR_ROOMS.map((r) => r.id));
  });

  it('shows a category with the photo of a room that is in it', () => {
    const rooms = Object.fromEntries(['111', '1004', '9008', '9009', '007'].map((number) => [number, [`${number}-cover`, `${number}-other`]]));
    const covers = { 'superior-room': '111', 'tree-house': '9009', 'classic-room': '105' };
    expect(Object.fromEntries(coverPhotos({ rooms, covers }))).toEqual({
      'presidential-suite': '007-cover', 'tree-house': '9009-cover', 'premium-room': '111-cover', 'superior-room': '1004-cover',
    });
  });
});

// DIRECT (-15%) weekday / weekend columns of the OFF-SEASON tab, in sheet order.
const OFF_SEASON_DIRECT = [
  [22000, 24000], [20000, 22000], [19000, 21000], [17500, 20000], [14000, 16000], [13000, 15000], [14000, 16000], [11000, 13000],
  [8000, 9000], [6000, 7000], [18000, 20000], [13000, 15000], [13000, 15000], [8000, 10000], [11500, 13500], [12500, 13500],
  [11500, 13500], [10000, 12000], [15000, 17000], [8000, 9000], [8500, 9000], [7500, 8500], [7500, 8000], [5500, 6000],
  [4500, 5000], [4000, 4500],
];
// Agency prices held by the resort's room system (Season weekday/weekend, Peak weekday/weekend).
const SYSTEM_TIER_A: Record<string, number[]> = {
  'presidential-suite': [17200, 19100, 20600, 22900],
  'mini-pool-villa': [16100, 17600, 19300, 21100],
  'mini-presidential-suite': [15300, 16800, 18400, 20200],
  'jacuzzi-family-room': [12600, 14200, 15100, 17000],
  'family-club-suite': [12200, 13800, 14600, 16600],
  'premium-octave-family-room': [12200, 13800, 14600, 16600],
  'premium-quadra-family-room': [9900, 11400, 11900, 13700],
  'family-twin-bed-superior': [7700, 9200, 9200, 11000],
  'family-snow-valley-series': [5700, 6500, 6800, 7800],
  'exotic-cave-room': [16100, 18300, 19300, 22000],
  'single-bedroom-pool-villa': [12200, 13800, 14600, 16600],
  '180-degree-jacuzzi-suite': [13800, 15300, 16600, 18400],
  'premium-cave-room': [7700, 9200, 9200, 11000],
  'honeymoon-suite': [11400, 13400, 13700, 16100],
  '180-degree-view-club-suite': [12200, 13800, 14600, 16600],
  'jacuzzi-club-suite': [11400, 13400, 13700, 16100],
  '90-degree-view-club-suite': [9900, 11400, 11900, 13700],
  'hidden-cave': [13000, 15300, 15600, 18400],
  'tree-house': [7700, 9200, 9200, 11000],
  'premium-room': [7700, 9200, 9200, 11000],
  'jungle-room': [6500, 7700, 7800, 9200],
  'superior-room': [6100, 7300, 7300, 8800],
  'classic-room': [4900, 5700, 5900, 6800],
  'deluxe-non-ac-room': [3800, 4600, 4600, 5500],
  'couple-snow-valley-series': [3400, 3800, 4100, 4600],
};
// B2B A, B and C columns (weekday, weekend for each) of the SEASON tab.
const SEASON_TAB: Record<string, number[]> = {
  'double-bedroom-pool-villa': [19100, 20700, 20600, 22300, 22100, 23900],
  'presidential-suite': [17200, 19100, 18600, 20600, 19900, 22100],
  'mini-pool-villa': [16100, 17600, 17300, 19000, 18500, 20300],
  'mini-presidential-suite': [15300, 16800, 16500, 18100, 17600, 19400],
  'jacuzzi-family-room': [12600, 14200, 13600, 15300, 14600, 16400],
  'family-club-suite': [12200, 13800, 13200, 14800, 14100, 15900],
  'premium-octave-family-room': [12200, 13800, 13200, 14800, 14100, 15900],
  'premium-quadra-family-room': [9900, 11400, 10700, 12300, 11500, 13200],
  'family-twin-bed-superior': [7700, 9200, 8300, 9900, 8900, 10600],
  'family-snow-valley-series': [5700, 6500, 6200, 7000, 6600, 7500],
  'exotic-cave-room': [16100, 18300, 17300, 19700, 18500, 21200],
  'single-bedroom-pool-villa': [12200, 13800, 13200, 14800, 14100, 15900],
  '180-degree-jacuzzi-suite': [13800, 15300, 14800, 16500, 15900, 17600],
  'premium-cave-room': [7700, 9200, 8300, 9900, 8900, 10600],
  'honeymoon-suite': [11400, 13400, 12300, 14400, 13200, 15500],
  '180-degree-view-club-suite': [12200, 13800, 13200, 14800, 14100, 15900],
  'jacuzzi-club-suite': [11400, 13400, 12300, 14400, 13200, 15500],
  '90-degree-view-club-suite': [9900, 11400, 10700, 12300, 11500, 13200],
  'hidden-cave': [13000, 15300, 14000, 16500, 15000, 17600],
  'tree-house': [7700, 9200, 8300, 9900, 8900, 10600],
  'premium-room': [7700, 9200, 8300, 9900, 8900, 10600],
  'jungle-room': [6500, 7700, 7000, 8300, 7500, 8900],
  'superior-room': [6100, 7300, 6600, 7800, 7100, 8400],
  'classic-room': [4900, 5700, 5300, 6200, 5700, 6600],
  'deluxe-non-ac-room': [3800, 4600, 4100, 5000, 4400, 5300],
  'couple-snow-valley-series': [3400, 3800, 3700, 4100, 4000, 4400],
};
const room = (id: string) => MUNNAR_ROOMS.find((r) => r.id === id)!;
const client = new RateChartInventoryClient();
const stay = (checkIn: string, checkOut: string, guests = 2) => ({ resortId: MUNNAR_RESORT.id, checkIn, checkOut, guests });

describe('Munnar rate chart', () => {
  it('has the 26 room types, each with a unique id', () => {
    expect(new Set(MUNNAR_ROOMS.map((r) => r.id)).size).toBe(26);
  });

  it.each(MUNNAR_ROOMS.map((r, i) => [r.name, r, OFF_SEASON_DIRECT[i]] as const))('off-season prices follow the sheet rule: %s', (_n, r, [wd, we]) => {
    expect(r.prices.OFF).toEqual({ weekday: tierPricesFromDirect(wd), weekend: tierPricesFromDirect(we) });
  });

  it.each(Object.entries(SYSTEM_TIER_A))('Season and Peak tier A match the resort system: %s', (id, want) => {
    const { SEASON, PEAK } = room(id).prices;
    expect([SEASON!.weekday.A, SEASON!.weekend.A, PEAK!.weekday.A, PEAK!.weekend.A]).toEqual(want);
  });

  it.each(Object.entries(SEASON_TAB))('Season prices match the sheet: %s', (id, want) => {
    const { weekday, weekend } = room(id).prices.SEASON!;
    expect([weekday.A, weekend.A, weekday.B, weekend.B, weekday.C, weekend.C]).toEqual(want);
  });

  it('picks the season by the resort calendar', () => {
    expect(['2026-12-19', '2026-12-20', '2027-01-04', '2027-01-05', '2027-01-31', '2027-02-01', '2027-05-15', '2027-08-21'].map((d) => seasonOf(d))).toEqual([
      'SEASON', 'PEAK', 'PEAK', 'SEASON', 'SEASON', 'OFF', 'PEAK', 'SEASON',
    ]);
  });

  it('charges the weekend price on Friday and Saturday nights only', () => {
    // 11 Feb 2027 is a Thursday.
    expect(['2027-02-11', '2027-02-12', '2027-02-13', '2027-02-14'].map((d) => nightPrices(room('classic-room'), d)!.A)).toEqual([4200, 4600, 4600, 4200]);
  });
});

describe('RateChartInventoryClient', () => {
  it('gives each tier its own sheet price plus 5%, with no agency markup on top', async () => {
    const rates = (await client.getRoomTypeRates({ ...stay('2027-02-11', '2027-02-13'), roomTypeId: 'classic-room' }))!;
    const price = (tier: string) => {
      const r = ratesForAgency(rates, { tier, markupPct: 10 })!;
      return pricePlansFromAxis(r.rates, { adults: 2, children: 0, extraBeds: 0 }, r.markupPct)[0].agencyPrice;
    };
    expect([price('A'), price('B'), price('C')]).toEqual([4400, 4800, 5100].map((night) => withAdded(night) * 2));
    expect(ratesForAgency(rates, { tier: 'GOLD', markupPct: 10 })).toBeNull();
  });

  it('books at the typed price, without the 5%, with a coupon code', async () => {
    const rates = (await client.getRoomTypeRates({ ...stay('2027-02-11', '2027-02-13'), roomTypeId: 'classic-room' }))!;
    const r = ratesForAgency(rates, { tier: 'B', markupPct: 10 }, { coupon: true })!;
    expect(pricePlansFromAxis(r.rates, { adults: 2, children: 0, extraBeds: 0 }, r.markupPct)[0].agencyPrice).toBe(9600);
  });

  it('keeps the markup for sources without tier prices', () => {
    const rates = { ratePlans: [{ plan: 'EP' as const, dailyRates: [{ date: '2027-02-11', rate: 1000 }] }] } as Parameters<typeof ratesForAgency>[0];
    expect(ratesForAgency(rates, { tier: 'A', markupPct: 8 })).toEqual({ rates, markupPct: 8 });
  });

  it('takes the guests of the occupancy list in every room type', async () => {
    // [adults, children below 5 beside them, most adults]
    const FOUR = [4, 1, 4], COUPLE = [2, 1, 3], TWO_ADULTS = [2, 1, 2];
    const LIST: Record<string, number[]> = {
      'double-bedroom-pool-villa': FOUR, 'presidential-suite': FOUR, 'mini-pool-villa': FOUR, 'mini-presidential-suite': FOUR, 'jacuzzi-family-room': [3, 1, 4],
      'family-club-suite': FOUR, 'premium-octave-family-room': [6, 2, 7], 'premium-quadra-family-room': FOUR, 'family-twin-bed-superior': FOUR, 'family-snow-valley-series': [3, 1, 4],
      'exotic-cave-room': COUPLE, 'single-bedroom-pool-villa': COUPLE, '180-degree-jacuzzi-suite': COUPLE, 'premium-cave-room': TWO_ADULTS, 'honeymoon-suite': COUPLE,
      '180-degree-view-club-suite': COUPLE, 'jacuzzi-club-suite': COUPLE, '90-degree-view-club-suite': COUPLE, 'hidden-cave': COUPLE, 'tree-house': COUPLE, 'premium-room': COUPLE,
      'jungle-room': COUPLE, 'superior-room': COUPLE, 'classic-room': TWO_ADULTS, 'deluxe-non-ac-room': TWO_ADULTS, 'couple-snow-valley-series': TWO_ADULTS,
    };
    expect(Object.fromEntries(MUNNAR_ROOMS.map((r) => [r.id, [r.adults, r.children, r.maxAdults]]))).toEqual(LIST);
    for (const type of await client.searchAvailability(stay('2027-02-11', '2027-02-12', 1))) {
      const rates = (await client.getRoomTypeRates({ ...stay('2027-02-11', '2027-02-12'), roomTypeId: type.roomTypeId }))!;
      const takes = (adults: number, children: number) => {
        try { return pricePlansFromAxis(ratesForAgency(rates, { tier: 'A', markupPct: 0 })!.rates, { adults, children, extraBeds: 0 }, 0).length > 0; } catch { return false; }
      };
      const [adults, children, maxAdults] = LIST[type.roomTypeId];
      expect([type.roomTypeId, takes(adults, children), takes(maxAdults, 0), takes(maxAdults + 1, 0), takes(adults, children + 1), takes(maxAdults, children + 1)]).toEqual([type.roomTypeId, true, true, false, false, false]);
    }
  });

  it('says who fits in words', async () => {
    const text = Object.fromEntries((await client.searchAvailability(stay('2027-02-11', '2027-02-12', 1))).map((r) => [r.roomTypeId, r.guestsText]));
    expect(text['tree-house']).toBe('2 adults + 1 child');
    expect(text['classic-room']).toBe('2 adults + 1 child');
    expect(text['premium-octave-family-room']).toBe('6 adults + 2 children');
  });

  it('hides rooms that are too small', async () => {
    const names = async (...a: Parameters<typeof stay>) => (await client.searchAvailability(stay(...a))).map((r) => r.roomTypeId);
    expect(await names('2027-02-11', '2027-02-12', 6)).toEqual(['premium-octave-family-room']);
    expect(await names('2027-02-11', '2027-02-12', 5)).not.toContain('family-snow-valley-series');
    expect(await names('2027-02-11', '2027-02-12')).toContain('double-bedroom-pool-villa');
    expect(await names('2027-01-31', '2027-02-03')).toContain('double-bedroom-pool-villa');
  });

  it('gives every season on the rate card, and the prices for one date', async () => {
    const card = (await client.getRateCard(MUNNAR_RESORT.id, '2026-12-18'))!; // a Friday in Season
    expect(card).toMatchObject({ season: 'SEASON', weekend: true });
    expect(card.rooms).toHaveLength(MUNNAR_ROOMS.length);
    const classic = card.rooms.find((r) => r.roomTypeId === 'classic-room')!;
    expect(classic.prices.OFF.weekday).toEqual({ A: 4200, B: 4600, C: 4900 });
    expect(classic.onDate).toEqual(classic.prices.SEASON.weekend);
    expect(card.rooms.find((r) => r.roomTypeId === 'double-bedroom-pool-villa')!.onDate).toEqual({ A: 20700, B: 22300, C: 23900 });
    expect(await client.getRateCard('other', '2026-12-18')).toBeNull();
  });

  it('shows season dates without overlaps', async () => {
    const { seasons } = (await client.getRateCard(MUNNAR_RESORT.id, '2026-12-18'))!;
    expect(Object.fromEntries(seasons.map((s) => [s.id, s.dates]))).toEqual({
      PEAK: [['2026-12-20', '2027-01-04'], ['2027-05-01', '2027-05-31']],
      SEASON: [['2026-09-01', '2026-12-19'], ['2027-01-05', '2027-01-31'], ['2027-04-01', '2027-04-30'], ['2027-08-21', '2027-08-31']],
      OFF: [['2027-02-01', '2027-03-31'], ['2027-06-01', '2027-08-20']],
    });
  });

  it('shows the current season as the "from" price', async () => {
    const from = async (now: string) => {
      vi.setSystemTime(new Date(now));
      return (await client.listRoomTypes(MUNNAR_RESORT.id)).find((r) => r.roomTypeId === 'double-bedroom-pool-villa')!.tierBaseRates;
    };
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      expect(await from('2026-12-19T06:00:00Z')).toEqual(added({ A: 19100, B: 20600, C: 22100 }));
      // 20 December in India, when Peak starts, is still 19 December in UTC.
      expect(await from('2026-12-19T19:00:00Z')).toEqual(added({ A: 22900, B: 24700, C: 26500 }));
      expect(await from('2027-02-11T06:00:00Z')).toEqual(added({ A: 16800, B: 18100, C: 19400 }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('never accepts bookings', async () => {
    expect(await client.healthCheck()).toBe(false);
    await expect(client.createReservation()).rejects.toThrow();
  });
});
