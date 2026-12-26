import { Router, type Request } from 'express';
import type { ActorRole } from '@prisma/client';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { pageQueryShape, searchQuery } from '../../utils/paging';
import * as usersController from './users.controller';
import { createUser, deleteUser, listUsers, setUserStatus, updateUser } from './users.service';
import { ACTIVITY_CATEGORIES, ACTIVITY_ROLES, listActivity } from './activity';
import { strongPasswordSchema } from '../auth/passwordPolicy';

const roleEnum = z.enum(['ADMIN', 'SALES_MANAGER', 'SALES_EXECUTIVE', 'VERIFIER', 'AGENCY', 'AGENT']);
const listUsersQuery = z.object({
  ...pageQueryShape,
  search: searchQuery,
  role: roleEnum.optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});
const createUserBody = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  // The company phone number the user can be reached on, shown to agencies as their sales contact.
  phone: z.string().trim().regex(/^\+?[0-9][0-9 -]{8,16}[0-9]$/, 'Type a valid phone number'),
  role: roleEnum,
  agencyId: z.string().uuid().optional(),
  // Typed by the admin. Only a first password: the user
  // must change it at first sign-in, and the new one follows the full password policy.
  password: strongPasswordSchema,
});

export const usersRouter = Router();

usersRouter.get('/me', authenticate, asyncHandler(usersController.me));

/** Every login, for the admin's User Management page. */
usersRouter.get(
  '/',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: listUsersQuery }),
  asyncHandler(async (req, res) => {
    res.json(await listUsers(listUsersQuery.parse(req.query)));
  }),
);

const dayText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a yyyy-mm-dd date.');
const activityQuery = z.object({
  ...pageQueryShape,
  search: searchQuery,
  userId: z.string().uuid().optional(),
  role: z.enum(ACTIVITY_ROLES).optional(),
  category: z.enum(ACTIVITY_CATEGORIES).optional(),
  from: dayText.optional(),
  to: dayText.optional(),
});

/** The Activity Log: who did what in the portal, and when, in plain words. Full admins only. */
usersRouter.get(
  '/activity',
  authenticate,
  requireRole('ADMIN'),
  validate({ query: activityQuery }),
  asyncHandler(async (req, res) => {
    res.json(await listActivity(activityQuery.parse(req.query)));
  }),
);

/** Adds a login; the answer carries its first password, shown to the admin once. */
usersRouter.post(
  '/',
  authenticate,
  requireRole('ADMIN'),
  validate({ body: createUserBody }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await createUser(req.body, { actorId: req.user!.id, actorRole: req.user!.role as ActorRole }));
  }),
);

const userIdParams = z.object({ id: z.string().uuid() });
const updateUserBody = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().regex(/^\+?[0-9][0-9 -]{8,16}[0-9]$/, 'Type a valid phone number').optional(),
    role: z.enum(['ADMIN', 'SALES_MANAGER', 'SALES_EXECUTIVE']).optional(),
  })
  .refine((b) => b.name !== undefined || b.phone !== undefined || b.role !== undefined, 'Nothing to change.');
const actorOf = (req: Request) => ({ actorId: req.user!.id, actorRole: req.user!.role as ActorRole });

/** Changes the name, and for admins and sales staff the role. */
usersRouter.patch(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: userIdParams, body: updateUserBody }),
  asyncHandler(async (req, res) => {
    res.json(await updateUser(req.params.id, req.body, actorOf(req)));
  }),
);

/** Marks a login active or inactive. */
usersRouter.post(
  '/:id/status',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: userIdParams, body: z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }) }),
  asyncHandler(async (req, res) => {
    res.json(await setUserStatus(req.params.id, req.body.status, actorOf(req)));
  }),
);

usersRouter.delete(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: userIdParams }),
  asyncHandler(async (req, res) => {
    await deleteUser(req.params.id, actorOf(req));
    res.status(204).end();
  }),
);
