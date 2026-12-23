import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { accountLimiter } from '../../middleware/rateLimit';
import { requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { getShare, missingSettings, reportsDelivery, shareRoom, type ShareRequest } from './roomShare.service';

export const whatsappRouter = Router();
whatsappRouter.use(authenticate, requireRole('ADMIN'));

const shareBody = z.object({
  shareId: z.string().uuid(),
  resortId: z.string().min(1).max(100),
  roomTypeId: z.string().min(1).max(100),
  room: z.string().min(1).max(20).optional(),
  to: z
    .string()
    .regex(/^[1-9]\d{7,14}$/, 'Enter the number with its country code')
    .refine((n) => !n.startsWith('91') || /^91[6-9]\d{9}$/.test(n), 'Enter a 10-digit mobile number'),
  mediaIds: z.array(z.string().min(1).max(500)).min(1).max(30),
  clientAgreed: z.literal(true),
});

/**
 * @openapi
 * /whatsapp/status:
 *   get: { summary: Whether WhatsApp Business is connected and which settings are missing — ADMIN, tags: [WhatsApp], security: [{ bearerAuth: [] }] }
 * /whatsapp/shares:
 *   post: { summary: Send a room's photos and videos to a guest as separate WhatsApp messages — ADMIN, tags: [WhatsApp], security: [{ bearerAuth: [] }] }
 * /whatsapp/shares/{id}:
 *   get: { summary: How far each message of a share is — ADMIN, tags: [WhatsApp], security: [{ bearerAuth: [] }] }
 */
whatsappRouter.get('/status', (_req, res) => {
  const missing = missingSettings();
  res.status(200).json({ ready: missing.length === 0, missing, reportsDelivery: reportsDelivery() });
});

whatsappRouter.post(
  '/shares',
  accountLimiter,
  validate({ body: shareBody }),
  asyncHandler(async (req, res) => {
    res.status(200).json({ items: await shareRoom(req.body as ShareRequest, { actorId: req.user!.id, actorRole: 'ADMIN' }) });
  }),
);

whatsappRouter.get(
  '/shares/:id',
  validate({ params: z.object({ id: z.string().uuid() }) }),
  asyncHandler(async (req, res) => {
    res.status(200).json({ items: await getShare(req.params.id as string) });
  }),
);
