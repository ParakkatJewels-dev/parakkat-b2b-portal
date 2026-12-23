import type { ActorRole, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { recordAuditLogSafe } from '../audit/audit.service';
import { broadcast } from '../../lib/realtime';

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

export type Checklist = Partial<Record<ChecklistItem, ChecklistEntry>>;

export function readChecklist(value: Prisma.JsonValue | null): Checklist {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as unknown as Checklist) : {};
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
  const after: Checklist = { ...before, [input.item]: entry };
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
