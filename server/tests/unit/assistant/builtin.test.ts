import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../../src/config/env';
import { answerBuiltin } from '../../../src/modules/assistant/builtin.answer';
import { parseWhen, stayOf, understand, type Names } from '../../../src/modules/assistant/builtin.parse';
import { chat } from '../../../src/modules/assistant/assistant.service';
import { ApiError } from '../../../src/utils/apiError';

const ADMIN = { id: 'admin', role: 'ADMIN', agencyId: null } as const;
const AGENCY = { id: 'owner', role: 'AGENCY', agencyId: 'agency-1' } as const;
const AGENT = { id: 'agent-1', role: 'AGENT', agencyId: 'agency-1' } as const;
const TODAY = '2026-12-19'; // a Saturday
const room = (roomTypeId: string, roomTypeName: string, maxGuests: number) => ({
  roomTypeId,
  roomTypeName,
  maxGuests,
  onDate: { A: 9200, B: 9900 },
  prices: { SEASON: { weekday: { A: 7700, B: 8300 }, weekend: { A: 9200, B: 9900 } } },
});
const rooms = [room('tree', 'Tree House', 2), room('jac180', '180° Jacuzzi Suite', 2), room('jac', 'Jacuzzi Club Suite', 2), room('pres', 'Presidential Suite', 4), room('mini', 'Mini Presidential Suite', 4), room('prem', 'Premium Room', 2), room('cave', 'Premium Cave Room Non-AC', 2)];
const names: Names = { roomTypes: rooms.map((r) => ({ id: r.roomTypeId, name: r.roomTypeName })), agencies: ['Hill Tours', 'Hill View Travels', 'Demo Travels Pvt Ltd'] };
const ask = (text: string) => understand(text, names, TODAY);

vi.mock('../../../src/lib/inventory', () => ({
  getInventoryClient: () => ({
    listRoomTypes: async () => [
      { roomTypeId: 'tree', totalRooms: 3, units: ['9007', '9008', '004'].map((key) => ({ key })) },
      { roomTypeId: 'prem', totalRooms: 1, units: [{ key: '112' }] },
    ],
  }),
}));
const getRoomStatus = vi.hoisted(() => vi.fn());
vi.mock('../../../src/modules/catalog/roomStatus.service', async (original) => ({ ...(await original<object>()), getRoomStatus }));
vi.mock('../../../src/modules/catalog/catalog.service', () => ({
  getRateCard: async () => ({ resortId: 'm', rateCard: { season: 'SEASON', seasons: [{ id: 'SEASON', name: 'Season', dates: [['08-21', '12-19']] }], rooms } }),
  quoteForAgency: async () => [{ roomTypeId: 'tree', roomTypeName: 'Tree House', total: 19800, totalWithGst: 23364 }],
  searchAvailability: async (_q: object, agencyId: string) =>
    agencyId !== 'agency-1'
      ? []
      : [
          { roomTypeId: 'tree', roomTypeName: 'Tree House', availableCount: 1, freeRooms: [{ key: '9007', code: '9007' }], agencyPriceTotal: 9900, plans: [{ gst: { totalWithGst: 11682 } }] },
          { roomTypeId: 'pres', roomTypeName: 'Presidential Suite', availableCount: 1, availabilityUnknown: true, agencyPriceTotal: 18000, plans: [{ gst: { totalWithGst: 21240 } }] },
        ],
  quoteByTier: async () => [
    { roomTypeId: 'tree', roomTypeName: 'Tree House', maxOccupancy: 2, tiers: { A: { total: 9200, totalWithGst: 10856 } } },
    { roomTypeId: 'prem', roomTypeName: 'Premium Room', maxOccupancy: 2, tiers: { A: { total: 8000, totalWithGst: 9440 } } },
    { roomTypeId: 'pres', roomTypeName: 'Presidential Suite', maxOccupancy: 4, tiers: { A: { total: 7000, totalWithGst: 8260 } } },
  ],
}));
const db = vi.hoisted(() => ({
  agency: { findMany: vi.fn(async (): Promise<object[]> => []) },
  commercialConfiguration: { findFirst: vi.fn(async () => ({ tier: 'B' })) },
  booking: { findMany: vi.fn(async (_q: { where: object }): Promise<object[]> => []), aggregate: vi.fn(async (_q: { where: object }) => ({ _count: { _all: 0 }, _sum: {} })), groupBy: vi.fn(async (_q: { where: object }): Promise<object[]> => []) },
  invoice: { findMany: vi.fn(async (_q: { where: object }): Promise<object[]> => []), aggregate: vi.fn(async (_q: { where: object }) => ({ _count: { _all: 0 }, _sum: {} })) },
  $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
}));
vi.mock('../../../src/lib/prisma', () => ({ prisma: db }));
vi.mock('../../../src/modules/finance/finance.service', () => ({ getAgencyBalance: async (id: string) => ({ outstanding: id === 'agency-1' ? 1500 : 1, creditLimit: 50000, available: 48500 }), listCreditAgencyBalances: async () => [] }));

beforeEach(() => {
  vi.clearAllMocks();
  env.ANTHROPIC_API_KEY = '';
  getRoomStatus.mockImplementation(async (checkIn: string) => ({
    readAt: 'x',
    nights: [checkIn],
    categories: [
      { name: 'Tree House', rooms: [{ key: '9007', code: '9007', roomTypeId: 'tree', nights: ['free'] }, { key: '9008', code: '9008', roomTypeId: 'tree', nights: ['named'] }] },
      { name: 'Premium Room', rooms: [{ key: '112', code: '112', roomTypeId: 'prem', nights: ['named'] }] },
    ],
  }));
});
const say = async (...texts: string[]) => (await answerBuiltin(texts.map((text) => ({ role: 'user', text })), ADMIN, TODAY)).reply;
const sayAs = async (viewer: typeof AGENCY | typeof AGENT, ...texts: string[]) => (await answerBuiltin(texts.map((text) => ({ role: 'user', text })), viewer, TODAY)).reply;

describe('built-in assistant: days', () => {
  const when = (text: string, upcoming = true) => {
    const w = parseWhen(text, TODAY, upcoming).when;
    return w && [w.kind, w.from, w.to].join(' ');
  };
  it.each([
    ['free tonight', 'day 2026-12-19 2026-12-19'],
    ['day after tomorrow', 'day 2026-12-21 2026-12-21'],
    ['24 to 26 december', 'range 2026-12-24 2026-12-26'],
    ['dec 24 - dec 26', 'range 2026-12-24 2026-12-26'],
    ['28 december to 2 january', 'range 2026-12-28 2027-01-02'],
    ['25/12/2026', 'day 2026-12-25 2026-12-25'],
    ['24 december for 3 nights', 'range 2026-12-24 2026-12-27'],
    ['this saturday', 'day 2026-12-19 2026-12-19'],
    ['next saturday', 'day 2026-12-26 2026-12-26'],
    ['friday to monday', 'range 2026-12-25 2026-12-28'],
    ['this weekend', 'range 2026-12-18 2026-12-20'],
    ['next week', 'span 2026-12-21 2026-12-27'],
    ['in february', 'span 2027-02-01 2027-02-28'],
    ['31 february', undefined],
    ['may i know the price', undefined],
  ])('reads "%s"', (text, expected) => expect(when(text)).toBe(expected));

  it('looks back for records, and leaves past nights out of a stay', () => {
    expect(when('in november', false)).toBe('span 2026-11-01 2026-11-30');
    expect(when('last month', false)).toBe('span 2026-11-01 2026-11-30');
    expect(stayOf({ kind: 'range', from: '2026-12-18', to: '2026-12-20' }, TODAY)).toEqual({ checkIn: TODAY, checkOut: '2026-12-20' });
  });
});

describe('built-in assistant: questions', () => {
  it('reads guests, rooms, amounts and tiers', () => {
    expect(ask('2 rooms for 5 people and 1 kid under 60k, tier B')).toMatchObject({ topic: 'find', rooms: 2, adults: 5, children: 1, budget: { max: 60000 }, tier: 'B' });
    expect(ask('rooms for 4 between ₹8,000 and ₹1,20,000 per night')).toMatchObject({ topic: 'find', adults: 4, budget: { min: 8000, max: 120000, perNight: true } });
  });
  it('forgives typing mistakes', () => {
    expect(ask('wich rooms avilable tommorow')).toMatchObject({ topic: 'free', when: { from: '2026-12-20' } });
    expect(ask('prise of jacuzi club suite')).toMatchObject({ topic: 'price', roomTypeIds: ['jac'] });
  });
  it('points out a date that does not exist', () => {
    expect(ask('free rooms on 31 february')?.topic).toBe('no-such-day');
    expect(ask('free rooms on 45/13')?.topic).toBe('no-such-day');
  });
  it('tells room types apart', () => {
    expect(ask('price of presidential suite')?.roomTypeIds).toEqual(['pres']);
    expect(ask('price of mini presidential suite')?.roomTypeIds).toEqual(['mini']);
    expect(ask('price of premium cave room')?.roomTypeIds).toEqual(['cave']);
    expect(ask('price of premium room')?.roomTypeIds).toEqual(['prem']);
    expect(ask('price of jacuzzi rooms')?.roomTypeIds).toEqual(['jac180', 'jac']);
    expect(ask('which rooms are free')?.roomTypeIds).toBeUndefined();
  });
  it('finds agencies by part of the name', () => {
    expect(ask('unpaid invoices of demo travels')).toMatchObject({ topic: 'invoices', agency: 'Demo Travels Pvt Ltd' });
    expect(ask('bookings of hill')?.agency).toBe('hill');
    expect(ask('which agencies owe money')?.agency).toBeUndefined();
  });
  it('does not guess when it has no facts', () => {
    for (const text of ['who is the prime minister', 'what time is check-in', 'is there a swimming pool', 'tell me a joke']) expect(ask(text)).toBeNull();
  });
});

describe('built-in assistant: answers', () => {
  it('says which rooms are free, and continues the question', async () => {
    expect(await say('Which rooms are free tonight?')).toMatch(/1 of 3 rooms free[\s\S]*Tree House: 9007/);
    expect(await say('Is room 9007 free?', 'and 9008?')).toMatch(/^No, Room 9008 \(Tree House\)/);
    expect(await say('free rooms tonight', 'and tomorrow?')).toContain('Sun 20 Dec 2026');
  });
  it('finds a room by its number only, and never calls one free that the sheet does not have', async () => {
    expect(['is 007 free', 'is room 4 free', 'is room 004 free', 'is room 000-1 free', 'is annex 2 free'].map((text) => ask(text)?.room?.key)).toEqual(['007', '004', '004', '0001', 'Annex 2']);
    expect(ask('rooms for 2 to 4 guests')).toMatchObject({ topic: 'find', adults: 4 });
    expect(await say('is room 4 free')).toBe('I do not know if Room 004 (Tree House) is free. It is not in the reservation sheet.');
    expect(await sayAs(AGENT, 'is room 4 free')).toBe('I do not know if Room 004 (Tree House) is free. Please ask the resort.');
    expect(await say('price of room 004')).toMatch(/^Room 004 \(Tree House\)[\s\S]*₹7,700/);
    expect(await say('is room 5555 free')).toBe('Room 5555 is not in the room list.');
    expect(await say('how many rooms are there')).toContain('The property has 4 rooms of 7 types:\n- Tree House: 3');
  });
  it('offers only rooms that are free, and never calls an unknown one free', async () => {
    const reply = await say('rooms for 2 adults tonight');
    expect(reply).toContain('Tree House: ₹9,200 (1 free)');
    expect(reply).toContain('Presidential Suite: ₹7,000 (check the sheet)');
    expect(reply).not.toContain('Premium Room');
  });
  it('says so when the sheet cannot be read', async () => {
    getRoomStatus.mockRejectedValue(ApiError.serviceUnavailable('The allocation sheet could not be read.'));
    expect(await say('free rooms tonight')).toBe('The allocation sheet could not be read.');
    expect(await say('rooms for 2 adults tonight')).toContain('I do not know which are free');
  });
  it('gives prices by tier, and with GST for a stay', async () => {
    expect(await say('price of tree house tonight')).toContain('tier A ₹9,200, tier B ₹9,900');
    expect(await say('price of tree house tonight with gst')).toContain('₹10,856');
  });
  it('changes nothing, and answers without an AI key or when the AI fails', async () => {
    expect(await say('book tree house for tomorrow')).toMatch(/cannot book/);
    expect(await chat([{ role: 'user', text: 'when is peak season' }], ADMIN)).toContain('Today is in Season');
    env.ANTHROPIC_API_KEY = 'test-key';
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    expect(await chat([{ role: 'user', text: 'when is peak season' }], ADMIN)).toContain('Today is in Season');
    await expect(chat([{ role: 'user', text: 'tell me a joke' }], ADMIN)).rejects.toMatchObject({ statusCode: 503 });
    vi.unstubAllGlobals();
  });
});

describe('built-in assistant: agencies and agents', () => {
  it('shows only their own price', async () => {
    for (const viewer of [AGENCY, AGENT]) {
      const replies = await Promise.all(['price of tree house', 'price of tree house tonight', 'room prices', 'price of tree house from 24 to 26 december', 'rooms for 2 adults tonight', 'tree house', 'price of room 9007'].map((text) => sayAs(viewer, text)));
      for (const reply of replies) {
        expect(reply).toMatch(/agency price/);
        expect(reply).not.toMatch(/tier|₹9,200|₹7,700/i); // tier A, on the same nights
      }
      expect(replies[1]).toContain('₹9,900');
      expect(await sayAs(viewer, 'tier a price of tree house')).toBe('I can only show your own agency price.');
    }
  });
  it('tells which rooms are free, not how full the property is', async () => {
    const reply = await sayAs(AGENT, 'which rooms are free tonight');
    expect(reply).toBe('1 room free for the night of Sat 19 Dec 2026.\n- Tree House: 9007');
    expect(await sayAs(AGENT, 'is room 9007 free')).toMatch(/^Yes/);
    expect(await sayAs(AGENT, 'is room 9008 free')).toMatch(/^No/);
    expect(await sayAs(AGENT, 'is presidential suite free')).toMatch(/do not know.*ask the resort/);
  });
  it('does not tell an agency why the sheet could not be read', async () => {
    getRoomStatus.mockRejectedValue(ApiError.conflict('The Google key is not set up on this server.'));
    expect(await sayAs(AGENCY, 'is room 9007 free')).toMatch(/cannot read which rooms are free/);
  });
  it('limits bookings to the agency, and for an agent to the own ones', async () => {
    await sayAs(AGENCY, 'bookings this month');
    expect(db.booking.findMany.mock.lastCall![0].where).toMatchObject({ agencyId: 'agency-1' });
    expect(db.booking.findMany.mock.lastCall![0].where).not.toHaveProperty('agentId');
    for (const text of ['bookings this month of Hill Tours', 'arrivals tomorrow']) {
      await sayAs(AGENT, text);
      for (const call of [db.booking.findMany, db.booking.aggregate]) expect(call.mock.lastCall![0].where).toMatchObject({ agencyId: 'agency-1', agentId: 'agent-1' });
    }
    await sayAs(AGENT, 'how were bookings this month');
    expect(db.booking.groupBy.mock.lastCall![0].where).toMatchObject({ agencyId: 'agency-1', agentId: 'agent-1' });
  });
  it('shows credit and invoices to the agency only, and other agencies to nobody', async () => {
    expect(await sayAs(AGENCY, 'how much credit is left')).toContain('Credit left: ₹48,500');
    await sayAs(AGENCY, 'overdue invoices');
    for (const call of [db.invoice.findMany, db.invoice.aggregate]) expect(call.mock.lastCall![0].where).toMatchObject({ agencyId: 'agency-1' });
    db.invoice.findMany.mockClear();
    for (const text of ['how much credit is left', 'unpaid invoices']) expect(await sayAs(AGENT, text)).toMatch(/only to your agency/);
    expect(db.invoice.findMany).not.toHaveBeenCalled();
    expect(await sayAs(AGENCY, 'list all agencies')).toMatch(/only show your own agency/);
    expect(await sayAs(AGENCY, 'which agencies owe money')).not.toMatch(/agencies owe/);
    expect(db.agency.findMany).not.toHaveBeenCalled();
  });
  it('never sends an agency to the AI service, and refuses a login without an agency', async () => {
    env.ANTHROPIC_API_KEY = 'test-key';
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await chat([{ role: 'user', text: 'when is peak season' }], AGENT);
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    await expect(answerBuiltin([{ role: 'user', text: 'hi' }], { ...AGENT, agencyId: null }, TODAY)).rejects.toMatchObject({ statusCode: 403 });
  });
});
