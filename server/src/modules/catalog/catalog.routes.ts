import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { uploadImage } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { availabilityQuerySchema } from '../booking/booking.schema';
import * as catalogController from './catalog.controller';
import { isGoogleMapsUrl } from './propertyDetails.service';
import { VIDEO_NAME, VIDEO_TYPES } from './videoFiles';

export const catalogRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
/** Also refuses a day such as 31 June, which Date.parse would move to 1 July. */
const realDate = dateStr.refine((d) => new Date(Date.parse(d) || 0).toISOString().startsWith(d), 'Not a real date');

/**
 * @openapi
 * /catalog/resorts:
 *   get:
 *     summary: List resorts (read-only from CRS) — AGENT/AGENCY
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.get(
  '/resorts',
  authenticate,
  requireRole('AGENT', 'AGENCY'),
  asyncHandler(catalogController.resorts),
);

/**
 * @openapi
 * /catalog/rooms:
 *   get:
 *     summary: Browse the room catalog without dates (indicative pricing) — AGENT/AGENCY
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.get(
  '/rooms',
  authenticate,
  requireRole('AGENT', 'AGENCY'),
  asyncHandler(catalogController.browse),
);

/**
 * @openapi
 * /catalog/room-numbers:
 *   get:
 *     summary: Every room number by room type, for the search box — ADMIN/AGENT/AGENCY
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.get('/room-numbers', authenticate, requireRole('ADMIN', 'AGENT', 'AGENCY'), asyncHandler(catalogController.roomNumbers));

/**
 * @openapi
 * /catalog/category-rooms:
 *   get:
 *     summary: The rooms of one room type by number, with photos and whether each is free tonight — AGENT/AGENCY
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.get(
  '/category-rooms',
  authenticate,
  requireRole('AGENT', 'AGENCY'),
  validate({ query: z.object({ resortId: z.string().min(1).max(100), roomTypeId: z.string().min(1).max(100) }) }),
  asyncHandler(catalogController.categoryRooms),
);

/**
 * @openapi
 * /catalog/shared-room:
 *   get:
 *     summary: Photos and videos of a room, or of a room type, for the guest it is shared with — PUBLIC, no prices
 *     tags: [Catalog]
 */
/**
 * @openapi
 * /catalog/showcase:
 *   get:
 *     summary: The properties, photos and room categories for the public landing page — PUBLIC, no prices
 *     tags: [Catalog]
 */
catalogRouter.get('/showcase', asyncHandler(catalogController.showcase));

catalogRouter.get(
  '/shared-room',
  validate({ query: z.object({ resortId: z.string().min(1).max(100), roomTypeId: z.string().min(1).max(100), room: z.string().min(1).max(20).optional() }) }),
  asyncHandler(catalogController.sharedRoom),
);

/**
 * @openapi
 * /catalog/availability:
 *   get:
 *     summary: Search room availability with the agency price (AGENT/AGENCY)
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.get(
  '/availability',
  authenticate,
  requireRole('AGENT', 'AGENCY'),
  validate({ query: availabilityQuerySchema }),
  asyncHandler(catalogController.availability),
);

/**
 * @openapi
 * /catalog/room-availability:
 *   get:
 *     summary: Live availability and agency price of one room type (AGENT/AGENCY)
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.get(
  '/room-availability',
  authenticate,
  requireRole('AGENT', 'AGENCY'),
  validate({ query: availabilityQuerySchema.extend({ roomTypeId: z.string().min(1) }) }),
  asyncHandler(catalogController.roomCheck),
);

/**
 * @openapi
 * /catalog/axis-rates:
 *   get:
 *     summary: Admin read-through of CRS rate plans, occupancy & restrictions
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.get(
  '/axis-rates',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: z.object({ resortId: z.string().optional(), checkIn: dateStr, checkOut: dateStr }) }),
  asyncHandler(catalogController.axisRates),
);

/**
 * @openapi
 * /catalog/admin/rate-card:
 *   get: { summary: Every season's prices by tier, and the prices for one date — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.get(
  '/admin/rate-card',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: z.object({ resortId: z.string().optional(), date: realDate }) }),
  asyncHandler(catalogController.rateCard),
);

/**
 * @openapi
 * /catalog/admin/overview:
 *   get: { summary: Admin read-only catalog of CRS resorts + room types, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.get(
  '/admin/overview',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(catalogController.adminCatalog),
);

/**
 * @openapi
 * /catalog/admin/quote:
 *   get: { summary: Room prices of every tier for a stay (read-only) — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.get(
  '/admin/quote',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: availabilityQuerySchema }),
  asyncHandler(catalogController.adminQuote),
);

const stayQuerySchema = z
  .object({ checkIn: dateStr, checkOut: dateStr })
  .refine((q) => {
    const nights = (Date.parse(q.checkOut) - Date.parse(q.checkIn)) / 86_400_000;
    return nights >= 1 && nights <= 31;
  }, 'Choose a stay of 1 to 31 nights');

/**
 * @openapi
 * /catalog/admin/room-status:
 *   get: { summary: Free and taken rooms per night from the allocation sheet (read-only) — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.get(
  '/admin/room-status',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: stayQuerySchema }),
  asyncHandler(catalogController.roomStatus),
);

/**
 * @openapi
 * /catalog/admin/allocation-chart:
 *   get: { summary: A tab of the allocation sheet with its colours and merged cells (read-only) — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.get(
  '/admin/allocation-chart',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: z.object({ tab: z.string().min(1).max(100).optional() }) }),
  asyncHandler(catalogController.allocationChart),
);

/**
 * @openapi
 * /catalog/admin/room-photos:
 *   get: { summary: Photos of single rooms (comma-separated room numbers) — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.get(
  '/admin/room-photos',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: z.object({ rooms: z.string().min(1).max(4000).transform((v) => v.split(',')) }) }),
  asyncHandler(catalogController.roomPhotos),
);

const admin = [authenticate, requireRole('ADMIN')] as const;

// --- Photos of properties and room types (portal only; never sent to the inventory source) ---
const imageBody = z.object({ resortId: z.string().min(1).max(100), roomTypeId: z.string().min(1).max(100).optional() });
const imageParams = z.object({ id: z.string().uuid() });

// --- Room types and rooms added in this portal (never sent to the sheet or the inventory source) ---
const price = z.number().int().min(1).max(1_000_000);
const tierPrices = z.object({ A: price, B: price, C: price });
const roomTypeBody = z.object({
  resortId: z.string().min(1).max(100).optional(),
  name: z.string().trim().min(2).max(60),
  maxGuests: z.number().int().min(1).max(20),
  prices: z.object({ weekday: tierPrices, weekend: tierPrices }).optional(),
});
const roomsBody = z.object({
  roomTypeId: z.string().min(1).max(100),
  codes: z.array(z.string().trim().min(1).max(20)).min(1).max(50),
  features: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
});
/** A form can only send text: the room numbers come with commas between them. */
const roomPhotoBody = z.object({ roomTypeId: roomsBody.shape.roomTypeId, codes: z.string().max(2000).transform((v) => v.split(',')).pipe(roomsBody.shape.codes) });
const roomVideoBody = roomsBody.pick({ roomTypeId: true, codes: true });
const factsBody = z.object({
  // Absent: stays as it is. Null: not known.
  rooms: z
    .array(z.object({ key: z.string().min(1).max(40), ac: z.boolean().nullable().optional(), view: z.string().trim().min(1).max(40).nullable().optional(), pets: z.boolean().nullable().optional() }).strict())
    .min(1)
    .max(200),
});
const addedParams = z.object({ id: z.string().min(1).max(100) });

/**
 * @openapi
 * /catalog/admin/room-types:
 *   post: { summary: Add a room type — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/room-types/{id}:
 *   delete: { summary: Remove a room type that was added in this portal — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/rooms:
 *   post: { summary: Add rooms to a room type — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/rooms/photos:
 *   post: { summary: Add one photo to rooms of a room type (multipart, field "file") — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/rooms/{id}:
 *   delete: { summary: Remove a room that was added in this portal — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.post('/admin/room-types', ...admin, validate({ body: roomTypeBody }), asyncHandler(catalogController.addRoomType));
catalogRouter.delete('/admin/room-types/:id', ...admin, validate({ params: addedParams }), asyncHandler(catalogController.removeRoomType));
catalogRouter.post('/admin/rooms', ...admin, validate({ body: roomsBody }), asyncHandler(catalogController.addRooms));
catalogRouter.put('/admin/rooms/facts', ...admin, validate({ body: factsBody }), asyncHandler(catalogController.setRoomFacts));
catalogRouter.post('/admin/rooms/photos', ...admin, uploadImage, validate({ body: roomPhotoBody }), asyncHandler(catalogController.addRoomPhoto));
catalogRouter.post('/admin/rooms/videos/upload', ...admin, validate({ body: roomVideoBody.extend({ contentType: z.enum(VIDEO_TYPES) }) }), asyncHandler(catalogController.startRoomVideo));
catalogRouter.post('/admin/rooms/videos', ...admin, validate({ body: roomVideoBody.extend({ video: z.string().regex(VIDEO_NAME) }) }), asyncHandler(catalogController.addRoomVideo));
catalogRouter.delete('/admin/rooms/:id', ...admin, validate({ params: addedParams }), asyncHandler(catalogController.removeRoom));

/**
 * @openapi
 * /catalog/admin/properties/{id}/details:
 *   put: { summary: Set the description, features and map link of a property — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/properties/{id}/videos/upload:
 *   post: { summary: Get a link to upload a video of a property to — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/properties/{id}/videos:
 *   post: { summary: Add an uploaded video to a property — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/properties/{id}/videos/{video}:
 *   delete: { summary: Delete a video of a property — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
const propertyBody = z.object({
  description: z.string().trim().max(1000),
  features: z.array(z.string().trim().min(1).max(60)).max(30),
  // Absent: stays as it is. Null: no map link.
  map: z.object({ label: z.string().trim().max(80), url: z.string().trim().max(1000).refine(isGoogleMapsUrl, 'Enter a Google Maps link') }).nullable().optional(),
});
const videoName = z.string().regex(VIDEO_NAME);
catalogRouter.put('/admin/properties/:id/details', ...admin, validate({ params: addedParams, body: propertyBody }), asyncHandler(catalogController.editProperty));
catalogRouter.post('/admin/properties/:id/videos/upload', ...admin, validate({ params: addedParams, body: z.object({ contentType: z.enum(VIDEO_TYPES) }) }), asyncHandler(catalogController.startVideo));
catalogRouter.post('/admin/properties/:id/videos', ...admin, validate({ params: addedParams, body: z.object({ video: videoName }) }), asyncHandler(catalogController.addVideo));
catalogRouter.delete('/admin/properties/:id/videos/:video', ...admin, validate({ params: addedParams.extend({ video: videoName }) }), asyncHandler(catalogController.deleteVideo));

// --- Season dates and prices (portal only) ---
const nights = z.object({ from: realDate, to: realDate });
/** A range that was shown is a year at most, plus any nights joined to it. */
const shownNights = nights.refine((d) => Date.parse(d.to) - Date.parse(d.from) <= 3 * 366 * 86_400_000, 'Too many nights');
const seasonDetails = z.object({ name: z.string().trim().min(2).max(40), base: z.enum(['OFF', 'SEASON', 'PEAK']), changePct: z.number().min(-50).max(200) }).strict();
const propertyId = z.string().min(1).max(100);
const seasonDatesBody = nights.extend({ resortId: propertyId, season: z.union([z.object({ id: z.string().min(1).max(100) }).strict(), seasonDetails]) });
const seasonBody = z.object({
  resortId: propertyId,
  was: z.array(shownNights).max(50),
  dates: z.array(shownNights).min(1, 'Keep at least one set of dates').max(50),
  restSeasonId: z.string().min(1).max(100).optional(),
  details: seasonDetails.optional(),
});
const seasonPricesBody = z.object({
  seasonId: z.string().min(1).max(100),
  roomTypeId: z.string().min(1).max(100),
  prices: z.object({ weekday: tierPrices, weekend: tierPrices }).nullable(),
});

/**
 * @openapi
 * /catalog/admin/season-dates:
 *   post: { summary: Put nights in a season, or in a new one — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/seasons/{id}:
 *   put: { summary: Change the dates of a season, and the name and price rule of one added in this portal — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 *   delete: { summary: Delete a season that was added in this portal — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 * /catalog/admin/season-prices:
 *   put: { summary: Set a room type's prices in a season, or go back to the standard ones — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.post('/admin/season-dates', ...admin, validate({ body: seasonDatesBody }), asyncHandler(catalogController.addSeasonDates));
catalogRouter.put('/admin/seasons/:id', ...admin, validate({ params: addedParams, body: seasonBody }), asyncHandler(catalogController.editSeason));
catalogRouter.delete('/admin/seasons/:id', ...admin, validate({ params: addedParams, query: z.object({ resortId: propertyId }) }), asyncHandler(catalogController.removeSeason));
catalogRouter.put('/admin/season-prices', ...admin, validate({ body: seasonPricesBody }), asyncHandler(catalogController.setSeasonPrices));

/**
 * @openapi
 * /catalog/images:
 *   post:
 *     summary: Add a photo to a property, or to a room type when roomTypeId is given (multipart, field "file") — ADMIN
 *     tags: [Catalog]
 *     security: [{ bearerAuth: [] }]
 */
catalogRouter.post('/images', ...admin, uploadImage, validate({ body: imageBody }), asyncHandler(catalogController.addImage));

/**
 * @openapi
 * /catalog/images/{id}/cover:
 *   post: { summary: Make a photo the cover — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.post('/images/:id/cover', ...admin, validate({ params: imageParams }), asyncHandler(catalogController.makeCover));

/**
 * @openapi
 * /catalog/images/{id}:
 *   delete: { summary: Delete a photo — ADMIN, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.delete('/images/:id', ...admin, validate({ params: imageParams }), asyncHandler(catalogController.deleteImage));
