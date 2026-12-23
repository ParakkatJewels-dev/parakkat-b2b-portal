import { describe, expect, it, vi } from 'vitest';
import { MUNNAR_RESORT } from '../../../src/lib/inventory/munnarRateChart';
import { RateChartInventoryClient } from '../../../src/lib/inventory/rateChartInventory';
import { getSharedRoom, takeTurns } from '../../../src/modules/catalog/sharedRoom.service';

vi.mock('../../../src/lib/prisma', () => ({ prisma: {} }));
vi.mock('../../../src/lib/inventory', () => ({ getInventoryClient: () => new RateChartInventoryClient() }));
vi.mock('../../../src/modules/catalog/catalogImages.service', () => ({ loadCatalogImages: async () => ({ of: () => [] }) }));
vi.mock('../../../src/modules/catalog/roomPhotos.service', () => ({
  getRoomMedia: async () => ({ photos: { '9007': ['a1', 'a2'], '9008': ['b1'] }, videos: { '9007': ['v1'] } }),
}));

const share = (room?: string) => getSharedRoom(MUNNAR_RESORT.id, 'tree-house', room);

describe('sharing a room', () => {
  it('gives the photos and videos of the room', async () => {
    expect(await share('9007')).toMatchObject({ room: '9007', images: ['a1', 'a2'], videos: ['v1'] });
  });

  it('shows a room without photos with those of its type', async () => {
    expect(await share('9009')).toMatchObject({ room: '9009', images: ['a1', 'b1', 'a2'], videos: [] });
  });

  it('shares a whole room type without a number', async () => {
    const shared = await share();
    expect(shared.room).toBeUndefined();
    expect(shared).toMatchObject({ images: ['a1', 'b1', 'a2'], videos: ['v1'] });
  });

  it('never tells a price or whether the room is free', async () => {
    expect(Object.keys(await share('9007')).sort()).toEqual(['features', 'guestsText', 'images', 'location', 'maxGuests', 'resortName', 'room', 'roomTypeName', 'videos']);
  });

  it('refuses rooms that are not in the type', async () => {
    await expect(share('105')).rejects.toThrow('Room not found');
    await expect(getSharedRoom('other', 'tree-house')).rejects.toThrow('Room not found');
  });

  it('takes turns between lists', () => {
    expect(takeTurns([[1, 2, 3], [], [4]])).toEqual([1, 4, 2, 3]);
    expect(takeTurns([])).toEqual([]);
  });
});
