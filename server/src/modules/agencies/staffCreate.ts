import { documentStorageKey } from '../../lib/storageKey';
import crypto from 'node:crypto';
import type { ActorRole, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { getStorage } from '../../lib/storage';
import { broadcast } from '../../lib/realtime';
import { ApiError } from '../../utils/apiError';
import { recordAuditLogSafe } from '../audit/audit.service';
import { getTierPreset } from '../commercial/tiers';
import { AGENCY_PASSWORD_MIN, openAgencyLogin } from '../onboarding/agencyLogin';
import { CHECKLIST_ITEMS, type Checklist, markSalesVerified, setChosenTier } from '../review/reviewChecklist';
import { approveAndActivate } from '../review/finalApproval';
import type { AgencyDocsInput, CreateAgencyInput } from './agencies.service';

interface StaffActor {
  actorId: string;
  actorRole: ActorRole;
  /** Set for sales staff; null for a full admin. */
  staffRole: string | null;
}

export interface StaffCreateResult {
  applicationId: string;
  /** PENDING_ADMIN: sales created it, an admin still gives the final approval. ACTIVE: an admin created it. */
  status: 'PENDING_ADMIN' | 'ACTIVE';
  loginEmail: string | null;
  emailSent: boolean;
}

/**
 * An agency or independent agent entered by staff goes through the same onboarding as a
 * registration. Staff entered the details themselves, so the four checks are recorded as done.
 * - Sales staff: verified at once, the login opened with the chosen password and emailed;
 *   the registration then waits in Pending Registrations for the admin's final approval.
 * - An admin: approved and activated at once, the login emailed.
 */
export async function createAgencyThroughOnboarding(
  input: CreateAgencyInput & { password: string },
  docs: AgencyDocsInput,
  actor: StaffActor,
): Promise<StaffCreateResult> {
  const tier = input.tier?.toUpperCase();
  if (!tier || !getTierPreset(tier)) throw ApiError.badRequest('Select a tier.');
  if (!input.password || input.password.length < AGENCY_PASSWORD_MIN) {
    throw ApiError.badRequest(`The password needs at least ${AGENCY_PASSWORD_MIN} characters.`);
  }
  const uploads =
    docs.all ??
    ([['REGISTRATION_PROOF', docs.registrationProof], ['ADDRESS_PROOF', docs.addressProof], ['OTHER', docs.otherProof]] as const).flatMap(
      ([docType, file]) => (file ? [{ docType, ...file }] : []),
    );
  if (uploads.length === 0) {
    throw ApiError.badRequest('Upload at least one business proof (GST certificate or registration proof).');
  }
  const email = input.contactEmail.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    throw ApiError.conflict(`${email} already signs in to another account. Use a different email.`);
  }

  const who = await prisma.user.findUnique({ where: { id: actor.actorId }, select: { name: true, email: true } });
  const byName = who?.name || who?.email || null;
  const at = new Date().toISOString();
  const checklist: Checklist = {};
  for (const item of CHECKLIST_ITEMS) {
    checklist[item] = { done: true, note: `Entered directly by ${byName ?? 'staff'}`, byId: actor.actorId, byName, at };
  }

  const app = await prisma.agencyApplication.create({
    data: {
      legalName: input.legalName,
      gstin: input.gstin || null,
      pan: input.pan || null,
      businessContactEmail: email,
      businessContactPhone: input.contactPhone,
      isIndependent: !!input.isIndependent,
      tradeName: input.tradeName,
      businessType: input.businessType,
      repName: input.repName,
      repDesignation: input.repDesignation,
      repMobile: input.contactPhone,
      repEmail: email,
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
      potential: input.potential as Prisma.InputJsonValue | undefined,
      lifecycleState: 'REVIEW',
      submittedAt: new Date(),
      reviewChecklist: checklist as unknown as Prisma.InputJsonValue,
    } as Prisma.AgencyApplicationUncheckedCreateInput,
  });

  for (const file of uploads) {
    const { docType } = file;
    const storageKey = documentStorageKey('applications', app.id, file.originalname);
    await getStorage().put(storageKey, file.buffer, file.mimetype);
    await prisma.document.create({
      data: {
        applicationId: app.id,
        docType,
        storageKey,
        checksum: crypto.createHash('sha256').update(file.buffer).digest('hex'),
        status: 'UPLOADED',
        uploadedById: actor.actorId,
        fileName: file.originalname,
        contentType: file.mimetype,
      },
    });
  }

  await recordAuditLogSafe({
    entityType: 'AgencyApplication',
    entityId: app.id,
    event: 'AGENCY_ENTERED_BY_STAFF',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    after: { legalName: input.legalName, email, tier, isIndependent: !!input.isIndependent },
  });
  await setChosenTier(app.id, tier, actor);

  if (actor.staffRole) {
    await markSalesVerified(app.id, actor);
    const login = await openAgencyLogin(app.id, input.password, actor);
    await broadcast(['applications', 'agencies']);
    return { applicationId: app.id, status: 'PENDING_ADMIN', loginEmail: login.email, emailSent: login.emailSent };
  }

  const done = await approveAndActivate(app.id, { tier, password: input.password }, actor);
  await broadcast(['applications', 'agencies']);
  return { applicationId: app.id, status: 'ACTIVE', ...done };
}
