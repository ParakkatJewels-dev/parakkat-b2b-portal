import { getStorage } from '../../lib/storage';
import { ApiError } from '../../utils/apiError';

/** The widths a photo can be asked for in. A fixed few, so that every size is made once and then kept by browsers and the CDN. */
export const PHOTO_WIDTHS = [480, 960, 1600];

/**
 * Photos of properties, room types and rooms. The same storage holds the agencies' private documents,
 * so nothing else may ever be opened here.
 */
const PHOTO_KEY = /^catalog\/(rooms\/|room-uploads\/)?[\w-]+\.(jpg|jpeg|png|webp)$/;

export const isPhotoKey = (key: string) => PHOTO_KEY.test(key);

/** A catalogue photo made smaller, as WebP. A photo narrower than `width` keeps its size. */
export async function getSmallPhoto(key: string, width: number): Promise<Buffer> {
  if (!isPhotoKey(key) || !PHOTO_WIDTHS.includes(width)) throw ApiError.notFound('Photo not found');
  const url = (await getStorage().getSignedUrls([key], 60)).get(key);
  if (!url) throw ApiError.notFound('Photo not found');

  const original = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!original.ok) throw ApiError.serviceUnavailable('The photo could not be read');
  // Loaded here: only this route needs the image library.
  const { default: sharp } = await import('sharp');
  return sharp(Buffer.from(await original.arrayBuffer()))
    .rotate() // as the camera was held; the small copy does not carry that note
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();
}
