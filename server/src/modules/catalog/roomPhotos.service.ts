import crypto from 'node:crypto';
import { CHARTS, keyIn, roomsOf } from '../../lib/inventory/charts';
import { ROOM_NUMBERS, roomKey } from '../../lib/inventory/munnarRooms';
import { loadRoomAdditions } from '../../lib/inventory/roomAdditions';
import { prisma } from '../../lib/prisma';
import { getStorage } from '../../lib/storage';
import { ApiError } from '../../utils/apiError';
import { detectImageType, removeFile, signUrls } from './catalogImages.service';
import { changeStored, type Actor } from './storedSetting';
import { keepVideo, newVideo, type VideoType } from './videoFiles';

/**
 * Photos and videos of single rooms, imported from the resort's Drive folder of one folder per room number, or
 * uploaded with a new room. One SystemSetting row holds which stored files belong to which room. Category and property photos that
 * an admin uploads are separate: see catalogImages.service.ts.
 */
export const ROOM_PHOTOS_SETTING = 'roomPhotos';

export interface RoomPhotos {
  /** Storage keys by room number (roomKey), cover first. */
  rooms: Record<string, string[]>;
  /** The room chosen to stand for a category that has no photos of its own. */
  covers: Record<string, string>;
  /** Storage keys of each room's videos, by room number. */
  videos?: Record<string, string[]>;
}

async function loadRoomPhotos(): Promise<RoomPhotos> {
  const row = await prisma.systemSetting.findUnique({ where: { key: ROOM_PHOTOS_SETTING } });
  const { rooms = {}, covers = {}, videos = {} } = (row?.value ?? {}) as Partial<RoomPhotos>;
  // The import stored some numbers as the sheet writes them: "4" for 004.
  const byRoomKey = (files: Record<string, string[]>) => Object.fromEntries(Object.entries(files).map(([number, keys]) => [roomKey(number), keys]));
  return { rooms: byRoomKey(rooms), covers, videos: byRoomKey(videos) };
}

/** The first photo of the room that stands for each category: the chosen room while it is in the category, else the first with photos. */
export function coverPhotos({ rooms, covers }: RoomPhotos): [roomTypeId: string, storageKey: string][] {
  return Object.entries(ROOM_NUMBERS).flatMap(([type, numbers]): [string, string][] => {
    const chosen = roomKey(covers[type] ?? '');
    const photo = [...numbers.filter((n) => n === chosen), ...numbers].flatMap((n) => rooms[n]?.[0] ?? [])[0];
    return photo ? [[type, photo]] : [];
  });
}

async function linksOf(files: Record<string, string[]>, roomKeys: string[]): Promise<Record<string, string[]>> {
  const wanted = roomKeys.filter((key) => Object.hasOwn(files, key));
  const urls = await signUrls(wanted.flatMap((key) => files[key]));
  return Object.fromEntries(wanted.map((key) => [key, files[key].flatMap((k) => urls.get(k) ?? [])]));
}

/** Photo and video links of the given rooms. Rooms without any are left out. */
export async function getRoomMedia(roomKeys: string[]): Promise<{ photos: Record<string, string[]>; videos: Record<string, string[]> }> {
  const { rooms, videos = {} } = await loadRoomPhotos();
  const [photos, videoLinks] = await Promise.all([linksOf(rooms, roomKeys), linksOf(videos, roomKeys)]);
  return { photos, videos: videoLinks };
}

/** A cover link for each category that has rooms with photos. */
export async function getCategoryCovers(): Promise<Map<string, string>> {
  const keys = coverPhotos(await loadRoomPhotos());
  const urls = await signUrls(keys.map(([, key]) => key));
  return new Map(keys.flatMap(([type, key]) => (urls.has(key) ? [[type, urls.get(key)!] as const] : [])));
}

/** Where photos and videos uploaded in this portal are stored. Only these are deleted with a room; the imported ones, in catalog/rooms/, are kept. */
const UPLOADS = 'catalog/room-uploads/';

/** The row as it is stored: numbers are kept as the import wrote them. */
async function loadStored(db: Pick<typeof prisma, 'systemSetting'>): Promise<RoomPhotos> {
  const row = await db.systemSetting.findUnique({ where: { key: ROOM_PHOTOS_SETTING } });
  return { rooms: {}, covers: {}, ...(row?.value as Partial<RoomPhotos> | undefined) };
}

/** The name a room's files are stored under. When a number is there twice, the last is the one shown. */
const storedName = (files: Record<string, string[]>, key: string): string => Object.keys(files).filter((name) => roomKey(name) === key).at(-1) ?? key;

function addFileTo(files: Record<string, string[]>, roomKeys: string[], storageKey: string): Record<string, string[]> {
  const next = { ...files };
  for (const key of new Set(roomKeys)) {
    const name = storedName(next, key);
    next[name] = [...(next[name] ?? []), storageKey];
  }
  return next;
}

/** Puts a photo after the others of each room. */
export const addPhotoTo = (current: RoomPhotos, roomKeys: string[], storageKey: string): RoomPhotos => ({ ...current, rooms: addFileTo(current.rooms, roomKeys, storageKey) });

/** Puts a video after the others of each room. */
export const addVideoTo = (current: RoomPhotos, roomKeys: string[], storageKey: string): RoomPhotos => ({ ...current, videos: addFileTo(current.videos ?? {}, roomKeys, storageKey) });

function withoutUploads(files: Record<string, string[]>, key: string) {
  const name = storedName(files, key);
  const { [name]: own = [], ...others } = files;
  const kept = own.filter((k) => !k.startsWith(UPLOADS));
  const stillShown = new Set(Object.values(others).flat());
  return { next: kept.length > 0 ? { ...others, [name]: kept } : others, unused: own.filter((k) => k.startsWith(UPLOADS) && !stillShown.has(k)) };
}

/** Takes a room's uploaded photos and videos away. `unused` are the files that no other room shows. */
export function removeUploadsFrom(current: RoomPhotos, key: string): { next: RoomPhotos; unused: string[] } {
  const photos = withoutUploads(current.rooms, key);
  const videos = withoutUploads(current.videos ?? {}, key);
  return { next: { ...current, rooms: photos.next, ...(current.videos && { videos: videos.next }) }, unused: [...photos.unused, ...videos.unused] };
}

const ofRooms = (files: Record<string, string[]>, roomKeys: string[]) => Object.fromEntries(roomKeys.map((key) => [key, files[storedName(files, key)] ?? []]));

const change = (event: string, roomKeys: string[], update: (current: RoomPhotos) => RoomPhotos, actor: Actor) =>
  changeStored({
    key: ROOM_PHOTOS_SETTING,
    event,
    load: loadStored,
    update,
    actor,
    log: ({ rooms, videos = {} }) => ({ rooms: ofRooms(rooms, roomKeys), videos: ofRooms(videos, roomKeys) }),
  });

interface RoomsOfType {
  roomTypeId: string;
  codes: string[];
}

/** The keys of these rooms; an error when one is not in the room type. */
async function keysOf({ roomTypeId, codes }: RoomsOfType): Promise<string[]> {
  const additions = await loadRoomAdditions();
  const [owner] = CHARTS.flatMap((chart) => roomsOf(chart, additions).filter((t) => t.id === roomTypeId).map(({ units }) => ({ chart, units })));
  if (!owner) throw ApiError.notFound('Category not found');
  return codes.map((code) => {
    const key = keyIn(owner.chart, code);
    if (!owner.units.some((u) => u.key === key)) throw ApiError.notFound(`Room ${code} is not in this category`);
    return key;
  });
}

/** Adds one photo to one or more rooms of a room type. The file is stored once. */
export async function addRoomPhoto(input: RoomsOfType & { buffer: Buffer }, actor: Actor): Promise<void> {
  const type = detectImageType(input.buffer);
  if (!type) throw ApiError.badRequest('Photos must be JPG, PNG or WebP files');
  const keys = await keysOf(input);
  const storageKey = `${UPLOADS}${crypto.randomUUID()}.${type.extension}`;
  await getStorage().put(storageKey, input.buffer, type.contentType);
  try {
    await change('ROOM_PHOTO_ADDED', keys, (current) => addPhotoTo(current, keys, storageKey), actor);
  } catch (err) {
    await removeFile(storageKey); // don't leave a file no room shows
    throw err;
  }
}

/** A link to upload one video to. It belongs to the rooms once `addRoomVideo` is called with its name. */
export async function startRoomVideo(input: RoomsOfType & { contentType: VideoType }): Promise<{ video: string; uploadUrl: string }> {
  await keysOf(input);
  return newVideo(UPLOADS, input.contentType);
}

/** Adds one uploaded video to one or more rooms of a room type. */
export async function addRoomVideo(input: RoomsOfType & { video: string }, actor: Actor): Promise<void> {
  const storageKey = UPLOADS + input.video;
  // keepVideo deletes a file that it refuses, so never one that is in use.
  if (Object.values((await loadStored(prisma)).videos ?? {}).some((files) => files.includes(storageKey))) throw ApiError.conflict('This video is already added');
  await keepVideo(storageKey, async () => {
    const keys = await keysOf(input);
    await change('ROOM_VIDEO_ADDED', keys, (current) => addVideoTo(current, keys, storageKey), actor);
  });
}

/** Deletes the photos and videos that were uploaded for a room, so they do not come back when its number is used again. */
export async function removeRoomUploads(key: string, actor: Actor): Promise<void> {
  const { rooms, videos = {} } = await loadStored(prisma);
  if (![rooms, videos].some((files) => files[storedName(files, key)]?.some((k) => k.startsWith(UPLOADS)))) return;
  let unused: string[] = [];
  await change(
    'ROOM_PHOTOS_REMOVED',
    [key],
    (current) => {
      const result = removeUploadsFrom(current, key);
      unused = result.unused;
      return result.next;
    },
    actor,
  );
  await Promise.all(unused.map(removeFile));
}
