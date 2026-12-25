import type { ActorRole, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { recordAuditLogSafe } from '../audit/audit.service';
import { broadcast } from '../../lib/realtime';
import { getTiers } from '../commercial/tiers';
import { addToInbox } from '../notifications/notification.service';

/**
 * The reviewer's checklist of Onboarding SOP §3. Each item records who ticked it, when, and a note, so an
 * approval always says what was checked and on what evidence.
 */
export const CHECKLIST_ITEMS = ['CONTACT_VERIFIED', 'DOCUMENTS_MATCH', 'DUPLICATE_CHECKED', 'GENUINE_BUSINESS'] as const;
export type ChecklistItem = (typeof CHECKLIST_ITEMS)[number];

export interface ChecklistEntry {
  done: boolean;
  note: string | null;
  byId: string;
  byName: string | null;
  at: string;
}

/** Set when sales staff have done every check and passed the registration to an admin for the final approval. */
export interface SalesVerification {
  byId: string;
  byName: string | null;
  at: string;
}

/** The tier chosen when the registration was approved; the admin's commercial setup starts from it. */
export interface ChosenTier {
  tier: string;
  byId: string;
  byName: string | null;
  at: string;
}

/** SOP §7 "Needs information": what was asked of the agency, by whom and when; cleared once it arrives. */
export interface NeedsInfo {
  reason: string;
  byId: string;
  byName: string | null;
  at: string;
}

export type Checklist = Partial<Record<ChecklistItem, ChecklistEntry>> & {
  SALES_VERIFIED?: SalesVerification | null;
  TIER?: ChosenTier | null;
  NEEDS_INFO?: NeedsInfo | null;
};

export function readChecklist(value: Prisma.JsonValue | null): Checklist {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as unknown as Checklist) : {};
}

/** Saves the tier picked in the approve pop-up. It must be one of the configured tiers. */
export async function setChosenTier(applicationId: string, tier: string, actor: { actorId: string; actorRole: ActorRole }): Promise<void> {
  if (!Object.keys(getTiers()).includes(tier)) throw ApiError.badRequest(`Unknown tier: ${tier}`);
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId }, select: { reviewChecklist: true } });
  if (!application) throw ApiError.notFound('Application not found');
  const reviewer = await prisma.user.findUnique({ where: { id: actor.actorId }, select: { name: true, email: true } });
  const chosen: ChosenTier = { tier, byId: actor.actorId, byName: reviewer?.name || reviewer?.email || null, at: new Date().toISOString() };
  const after: Checklist = { ...readChecklist(application.reviewChecklist), TIER: chosen };
  await prisma.agencyApplication.update({ where: { id: applicationId }, data: { reviewChecklist: after as unknown as Prisma.InputJsonValue } });
  await recordAuditLogSafe({
    entityType: 'AgencyApplication', entityId: applicationId, event: 'TIER_CHOSEN',
    actorId: actor.actorId, actorRole: actor.actorRole, after: chosen as unknown as Prisma.InputJsonValue,
  });
}

/**
 * Marks the registration as waiting for information from the agency. It goes back to the sales checks: any
 * earlier sales verification is withdrawn, as the checks are to be done again with what arrives.
 */
export async function setNeedsInfo(applicationId: string, reason: string, actor: { actorId: string; actorRole: ActorRole }): Promise<void> {
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId }, select: { reviewChecklist: true } });
  if (!application) throw ApiError.notFound('Application not found');
  const reviewer = await prisma.user.findUnique({ where: { id: actor.actorId }, select: { name: true, email: true } });
  const mark: NeedsInfo = { reason, byId: actor.actorId, byName: reviewer?.name || reviewer?.email || null, at: new Date().toISOString() };
  const after: Checklist = { ...readChecklist(application.reviewChecklist), NEEDS_INFO: mark, SALES_VERIFIED: null };
  await prisma.agencyApplication.update({ where: { id: applicationId }, data: { reviewChecklist: after as unknown as Prisma.InputJsonValue } });
}

/** The information asked for has arrived: the registration is back to normal checking. */
export async function clearNeedsInfo(applicationId: string, note: string | null, actor: { actorId: string; actorRole: ActorRole }): Promise<void> {
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId }, select: { reviewChecklist: true } });
  if (!application) throw ApiError.notFound('Application not found');
  const before = readChecklist(application.reviewChecklist);
  if (!before.NEEDS_INFO) throw ApiError.conflict('Nothing was asked of this agency');
  const after: Checklist = { ...before, NEEDS_INFO: null };
  await prisma.agencyApplication.update({ where: { id: applicationId }, data: { reviewChecklist: after as unknown as Prisma.InputJsonValue } });
  await recordAuditLogSafe({
    entityType: 'AgencyApplication', entityId: applicationId, event: 'INFO_RECEIVED',
    actorId: actor.actorId, actorRole: actor.actorRole,
    before: before.NEEDS_INFO as unknown as Prisma.InputJsonValue, after: { note } as Prisma.InputJsonValue,
  });
}

/** The items not yet ticked; an application can be approved only when this is empty. */
export function openItems(checklist: Checklist): ChecklistItem[] {
  return CHECKLIST_ITEMS.filter((item) => !checklist[item]?.done);
}

export async function setChecklistItem(
  applicationId: string,
  input: { item: ChecklistItem; done: boolean; note?: string | null },
  actor: { actorId: string; actorRole: ActorRole },
): Promise<Checklist> {
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId } });
  if (!application) throw ApiError.notFound('Application not found');
  if (application.lifecycleState !== 'VERIFICATION' && application.lifecycleState !== 'REVIEW') {
    throw ApiError.conflict('The checklist can only be changed while the application is being verified or reviewed');
  }
  const reviewer = await prisma.user.findUnique({ where: { id: actor.actorId }, select: { name: true, email: true } });
  const before = readChecklist(application.reviewChecklist);
  const entry: ChecklistEntry = {
    done: input.done,
    note: input.note?.trim() || null,
    byId: actor.actorId,
    byName: reviewer?.name || reviewer?.email || null,
    at: new Date().toISOString(),
  };
  // Unticking a check takes back the sales verification: the admin must not see it as ready.
  const after: Checklist = { ...before, [input.item]: entry, ...(input.done ? {} : { SALES_VERIFIED: null }) };
  await prisma.agencyApplication.update({
    where: { id: applicationId },
    data: { reviewChecklist: after as unknown as Prisma.InputJsonValue },
  });
  await recordAuditLogSafe({
    entityType: 'AgencyApplication',
    entityId: applicationId,
    event: 'REVIEW_CHECKLIST_UPDATED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    before: { [input.item]: before[input.item] ?? null } as unknown as Prisma.InputJsonValue,
    after: { [input.item]: entry } as unknown as Prisma.InputJsonValue,
  });
  await broadcast(['applications']);
  return after;
}

/** Sales staff mark a registration verified once all four checks are done; it then waits for an admin's final approval. */
export async function markSalesVerified(
  applicationId: string,
  actor: { actorId: string; actorRole: ActorRole },
): Promise<Checklist> {
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId } });
  if (!application) throw ApiError.notFound('Application not found');
  if (application.lifecycleState !== 'VERIFICATION' && application.lifecycleState !== 'REVIEW') {
    throw ApiError.conflict('Only a registration waiting for review can be approved');
  }
  const before = readChecklist(application.reviewChecklist);
  if (openItems(before).length > 0) throw ApiError.conflict('Tick all four checks first, then approve');
  const reviewer = await prisma.user.findUnique({ where: { id: actor.actorId }, select: { name: true, email: true } });
  const mark: SalesVerification = { byId: actor.actorId, byName: reviewer?.name || reviewer?.email || null, at: new Date().toISOString() };
  // Verifying means whatever was asked for has arrived.
  const after: Checklist = { ...before, SALES_VERIFIED: mark, NEEDS_INFO: null };
  await prisma.agencyApplication.update({
    where: { id: applicationId },
    data: { reviewChecklist: after as unknown as Prisma.InputJsonValue },
  });
  await recordAuditLogSafe({
    entityType: 'AgencyApplication',
    entityId: applicationId,
    event: 'SALES_VERIFIED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    after: mark as unknown as Prisma.InputJsonValue,
  });
  await broadcast(['applications']);
  await addToInbox({
    audience: 'ADMIN',
    event: 'SALES_APPROVED',
    title: `Sales approved · ${application.legalName ?? 'New registration'}`,
    body: `Approved by ${mark.byName ?? 'sales'}. It needs your final approval.`,
    entityType: 'AgencyApplication',
    entityId: applicationId,
  });
  return after;
}
