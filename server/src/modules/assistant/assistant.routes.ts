import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { assistantLimiter } from '../../middleware/rateLimit';
import { requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { chat, usesAi, type ChatMessage } from './assistant.service';

export const assistantRouter = Router();

// Agencies and agents get only their own price, bookings and money: see `ownOf`.
const everyone = [authenticate, requireRole('ADMIN', 'AGENCY', 'AGENT')] as const;

export const chatSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(8000) }))
    .min(1)
    .max(20)
    .refine((m) => m[0]?.role === 'user' && m[m.length - 1]?.role === 'user', 'The first and last message must be from the user'),
});

/**
 * @openapi
 * /assistant:
 *   get: { summary: Whether an AI service or the built-in assistant answers — ADMIN/AGENCY/AGENT, tags: [Assistant], security: [{ bearerAuth: [] }] }
 * /assistant/chat:
 *   post: { summary: Ask the assistant about rooms, prices, bookings and agencies (read-only) — ADMIN/AGENCY/AGENT, tags: [Assistant], security: [{ bearerAuth: [] }] }
 */
assistantRouter.get(
  '/',
  ...everyone,
  asyncHandler(async (req, res) => {
    res.status(200).json({ ai: usesAi(req.user!) });
  }),
);
assistantRouter.post(
  '/chat',
  ...everyone,
  assistantLimiter,
  validate({ body: chatSchema }),
  asyncHandler(async (req, res) => {
    res.status(200).json({ reply: await chat((req.body as { messages: ChatMessage[] }).messages, req.user!) });
  }),
);
