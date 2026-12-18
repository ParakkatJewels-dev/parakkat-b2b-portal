import crypto from 'node:crypto';
import type { ActorRole } from '@prisma/client';
import { getInventoryClient } from '../../lib/inventory';
import { TtlCache } from '../../lib/inventory/cache';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { getStorage } from '../../lib/storage';
import { ApiError } from '../../utils/apiError';
import { recordAuditLogSafe } from '../audit/audit.service';

/**
 * Photos of properties and room types. They belong to this portal only: they are stored in our own
 * storage and database, keyed by the inventory source's codes, and nothing is ever sent to the source.
 */

export const MAX_IMAGES = 12;
const URL_EXPIRY_SECONDS = 2 * 60 * 60;
// Reusing a link for an hour keeps its URL stable, so browsers can cache the photo.
const signedUrls = new TtlCache<string>(60 * 60 * 1000);

export interface CatalogImageView {
  id: string;
  url: string;
}

interface Actor {
  actorId: string;
  actorRole: ActorRole;
}

/** The image type from the file's own first bytes; the type the browser claims is not trusted. */
export function detectImageType(buffer: Buffer): { contentType: string; extension: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return null;
}

async function signUrls(keys: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  const missing: string[] = [];
  for (const key of keys) {
    const cached = signedUrls.get(key);
    if (cached) urls.set(key, cached);
    else missing.push(key);
  }
  if (missing.length > 0) {
    for (const [key, url] of await getStorage().getSignedUrls(missing, URL_EXPIRY_SECONDS)) {
      signedUrls.set(key, url);
      urls.set(key, url);
    }
  }
  return urls;
}

export interface CatalogImages {
  /** A property's own photos, or a room type's when `roomTypeId` is given. The first is the cover. */
  of(resortId: string, roomTypeId?: string): CatalogImageView[];
}

/** Every photo, ready to attach to a catalogue. A failure only costs the photos, never the catalogue. */
export async function loadCatalogImages(): Promise<CatalogImages> {
  const groups = new Map<string, CatalogImageView[]>();
  const keyOf = (resortId: string, roomTypeId?: string | null) => JSON.stringify([resortId, roomTypeId ?? null]);
  try {
    const images = await prisma.catalogImage.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
    const urls = await signUrls(images.map((i) => i.storageKey));
    for (const image of images) {
      const url = urls.get(image.storageKey);
      if (!url) continue; // the file is missing from storage
      const key = keyOf(image.resortId, image.roomTypeId);
      groups.set(key, [...(groups.get(key) ?? []), { id: image.id, url }]);
    }
  } catch (err) {
    logger.error('[catalog] photos could not be loaded', { error: err instanceof Error ? err.message : String(err) });
  }
  return { of: (resortId, roomTypeId) => groups.get(keyOf(resortId, roomTypeId)) ?? [] };
}

export async function addImage(
  input: { resortId: string; roomTypeId?: string; buffer: Buffer },
  actor: Actor,
): Promise<CatalogImageView> {
  const type = detectImageType(input.buffer);
  if (!type) throw ApiError.badRequest('Photos must be JPG, PNG or WebP files');

  const inventory = getInventoryClient();
  if (!(await inventory.listResorts()).some((r) => r.id === input.resortId)) throw ApiError.notFound('Property not found');
  const roomTypeId = input.roomTypeId ?? null;
  if (roomTypeId && !(await inventory.listRoomTypes(input.resortId)).some((r) => r.roomTypeId === roomTypeId)) {
    throw ApiError.notFound('Room type not found');
  }

  const existing = await prisma.catalogImage.aggregate({
    where: { resortId: input.resortId, roomTypeId },
    _count: true,
    _max: { position: true },
  });
  if (existing._count >= MAX_IMAGES) throw ApiError.conflict(`Up to ${MAX_IMAGES} photos are allowed. Delete one first.`);

  const storage = getStorage();
  const storageKey = `catalog/${crypto.randomUUID()}.${type.extension}`;
  await storage.put(storageKey, input.buffer, type.contentType);
  let image;
  try {
    image = await prisma.catalogImage.create({
      data: {
        resortId: input.resortId,
        roomTypeId,
        storageKey,
        contentType: type.contentType,
        sizeBytes: input.buffer.length,
        position: (existing._max.position ?? 0) + 1,
        uploadedById: actor.actorId,
      },
    });
  } catch (err) {
    await removeFile(storageKey); // don't leave a file no record points to
    throw err;
  }
  await recordAuditLogSafe({
    entityType: 'CatalogImage',
    entityId: image.id,
    event: 'CATALOG_IMAGE_ADDED',
    ...actor,
    after: { resortId: image.resortId, roomTypeId: image.roomTypeId },
  });
  return { id: image.id, url: (await signUrls([storageKey])).get(storageKey) ?? '' };
}

/** Moves a photo to the front, which makes it the cover. */
export async function makeCover(id: string, actor: Actor): Promise<void> {
  const image = await findImage(id);
  const first = await prisma.catalogImage.aggregate({
    where: { resortId: image.resortId, roomTypeId: image.roomTypeId },
    _min: { position: true },
  });
  if (first._min.position !== image.position) {
    await prisma.catalogImage.update({ where: { id }, data: { position: first._min.position! - 1 } });
  }
  await recordAuditLogSafe({ entityType: 'CatalogImage', entityId: id, event: 'CATALOG_IMAGE_SET_AS_COVER', ...actor });
}

export async function deleteImage(id: string, actor: Actor): Promise<void> {
  const image = await findImage(id);
  await prisma.catalogImage.delete({ where: { id } });
  await removeFile(image.storageKey);
  await recordAuditLogSafe({
    entityType: 'CatalogImage',
    entityId: id,
    event: 'CATALOG_IMAGE_DELETED',
    ...actor,
    before: { resortId: image.resortId, roomTypeId: image.roomTypeId },
  });
}

async function findImage(id: string) {
  const image = await prisma.catalogImage.findUnique({ where: { id } });
  if (!image) throw ApiError.notFound('Photo not found');
  return image;
}

async function removeFile(storageKey: string): Promise<void> {
  await getStorage()
    .delete(storageKey)
    .catch((err) => logger.error('[catalog] photo file not removed from storage', { storageKey, error: String(err) }));
}
