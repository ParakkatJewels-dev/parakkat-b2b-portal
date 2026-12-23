import { prisma } from '../../lib/prisma';
import { changeStored, type Actor } from '../catalog/storedSetting';

/**
 * Sales staff. In the database they are ADMIN logins (the Role enum is not changed); this
 * SystemSetting row says which of them are sales staff, and `staffBlock` limits what they may do.
 */
/** A Sales Executive has everything except User Management; a Sales Manager also cannot change settings. */
export type StaffRole = 'SALES_MANAGER' | 'SALES_EXECUTIVE';
export const STAFF_ROLES: StaffRole[] = ['SALES_MANAGER', 'SALES_EXECUTIVE'];
export const isStaffRole = (role: string): role is StaffRole => (STAFF_ROLES as string[]).includes(role);

const SETTING = 'staffRoles';
type StaffMap = Record<string, StaffRole>;
type Db = Pick<typeof prisma, 'systemSetting'>;

async function readStaffRoles(db: Db = prisma): Promise<StaffMap> {
  const row = await db.systemSetting.findUnique({ where: { key: SETTING } });
  const saved = (row?.value as unknown as { roles?: Record<string, string> } | undefined)?.roles ?? {};
  // The old Sales Agent role (STAFF) became Sales Executive; a login tagged with it reads as one.
  return Object.fromEntries(
    Object.entries(saved).flatMap(([id, r]) => (r === 'STAFF' ? [[id, 'SALES_EXECUTIVE']] : isStaffRole(r) ? [[id, r]] : [])),
  ) as StaffMap;
}

// Read on every signed-in request, so kept for a few seconds.
const TTL_MS = 10_000;
let cache: { at: number; roles: StaffMap } | null = null;

export async function staffRoles(): Promise<StaffMap> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.roles;
  const roles = await readStaffRoles();
  cache = { at: Date.now(), roles };
  return roles;
}

export async function getStaffRole(userId: string): Promise<StaffRole | null> {
  return (await staffRoles())[userId] ?? null;
}

/** Tags a login as sales staff, or with null removes the tag (a full admin again). */
export async function setStaffRole(userId: string, role: StaffRole | null, actor: Actor): Promise<void> {
  await changeStored({
    key: SETTING,
    event: 'STAFF_ROLE_SET',
    load: async (db) => ({ roles: await readStaffRoles(db) }),
    update: (current) => {
      const roles = { ...current.roles };
      if (role) roles[userId] = role;
      else delete roles[userId];
      return { roles };
    },
    actor,
    log: () => ({ userId, role }),
  });
  cache = null;
}

/** Signing in, signing out, the own profile, notifications and the assistant stay open to everyone. */
const ALWAYS_OPEN = [/^\/api\/auth(\/|$)/, /^\/api\/users\/me$/, /^\/api\/notifications(\/|$)/, /^\/api\/assistant(\/|$)/, /^\/api\/realtime(\/|$)/];
/** Only a full admin manages users and settings. */
const ADMIN_ONLY = [/^\/api\/users(\/|$)/];
const ADMIN_ONLY_CHANGES = [/^\/api\/settings(\/|$)/, /^\/api\/security(\/|$)/];
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Sales staff check registrations; approving, rejecting and setting them up stays with a full admin. */
const FINAL_DECISION = /^\/api\/applications\/[^/]+\/(approve|reject|commercial-config|agreement\/send|activate)$/;

/** Why this request is refused for sales staff, or null when it is allowed. */
export function staffBlock(role: StaffRole, method: string, url: string): string | null {
  const path = url.split('?')[0].replace(/\/+$/, '');
  if (ALWAYS_OPEN.some((p) => p.test(path))) return null;
  if (ADMIN_ONLY.some((p) => p.test(path))) return 'Only an admin can manage users.';
  if (FINAL_DECISION.test(path)) return 'Only an admin can give the final approval. Mark the registration verified instead.';
  if (role === 'SALES_EXECUTIVE' || READS.has(method.toUpperCase())) return null;
  if (ADMIN_ONLY_CHANGES.some((p) => p.test(path))) return 'Only an admin can change settings.';
  return null;
}
