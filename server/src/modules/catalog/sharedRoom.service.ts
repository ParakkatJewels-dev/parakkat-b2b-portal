import { getInventoryClient } from '../../lib/inventory';
import { roomKey } from '../../lib/inventory/munnarRooms';
import { ApiError } from '../../utils/apiError';
import { loadCatalogImages } from './catalogImages.service';
import { getRoomMedia } from './roomPhotos.service';

/** Enough to show a room without a long page. */
const MAX_PHOTOS = 10;

/** What a guest sees of a room that an agent shares. Open to anyone: never add prices or availability here. */
export interface SharedRoom {
  resortName: string;
  location: string;
  roomTypeName: string;
  /** The room number; absent when a whole room type is shared. */
  room?: string;
  maxGuests: number;
  /** Who fits, in words, when the source says so. */
  guestsText?: string;
  features: string[];
  images: string[];
  videos: string[];
}

/** The first of every list, then the second of every list, and so on. */
export function takeTurns<T>(lists: T[][]): T[] {
  const longest = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => l.slice(i, i + 1))).flat();
}

export async function getSharedRoom(resortId: string, roomTypeId: string, room?: string): Promise<SharedRoom> {
  const inventory = getInventoryClient();
  const [resorts, types] = await Promise.all([inventory.listResorts(), inventory.listRoomTypes(resortId)]);
  const resort = resorts.find((r) => r.id === resortId);
  const type = types.find((t) => t.roomTypeId === roomTypeId);
  if (!resort || !type) throw ApiError.notFound('Room not found');
  const units = type.units ?? [];
  const unit = room === undefined ? undefined : units.find((u) => u.key === roomKey(room));
  if (room !== undefined && !unit) throw ApiError.notFound('Room not found');

  const [media, catalogImages] = await Promise.all([getRoomMedia(units.map((u) => u.key)), loadCatalogImages()]);
  const own = unit ? media.photos[unit.key] ?? [] : [];
  // A room without photos of its own is shown with those of its type.
  const ofType = [...catalogImages.of(resortId, roomTypeId).map((i) => i.url), ...takeTurns(units.map((u) => media.photos[u.key] ?? []))];
  return {
    resortName: resort.name,
    location: resort.location,
    roomTypeName: type.roomTypeName,
    room: unit?.code,
    maxGuests: type.maxOccupancy,
    guestsText: type.guestsText,
    features: unit ? unit.features : (units[0]?.features ?? []).filter((f) => units.every((u) => u.features.includes(f))),
    images: (own.length > 0 ? own : ofType).slice(0, MAX_PHOTOS),
    videos: unit ? media.videos[unit.key] ?? [] : takeTurns(units.map((u) => media.videos[u.key] ?? [])).slice(0, 3),
  };
}
