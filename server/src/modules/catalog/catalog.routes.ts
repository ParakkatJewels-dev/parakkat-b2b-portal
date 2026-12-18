import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { uploadImage } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { availabilityQuerySchema } from '../booking/booking.schema';
import * as catalogController from './catalog.controller';

export const catalogRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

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
 * /catalog/admin/overview:
 *   get: { summary: Admin read-only catalog of CRS resorts + room types, tags: [Catalog], security: [{ bearerAuth: [] }] }
 */
catalogRouter.get(
  '/admin/overview',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(catalogController.adminCatalog),
);

// --- Photos of properties and room types (portal only; never sent to the inventory source) ---
const admin = [authenticate, requireRole('ADMIN')] as const;
const imageBody = z.object({ resortId: z.string().min(1).max(100), roomTypeId: z.string().min(1).max(100).optional() });
const imageParams = z.object({ id: z.string().uuid() });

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
