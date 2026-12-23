import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../../src/config/env';
import { chatSchema } from '../../../src/modules/assistant/assistant.routes';
import { dayRange, stayRange } from '../../../src/modules/assistant/assistant.business';
import { chat } from '../../../src/modules/assistant/assistant.service';
import { stayProblem } from '../../../src/modules/assistant/assistant.tools';
import { freeByType, freeRoomsByType, withFreeCounts, type RoomStatus } from '../../../src/modules/catalog/roomStatus.service';

const status: RoomStatus = {
  readAt: '2026-12-19T06:00:00Z',
  nights: ['2027-02-11', '2027-02-12'],
  categories: [
    {
      name: 'TREE HOUSE',
      rooms: [
        { key: '1', code: '1', roomTypeId: 'tree-house', nights: ['free', 'free'] },
        { key: '2', code: '2', roomTypeId: 'tree-house', nights: ['free', 'named'] },
      ],
    },
    { name: 'OTHER', rooms: [{ key: '9', code: '9', roomTypeId: null, nights: ['free', 'free'] }] },
  ],
};
const getRoomStatus = vi.hoisted(() => vi.fn());
vi.mock('../../../src/modules/catalog/roomStatus.service', async (original) => ({ ...(await original<object>()), getRoomStatus }));
vi.mock('../../../src/modules/catalog/catalog.service', () => ({
  getRateCard: async () => ({ resorts: [], resortId: 'parakkat-munnar', rateCard: null }),
  quoteByTier: async () => [
    { roomTypeId: 'tree-house', roomTypeName: 'Tree House', maxOccupancy: 2, tiers: { A: { total: 13000, totalWithGst: 13650 } } },
    { roomTypeId: 'hidden-cave', roomTypeName: 'Hidden Cave', maxOccupancy: 2, tiers: { A: { total: 24400, totalWithGst: 28792 } } },
  ],
}));

const db = vi.hoisted(() => ({
  booking: { findMany: vi.fn(), aggregate: vi.fn() },
  agency: { findMany: vi.fn(async (): Promise<object[]> => []) },
  $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
}));
vi.mock('../../../src/lib/prisma', () => ({ prisma: db }));
vi.mock('../../../src/modules/finance/finance.service', () => ({
  listCreditAgencyBalances: async () => [
    { agencyId: 'a1', creditLimit: 50000, outstanding: 1000, available: 49000 },
    { agencyId: 'a2', creditLimit: 50000, outstanding: 9000, available: 41000 },
  ],
}));

const sent: { messages: { content: unknown }[]; tools: { name: string }[] }[] = [];
const replies: object[] = [];
const message = (stop_reason: string, content: object[]) => ({ id: 'msg', type: 'message', role: 'assistant', model: 'm', content, stop_reason, usage: { input_tokens: 1, output_tokens: 1 } });
const ask = (text: string) => chat([{ role: 'user', text }], { id: 'u', role: 'ADMIN', agencyId: null });

beforeEach(() => {
  env.ANTHROPIC_API_KEY = 'test-key';
  sent.length = 0;
  replies.length = 0;
  getRoomStatus.mockResolvedValue(status);
  vi.stubGlobal('fetch', async (_url: unknown, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify(replies.shift()), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('AI assistant', () => {
  it('looks rooms up and gives the result to the model', async () => {
    const input = { checkIn: '2027-02-11', checkOut: '2027-02-13', adults: 4, children: 0, rooms: 2 };
    replies.push(message('tool_use', [{ type: 'tool_use', id: 't1', name: 'find_rooms', input }]), message('end_turn', [{ type: 'text', text: ' Tree House, ₹26,000 ' }]));
    expect(await ask('Rooms for 4?')).toBe('Tree House, ₹26,000');
    const [result] = sent[1].messages.at(-1)!.content as { content: string }[];
    expect(JSON.parse(result.content)).toEqual({
      freeRoomsKnown: true,
      roomTypes: [
        { name: 'Tree House', maxGuestsPerRoom: 2, totalByTier: { A: 26000 }, freeRooms: 1 },
        { name: 'Hidden Cave', maxGuestsPerRoom: 2, totalByTier: { A: 48800 }, freeRooms: null },
      ],
    });
  });

  it('never reports rooms as free when the sheet cannot be read', async () => {
    getRoomStatus.mockRejectedValue(new Error('down'));
    replies.push(
      message('tool_use', [{ type: 'tool_use', id: 't1', name: 'find_rooms', input: { checkIn: '2027-02-11', checkOut: '2027-02-12', adults: 2, children: 0, rooms: 1 } }]),
      message('end_turn', [{ type: 'text', text: 'ok' }]),
    );
    await ask('Rooms?');
    const [result] = sent[1].messages.at(-1)!.content as { content: string }[];
    const body = JSON.parse(result.content) as { freeRoomsKnown: boolean; roomTypes: { freeRooms: number | null }[] };
    expect([body.freeRoomsKnown, ...body.roomTypes.map((r) => r.freeRooms)]).toEqual([false, null, null]);
  });

  it('has only tools that read', async () => {
    replies.push(message('end_turn', [{ type: 'text', text: 'hi' }]));
    await ask('hi');
    expect(sent[0].tools.map((t) => t.name)).toEqual([
      'get_price_list',
      'find_rooms',
      'get_free_room_numbers',
      'get_business_summary',
      'find_bookings',
      'find_agencies',
      'find_unpaid_invoices',
    ]);
  });

  /** Lets the model use one tool, and returns what the tool gave back. */
  async function lookUp(name: string, input: object) {
    replies.push(message('tool_use', [{ type: 'tool_use', id: 't1', name, input }]), message('end_turn', [{ type: 'text', text: 'ok' }]));
    await ask('?');
    return JSON.parse((sent[1].messages.at(-1)!.content as { content: string }[])[0].content) as unknown;
  }

  it('finds bookings without reading who the guest or the agent is', async () => {
    const day = (d: string) => new Date(`${d}T00:00:00Z`);
    db.booking.findMany.mockResolvedValue([
      { id: '12345678-aaaa', roomTypeName: 'Tree House', checkIn: day('2027-02-11'), checkOut: day('2027-02-12'), guests: 2, agencyPrice: '13000', state: 'COMMITTED', createdAt: new Date('2026-12-18T20:00:00Z'), agency: { legalName: 'Hill Tours' } },
    ]);
    db.booking.aggregate.mockResolvedValue({ _count: { _all: 40 }, _sum: { agencyPrice: '520000' } });
    expect(await lookUp('find_bookings', { status: 'confirmed', stayFrom: '2027-02-01' })).toEqual({
      matches: 40,
      totalValue: 520000,
      bookings: [
        { bookingId: '12345678', agency: 'Hill Tours', roomType: 'Tree House', checkIn: '2027-02-11', checkOut: '2027-02-12', guests: 2, price: 13000, status: 'confirmed', madeOn: '2026-12-19' },
      ],
    });
    const query = db.booking.findMany.mock.calls[0][0] as { where: { state: { in: string[] } }; select: object };
    expect(query.where.state.in).toContain('PAID');
    expect(Object.keys(query.select).sort()).toEqual(['agency', 'agencyPrice', 'checkIn', 'checkOut', 'createdAt', 'guests', 'id', 'roomTypeName', 'state']);
  });

  it('lists the agencies that owe the most first', async () => {
    const agency = (id: string, legalName: string) => ({ id, legalName, status: 'ACTIVE', activatedAt: new Date(), commercialConfigurations: [{ tier: 'A', paymentMode: 'CREDIT' }], _count: { bookings: 1, users: 1 } });
    db.agency.findMany.mockResolvedValue([agency('a1', 'Alpha'), agency('a2', 'Beta')]);
    expect(await lookUp('find_agencies', { owingOnly: true })).toMatchObject({ matches: 2, totalOwed: 10000, agencies: [{ name: 'Beta', owes: 9000 }, { name: 'Alpha', owes: 1000 }] });
  });

  it('counts days in Indian time', () => {
    expect(dayRange('2026-12-19', '2026-12-19')).toEqual({ gte: new Date('2026-12-18T18:30:00Z'), lt: new Date('2026-12-19T18:30:00Z') });
    expect(stayRange(undefined, '2026-12-19')).toEqual({ lte: new Date('2026-12-19T00:00:00Z') });
    expect([dayRange(), stayRange()]).toEqual([undefined, undefined]);
  });

  it('says so when the service declines', async () => {
    replies.push(message('refusal', []));
    expect(await ask('x')).toMatch(/cannot help/);
  });

  it('checks stays, counts free rooms per type, and checks the conversation', () => {
    expect(stayProblem('2027-02-11', '2027-02-12')).toBeNull();
    expect(stayProblem('2027-02-11', '2027-02-11')).not.toBeNull();
    expect(stayProblem('2027-02-11', '2027-04-01')).not.toBeNull();
    expect([...freeByType(status)]).toEqual([['tree-house', 1]]);
    expect(freeRoomsByType(status).get('tree-house')).toHaveLength(1);
    const room = (roomTypeId: string) => ({ roomTypeId, availableCount: 9 });
    expect(withFreeCounts([room('a'), room('full'), room('unlisted')], new Map([['a', 2], ['full', 0]]))).toEqual([
      { roomTypeId: 'a', availableCount: 2 },
      { roomTypeId: 'unlisted', availableCount: 9, availabilityUnknown: true },
    ]);
    expect(withFreeCounts([room('a')], null)).toEqual([{ roomTypeId: 'a', availableCount: 9, availabilityUnknown: true }]);
    expect(chatSchema.safeParse({ messages: [{ role: 'assistant', text: 'a' }] }).success).toBe(false);
    expect(chatSchema.safeParse({ messages: [] }).success).toBe(false);
  });
});
