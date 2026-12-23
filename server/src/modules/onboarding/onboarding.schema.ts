import { z } from 'zod';

// --- Field-level validators (Indian formats) ---
export const gstinSchema = z
  .string()
  .regex(
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
    'Invalid GSTIN format',
  );

export const panSchema = z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Invalid PAN format');

export const ifscSchema = z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC format');

/** Indian mobiles are stored as 10 digits; all others with their calling code, e.g. +971501234567. */
export const mobileSchema = z.string().regex(/^(?:[6-9]\d{9}|\+(?!91)[1-9]\d{6,14})$/, 'Invalid mobile number');

/** Loose enough for any country; checkPostalCode holds Indian addresses to a 6-digit PIN code. */
export const postalCodeSchema = z.string().regex(/^[A-Z0-9][A-Z0-9 -]{1,9}$/i, 'Invalid postal code');

const isIndian = (country?: string) => !country || country.toLowerCase() === 'india';

function checkPostalCode(data: { country?: string; postalCode?: string }, ctx: z.RefinementCtx): void {
  if (data.postalCode && isIndian(data.country) && !/^\d{6}$/.test(data.postalCode)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid postal code', path: ['postalCode'] });
  }
}

/** Onboarding SOP §1: the kinds of business an agency can be. */
export const BUSINESS_TYPES = ['PROPRIETOR', 'PARTNERSHIP', 'COMPANY', 'FREELANCER', 'OTHER'] as const;
export const CONTACT_CHANNELS = ['WHATSAPP', 'PHONE', 'EMAIL'] as const;
export const SEGMENTS = ['FIT', 'FAMILY', 'COUPLES', 'GROUPS', 'CORPORATE_MICE'] as const;
export const PRICE_SEGMENTS = ['BUDGET', 'PREMIUM', 'LUXURY'] as const;

const count = z.number().int().min(0).max(1_000_000);

/** Onboarding SOP §4: the agency's own estimate of its business. A proposed target, not a commitment. */
export const potentialSchema = z.object({
  monthlyBookings: count,
  munnarRoomNights: count,
  keralaPackages: count,
  averageBookingValue: z.number().min(0).max(100_000_000),
  partnerships: z.string().max(500),
  sourceMarkets: z.string().max(500),
  marketType: z.enum(['DOMESTIC', 'INTERNATIONAL', 'BOTH']),
  segments: z.array(z.enum(SEGMENTS)).max(SEGMENTS.length),
  priceSegments: z.array(z.enum(PRICE_SEGMENTS)).max(PRICE_SEGMENTS.length),
  preferredSeasons: z.string().max(300),
  expectedRoomNights: count,
}).partial();

export type Potential = z.infer<typeof potentialSchema>;

const thisYear = new Date().getFullYear();

// --- Draft (partial): every field optional so a draft can be filled incrementally ---
const draftFieldsSchema = z.object({
  tradeName: z.string().min(2).max(200),
  businessType: z.enum(BUSINESS_TYPES),
  whatsappNumber: mobileSchema,
  yearEstablished: z.number().int().min(1900).max(thisYear),
  website: z.string().max(300),
  socialProfile: z.string().max(300),
  googleProfile: z.string().max(300),
  branches: z.string().max(300),
  referralSource: z.string().max(300),
  preferredLanguage: z.string().max(100),
  preferredChannel: z.enum(CONTACT_CHANNELS),
  /** Ticked once the applicant has read the privacy notice; stored as the time they did. */
  privacyAccepted: z.boolean(),
  contactConsent: z.boolean(),
  potential: potentialSchema,
  legalName: z.string().min(2).max(200),
  gstin: gstinSchema,
  pan: panSchema,
  isIndependent: z.boolean().default(false),
  addressLine1: z.string().min(1).max(200),
  addressLine2: z.string().max(200),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(100),
  postalCode: postalCodeSchema,
  country: z.string().min(1).max(100),
  businessContactEmail: z.string().email(),
  businessContactPhone: mobileSchema,
  repName: z.string().min(2).max(200),
  repDesignation: z.string().min(1).max(100),
  repEmail: z.string().email(),
  repMobile: mobileSchema,
  // Opaque reference/token for Aadhaar eKYC — never the raw 12-digit number.
  repAadhaarRef: z.string().min(1).max(100),
  bankAccount: z.string().min(6).max(30),
  ifsc: ifscSchema,
  accountHolder: z.string().min(2).max(200),
});

/**
 * A blank field in a draft means "not filled in yet", the same as leaving it out. The registration
 * form sends "" for an untouched-then-cleared input, and for GSTIN whenever "independent agent" is
 * ticked; without this those blanks fail the format checks and the draft cannot be saved.
 *
 * Text is also trimmed: browser autofill and copy-paste often leave a space at either end, which
 * would otherwise fail the email, PIN code, phone and ID format checks.
 */
function dropBlankFields(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, field]) => [key, typeof field === 'string' ? field.trim() : field] as const)
      // null is how a resumed draft reports a field it has no value for yet.
      .filter(([, field]) => field !== '' && field !== null),
  );
}

export const draftInputSchema = z.preprocess(dropBlankFields, draftFieldsSchema.partial().superRefine(checkPostalCode));

export type DraftInput = z.infer<typeof draftInputSchema>;

/**
 * Submit: the quick registration of Onboarding SOP §1-2. Only who the agency is, who to talk to, and where it
 * is are needed. GSTIN, PAN and bank details are optional: a small agency without them is checked by hand,
 * never turned away. Aadhaar is not asked for.
 */
export const submitApplicationSchema = draftFieldsSchema.partial().extend({
  legalName: draftFieldsSchema.shape.legalName,
  tradeName: draftFieldsSchema.shape.tradeName,
  whatsappNumber: draftFieldsSchema.shape.whatsappNumber,
  businessType: draftFieldsSchema.shape.businessType,
  repName: draftFieldsSchema.shape.repName,
  repMobile: draftFieldsSchema.shape.repMobile,
  businessContactEmail: draftFieldsSchema.shape.businessContactEmail,
  addressLine1: draftFieldsSchema.shape.addressLine1,
  city: draftFieldsSchema.shape.city,
  state: draftFieldsSchema.shape.state,
  country: draftFieldsSchema.shape.country,
  privacyAccepted: z.literal(true, { errorMap: () => ({ message: 'Accept the privacy notice to submit' }) }),
}).superRefine((data, ctx) => {
  checkPostalCode(data, ctx);
  if (isIndian(data.country) && !data.postalCode) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Postal code is required for Indian addresses',
      path: ['postalCode'],
    });
  }
});

export type SubmitApplicationInput = z.infer<typeof submitApplicationSchema>;

export const applicationIdParamSchema = z.object({
  id: z.string().uuid(),
});
