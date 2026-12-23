import { Prisma, type ActorRole } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { recordAuditLogSafe } from '../audit/audit.service';

export interface Actor {
  actorId: string;
  actorRole: ActorRole;
}

type Db = Pick<typeof prisma, 'systemSetting'>;

/** Changes one SystemSetting row and writes the change to the audit log: all of it, or what `log` picks from a big row. */
export async function changeStored<T>({ key, event, load, update, actor, log = (value) => value }: { key: string; event: string; load: (db: Db) => Promise<T>; update: (current: T) => T; actor: Actor; log?: (value: T) => unknown }): Promise<void> {
  let before: T;
  let after: T;
  try {
    // Serializable: two admins saving at once must not undo each other.
    [before, after] = await prisma.$transaction(
      async (tx) => {
        const current = await load(tx);
        const next = update(current);
        const value = next as unknown as Prisma.InputJsonObject;
        await tx.systemSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
        return [current, next];
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 15_000 },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && (err.code === 'P2034' || err.code === 'P2002')) {
      throw ApiError.conflict('Someone else made a change at the same time. Please try again.');
    }
    throw err;
  }
  await recordAuditLogSafe({
    entityType: 'SystemSetting',
    entityId: key,
    event,
    ...actor,
    before: log(before) as Prisma.InputJsonObject,
    after: log(after) as Prisma.InputJsonObject,
  });
}
