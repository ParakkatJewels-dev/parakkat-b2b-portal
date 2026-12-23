import { describe, expect, it, vi } from 'vitest';
import { CHARTS } from '../../../src/lib/inventory/charts';
import { MUNNAR_RESORT } from '../../../src/lib/inventory/munnarRateChart';
import { roomKey } from '../../../src/lib/inventory/munnarRooms';
import { RateChartInventoryClient, withAdded } from '../../../src/lib/inventory/rateChartInventory';
import { RIVERESCAPE_RESORT, RIVERESCAPE_ROOMS } from '../../../src/lib/inventory/riverescapeRateChart';
import { noAdditions } from '../../../src/lib/inventory/roomAdditions';
import { calendarFrom, nightPrices, noPlan, seasonOf, seasonPlanSetting, seasonsOf } from '../../../src/lib/inventory/seasonPlan';
import { answerBuiltin } from '../../../src/modules/assistant/builtin.answer';
import { searchStay } from '../../../src/modules/catalog/catalog.service';
import { addRoomTypeTo, addRoomsTo } from '../../../src/modules/catalog/roomAdditions.service';
import { combine, freeRoomsByType, getRoomStatus } from '../../../src/modules/catalog/roomStatus.service';
import { addDatesTo, removeSeasonFrom } from '../../../src/modules/catalog/seasonPlan.service';

vi.mock('../../../src/config/env', async (original) => {
  const { env } = await original<{ env: object }>();
  return { env: { ...env, INVENTORY_PROVIDER: 'ratechart' } };
});
vi.mock('../../../src/lib/prisma', () => ({
  prisma: {
    commercialConfiguration: { findFirst: async () => ({ tier: 'B', markupPct: 0 }) },
    agency: { findUnique: async () => ({ gstin: null }), findMany: async () => [] },
    systemSetting: { findUnique: async () => null },
  },
}));
vi.mock('../../../src/modules/inventory/inventory.service', () => ({ applyChannelPolicy: async (_resort: string, rooms: unknown[]) => rooms }));
vi.mock('../../../src/modules/catalog/catalogImages.service', () => ({ loadCatalogImages: async () => ({ of: () => [] }), signUrls: async () => new Map() }));
vi.mock('../../../src/modules/catalog/roomStatus.service', async (original) => ({ ...(await original<object>()), getRoomStatus: vi.fn() }));

const id = RIVERESCAPE_RESORT.id;
const OFF = '2027-02-08';
const SEASON = '2027-01-11';
const client = new RateChartInventoryClient();

describe('Riverescape', () => {
  it('has the prices of its rate sheet, the same on every night of the week', () => {
    const table = (date: string) => RIVERESCAPE_ROOMS.map((r) => Object.values(nightPrices(r, date, noPlan(id))!));
    expect(table(SEASON)).toEqual([[16000, 17000, 18000], [8000, 8500, 9000], [4800, 5100, 5400], [5600, 5950, 6300], [4000, 4250, 4500], [5600, 5950, 6300], [6400, 6800, 7200], [8000, 8500, 9000]]);
    expect(table(OFF)).toEqual([[12000, 12750, 13500], [6400, 6800, 7200], [4000, 4250, 4500], [4800, 5100, 5400], [3200, 3400, 3600], [4800, 5100, 5400], [5600, 5950, 6300], [7200, 7650, 8100]]);
    expect(table('2027-01-15')).toEqual(table(SEASON)); // a Friday
    expect(RIVERESCAPE_ROOMS.map((r) => r.maxAdults)).toEqual([4, 3, 3, 3, 3, 3, 4, 7]);
  });

  // Tier prices follow from the direct price on the sheet: A is 20% less, B 15%, C 10%.
  it('has tier prices that fit the direct prices on the sheet', () => {
    const direct = { SEASON: [20000, 10000, 6000, 7000, 5000, 7000, 8000, 10000], OFF: [15000, 8000, 5000, 6000, 4000, 6000, 7000, 9000] };
    for (const season of ['SEASON', 'OFF'] as const) {
      expect(RIVERESCAPE_ROOMS.map((r) => r.prices[season]!.weekday)).toEqual(direct[season].map((d) => ({ A: d * 0.8, B: d * 0.85, C: d * 0.9 })));
    }
  });

  it('shares no room key or category id with Munnar', () => {
    const keys = CHARTS.flatMap((c) => c.rooms.flatMap((r) => r.units.map((u) => u.key)));
    const ids = CHARTS.flatMap((c) => c.rooms.map((r) => r.id));
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(ids).size).toBe(ids.length);
    expect(keys.map(roomKey)).toEqual(keys);
  });

  it('has two seasons, with the Munnar peak dates as Season', () => {
    expect(seasonsOf(noPlan(id)).map((s) => s.id)).toEqual(['OFF', 'SEASON']);
    expect(['2026-12-25', '2027-05-10', '2027-02-01', '2027-08-20', '2027-08-21', '2027-01-31'].map((d) => seasonOf(d, noPlan(id)))).toEqual(['SEASON', 'SEASON', 'OFF', 'OFF', 'SEASON', 'SEASON']);
    expect(calendarFrom('2026-12-20', noPlan(id)).map((c) => [c.seasonId, c.from, c.to])).toEqual([
      ['SEASON', '2026-08-21', '2027-01-31'], ['OFF', '2027-02-01', '2027-03-31'], ['SEASON', '2027-04-01', '2027-05-31'], ['OFF', '2027-06-01', '2027-08-20'],
    ]);
    for (let d = Date.parse('2028-01-01'); d < Date.parse('2029-01-01'); d += 86_400_000) expect(seasonOf(new Date(d).toISOString().slice(0, 10), noPlan(id))).toMatch(/^(OFF|SEASON)$/);
  });

  it('keeps its season changes apart from those of Munnar', async () => {
    const add = (base: 'SEASON' | 'PEAK') => addDatesTo(noPlan(id), { from: '2026-12-24', to: '2026-12-26', season: { name: 'Christmas', base, changePct: 10 } }, '2026-12-20');
    const plan = add('SEASON');
    expect(() => add('PEAK')).toThrow(/season of this property/);
    expect(removeSeasonFrom(plan, plan.seasons[0].id)).toEqual(noPlan(id));
    expect(seasonPlanSetting(id)).not.toBe(seasonPlanSetting(MUNNAR_RESORT.id));
    const c = new RateChartInventoryClient(undefined, async (resort) => (resort === id ? plan : noPlan(resort)));
    expect((await c.getRateCard(id, '2026-12-24'))!.rooms[0].onDate!.A).toBe(17600);
    expect((await c.getRateCard(MUNNAR_RESORT.id, '2026-12-24'))!.season).toBe('PEAK');
  });

  it('gets its own added categories and rooms', async () => {
    const withType = addRoomTypeTo(noAdditions(), { resortId: id, name: 'Classic Room', maxGuests: 2 }); // Munnar has this name too
    expect(withType.roomTypes[0].id).toBe('riverescape-classic-room');
    const all = addRoomsTo(withType, { roomTypeId: 'riverescape-classic-room', codes: ['105'], features: [] });
    expect(() => addRoomsTo(all, { roomTypeId: 'riverescape-classic-suite', codes: ['7015'], features: [] })).toThrow(/already in Premium Suite/);
    const c = new RateChartInventoryClient(async () => all);
    expect((await c.listRoomTypes(id)).at(-1)!.units).toEqual([{ key: 'RE105', code: '105', features: [], added: true }]);
    expect(await c.listRoomTypes(MUNNAR_RESORT.id)).toHaveLength(26);
    expect(() => addRoomTypeTo(noAdditions(), { resortId: 'nowhere', name: 'Tent', maxGuests: 2 })).toThrow(/Property not found/);
  });

  it('never takes free rooms from the reservation sheet of Munnar', async () => {
    const night = '2027-02-08';
    const categories = combine([['101', '102', 'A1', '7010'].map((key) => ({ key, code: key, nights: { [night]: 'free' as const } }))], [night]);
    const status = { readAt: '', nights: [night], categories };
    expect([...freeRoomsByType(status).keys()].some((t) => t.startsWith('riverescape'))).toBe(false);
    vi.mocked(getRoomStatus).mockResolvedValue(status);
    const { roomTypes, full } = await searchStay({ resortId: id, checkIn: night, checkOut: '2027-02-10', guests: 3, adults: 3, children: 0, extraBeds: 0 }, 'agency');
    expect(full).toEqual([]);
    expect(roomTypes).toHaveLength(8);
    expect(roomTypes.every((r) => r.availabilityUnknown && !r.freeRooms)).toBe(true);
    expect(roomTypes[0].agencyPriceTotal).toBe(withAdded(12750) * 2); // tier B, two nights, plus 5%
  });

  it('charges the extra bed of the sheet when one is asked for', async () => {
    const { roomTypes } = await searchStay({ resortId: id, checkIn: OFF, checkOut: '2027-02-10', guests: 2, adults: 2, children: 0, extraBeds: 1 }, 'agency');
    expect(roomTypes[0].agencyPriceTotal).toBe(withAdded(12750) * 2 + 2000); // the extra bed is as typed
    expect((await client.getRoomType(id, 'riverescape-heritage-suite'))!).toMatchObject({ maxOccupancy: 3, guestsText: undefined, segment: 'Couples / Single' });
  });

  it('is known to the assistant, apart from Munnar', async () => {
    const say = async (role: 'ADMIN' | 'AGENCY', ...texts: string[]) =>
      (await answerBuiltin(texts.map((text) => ({ role: 'user', text })), { id: 'u', role, agencyId: role === 'ADMIN' ? null : 'agency' }, '2026-12-20')).reply;
    expect(await say('ADMIN', 'price of heritage suite')).toMatch(/Riverescape By Parakkat[\s\S]*Season \(now\)[\s\S]*4,800/);
    expect(await say('ADMIN', 'how many rooms at riverescape')).toContain('14 rooms of 8 types');
    expect(await say('ADMIN', 'is room 101 free tonight at river escape')).toMatch(/do not know if Room 101 \(Heritage Pool Villa\) is free/);
    expect(await say('ADMIN', 'which rooms are free tonight in riverescape')).toMatch(/do not know which rooms are free/);
    expect(await say('AGENCY', 'riverescape prices')).toMatch(/17,000/);
    expect(await say('AGENCY', 'riverescape prices')).not.toMatch(/16,000|18,000/);
    expect(await say('ADMIN', 'riverescape prices', 'how many rooms in munnar')).toContain('110 rooms of 26 types');
  });
});
