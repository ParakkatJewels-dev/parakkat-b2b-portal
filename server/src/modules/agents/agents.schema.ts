import { z } from 'zod';
import { strongPasswordSchema } from '../auth/passwordPolicy';
import { CONTACT_CHANNELS, mobileSchema, panSchema, postalCodeSchema } from '../onboarding/onboarding.schema';

/** Address & profile and proofs & preferences of an agent: the same sections as the agency registration form. */
export const agentProfileSchema = z.object({
  addressLine1: z.string().max(200).optional(),
  addressLine2: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  postalCode: postalCodeSchema.optional(),
  country: z.string().max(100).optional(),
  website: z.string().max(300).optional(),
  socialProfile: z.string().max(300).optional(),
  pan: panSchema.optional(),
  referralSource: z.string().max(300).optional(),
  preferredLanguage: z.string().max(100).optional(),
  preferredChannel: z.enum(CONTACT_CHANNELS).optional(),
});

const permissions = z
  .object({
    canBook: z.boolean(),
    canCancel: z.boolean(),
    canModify: z.boolean(),
    canViewReports: z.boolean(),
  })
  .partial();

export const createAgentSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  phone: mobileSchema.optional(),
  whatsappNumber: mobileSchema.optional(),
  designation: z.string().max(100).optional(),
  profile: agentProfileSchema.optional(),
  password: strongPasswordSchema.optional(), // v3 §10.2 — policy-enforced when provided
  agencyId: z.string().uuid().optional(), // required only when an ADMIN creates
  permissions: permissions.optional(),
});

export const updateAgentSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    permissions: permissions.optional(),
  })
  .refine((v) => v.name !== undefined || v.permissions !== undefined, {
    message: 'Nothing to update',
  });

export const agentStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

/** A password chosen by staff for an agent (the same rule as for agency logins). */
export const agentPasswordSchema = z.object({ password: z.string().min(6, 'The password needs at least 6 characters.').max(100).optional() }).optional();

export const agentIdParamSchema = z.object({
  id: z.string().uuid(),
});

/** Per-property credit caps for an agent. A null limit removes the cap for that property. */
export const agentCreditLimitsSchema = z.object({
  limits: z
    .array(
      z.object({
        resortId: z.string().min(1).max(100),
        creditLimit: z.number().nonnegative().max(1_000_000_000_000).nullable(),
      }),
    )
    .max(500),
});
