import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { getSmallPhoto } from './smallPhotos.service';

export const photosRouter = Router();

/**
 * @openapi
 * /catalog/photos/{width}/{key}:
 *   get:
 *     summary: A property or room photo made smaller (480, 960 or 1600 wide) — PUBLIC, like the photos on a shared room page
 *     tags: [Catalog]
 */
photosRouter.get(
  '/:width/*',
  asyncHandler(async (req, res) => {
    const params = req.params as Record<string, string>;
    const photo = await getSmallPhoto(params[0], Number(params.width));
    // A stored photo never changes: a new one gets a new name. The CDN keeps it too, so it is made once for everyone.
    res.set('Cache-Control', 'public, max-age=2592000, s-maxage=2592000, immutable').type('webp').send(photo);
  }),
);
