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

// --- Draft (partial): every field optional so a draft can be filled incrementally ---
const draftFieldsSchema = z.object({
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

// --- Submit (full): all fields required and well-formed. addressLine2, gstin and postalCode conditionally optional. ---
export const submitApplicationSchema = draftFieldsSchema.extend({
  addressLine2: z.string().max(200).optional(),
  gstin: gstinSchema.optional(),
  postalCode: postalCodeSchema.optional(), // some countries have none
}).superRefine((data, ctx) => {
  checkPostalCode(data, ctx);
  if (isIndian(data.country) && !data.postalCode) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Postal code is required for Indian addresses',
      path: ['postalCode'],
    });
  }
  if (!data.isIndependent && !data.gstin) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'GSTIN is required for business agencies',
      path: ['gstin'],
    });
  }
});

export type SubmitApplicationInput = z.infer<typeof submitApplicationSchema>;

export const applicationIdParamSchema = z.object({
  id: z.string().uuid(),
});
