import type { AgencyApplication, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { generateRandomToken, sha256Hex, timingSafeEqual } from '../../utils/crypto';
import { logger } from '../../lib/logger';
import { recordAuditLogSafe } from '../audit/audit.service';
import { transitionApplication } from '../lifecycle/lifecycle.service';
import { initiateChecksForApplication } from '../verification/verification.service';
import { notify } from '../notifications/notification.service';
import { type DraftInput, submitApplicationSchema } from './onboarding.schema';

/** Lifecycle states that mean an entity already has a live application/agency in the pipeline. */
const BLOCKING_STATES = [
  'VERIFICATION',
  'REVIEW',
  'APPROVED',
  'COMMERCIAL_CONFIGURATION',
  'ACTIVE',
] as const;

export interface CreatedDraft {
  application: AgencyApplication;
  // Returned exactly once; the applicant needs it (with the application id) to
  // resume, edit, upload to, and submit their draft. Only its hash is stored.
  resumeToken: string;
}

/**
 * A draft's fields as the database keeps them: the privacy tick becomes the time it was given (kept from the
 * first tick), and the booking estimate is stored as JSON.
 */
function toColumns(input: DraftInput, current?: AgencyApplication) {
  const { privacyAccepted, potential, ...rest } = input;
  return {
    ...rest,
    ...(privacyAccepted !== undefined && {
      privacyAcceptedAt: privacyAccepted ? (current?.privacyAcceptedAt ?? new Date()) : null,
    }),
    ...(potential !== undefined && { potential: potential as Prisma.InputJsonValue }),
  };
}

export async function createDraft(input: DraftInput): Promise<CreatedDraft> {
  const resumeToken = generateRandomToken();
  const application = await prisma.agencyApplication.create({
    data: {
      ...toColumns(input),
      resumeTokenHash: sha256Hex(resumeToken),
      lifecycleState: 'DRAFT',
    },
  });

  await recordAuditLogSafe({
    entityType: 'AgencyApplication',
    entityId: application.id,
    event: 'APPLICATION_DRAFT_CREATED',
    actorId: null,
    actorRole: 'APPLICANT',
  });

  return { application, resumeToken };
}

/** Loads an application and checks the resume token. Throws 401/404 on failure. */
export async function loadByResumeToken(
  applicationId: string,
  resumeToken: string,
): Promise<AgencyApplication> {
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId } });
  if (!application || !application.resumeTokenHash) {
    throw ApiError.notFound('Application not found');
  }
  if (!timingSafeEqual(sha256Hex(resumeToken), application.resumeTokenHash)) {
    throw ApiError.unauthorized('Invalid resume token');
  }
  return application;
}

export async function updateDraft(
  application: AgencyApplication,
  patch: DraftInput,
): Promise<AgencyApplication> {
  if (application.lifecycleState !== 'DRAFT') {
    throw ApiError.conflict('This application has already been submitted and can no longer be edited');
  }
  return prisma.agencyApplication.update({
    where: { id: application.id },
    // Blank fields are left out of a patch, so values that no longer apply have to be cleared here: the GSTIN
    // of someone switching to independent agent, and the postal code of an address moved to another country.
    data: {
      ...toColumns(patch, application),
      ...(patch.isIndependent && { gstin: null }),
      ...(patch.country && patch.country !== application.country && !patch.postalCode && { postalCode: null }),
    },
  });
}

/**
 * Refuses a second live application or agency with the same GSTIN or PAN: those name one business for certain.
 * Matching phones, emails and names only flag a possible duplicate for the reviewer (see possibleDuplicates),
 * because the SOP asks for those to be looked into, not merged or refused automatically.
 */
async function assertNoDuplicate(
  applicationId: string,
  gstin: string | undefined | null,
  pan: string | undefined | null,
): Promise<void> {
  const applicationConditions: Prisma.AgencyApplicationWhereInput[] = [];
  if (pan) applicationConditions.push({ pan });
  if (gstin) {
    applicationConditions.push({ gstin });
  }
  if (applicationConditions.length === 0) return;

  const dupApplication = await prisma.agencyApplication.findFirst({
    where: {
      id: { not: applicationId },
      lifecycleState: { in: [...BLOCKING_STATES] },
      OR: applicationConditions,
    },
  });
  if (dupApplication) {
    const conflictedField = dupApplication.pan === pan ? 'PAN' : 'GSTIN';
    throw ApiError.conflict(`An application for this ${conflictedField} is already in progress`);
  }

  const agencyConditions: Prisma.AgencyWhereInput[] = pan ? [{ pan }] : [];
  if (gstin) {
    agencyConditions.push({ gstin });
  }

  const dupAgency = await prisma.agency.findFirst({
    where: {
      OR: agencyConditions,
    },
  });
  if (dupAgency) {
    const conflictedField = dupAgency.pan === pan ? 'PAN' : 'GSTIN';
    throw ApiError.conflict(`An agency for this ${conflictedField} already exists`);
  }
}

/** Plain names for the fields a submission can miss, for the message the applicant sees. */
const FIELD_LABELS: Record<string, string> = {
  legalName: 'Legal business name',
  businessType: 'Business type',
  repName: 'Owner / contact name',
  repMobile: 'Mobile',
  businessContactEmail: 'Email',
  addressLine1: 'Address line 1',
  city: 'City',
  state: 'State',
  postalCode: 'Postal code',
  country: 'Country',
  gstin: 'GSTIN',
  pan: 'Business PAN',
  privacyAccepted: 'Privacy notice',
};

export async function submitApplication(
  application: AgencyApplication,
): Promise<AgencyApplication> {
  if (application.lifecycleState !== 'DRAFT') {
    throw ApiError.conflict('This application has already been submitted');
  }

  // Validate the persisted draft is complete and well-formed before it enters
  // the verification pipeline.
  const parsed = submitApplicationSchema.safeParse({
    legalName: application.legalName ?? undefined,
    tradeName: application.tradeName ?? undefined,
    whatsappNumber: application.whatsappNumber ?? undefined,
    businessType: application.businessType ?? undefined,
    privacyAccepted: !!application.privacyAcceptedAt,
    gstin: application.gstin ?? undefined,
    pan: application.pan ?? undefined,
    isIndependent: application.isIndependent,
    addressLine1: application.addressLine1 ?? undefined,
    addressLine2: application.addressLine2 ?? undefined,
    city: application.city ?? undefined,
    state: application.state ?? undefined,
    postalCode: application.postalCode ?? undefined,
    country: application.country ?? undefined,
    businessContactEmail: application.businessContactEmail ?? undefined,
    businessContactPhone: application.businessContactPhone ?? undefined,
    repName: application.repName ?? undefined,
    repDesignation: application.repDesignation ?? undefined,
    repEmail: application.repEmail ?? undefined,
    repMobile: application.repMobile ?? undefined,
    repAadhaarRef: application.repAadhaarRef ?? undefined,
    bankAccount: application.bankAccount ?? undefined,
    ifsc: application.ifsc ?? undefined,
    accountHolder: application.accountHolder ?? undefined,
  });

  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? '')))].filter(Boolean);
    throw ApiError.badRequest(`Please fill in or correct: ${fields.map((f) => FIELD_LABELS[f] ?? f).join(', ')}`, parsed.error);
  }

  await assertNoDuplicate(application.id, parsed.data.gstin, parsed.data.pan);

  // Route the state change through the single lifecycle module. Actor is the
  // public applicant (no User account yet).
  const submitted = await transitionApplication(
    application.id,
    'VERIFICATION',
    { actorId: null, actorRole: 'APPLICANT' },
    { data: { submittedAt: new Date() } },
  );

  const recipient = {
    email: submitted.businessContactEmail ?? submitted.repEmail,
    phone: submitted.repMobile,
  };
  await notify(
    { event: 'REGISTRATION_RECEIVED', applicationId: submitted.id, legalName: submitted.legalName },
    recipient,
    { entityType: 'AgencyApplication', entityId: submitted.id },
  );

  // Kick off Digio KYB/eKYC checks. Resilient — a failure here leaves the
  // application in VERIFICATION with checks re-initiable by an admin, rather
  // than failing the applicant's submit.
  try {
    await initiateChecksForApplication(submitted.id);
    await notify(
      { event: 'VERIFICATION_STARTED', applicationId: submitted.id, legalName: submitted.legalName },
      recipient,
      { entityType: 'AgencyApplication', entityId: submitted.id },
    );
  } catch (err) {
    logger.error('Failed to initiate verification checks after submit', {
      applicationId: submitted.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return submitted;
}

/** Other applications or agencies that share this one's phone, email, name or GSTIN: for the reviewer to look into. */
export async function possibleDuplicates(application: AgencyApplication) {
  const phones = [application.repMobile, application.businessContactPhone, application.whatsappNumber].filter(
    (p): p is string => !!p,
  );
  const emails = [application.businessContactEmail, application.repEmail].filter((e): e is string => !!e);
  const names = [application.legalName, application.tradeName].filter((n): n is string => !!n);
  const or: Prisma.AgencyApplicationWhereInput[] = [
    ...(phones.length ? [{ repMobile: { in: phones } }, { businessContactPhone: { in: phones } }] : []),
    ...(emails.length
      ? [
          { businessContactEmail: { in: emails, mode: 'insensitive' as const } },
          { repEmail: { in: emails, mode: 'insensitive' as const } },
        ]
      : []),
    ...names.map((n) => ({ legalName: { equals: n, mode: 'insensitive' as const } })),
    ...(application.gstin ? [{ gstin: application.gstin }] : []),
  ];
  if (or.length === 0) return [];
  const matches = await prisma.agencyApplication.findMany({
    where: { id: { not: application.id }, lifecycleState: { not: 'DRAFT' }, OR: or },
    select: {
      id: true, legalName: true, lifecycleState: true, gstin: true, repMobile: true, businessContactPhone: true,
      businessContactEmail: true, repEmail: true, submittedAt: true,
    },
    take: 10,
    orderBy: { createdAt: 'desc' },
  });
  const lower = (v: string | null) => (v ?? '').toLowerCase();
  return matches.map((m) => ({
    id: m.id,
    legalName: m.legalName,
    lifecycleState: m.lifecycleState,
    submittedAt: m.submittedAt,
    matchedOn: [
      ...(phones.some((p) => p === m.repMobile || p === m.businessContactPhone) ? ['phone'] : []),
      ...(emails.some((e) => lower(e) === lower(m.businessContactEmail) || lower(e) === lower(m.repEmail)) ? ['email'] : []),
      ...(names.some((n) => lower(n) === lower(m.legalName)) ? ['name'] : []),
      ...(application.gstin && application.gstin === m.gstin ? ['GSTIN'] : []),
    ],
  }));
}
