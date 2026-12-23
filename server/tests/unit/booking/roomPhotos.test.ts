import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addPhotoTo, addRoomPhoto, addRoomVideo, removeRoomUploads, removeUploadsFrom } from '../../../src/modules/catalog/roomPhotos.service';

const h = vi.hoisted(() => ({ rows: {} as Record<string, unknown>, put: vi.fn(), remove: vi.fn(), audit: vi.fn(), failSave: false }));
vi.mock('../../../src/lib/prisma', () => {
  const systemSetting = {
    findUnique: async ({ where }: { where: { key: string } }) => (h.rows[where.key] ? { value: h.rows[where.key] } : null),
    upsert: async ({ where, update }: { where: { key: string }; update: { value: unknown } }) => {
      if (h.failSave) throw new Error('not saved');
      h.rows[where.key] = update.value;
    },
  };
  return { prisma: { systemSetting, $transaction: (run: (tx: object) => unknown) => run({ systemSetting }) } };
});
vi.mock('../../../src/lib/storage', () => ({ getStorage: () => ({ put: h.put, delete: h.remove, getSignedUrls: async (keys: string[]) => new Map(keys.map((k) => [k, `https://files.test/${k}`])) }) }));
vi.mock('../../../src/modules/audit/audit.service', () => ({ recordAuditLogSafe: h.audit }));

const actor = { actorId: 'a', actorRole: 'ADMIN' as const };
const type = 'riverescape-heritage-pool-villa';
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const rooms = () => (h.rows.roomPhotos as { rooms: Record<string, string[]> }).rooms;

beforeEach(() => {
  vi.clearAllMocks();
  h.remove.mockResolvedValue(undefined);
  h.failSave = false;
  h.rows = {
    roomPhotos: { rooms: { '4': ['imported/4'] }, covers: { x: '4' }, videos: { '4': ['v'] } },
    roomAdditions: { rooms: ['301', '302'].map((n) => ({ key: `RE${n}`, code: n, roomTypeId: type, features: [] })) },
  };
});

describe('photos of single rooms', () => {
  it('stores a photo once and shows it in every room given, after the others', async () => {
    await addRoomPhoto({ roomTypeId: type, codes: ['301', '302'], buffer: jpg }, actor);
    await addRoomPhoto({ roomTypeId: type, codes: ['301'], buffer: jpg }, actor);
    expect(h.put).toHaveBeenCalledTimes(2);
    const [first, second] = h.put.mock.calls.map(([key]) => key as string);
    expect(rooms()).toEqual({ '4': ['imported/4'], RE301: [first, second], RE302: [first] });
    expect(h.rows.roomPhotos).toMatchObject({ covers: { x: '4' }, videos: { '4': ['v'] } });
    expect(h.audit.mock.calls[0][0]).toMatchObject({ before: { rooms: { RE301: [], RE302: [] } }, after: { rooms: { RE301: [first], RE302: [first] } } });
  });

  it('refuses other files and rooms of another category', async () => {
    await expect(addRoomPhoto({ roomTypeId: type, codes: ['301'], buffer: Buffer.from('%PDF') }, actor)).rejects.toThrow('JPG');
    await expect(addRoomPhoto({ roomTypeId: type, codes: ['999'], buffer: jpg }, actor)).rejects.toThrow('Room 999');
    await expect(addRoomPhoto({ roomTypeId: 'none', codes: ['301'], buffer: jpg }, actor)).rejects.toThrow('Category');
    expect(h.put).not.toHaveBeenCalled();
  });

  it('removes the file when the room could not be changed', async () => {
    h.failSave = true;
    await expect(addRoomPhoto({ roomTypeId: type, codes: ['301'], buffer: jpg }, actor)).rejects.toThrow('not saved');
    expect(h.remove).toHaveBeenCalledWith(h.put.mock.calls[0][0]);
  });

  it('keeps using the number as the import wrote it', () => {
    expect(addPhotoTo({ rooms: { '4': ['a'] }, covers: {} }, ['004'], 'b').rooms).toEqual({ '4': ['a', 'b'] });
  });

  it('deletes uploads with the room, but not imported photos or files another room shows', async () => {
    const photos = { rooms: { RE301: ['catalog/rooms/imported.jpg', 'catalog/room-uploads/a', 'catalog/room-uploads/b'], RE302: ['catalog/room-uploads/a'] }, covers: {} };
    expect(removeUploadsFrom(photos, 'RE301')).toEqual({ next: { rooms: { RE301: ['catalog/rooms/imported.jpg'], RE302: ['catalog/room-uploads/a'] }, covers: {} }, unused: ['catalog/room-uploads/b'] });
    h.rows.roomPhotos = photos;
    await removeRoomUploads('RE302', actor);
    expect(rooms()).toEqual({ RE301: photos.rooms.RE301 });
    expect(h.remove).not.toHaveBeenCalled();
    await removeRoomUploads('RE301', actor);
    expect(h.remove.mock.calls.map(([key]) => key)).toEqual(['catalog/room-uploads/a', 'catalog/room-uploads/b']);
  });
});

describe('videos of single rooms', () => {
  const answer = (start: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(Buffer.from(start, 'latin1'), { status: 206 })));
  const videos = () => (h.rows.roomPhotos as { videos: Record<string, string[]> }).videos;
  const add = (codes: string[], video = 'a.mp4') => addRoomVideo({ roomTypeId: type, codes, video }, actor);
  afterEach(() => vi.unstubAllGlobals());

  it('shows a video in every room given, and deletes it with the last of them', async () => {
    answer('\0\0\0 ftypisom');
    await add(['301', '302']);
    expect(videos()).toEqual({ '4': ['v'], RE301: ['catalog/room-uploads/a.mp4'], RE302: ['catalog/room-uploads/a.mp4'] });
    expect(rooms()).toEqual({ '4': ['imported/4'] });
    await removeRoomUploads('RE301', actor);
    expect(h.remove).not.toHaveBeenCalled();
    await removeRoomUploads('RE302', actor);
    expect(h.remove).toHaveBeenCalledWith('catalog/room-uploads/a.mp4');
    expect(videos()).toEqual({ '4': ['v'] });
  });

  it('refuses and deletes a file that is not a video or has no such room', async () => {
    answer('%PDF-1.7 and more');
    await expect(add(['301'])).rejects.toThrow('MP4');
    answer('\0\0\0 ftypisom');
    await expect(add(['999'], 'b.mp4')).rejects.toThrow('Room 999');
    expect(h.remove.mock.calls.map(([key]) => key)).toEqual(['catalog/room-uploads/a.mp4', 'catalog/room-uploads/b.mp4']);
    expect(videos()).toEqual({ '4': ['v'] });
  });

  it('never deletes a video that is already in use', async () => {
    answer('\0\0\0 ftypisom');
    await add(['301']);
    await expect(add(['302'])).rejects.toThrow('already added');
    expect(h.remove).not.toHaveBeenCalled();
  });
});
