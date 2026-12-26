import { readChecklist } from '../review/reviewChecklist';
import { documentStorageKey } from '../../lib/storageKey';
import type { ActorRole, Prisma } from '@prisma/client';
import crypto from 'node:crypto';
import { getStorage } from '../../lib/storage';
import { prisma } from '../../lib/prisma';
import { broadcast } from '../../lib/realtime';
import { ApiError } from '../../utils/apiError';
import { type PageParams, containsText, pageSlice } from '../../utils/paging';
import { recordAuditLog, recordAuditLogSafe } from '../audit/audit.service';
import { transitionApplication } from '../lifecycle/lifecycle.service';
import { notify } from '../notifications/notification.service';
import { generateStrongPassword } from '../auth/passwordPolicy';
import { getIdentity } from '../../lib/identity';
import { logger } from '../../lib/logger';
import { env } from '../../config/env';
import { getTierPreset } from '../commercial/tiers';
import { resolveCommercialTerms } from '../commercial/commercial.mapping';

interface Actor {
  actorId: string;
  actorRole: ActorRole;
}

export interface CreateAgencyInput {
  legalName: string;
  gstin?: string;
  pan?: string;
  contactEmail: string;
  contactPhone: string;
  tier: string;
  isIndependent?: boolean;
  /** The other details of the registration form, kept on the agency's application record. */
  tradeName?: string;
  businessType?: string;
  repName?: string;
  repDesignation?: string;
  whatsappNumber?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  website?: string;
  socialProfile?: string;
  googleProfile?: string;
  branches?: string;
  yearEstablished?: number;
  referralSource?: string;
  preferredLanguage?: string;
  preferredChannel?: string;
  /** Business potential (SOP §4), as on the registration form. */
  potential?: Record<string, unknown>;
}

export interface AgencyDocsInput {
  registrationProof?: { buffer: Buffer; originalname: string; mimetype: string };
  addressProof?: { buffer: Buffer; originalname: string; mimetype: string };
  otherProof?: { buffer: Buffer; originalname: string; mimetype: string };
  /** Every uploaded file with its type, when several were sent. */
  all?: { docType: 'REGISTRATION_PROOF' | 'ADDRESS_PROOF' | 'OTHER'; buffer: Buffer; originalname: string; mimetype: string }[];
}

/**
 * Admin-initiated agency creation (Decision D7 exception path) — bypasses
 * self-service onboarding to create an already-active agency directly.
 */
export async function createAgency(
  input: CreateAgencyInput,
  docs: AgencyDocsInput,
  actor: Actor,
) {
  const preset = getTierPreset(input.tier);
  if (!preset) {
    throw ApiError.badRequest(`Unknown tier: ${input.tier}`);
  }
  const terms = resolveCommercialTerms(preset);

  // The agency user's Auth login is created before the transaction (a network call must not eat
  // into its time limit). If the transaction then fails, the login is removed again below.
  const agencyUserEmail = input.contactEmail;
  const existingUser = await prisma.user.findUnique({ where: { email: agencyUserEmail }, select: { id: true } });
  const tempPassword = existingUser ? '' : generateStrongPassword(14);
  const login = existingUser ? null : await getIdentity().createUser({ email: agencyUserEmail, password: tempPassword });

  const { agency, temporaryPassword } = await prisma.$transaction(async (tx) => {
    // 1. Create the dummy/linked AgencyApplication record
    const app = await tx.agencyApplication.create({
      data: {
        legalName: input.legalName,
        gstin: input.gstin || null,
        pan: input.pan || null,
        businessContactEmail: input.contactEmail,
        businessContactPhone: input.contactPhone,
        isIndependent: !!input.isIndependent,
        tradeName: input.tradeName,
        businessType: input.businessType,
        repName: input.repName,
        repDesignation: input.repDesignation,
        repMobile: input.contactPhone,
        repEmail: input.contactEmail,
        whatsappNumber: input.whatsappNumber,
        addressLine1: input.addressLine1,
        addressLine2: input.addressLine2,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        country: input.country,
        website: input.website,
        socialProfile: input.socialProfile,
        googleProfile: input.googleProfile,
        branches: input.branches,
        yearEstablished: input.yearEstablished,
        referralSource: input.referralSource,
        preferredLanguage: input.preferredLanguage,
        preferredChannel: input.preferredChannel,
        lifecycleState: 'ACTIVE',
        submittedAt: new Date(),
        decidedAt: new Date(),
        decision: 'APPROVED',
      },
    });

    // 2. Create the Agency record
    const createdAgency = await tx.agency.create({
      data: {
        applicationId: app.id,
        legalName: input.legalName,
        gstin: input.gstin || '',
        pan: input.pan || '',
        isIndependent: !!input.isIndependent,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        status: 'ACTIVE',
        activatedAt: new Date(),
      },
    });

    // 3. Create default CommercialConfiguration
    await tx.commercialConfiguration.create({
      data: {
        agencyId: createdAgency.id,
        tier: input.tier.toUpperCase(),
        paymentMode: terms.paymentMode,
        creditLimit: terms.creditLimit,
        paymentTerms: terms.paymentTerms,
        markupPct: terms.markupPct,
        effectiveFrom: new Date(),
        updatedById: actor.actorId,
        isCurrent: true,
      },
    });

    // 4. Upload KYC documents if provided
    if (docs.registrationProof) {
      const file = docs.registrationProof;
      const checksum = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const storageKey = documentStorageKey('applications', app.id, file.originalname);
      await getStorage().put(storageKey, file.buffer, file.mimetype);
      await tx.document.create({
        data: {
          applicationId: app.id,
          agencyId: createdAgency.id,
          docType: 'REGISTRATION_PROOF',
          storageKey,
          checksum,
          status: 'UPLOADED',
          uploadedById: actor.actorId,
          fileName: file.originalname,
          contentType: file.mimetype,
        },
      });
    }

    if (docs.addressProof) {
      const file = docs.addressProof;
      const checksum = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const storageKey = documentStorageKey('applications', app.id, file.originalname);
      await getStorage().put(storageKey, file.buffer, file.mimetype);
      await tx.document.create({
        data: {
          applicationId: app.id,
          agencyId: createdAgency.id,
          docType: 'ADDRESS_PROOF',
          storageKey,
          checksum,
          status: 'UPLOADED',
          uploadedById: actor.actorId,
          fileName: file.originalname,
          contentType: file.mimetype,
        },
      });
    }

    // 5. Create the initial agency user (role = AGENCY)
    if (login) {
      const user = await tx.user.create({
        data: {
          id: login.id,
          email: agencyUserEmail,
          passwordHash: login.passwordHash,
          name: input.repName,
          role: 'AGENCY',
          agencyId: createdAgency.id,
          mustChangePassword: true,
        },
      });
      await recordAuditLog({
        entityType: 'User',
        entityId: user.id,
        event: 'AGENCY_USER_CREATED',
        actorId: actor.actorId,
        actorRole: actor.actorRole,
        after: { email: agencyUserEmail, agencyId: createdAgency.id },
      }, tx);
    }

    // 6. Record the agency creation audit log
    await recordAuditLog({
      entityType: 'Agency',
      entityId: createdAgency.id,
      event: 'AGENCY_CREATED_BY_ADMIN',
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      after: { legalName: createdAgency.legalName, gstin: createdAgency.gstin, tier: input.tier },
    }, tx);

    return { agency: createdAgency, temporaryPassword: tempPassword || undefined };
  }).catch(async (error: unknown) => {
    if (login) {
      await getIdentity().deleteUser(login.id).catch((cleanupError: unknown) =>
        logger.error('Could not remove the login of an agency that failed to save', { userId: login.id, cleanupError }),
      );
    }
    throw error;
  });

  // 5. Send notification with credentials
  if (temporaryPassword) {
    await notify(
      { event: 'AGENCY_ACTIVATED', loginUrl: env.APP_BASE_URL, temporaryPassword },
      { email: agency.contactEmail, phone: agency.contactPhone },
      { entityType: 'Agency', entityId: agency.id },
    );
  }

  await broadcast(['agencies']);
  return agency;
}

/**
 * Hard-deletes an agency — only when it has no financial history (bookings,
 * invoices, payments), so nothing traceable is orphaned. Removes its users and
 * commercial configs in the same transaction.
 */
export async function deleteAgency(agencyId: string, actor: Actor) {
  const agency = await prisma.agency.findUnique({ where: { id: agencyId } });
  if (!agency) throw ApiError.notFound('Agency not found');

  const [bookings, invoices, payments] = await Promise.all([
    prisma.booking.count({ where: { agencyId } }),
    prisma.invoice.count({ where: { agencyId } }),
    prisma.payment.count({ where: { agencyId } }),
  ]);
  if (bookings > 0 || invoices > 0 || payments > 0) {
    throw ApiError.conflict('Cannot delete an agency that has bookings, invoices, or payments');
  }

  const users = await prisma.user.findMany({ where: { agencyId }, select: { id: true } });
  await prisma.$transaction(async (tx) => {
    await tx.user.deleteMany({ where: { agencyId } });
    await tx.document.updateMany({ where: { agencyId }, data: { agencyId: null } });
    // commercialConfigurations cascade on agency delete.
    await tx.agency.delete({ where: { id: agencyId } });
  });
  // Best effort, one by one: a login left behind grants nothing (sign-in needs a portal user) and
  // is logged for cleanup; it must not stop the rest or the audit entry.
  for (const user of users) {
    await getIdentity().deleteUser(user.id).catch((error: unknown) =>
      logger.error('Could not remove the login of a deleted agency user', { userId: user.id, agencyId, error }),
    );
  }
  await recordAuditLogSafe({
    entityType: 'Agency',
    entityId: agencyId,
    event: 'AGENCY_DELETED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    before: { legalName: agency.legalName },
  });
  await broadcast(['agencies'], { agencyId });
  return { deleted: true };
}

export interface ListAgenciesParams extends PageParams {
  search?: string;
  status?: 'ACTIVE' | 'SUSPENDED';
  type?: 'standard' | 'independent';
}

export async function listAgencies(params: ListAgenciesParams) {
  const { page, pageSize, search, status, type } = params;
  const text = search && containsText(search);
  const where: Prisma.AgencyWhereInput = {
    status,
    isIndependent: type && type === 'independent',
    ...(text && { OR: [{ legalName: text }, { gstin: text }, { contactEmail: text }, { contactPhone: text }] }),
  };
  const [items, total] = await Promise.all([
    prisma.agency.findMany({
      where,
      ...pageSlice(params),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        application: { select: { tradeName: true, repName: true, repDesignation: true, reviewChecklist: true, decidedBy: { select: { name: true, email: true } } } },
        relationshipManager: { select: { name: true, email: true } },
      },
    }),
    prisma.agency.count({ where }),
  ]);
  // Who approved it: its sales contact, else the sales executive who verified it, else who decided the registration.
  const rows = items.map(({ application, relationshipManager, ...agency }) => {
    const { reviewChecklist, decidedBy, ...app } = application ?? { reviewChecklist: null, decidedBy: null };
    const person = relationshipManager ?? decidedBy;
    const approvedBy = relationshipManager?.name || readChecklist(reviewChecklist).SALES_VERIFIED?.byName || person?.name || person?.email || null;
    return { ...agency, application: application ? app : null, approvedBy };
  });
  return { items: rows, total, page, pageSize };
}

export async function getAgencyById(id: string) {
  const agency = await prisma.agency.findUnique({
    where: { id },
    include: { commercialConfigurations: { where: { isCurrent: true } } },
  });
  if (!agency) {
    throw ApiError.notFound('Agency not found');
  }
  return agency;
}

/** An agency's own profile + current commercial terms + KYC documents (AGENCY self-view). */
export async function getMyAgencyProfile(agencyId: string) {
  const agency = await prisma.agency.findUniqueOrThrow({
    where: { id: agencyId },
    select: {
      id: true,
      legalName: true,
      gstin: true,
      pan: true,
      isIndependent: true,
      status: true,
      contactEmail: true,
      contactPhone: true,
      defaultResaleMarkupPct: true,
      activatedAt: true,
      createdAt: true,
      commercialConfigurations: {
        where: { isCurrent: true },
        take: 1,
        select: { tier: true, paymentMode: true, creditLimit: true, paymentTerms: true, markupPct: true },
      },
      documents: {
        select: { id: true, docType: true, fileName: true, status: true, uploadedAt: true },
        orderBy: { uploadedAt: 'desc' },
      },
    },
  });
  const { commercialConfigurations, ...rest } = agency;
  return { ...rest, commercial: commercialConfigurations[0] ?? null };
}

/** B2B resale layer — read the default markup (agents need it to prefill the booking form). */
export async function getMyResaleMarkup(agencyId: string) {
  return prisma.agency.findUniqueOrThrow({
    where: { id: agencyId },
    select: { id: true, defaultResaleMarkupPct: true },
  });
}

/**
 * B2B resale layer — the agency sets the default markup % applied on top of its
 * buy price to make the customer-facing sell price (overridable per booking).
 */
export async function updateMyResaleMarkup(agencyId: string, resaleMarkupPct: number) {
  const agency = await prisma.agency.update({
    where: { id: agencyId },
    data: { defaultResaleMarkupPct: resaleMarkupPct },
    select: { id: true, defaultResaleMarkupPct: true },
  });
  return agency;
}

/**
 * Rich admin view of a single agency: profile, current commercial terms, its
 * users and KYC documents, plus a financial roll-up (bookings, invoiced, paid,
 * outstanding AR). Backs the admin agency detail page.
 */
export async function getAgencyDetail(id: string) {
  const agency = await prisma.agency.findUnique({
    where: { id },
    include: {
      commercialConfigurations: { where: { isCurrent: true }, take: 1 },
      users: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          canBook: true,
          canCancel: true,
          canModify: true,
          canViewReports: true,
          createdAt: true,
          phone: true,
          designation: true,
        },
      },
      // The registration it came from: address, representative, profile and the documents uploaded there.
      application: {
        select: {
          tradeName: true, businessType: true, yearEstablished: true, website: true, socialProfile: true,
          googleProfile: true, branches: true, referralSource: true, preferredLanguage: true, preferredChannel: true,
          whatsappNumber: true, businessContactEmail: true, businessContactPhone: true,
          addressLine1: true, addressLine2: true, city: true, state: true, postalCode: true, country: true,
          repName: true, repDesignation: true, repEmail: true, repMobile: true,
          potential: true, reviewChecklist: true, submittedAt: true, privacyAcceptedAt: true, contactConsent: true, decidedAt: true, lifecycleState: true,
          documents: {
            orderBy: { uploadedAt: 'desc' },
            select: { id: true, docType: true, status: true, fileName: true, uploadedAt: true },
          },
        },
      },
      documents: {
        orderBy: { uploadedAt: 'desc' },
        select: {
          id: true,
          docType: true,
          status: true,
          fileName: true,
          uploadedAt: true,
        },
      },
    },
  });
  if (!agency) {
    throw ApiError.notFound('Agency not found');
  }

  const [bookings, invoiceAgg, paymentAgg] = await Promise.all([
    prisma.booking.count({ where: { agencyId: id } }),
    prisma.invoice.aggregate({
      where: { agencyId: id },
      _sum: { amount: true, amountPaid: true },
      _count: true,
    }),
    prisma.payment.aggregate({
      where: { agencyId: id, direction: 'INBOUND', status: 'SUCCEEDED' },
      _sum: { amount: true },
    }),
  ]);

  const invoiced = Number(invoiceAgg._sum.amount ?? 0);
  const settled = Number(invoiceAgg._sum.amountPaid ?? 0);

  const stats = {
    bookings,
    invoices: invoiceAgg._count,
    invoiced,
    paid: Number(paymentAgg._sum.amount ?? 0),
    outstanding: Math.max(0, invoiced - settled),
  };

  const relationshipManager = agency.relationshipManagerId
    ? await prisma.user.findUnique({ where: { id: agency.relationshipManagerId }, select: { id: true, name: true, email: true } })
    : null;

  // One list of documents, whether uploaded at registration or added to the agency later.
  const { application, ...rest } = agency;
  const seen = new Set(agency.documents.map((d) => d.id));
  const documents = [...agency.documents, ...(application?.documents ?? []).filter((d) => !seen.has(d.id))];
  const checklist = (application?.reviewChecklist ?? {}) as {
    TIER?: { tier: string; byName: string | null; at: string } | null;
    SALES_VERIFIED?: { byName: string | null; at: string } | null;
  };
  const profile = application
    ? {
        ...application,
        documents: undefined,
        reviewChecklist: undefined,
        chosenTier: checklist.TIER ?? null,
        salesVerified: checklist.SALES_VERIFIED ?? null,
      }
    : null;

  return { ...rest, documents, profile, stats, monitoring: await agencyMonitoring(id), relationshipManager };
}

/** Booking states that never became a stay: left out of room nights and revenue. */
const NOT_A_STAY = ['DRAFT', 'AWAITING_PAYMENT', 'CANCELLED', 'EXPIRED'] as const;

/**
 * Onboarding SOP §8: how an agency is doing, for tier reviews and spotting inactive partners. Revenue is
 * what the agency pays (its net price), over bookings that were not cancelled or left unpaid.
 */
export async function agencyMonitoring(agencyId: string) {
  const since90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const [made, cancelled, stays, last, recent] = await Promise.all([
    prisma.booking.count({ where: { agencyId, state: { notIn: ['DRAFT', 'EXPIRED'] } } }),
    prisma.booking.count({ where: { agencyId, state: 'CANCELLED' } }),
    prisma.booking.aggregate({
      where: { agencyId, state: { notIn: [...NOT_A_STAY] } },
      _sum: { nights: true, agencyPrice: true },
      _count: true,
    }),
    prisma.booking.findFirst({ where: { agencyId, state: { notIn: ['DRAFT'] } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.booking.count({ where: { agencyId, state: { notIn: ['DRAFT', 'EXPIRED'] }, createdAt: { gte: since90 } } }),
  ]);
  const roomNights = stays._sum.nights ?? 0;
  const netRevenue = Number(stays._sum.agencyPrice ?? 0);
  return {
    bookings: made,
    confirmedBookings: stays._count,
    roomNights,
    netRevenue,
    averageDailyRate: roomNights > 0 ? Math.round(netRevenue / roomNights) : 0,
    cancellationPct: made > 0 ? Math.round((cancelled / made) * 1000) / 10 : 0,
    bookingsLast90Days: recent,
    lastBookingAt: last?.createdAt ?? null,
  };
}

export interface UpdateAgencyInput {
  legalName?: string;
  gstin?: string;
  pan?: string;
  contactEmail?: string;
  contactPhone?: string;
}

/**
 * Admin edit of an agency's core profile fields. Commercial terms and status
 * have their own dedicated endpoints; this only touches identity/contact data.
 */
export async function updateAgency(
  agencyId: string,
  input: UpdateAgencyInput,
  actor: Actor,
) {
  const agency = await prisma.agency.findUnique({ where: { id: agencyId } });
  if (!agency) throw ApiError.notFound('Agency not found');

  const data: UpdateAgencyInput = {};
  for (const key of ['legalName', 'gstin', 'pan', 'contactEmail', 'contactPhone'] as const) {
    if (input[key] !== undefined) data[key] = input[key];
  }
  if (Object.keys(data).length === 0) {
    throw ApiError.badRequest('No editable fields provided');
  }

  const updated = await prisma.agency.update({ where: { id: agencyId }, data });
  await recordAuditLogSafe({
    entityType: 'Agency',
    entityId: agencyId,
    event: 'AGENCY_UPDATED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    before: {
      legalName: agency.legalName,
      gstin: agency.gstin,
      pan: agency.pan,
      contactEmail: agency.contactEmail,
      contactPhone: agency.contactPhone,
    },
    after: data as Record<string, string>,
  });
  await broadcast(['agencies'], { agencyId });
  return updated;
}

/** Onboarding SOP §5: the agreed terms beyond the tier. A field left out is left as it is. */
export interface ContractTerms {
  creditPeriodDays?: number | null;
  cancellationTerms?: string | null;
  relationshipManagerId?: string | null;
  agreementVersion?: string | null;
  contractValidUntil?: string | null;
}

/** Saves the relationship manager and contract details kept on the agency itself. */
export async function saveAgencyContract(agencyId: string, contract: ContractTerms): Promise<void> {
  if (contract.relationshipManagerId) {
    const manager = await prisma.user.findUnique({ where: { id: contract.relationshipManagerId } });
    if (!manager || manager.role !== 'ADMIN') throw ApiError.badRequest('Choose a Parakkat staff member as relationship manager');
  }
  const data = {
    ...(contract.relationshipManagerId !== undefined && { relationshipManagerId: contract.relationshipManagerId }),
    ...(contract.agreementVersion !== undefined && { agreementVersion: contract.agreementVersion || null }),
    ...(contract.contractValidUntil !== undefined && {
      contractValidUntil: contract.contractValidUntil ? new Date(contract.contractValidUntil + 'T00:00:00.000Z') : null,
    }),
  };
  if (Object.keys(data).length > 0) await prisma.agency.update({ where: { id: agencyId }, data });
}

export async function updateAgencyCommercialConfig(
  agencyId: string,
  tier: string,
  actor: Actor,
  overrides?: { markupPct?: number },
  contract: ContractTerms = {},
) {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    include: { commercialConfigurations: { where: { isCurrent: true }, take: 1 } },
  });
  if (!agency) throw ApiError.notFound('Agency not found');
  const previous = agency.commercialConfigurations[0];
  await saveAgencyContract(agencyId, contract);

  const preset = getTierPreset(tier);
  if (!preset) {
    throw ApiError.badRequest(`Unknown tier: ${tier}`);
  }
  const terms = resolveCommercialTerms(preset);

  // v4 §1 — per-agency markup override ("personal bias"): the effective markup is
  // the tier default unless the admin sets an explicit per-agency value.
  const markupPct = overrides?.markupPct ?? terms.markupPct;
  if (markupPct < 0 || markupPct > 100) {
    throw ApiError.badRequest('Markup must be between 0 and 100%');
  }

  const configuration = await prisma.$transaction(async (tx) => {
    await tx.commercialConfiguration.updateMany({
      where: { agencyId, isCurrent: true },
      data: { isCurrent: false },
    });
    const created = await tx.commercialConfiguration.create({
      data: {
        agencyId,
        tier: tier.toUpperCase(),
        paymentMode: terms.paymentMode,
        creditLimit: terms.creditLimit,
        paymentTerms: terms.paymentTerms,
        markupPct,
        // Terms not changed here carry over from the version before.
        creditPeriodDays:
          terms.paymentMode === 'CREDIT'
            ? contract.creditPeriodDays !== undefined ? contract.creditPeriodDays : (previous?.creditPeriodDays ?? null)
            : null,
        cancellationTerms:
          contract.cancellationTerms !== undefined ? contract.cancellationTerms || null : (previous?.cancellationTerms ?? null),
        effectiveFrom: new Date(),
        updatedById: actor.actorId,
        isCurrent: true,
      },
    });
    await recordAuditLog({
      entityType: 'CommercialConfiguration',
      entityId: created.id,
      event: 'COMMERCIAL_CONFIG_UPDATED',
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      after: { tier: created.tier, ...terms, markupPct, markupOverridden: overrides?.markupPct != null },
    }, tx);
    return created;
  });

  await broadcast(['agencies'], { agencyId });
  return configuration;
}

/**
 * Suspends an active agency: application ACTIVE → SUSPENDED (audited via the
 * lifecycle module) plus agency.status = SUSPENDED. Balances remain due;
 * reversible via reactivate.
 */
export async function suspendAgency(agencyId: string, actor: Actor) {
  const agency = await prisma.agency.findUnique({ where: { id: agencyId } });
  if (!agency) throw ApiError.notFound('Agency not found');
  // Onboarded agencies also move their application to SUSPENDED; admin-created
  // agencies (D7) have no application, so just flip the status.
  if (agency.applicationId) {
    await transitionApplication(agency.applicationId, 'SUSPENDED', actor, { reason: 'Agency suspended' });
  }
  const updated = await prisma.agency.update({ where: { id: agencyId }, data: { status: 'SUSPENDED' } });
  await notify(
    { event: 'AGENCY_SUSPENDED', legalName: agency.legalName },
    { email: agency.contactEmail, phone: agency.contactPhone },
    { entityType: 'Agency', entityId: agencyId },
  );
  await broadcast(['agencies'], { agencyId });
  return updated;
}

export async function reactivateAgency(agencyId: string, actor: Actor) {
  const agency = await prisma.agency.findUnique({ where: { id: agencyId } });
  if (!agency) throw ApiError.notFound('Agency not found');
  if (agency.applicationId) {
    await transitionApplication(agency.applicationId, 'ACTIVE', actor, { reason: 'Agency reactivated' });
  }
  const updated = await prisma.agency.update({ where: { id: agencyId }, data: { status: 'ACTIVE' } });
  await notify(
    { event: 'AGENCY_REACTIVATED', legalName: agency.legalName },
    { email: agency.contactEmail, phone: agency.contactPhone },
    { entityType: 'Agency', entityId: agencyId },
  );
  await broadcast(['agencies'], { agencyId });
  return updated;
}
