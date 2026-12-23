import type { CatalogResort, CatalogRoom } from '../api/pricing.api';

/** A property's own photos. Until it has some, the first photo of each category. */
export function propertyPhotos({ images, rooms }: CatalogResort): string[] {
  if (images.length > 0) return images.map((i) => i.url);
  return [...new Set(rooms.flatMap((r) => r.images[0]?.url ?? r.roomCoverUrl ?? []))].slice(0, 8);
}

/** Double rates of a room, or its base rate when the source gives no full listing. */
export const doubleRates = (room: CatalogRoom): number[] =>
  (room.details?.rates.map((r) => r.double) ?? [room.baseRatePerNight]).filter((n) => n > 0);
