import { z } from 'zod';

/** Onboarding SOP §5: the agreed terms beyond the tier, as an admin sends them. */
export const contractSchema = z.object({
  creditPeriodDays: z.number().int().min(0).max(365).nullable().optional(),
  cancellationTerms: z.string().max(2000).nullable().optional(),
  relationshipManagerId: z.string().uuid().nullable().optional(),
  agreementVersion: z.string().max(50).nullable().optional(),
  contractValidUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});
