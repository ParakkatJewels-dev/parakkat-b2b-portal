import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { requireOwnAgency, requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as agenciesController from './agencies.controller';
import { BUSINESS_TYPES, CONTACT_CHANNELS, gstinSchema, mobileSchema, panSchema, postalCodeSchema, potentialSchema } from '../onboarding/onboarding.schema';
import { pageQueryShape, searchQuery } from '../../utils/paging';
import { contractSchema } from '../commercial/contract.schema';
import { strongPasswordSchema } from '../auth/passwordPolicy';

import { uploadAgencyDocs } from '../../middleware/upload';

export const agenciesRouter = Router();

const listAgenciesQuerySchema = z.object({
  ...pageQueryShape,
  search: searchQuery,
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  type: z.enum(['standard', 'independent']).optional(),
});

/**
 * The form is sent as multipart (it can carry files), so every value arrives as text: blanks mean
 * "not given", and "true"/"false" are the independent-agent tick.
 */
function fromFormData(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, field]) => [key, typeof field === 'string' ? field.trim() : field] as const)
      .filter(([, field]) => field !== '' && field !== null)
      .map(([key, field]) => [key, field === 'true' ? true : field === 'false' ? false : field]),
  );
}

/**
 * Direct onboarding by the resort's staff: the same details as the agency's own registration form
 * (Onboarding SOP §1-4: contact, address, business potential, proofs and preferences).
 * GSTIN and PAN are optional, as on the registration form.
 */
const createAgencySchema = z.preprocess(fromFormData, z.object({
  legalName: z.string().min(2).max(200),
  tradeName: z.string().min(2).max(200).optional(),
  businessType: z.enum(BUSINESS_TYPES),
  repName: z.string().min(2).max(200),
  repDesignation: z.string().max(100).optional(),
  contactEmail: z.string().email(),
  contactPhone: mobileSchema,
  whatsappNumber: mobileSchema,
  addressLine1: z.string().min(1).max(200),
  addressLine2: z.string().max(200).optional(),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(100),
  postalCode: postalCodeSchema,
  country: z.string().min(1).max(100).default('India'),
  website: z.string().max(300).optional(),
  socialProfile: z.string().max(300).optional(),
  googleProfile: z.string().max(300).optional(),
  branches: z.string().max(300).optional(),
  yearEstablished: z.coerce.number().int().min(1900).max(new Date().getFullYear()).optional(),
  gstin: gstinSchema.optional(),
  pan: panSchema.optional(),
  referralSource: z.string().max(300).optional(),
  preferredLanguage: z.string().max(100).optional(),
  preferredChannel: z.enum(CONTACT_CHANNELS).optional(),
  tier: z.string().min(1, 'Select a tier.'),
  isIndependent: z.boolean().optional(),
  /** The first password, chosen in the form and emailed to the agency. */
  password: strongPasswordSchema,
  /** Sent as JSON text in the form data. */
  potential: z.preprocess((v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return undefined; } }, potentialSchema.optional()),
}));

/**
 * @openapi
 * /agencies:
 *   get:
 *     summary: List agencies (ADMIN/VERIFIER only)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.get(
  '/',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ query: listAgenciesQuerySchema }),
  asyncHandler(agenciesController.list),
);

/**
 * @openapi
 * /agencies:
 *   post:
 *     summary: Admin-create an agency directly (D7 exception path) (ADMIN)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.post(
  '/',
  authenticate,
  requireRole('ADMIN'),
  uploadAgencyDocs,
  validate({ body: createAgencySchema }),
  asyncHandler(agenciesController.create),
);

/**
 * @openapi
 * /agencies/me:
 *   get:
 *     summary: The signed-in agency's own profile, commercial terms and documents (AGENCY)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.get('/me', authenticate, requireRole('AGENCY'), asyncHandler(agenciesController.myProfile));

/**
 * @openapi
 * /agencies/me/resale-markup:
 *   get:
 *     summary: The agency's default resale markup % — agents read it to prefill bookings (AGENCY/AGENT)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.get(
  '/me/resale-markup',
  authenticate,
  requireRole('AGENCY', 'AGENT'),
  asyncHandler(agenciesController.getResaleMarkup),
);

/**
 * @openapi
 * /agencies/me/resale-markup:
 *   patch:
 *     summary: Set the agency's default resale markup % (B2B sell-price layer) (AGENCY)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.patch(
  '/me/resale-markup',
  authenticate,
  requireRole('AGENCY'),
  validate({ body: z.object({ resaleMarkupPct: z.number().min(0).max(500) }) }),
  asyncHandler(agenciesController.updateResaleMarkup),
);

/**
 * @openapi
 * /agencies/{id}/detail:
 *   get:
 *     summary: Rich admin view of an agency — profile, terms, users, docs, financials (ADMIN/VERIFIER)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.get(
  '/:id/detail',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  asyncHandler(agenciesController.getDetail),
);

/**
 * @openapi
 * /agencies/{id}:
 *   get:
 *     summary: Get an agency by id (ADMIN/VERIFIER, or AGENCY/AGENT for their own agency)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.get(
  '/:id',
  authenticate,
  requireOwnAgency((req) => req.params.id),
  asyncHandler(agenciesController.getById),
);

/**
 * @openapi
 * /agencies/{id}:
 *   patch:
 *     summary: Edit an agency's profile fields (ADMIN)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.patch(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z
      .object({
        legalName: z.string().min(2).max(200).optional(),
        gstin: gstinSchema.optional(),
        pan: panSchema.optional(),
        contactEmail: z.string().email().optional(),
        contactPhone: mobileSchema.optional(),
      })
      .refine((d) => Object.keys(d).length > 0, { message: 'No editable fields provided' }),
  }),
  asyncHandler(agenciesController.update),
);

/**
 * @openapi
 * /agencies/{id}/suspend:
 *   post:
 *     summary: Suspend an active agency — blocks transacting, reversible (ADMIN)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.post(
  '/:id/suspend',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(agenciesController.suspend),
);

/**
 * @openapi
 * /agencies/{id}/reactivate:
 *   post:
 *     summary: Reactivate a suspended agency (ADMIN)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.post(
  '/:id/reactivate',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(agenciesController.reactivate),
);

/**
 * @openapi
 * /agencies/{id}:
 *   delete:
 *     summary: Delete an agency with no financial history (ADMIN)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.delete(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(agenciesController.remove),
);

/**
 * @openapi
 * /agencies/{id}/commercial-config:
 *   post:
 *     summary: Update an agency's commercial configuration (ADMIN)
 *     tags: [Agencies]
 *     security: [{ bearerAuth: [] }]
 */
agenciesRouter.post(
  '/:id/commercial-config',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      tier: z.string().min(1),
      markupPct: z.number().min(0).max(100).optional(), // per-agency override
      contract: contractSchema.optional(),
    }),
  }),
  asyncHandler(agenciesController.updateCommercialConfig),
);
