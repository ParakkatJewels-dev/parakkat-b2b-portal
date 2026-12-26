import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { authenticate } from '../../middleware/auth';
import { accountLimiter } from '../../middleware/rateLimit';
import { requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';

/** One saved room category, with enough to show it even before the catalog loads. */
const itemSchema = z.object({
  resortId: z.string().trim().min(1).max(100),
  roomTypeId: z.string().trim().min(1).max(100),
  name: z.string().trim().max(120),
  resortName: z.string().trim().max(120),
  image: z.string().trim().max(1000).nullable(),
  /** Set when one room is saved rather than its whole category. */
  roomKey: z.string().trim().min(1).max(100).optional(),
  roomNumber: z.string().trim().max(40).optional(),
  savedAt: z.string().max(40),
});

const listSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(50),
  createdAt: z.string().max(40),
  items: z.array(itemSchema).max(100),
});

/** `recent` holds the last 10 room categories the user opened, newest first. */
const wishlistsSchema = z.object({ lists: z.array(listSchema).max(30), recent: z.array(itemSchema).max(10).optional() });
export type Wishlists = z.infer<typeof wishlistsSchema>;

/** Each agent's or agency's wishlists live in one settings row of their own: no table needed. */
const keyFor = (userId: string) => `wishlists:${userId}`;

async function load(userId: string): Promise<Wishlists> {
  const row = await prisma.systemSetting.findUnique({ where: { key: keyFor(userId) } });
  const parsed = wishlistsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : { lists: [] };
}

export const wishlistRouter = Router();
const own = [authenticate, accountLimiter, requireRole('AGENT', 'AGENCY')] as const;

wishlistRouter.get(
  '/',
  ...own,
  asyncHandler(async (req, res) => {
    res.json(await load(req.user!.id));
  }),
);

/** Saves the whole set of lists at once; the page always sends what it shows. */
wishlistRouter.put(
  '/',
  ...own,
  validate({ body: wishlistsSchema }),
  asyncHandler(async (req, res) => {
    const value = req.body as Wishlists;
    const json = value as unknown as Prisma.InputJsonObject;
    await prisma.systemSetting.upsert({ where: { key: keyFor(req.user!.id) }, create: { key: keyFor(req.user!.id), value: json }, update: { value: json } });
    res.json(value);
  }),
);
