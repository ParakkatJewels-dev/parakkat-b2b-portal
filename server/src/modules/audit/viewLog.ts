import type { ActorRole, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { recordAuditLogSafe } from './audit.service';

/**
 * Records that a staff member looked at something (a registration, a document), for the
 * Activity Log. Opening the same record again within a few minutes is not written twice,
 * so refreshing a page does not flood the log. Never throws: a view must not fail on this.
 */
export async function recordView(input: {
  actorId: string;
  actorRole: ActorRole;
  entityType: string;
  entityId: string;
  event: string;
  after?: Prisma.InputJsonValue;
  /** Same person, same record, same event within this many minutes counts as one view. */
  withinMinutes?: number;
}): Promise<void> {
  try {
    const since = new Date(Date.now() - (input.withinMinutes ?? 10) * 60_000);
    const recent = await prisma.auditLog.findFirst({
      where: {
        actorId: input.actorId,
        entityType: input.entityType,
        entityId: input.entityId,
        event: input.event,
        createdAt: { gte: since },
        ...(input.after ? { after: { equals: input.after } } : {}),
      },
      select: { id: true },
    });
    if (recent) return;
    await recordAuditLogSafe({
      entityType: input.entityType,
      entityId: input.entityId,
      event: input.event,
      actorId: input.actorId,
      actorRole: input.actorRole,
      after: input.after ?? null,
    });
  } catch {
    // The log is a record, not a gate.
  }
}
