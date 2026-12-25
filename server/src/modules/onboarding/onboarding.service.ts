import type { AgencyApplication, ApplicationLifecycleState, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { generateRandomToken, sha256Hex, timingSafeEqual } from '../../utils/crypto';
import { logger } from '../../lib/logger';
import { recordAuditLogSafe } from '../audit/audit.service';
import { transitionApplication } from '../lifecycle/lifecycle.service';
import { initiateChecksForApplication } from '../verification/verification.service';
import { addToInbox, notify } from '../notifications/notification.service';
import { type DraftInput, submitApplicationSchema } from './onboarding.schema';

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

  // Shared details (name, GSTIN, PAN, phone, email) never block: agents of one agency share its PAN and
  // GSTIN, a family business shares a name. They are only flagged to the reviewer (possibleDuplicates).

  // A business proof (GST certificate or similar) is required before the team can verify the business.
  const proofCount = await prisma.document.count({ where: { applicationId: application.id } });
  if (proofCount === 0) {
    throw ApiError.badRequest('Please upload a business proof (GST certificate or registration proof) before submitting');
  }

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
  await addToInbox({
    audience: 'ADMIN',
    event: 'REGISTRATION_SUBMITTED',
    title: `New registration · ${submitted.legalName ?? 'Agency'}`,
    body: `Sent by ${submitted.repName ?? 'the agency'}. It is waiting for sales approval.`,
    entityType: 'AgencyApplication',
    entityId: submitted.id,
  });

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
export type DuplicateMatch = { field: string; value: string };
export type PossibleDuplicate = {
  /** What already exists: another registration, an agency, or a sign-in (agent, agency or staff). */
  kind: 'application' | 'agency' | 'user';
  id: string;
  /** For an application: its id. For an agency: the agency id. For a user: the agency it belongs to, if any. */
  applicationId: string | null;
  agencyId: string | null;
  legalName: string | null;
  lifecycleState: ApplicationLifecycleState | null;
  status: string | null;
  role: string | null;
  submittedAt: Date | null;
  /** Who it is, in words: 'Agency registration', 'Independent agent', 'Agent of Sunrise Tours', 'Staff login' … */
  type: string;
  /** The person behind it: name and designation or role. */
  person: string | null;
  email: string | null;
  phone: string | null;
  /** The details this registration shares with it, with the value, e.g. { field: 'Phone', value: '7560844748' }. */
  matches: DuplicateMatch[];
  /** Kept for older callers: the field names only. */
  matchedOn: string[];
};

/** A login in words: whose agent it is, or that it is staff. */
function userType(role: string, agency: { legalName: string; isIndependent: boolean } | null): string {
  if (role === 'AGENT') return agency ? `Agent of ${agency.legalName}` : 'Agent';
  if (role === 'AGENCY') return agency ? `${agency.isIndependent ? 'Independent agent' : 'Agency'} login · ${agency.legalName}` : 'Agency login';
  return 'Staff login';
}

/** The last 10 digits of an Indian number, so +91 75608 44748 and 7560844748 match. */
const phoneKey = (p: string | null | undefined) => {
  const digits = (p ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
};
const lower = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();

/**
 * Other registrations, agencies and sign-ins that share this registration's phone, email, name, GSTIN or PAN.
 * Only flags them for the reviewer (SOP: look into, do not merge). The registration's own agency and logins are left out.
 */
export async function possibleDuplicates(application: AgencyApplication): Promise<PossibleDuplicate[]> {
  const phones = [...new Set(
    [application.repMobile, application.businessContactPhone, application.whatsappNumber].map(phoneKey).filter((p): p is string => !!p),
  )];
  const emails = [...new Set([application.businessContactEmail, application.repEmail].map(lower).filter(Boolean))];
  const names = [...new Set([application.legalName, application.tradeName].map(lower).filter(Boolean))];
  const gstin = application.gstin?.trim().toUpperCase() || null;
  const pan = application.pan?.trim().toUpperCase() || null;
  const ci = 'insensitive' as const;

  const appOr: Prisma.AgencyApplicationWhereInput[] = [
    ...phones.flatMap((p) => [{ repMobile: { endsWith: p } }, { businessContactPhone: { endsWith: p } }, { whatsappNumber: { endsWith: p } }]),
    ...emails.flatMap((e) => [{ businessContactEmail: { equals: e, mode: ci } }, { repEmail: { equals: e, mode: ci } }]),
    ...names.flatMap((n) => [{ legalName: { equals: n, mode: ci } }, { tradeName: { equals: n, mode: ci } }]),
    ...(gstin ? [{ gstin }] : []),
    ...(pan ? [{ pan }] : []),
  ];
  const agencyOr: Prisma.AgencyWhereInput[] = [
    ...phones.map((p) => ({ contactPhone: { endsWith: p } })),
    ...emails.map((e) => ({ contactEmail: { equals: e, mode: ci } })),
    ...names.map((n) => ({ legalName: { equals: n, mode: ci } })),
    ...(gstin ? [{ gstin }] : []),
    ...(pan ? [{ pan }] : []),
  ];
  const userOr: Prisma.UserWhereInput[] = [
    ...emails.map((e) => ({ email: { equals: e, mode: ci } })),
    ...phones.map((p) => ({ phone: { endsWith: p } })),
  ];
  if (appOr.length === 0) return [];

  const own = await prisma.agency.findUnique({ where: { applicationId: application.id }, select: { id: true } });
  const [apps, agencies, users] = await Promise.all([
    prisma.agencyApplication.findMany({
      where: { id: { not: application.id }, lifecycleState: { not: 'DRAFT' }, OR: appOr },
      select: {
        id: true, legalName: true, tradeName: true, lifecycleState: true, gstin: true, pan: true, repMobile: true,
        businessContactPhone: true, whatsappNumber: true, businessContactEmail: true, repEmail: true, submittedAt: true,
        repName: true, repDesignation: true, isIndependent: true,
        agency: { select: { id: true } },
      },
      take: 10,
      orderBy: { createdAt: 'desc' },
    }),
    agencyOr.length
      ? prisma.agency.findMany({
          // An agency made from another registration already shows as that registration.
          where: { OR: agencyOr, ...(own && { id: { not: own.id } }), applicationId: null },
          select: {
            id: true, legalName: true, gstin: true, pan: true, contactEmail: true, contactPhone: true, status: true, createdAt: true,
            isIndependent: true, users: { where: { role: 'AGENCY' }, select: { name: true }, take: 1 },
          },
          take: 10,
        })
      : [],
    userOr.length
      ? prisma.user.findMany({
          where: { OR: userOr, ...(own && { NOT: { agencyId: own.id } }) },
          select: { id: true, email: true, phone: true, name: true, role: true, status: true, agencyId: true, designation: true, agency: { select: { legalName: true, isIndependent: true } } },
          take: 10,
        })
      : [],
  ]);

  const phoneMatch = (...values: (string | null | undefined)[]) => values.find((v) => { const k = phoneKey(v); return !!k && phones.includes(k); });
  const emailMatch = (...values: (string | null | undefined)[]) => values.find((v) => !!v && emails.includes(lower(v)));
  const nameMatch = (...values: (string | null | undefined)[]) => values.find((v) => !!v && names.includes(lower(v)));
  const build = (pairs: [string, string | null | undefined][]): DuplicateMatch[] =>
    pairs.filter((p): p is [string, string] => !!p[1]).map(([field, value]) => ({ field, value }));

  const out: PossibleDuplicate[] = [];
  for (const m of apps) {
    const matches = build([
      ['GSTIN', gstin && m.gstin === gstin ? m.gstin : null],
      ['PAN', pan && m.pan === pan ? m.pan : null],
      ['Phone', phoneMatch(m.repMobile, m.businessContactPhone, m.whatsappNumber)],
      ['Email', emailMatch(m.businessContactEmail, m.repEmail)],
      ['Name', nameMatch(m.legalName, m.tradeName)],
    ]);
    out.push({
      kind: 'application', id: m.id, applicationId: m.id, agencyId: m.agency?.id ?? null, legalName: m.legalName,
      type: m.isIndependent ? 'Independent agent registration' : 'Agency registration',
      person: [m.repName, m.repDesignation].filter(Boolean).join(' · ') || null,
      email: m.businessContactEmail ?? m.repEmail, phone: m.repMobile ?? m.businessContactPhone ?? m.whatsappNumber,
      lifecycleState: m.lifecycleState, status: null, role: null, submittedAt: m.submittedAt, matches, matchedOn: matches.map((x) => x.field),
    });
  }
  for (const a of agencies) {
    const matches = build([
      ['GSTIN', gstin && a.gstin === gstin ? a.gstin : null],
      ['PAN', pan && a.pan === pan ? a.pan : null],
      ['Phone', phoneMatch(a.contactPhone)],
      ['Email', emailMatch(a.contactEmail)],
      ['Name', nameMatch(a.legalName)],
    ]);
    out.push({
      kind: 'agency', id: a.id, applicationId: null, agencyId: a.id, legalName: a.legalName, lifecycleState: null,
      type: a.isIndependent ? 'Independent agent' : 'Agency', person: a.users[0]?.name ?? null, email: a.contactEmail, phone: a.contactPhone,
      status: a.status, role: null, submittedAt: a.createdAt, matches, matchedOn: matches.map((x) => x.field),
    });
  }
  for (const u of users) {
    // A login of an agency already listed above adds nothing new.
    if (u.agencyId && out.some((o) => o.agencyId === u.agencyId)) continue;
    const matches = build([['Email', emailMatch(u.email)], ['Phone', phoneMatch(u.phone)]]);
    out.push({
      kind: 'user', id: u.id, applicationId: null, agencyId: u.agencyId, legalName: u.name ?? u.email,
      type: userType(u.role, u.agency),
      person: [u.name, u.designation].filter(Boolean).join(' · ') || null, email: u.email, phone: u.phone,
      lifecycleState: null, status: u.status, role: u.role, submittedAt: null, matches, matchedOn: matches.map((x) => x.field),
    });
  }
  // GSTIN and PAN name one business for certain: those first.
  const weight = (d: PossibleDuplicate) => d.matches.some((m) => m.field === 'GSTIN' || m.field === 'PAN') ? 0 : 1;
  return out.sort((x, y) => weight(x) - weight(y));
}

/** How many possible duplicates each registration has: for the badges in the Pending Registrations list. */
export async function duplicateCounts(applications: AgencyApplication[]): Promise<Record<string, number>> {
  const counts = await Promise.all(
    applications.map(async (a) => [a.id, a.lifecycleState === 'DRAFT' ? 0 : (await possibleDuplicates(a)).length] as const),
  );
  return Object.fromEntries(counts);
}

/**
 * The public "check my application" lookup: the application number (PKT-XXXXXXXX) plus the email or mobile it was
 * registered with. Both must match, so a guessed number alone shows nothing. Any mismatch gives the same answer.
 */
export async function lookupApplicationStatus(number: string, contact: string) {
  const notFound = ApiError.notFound('No application matches this number and email or mobile.');
  const prefix = number.trim().toLowerCase().replace(/^pkt-?/, '');
  if (!/^[0-9a-f]{8}$/.test(prefix)) throw notFound;
  const matches = await prisma.agencyApplication.findMany({
    where: { id: { startsWith: prefix }, lifecycleState: { not: 'DRAFT' } },
    select: {
      id: true, legalName: true, lifecycleState: true, submittedAt: true,
      repEmail: true, businessContactEmail: true, repMobile: true, businessContactPhone: true, whatsappNumber: true,
    },
    take: 5,
  });
  const typed = contact.trim().toLowerCase();
  const typedPhone = phoneKey(typed);
  const found = matches.find(
    (m) =>
      [m.repEmail, m.businessContactEmail].some((e) => !!e && e.trim().toLowerCase() === typed) ||
      (!!typedPhone && [m.repMobile, m.businessContactPhone, m.whatsappNumber].some((p) => phoneKey(p) === typedPhone)),
  );
  if (!found) throw notFound;
  return {
    number: `PKT-${found.id.slice(0, 8).toUpperCase()}`,
    legalName: found.legalName,
    lifecycleState: found.lifecycleState,
    submittedAt: found.submittedAt,
  };
}
