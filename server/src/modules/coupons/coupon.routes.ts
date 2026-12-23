import { Router, type Request } from 'express';
import type { ActorRole } from '@prisma/client';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { accountLimiter } from '../../middleware/rateLimit';
import { validate } from '../../middleware/validate';
import { ApiError } from '../../utils/apiError';
import { asyncHandler } from '../../utils/asyncHandler';
import { findCoupon, incentiveBookingList, incentiveBookings, incentiveSummary, setCoupon } from './coupon.service';

const userParams = z.object({ userId: z.string().uuid() });
const checkSchema = z.object({ code: z.string().trim().min(1).max(30) });

/** A full admin sees every sales agent; sales staff see only themselves. */
const isFullAdmin = (req: Request) => req.user!.role === 'ADMIN' && !req.user!.staffRole;

export const couponRouter = Router();

/** Sales agents, their coupon codes and what was booked with them. */
couponRouter.get(
  '/',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    res.json({ agents: await incentiveSummary(isFullAdmin(req) ? undefined : req.user!.id), canGenerate: isFullAdmin(req) });
  }),
);

/** Every booking made with a coupon code: all of them for a full admin, their own for sales staff. */
couponRouter.get(
  '/bookings',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    res.json({ bookings: await incentiveBookingList(isFullAdmin(req) ? undefined : req.user!.id) });
  }),
);

couponRouter.get(
  '/:userId/bookings',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: userParams }),
  asyncHandler(async (req, res) => {
    if (!isFullAdmin(req) && req.params.userId !== req.user!.id) throw ApiError.forbidden('You can see only your own bookings.');
    res.json({ bookings: await incentiveBookings(req.params.userId) });
  }),
);

/** Only a full admin gives a sales person a code they typed. */
couponRouter.put(
  '/:userId',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: userParams, body: z.object({ code: z.string().trim().min(1).max(30) }) }),
  asyncHandler(async (req, res) => {
    if (!isFullAdmin(req)) throw ApiError.forbidden('Only an admin can set coupon codes.');
    res.json(await setCoupon(req.params.userId, req.body.code, { actorId: req.user!.id, actorRole: req.user!.role as ActorRole }));
  }),
);

/** Agents learn only whether a code works: never whom it belongs to. */
couponRouter.post(
  '/check',
  authenticate,
  accountLimiter,
  requireRole('AGENT', 'AGENCY'),
  validate({ body: checkSchema }),
  asyncHandler(async (req, res) => {
    const coupon = await findCoupon(req.body.code);
    res.json({ valid: coupon !== null, code: coupon?.code ?? null });
  }),
);
