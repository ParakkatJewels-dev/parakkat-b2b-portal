import { describe, expect, it, vi } from 'vitest';
import { MUNNAR_RESORT, MUNNAR_ROOMS } from '../../../src/lib/inventory/munnarRateChart';
import { nightPrices } from '../../../src/lib/inventory/seasonPlan';
import { RateChartInventoryClient, withAdded } from '../../../src/lib/inventory/rateChartInventory';
import { browseRooms, getAdminCatalog, searchStay } from '../../../src/modules/catalog/catalog.service';
import { getRoomStatus, type RoomStatus } from '../../../src/modules/catalog/roomStatus.service';

vi.mock('../../../src/lib/prisma', () => ({
  prisma: {
    commercialConfiguration: { findFirst: async () => ({ tier: 'A', markupPct: 0 }) },
    agency: { findUnique: async () => ({ gstin: null }) },
  },
}));
vi.mock('../../../src/lib/inventory', () => ({ getInventoryClient: () => new RateChartInventoryClient() }));
vi.mock('../../../src/modules/inventory/inventory.service', () => ({ applyChannelPolicy: async (_resort: string, rooms: unknown[]) => rooms }));
vi.mock('../../../src/modules/catalog/catalogImages.service', () => ({ loadCatalogImages: async () => ({ of: () => [] }), signUrls: async () => new Map() }));
vi.mock('../../../src/modules/catalog/roomPhotos.service', () => ({ getRoomMedia: async () => ({ photos: {}, videos: {} }), getCategoryCovers: async () => new Map() }));
vi.mock('../../../src/modules/catalog/roomStatus.service', async (original) => ({ ...(await original<object>()), getRoomStatus: vi.fn() }));

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const checkIn = day(10);
const search = (adults: number) => searchStay({ resortId: MUNNAR_RESORT.id, checkIn, checkOut: day(11), guests: adults, adults, children: 0 }, 'agency');

/** The reservation sheet with only these rooms free. */
const sheetWithFree = (...numbers: string[]): RoomStatus => ({
  readAt: '',
  nights: [checkIn],
  categories: MUNNAR_ROOMS.map((type) => ({
    name: type.name,
    rooms: type.units.map(({ key, code }) => ({ key, code, roomTypeId: type.id, nights: [numbers.includes(key) ? ('free' as const) : ('named' as const)] })),
  })),
});

describe('searching a stay', () => {
  it('gives the types with a free room, and the price of every type that is full', async () => {
    vi.mocked(getRoomStatus).mockResolvedValue(sheetWithFree('9008', '105', '7005'));
    const { roomTypes, full } = await search(2);
    expect(roomTypes.map((r) => [r.roomTypeId, r.availableCount, r.freeRooms?.map((room) => room.key)])).toEqual([
      ['tree-house', 1, ['9008']],
      ['classic-room', 2, ['105', '7005']],
    ]);
    const others = MUNNAR_ROOMS.filter((r) => r.id !== 'tree-house' && r.id !== 'classic-room');
    expect(full).toEqual(others.map((r) => ({ roomTypeId: r.id, priceTotal: withAdded(nightPrices(r, checkIn)!.A) })));
    expect(roomTypes.length + full.length).toBe(26);
  });

  it('leaves out the types that are too small for the guests', async () => {
    vi.mocked(getRoomStatus).mockResolvedValue(sheetWithFree('6001'));
    const { roomTypes, full } = await search(4);
    expect([...roomTypes, ...full].map((r) => r.roomTypeId).sort()).toEqual(MUNNAR_ROOMS.filter((r) => r.maxAdults >= 4).map((r) => r.id).sort());
  });

  it('calls no type full when the sheet cannot be read', async () => {
    vi.mocked(getRoomStatus).mockRejectedValue(new Error('no sheet'));
    const { roomTypes, full } = await search(2);
    expect(full).toEqual([]);
    expect(roomTypes).toHaveLength(26);
    expect(roomTypes.every((r) => r.availabilityUnknown)).toBe(true);
  });
});

describe('browsing the categories', () => {
  it('gives the exact occupancy of every category', async () => {
    const rooms = (await browseRooms('agency')).filter((r) => r.resortId === MUNNAR_RESORT.id);
    expect(rooms).toHaveLength(26);
    expect(rooms.every((r) => /^\d adults \+ \d child(ren)?$/.test(r.guestsText ?? ''))).toBe(true);
    const { resorts } = await getAdminCatalog();
    expect(resorts[0].rooms.map((r) => r.guestsText)).toEqual(rooms.map((r) => r.guestsText));
    expect(rooms.find((r) => r.roomTypeId === 'double-bedroom-pool-villa')!.guestsText).toBe('4 adults + 1 child');
  });
});
