import { describe, expect, it } from 'vitest';
import { MUNNAR_RESORT, MUNNAR_ROOMS } from '../../../src/lib/inventory/munnarRateChart';
import { RateChartInventoryClient } from '../../../src/lib/inventory/rateChartInventory';
import { noAdditions, withAdditions, type RoomAdditions } from '../../../src/lib/inventory/roomAdditions';
import { addRoomTypeTo, addRoomsTo, removeRoomFrom, removeRoomTypeFrom, setFactsIn } from '../../../src/modules/catalog/roomAdditions.service';
import { combine } from '../../../src/modules/catalog/roomStatus.service';

const tent = { name: 'Glass Tent', maxGuests: 2 };
const prices = { weekday: { A: 1000, B: 1100, C: 1200 }, weekend: { A: 2000, B: 2100, C: 2200 } };
const rooms = (roomTypeId: string, ...codes: string[]) => ({ roomTypeId, codes, features: ['Balcony'] });
const typeIn = (a: RoomAdditions, id: string) => withAdditions(MUNNAR_ROOMS, a).find((t) => t.id === id);
const client = (a: RoomAdditions) => new RateChartInventoryClient(async () => a);

describe('adding a category', () => {
  it('appears after the chart, empty, and leaves the chart unchanged', () => {
    const next = addRoomTypeTo(noAdditions(), tent);
    expect(typeIn(next, 'glass-tent')).toMatchObject({ name: 'Glass Tent', totalRooms: 0, maxAdults: 2, added: true });
    expect(withAdditions(MUNNAR_ROOMS, next)).toHaveLength(MUNNAR_ROOMS.length + 1);
    expect(withAdditions(MUNNAR_ROOMS, noAdditions())).toEqual(MUNNAR_ROOMS);
  });

  it('refuses a name that is taken or has no letters', () => {
    expect(() => addRoomTypeTo(noAdditions(), { ...tent, name: 'classic ROOM' })).toThrow(/already a category/);
    expect(() => addRoomTypeTo(addRoomTypeTo(noAdditions(), tent), { ...tent, name: 'glass-tent' })).toThrow(/already a category/);
    expect(() => addRoomTypeTo(noAdditions(), { ...tent, name: '***' })).toThrow(/letters or numbers/);
  });

  it('is never sold without a price, and only in the low season with one', async () => {
    const stay = (checkIn: string, checkOut: string) => ({ resortId: MUNNAR_RESORT.id, checkIn, checkOut, guests: 2 });
    const unpriced = client(addRoomTypeTo(noAdditions(), tent));
    const priced = client(addRoomTypeTo(noAdditions(), { ...tent, prices }));
    const sold = async (c: RateChartInventoryClient, q: ReturnType<typeof stay>) => (await c.searchAvailability(q)).some((r) => r.roomTypeId === 'glass-tent');
    expect(await sold(unpriced, stay('2027-02-08', '2027-02-09'))).toBe(false);
    expect(await sold(priced, stay('2027-02-08', '2027-02-09'))).toBe(true);
    expect(await sold(priced, stay('2026-12-25', '2026-12-26'))).toBe(false);
    expect(await unpriced.getRoomType(MUNNAR_RESORT.id, 'glass-tent')).toMatchObject({ baseRatePerNight: 0, tierBaseRates: undefined });
  });
});

describe('adding rooms', () => {
  it('puts a new number in the category, and finds its row in the sheet', () => {
    const next = addRoomsTo(noAdditions(), rooms('tree-house', '9010 ac'));
    expect(typeIn(next, 'tree-house')).toMatchObject({ totalRooms: 4 });
    expect(typeIn(next, 'tree-house')!.units[3]).toEqual({ key: '9010', code: '9010 ac', features: ['Balcony'], added: true });
    const read = [[{ key: '9010', code: '9010', nights: { '2026-12-18': 'free' as const } }]];
    expect(combine(read, ['2026-12-18'])[0].rooms[0].roomTypeId).toBeNull();
    expect(combine(read, ['2026-12-18'], withAdditions(MUNNAR_ROOMS, next))[0].rooms[0].roomTypeId).toBe('tree-house');
  });

  it('counts each room of a new category', () => {
    const next = addRoomsTo(addRoomTypeTo(noAdditions(), tent), rooms('glass-tent', 'T1', 'T2 ac'));
    expect(typeIn(next, 'glass-tent')).toMatchObject({ totalRooms: 2 });
    expect(next.rooms.map((r) => r.key)).toEqual(['T1', 'T2']);
  });

  it('refuses a number that is in the room list, the portal or the same request', () => {
    expect(() => addRoomsTo(noAdditions(), rooms('tree-house', '105 ac'))).toThrow(/already in Classic Room/);
    expect(() => addRoomsTo(noAdditions(), rooms('tree-house', '4'))).toThrow(/already in Premium Quadra Family Room/);
    expect(() => addRoomsTo(noAdditions(), rooms('tree-house', 'T9', 't9'))).toThrow(/already in Tree House/);
    expect(() => addRoomsTo(noAdditions(), rooms('nowhere', 'T9'))).toThrow(/Category not found/);
  });

  it('removes only what was added, and a category only when empty', () => {
    const full = addRoomsTo(addRoomTypeTo(noAdditions(), tent), rooms('glass-tent', 'T1'));
    expect(() => removeRoomTypeFrom(full, 'glass-tent')).toThrow(/rooms in this category first/);
    expect(() => removeRoomTypeFrom(full, 'classic-room')).toThrow(/Only a category added/);
    expect(() => removeRoomFrom(full, '105')).toThrow(/Only a room added/);
    expect(removeRoomTypeFrom(removeRoomFrom(full, 'T1'), 'glass-tent')).toEqual(noAdditions());
  });
});

describe('what is entered about a room', () => {
  const unit = (a: RoomAdditions, key: string) => MUNNAR_ROOMS.flatMap((t) => typeIn(a, t.id)!.units).find((u) => u.key === key);
  const row = (key: string, code: string) => ({ key, code, category: '', nights: { '2026-12-20': 'free' as const } });
  const sheet = (a: RoomAdditions, ...rows: ReturnType<typeof row>[]) =>
    combine([rows], ['2026-12-20'], withAdditions(MUNNAR_ROOMS, a), a.facts).flatMap((c) => c.rooms);

  it('replaces what the list and the sheet say, and keeps what is left out', () => {
    const one = setFactsIn(noAdditions(), [{ key: '7001', ac: true, view: 'Valley view' }]);
    const two = setFactsIn(one, [{ key: '7001', pets: true }]);
    expect(unit(noAdditions(), '7001')).toMatchObject({ ac: false });
    expect(unit(two, '7001')).toMatchObject({ ac: true, view: 'Valley view', pets: true });
    expect(sheet(two, row('7001', '7001 Non-AC'))).toMatchObject([{ key: '7001', ac: true, view: 'Valley view', pets: true }]);
  });

  it('can say that something is not known', () => {
    const a = setFactsIn(noAdditions(), [{ key: '7001', ac: null }]);
    expect(unit(a, '7001')?.ac).toBeUndefined();
    expect(sheet(a, row('7001', '7001 Non-AC'))[0].ac).toBeUndefined();
  });

  it('knows the views that are in a category name', () => {
    expect(unit(noAdditions(), '4001')?.view).toBe('180° view');
    expect(sheet(noAdditions(), row('4002', '4002'))[0].view).toBe('90° view');
    expect(unit(noAdditions(), '105')?.view).toBeUndefined();
  });

  it('refuses a room that does not exist, and forgets a removed one', () => {
    expect(() => setFactsIn(noAdditions(), [{ key: 'T1', ac: true }])).toThrow(/not in the room list/);
    const full = setFactsIn(addRoomsTo(noAdditions(), rooms('tree-house', 'T1')), [{ key: 'T1', pets: true }]);
    expect(unit(full, 'T1')?.pets).toBe(true);
    expect(removeRoomFrom(full, 'T1')).toEqual(noAdditions());
  });
});
