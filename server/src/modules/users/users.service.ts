import type { ActorRole, Prisma, Role } from '@prisma/client';
import { isStaffRole, setStaffRole, staffRoles, getStaffRole, type StaffRole } from './staffRole';
import { prisma } from '../../lib/prisma';
import { getIdentity, withNewLogin } from '../../lib/identity';
import { ApiError } from '../../utils/apiError';
import { containsText, pageSlice, type PageParams } from '../../utils/paging';
import { recordAuditLogSafe } from '../audit/audit.service';

export async function getUserProfile(userId: string) {
  const staffRole = await getStaffRole(userId);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      agencyId: true,
      status: true,
      mfaEnabled: true,
      mfaMethod: true,
      mustChangePassword: true,
      createdAt: true,
      agency: { select: { legalName: true } },
    },
  });
  const { agency, ...rest } = user;
  return { ...rest, agencyName: agency?.legalName ?? null, staffRole };
}

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  status: true,
  mfaEnabled: true,
  createdAt: true,
  agency: { select: { id: true, legalName: true } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;
/** Role as the admin sees it: sales staff show as their sales role, not as ADMIN. */
export type ShownRole = Role | StaffRole;
const shapeUser = ({ agency, ...rest }: UserRow, staff: Record<string, StaffRole>) => ({
  ...rest,
  role: (rest.role === 'ADMIN' && staff[rest.id]) || rest.role,
  agencyId: agency?.id ?? null,
  agencyName: agency?.legalName ?? null,
});

export interface ListUsersParams extends PageParams {
  search?: string;
  role?: ShownRole;
  status?: 'ACTIVE' | 'SUSPENDED';
}

/** Every login of the portal, newest first, for the admin's User Management page. */
export async function listUsers(params: ListUsersParams) {
  const { page, pageSize, search, role, status } = params;
  const text = search && containsText(search);
  const staff = await staffRoles();
  const staffIds = Object.keys(staff);
  // Agencies and agents are managed in Agency and Agent Management, not listed here.
  const roleWhere: Prisma.UserWhereInput = !role
    ? { role: { in: ['ADMIN', 'VERIFIER'] } }
    : isStaffRole(role)
      ? { role: 'ADMIN', id: { in: staffIds.filter((id) => staff[id] === role) } }
      : role === 'ADMIN'
        ? { role: 'ADMIN', id: { notIn: staffIds } }
        : { role };
  const where: Prisma.UserWhereInput = {
    ...roleWhere,
    status,
    ...(text && { OR: [{ name: text }, { email: text }, { agency: { legalName: text } }] }),
  };
  const [rows, total, counts] = await Promise.all([
    prisma.user.findMany({ where, select: USER_SELECT, ...pageSlice(params), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
    prisma.user.count({ where }),
    prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
  ]);
  const byRole = Object.fromEntries(counts.map((c) => [c.role, c._count._all])) as Partial<Record<ShownRole, number>>;
  // Sales staff are counted under their sales role, not under Admin.
  const staffAdmins = await prisma.user.findMany({ where: { role: 'ADMIN', id: { in: staffIds } }, select: { id: true } });
  for (const { id } of staffAdmins) {
    const r = staff[id];
    byRole[r] = (byRole[r] ?? 0) + 1;
    byRole.ADMIN = (byRole.ADMIN ?? 0) - 1;
  }
  return { items: rows.map((u) => shapeUser(u, staff)), total, page, pageSize, byRole };
}

export interface CreateUserInput {
  name: string;
  email: string;
  /** The company phone number. */
  phone: string;
  role: ShownRole;
  /** Needed for AGENCY and AGENT logins; ignored for ADMIN and VERIFIER. */
  agencyId?: string;
  /** Typed by the admin; a first password only. */
  password: string;
}

/** Adds a login. The user must change its first password at first sign-in. */
export async function createUser(input: CreateUserInput, actor: { actorId: string; actorRole: ActorRole }) {
  const email = input.email.trim().toLowerCase();
  const needsAgency = input.role === 'AGENCY' || input.role === 'AGENT';
  const agencyId = needsAgency ? input.agencyId ?? null : null;
  if (agencyId && !(await prisma.agency.findUnique({ where: { id: agencyId }, select: { id: true } }))) {
    throw ApiError.notFound('Agency not found');
  }
  if (await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } })) {
    throw ApiError.conflict('A user with this email already exists.');
  }

  const staffRole = isStaffRole(input.role) ? input.role : null;
  const user = await withNewLogin({ email, password: input.password }, async (login) => {
    // Tagged before the login exists, so sales staff are never full admins, not even for a moment.
    if (staffRole) await setStaffRole(login.id, staffRole, actor);
    return prisma.user.create({
      data: {
        id: login.id,
        email,
        name: input.name.trim(),
        phone: input.phone.trim(),
        passwordHash: login.passwordHash,
        role: staffRole ? 'ADMIN' : (input.role as Role),
        agencyId,
        createdByUserId: actor.actorId,
        mustChangePassword: true,
        // Same defaults as an agent made from Agent Management: booking only.
        ...(input.role === 'AGENT' && { canBook: true, canCancel: false, canModify: false, canViewReports: false }),
      },
      select: USER_SELECT,
    });
  });
  await recordAuditLogSafe({
    entityType: 'User',
    entityId: user.id,
    event: 'USER_CREATED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    after: { email, role: input.role, agencyId },
  });
  // The password the admin typed is not sent back.
  return { user: shapeUser(user, staffRole ? { [user.id]: staffRole } : {}) };
}

type UserActor = { actorId: string; actorRole: ActorRole };

/** The user an admin acts on. Nobody changes, marks inactive or deletes their own login here. */
async function loadOther(userId: string, actor: UserActor) {
  if (userId === actor.actorId) throw ApiError.badRequest('You cannot change your own login here. Use your profile instead.');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: USER_SELECT });
  if (!user) throw ApiError.notFound('User not found');
  return user;
}

/** Refuses a change that would leave no active full admin. */
async function keepOneAdmin(userId: string) {
  const staff = await staffRoles();
  const others = await prisma.user.count({
    where: { role: 'ADMIN', status: 'ACTIVE', id: { notIn: [userId, ...Object.keys(staff)] } },
  });
  if (others === 0) throw ApiError.badRequest('This is the last active admin. Add another admin first.');
}

export interface UpdateUserInput {
  name?: string;
  phone?: string;
  /** Only between Admin, Sales Manager and Sales Executive. Agency and agent roles come from onboarding. */
  role?: 'ADMIN' | StaffRole;
}

export async function updateUser(userId: string, input: UpdateUserInput, actor: UserActor) {
  const user = await loadOther(userId, actor);
  const staff = await staffRoles();
  const currentRole: ShownRole = (user.role === 'ADMIN' && staff[user.id]) || user.role;

  if (input.role && input.role !== currentRole) {
    if (user.role !== 'ADMIN') throw ApiError.badRequest('The role of an agency or agent login cannot be changed here.');
    if (currentRole === 'ADMIN') await keepOneAdmin(user.id);
    await setStaffRole(user.id, isStaffRole(input.role) ? input.role : null, actor);
  }
  const updated =
    input.name !== undefined || input.phone !== undefined
      ? await prisma.user.update({
          where: { id: userId },
          data: { ...(input.name !== undefined && { name: input.name.trim() }), ...(input.phone !== undefined && { phone: input.phone.trim() }) },
          select: USER_SELECT,
        })
      : user;
  await recordAuditLogSafe({
    entityType: 'User',
    entityId: userId,
    event: 'USER_UPDATED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    before: { name: user.name, phone: user.phone, role: currentRole },
    after: { name: updated.name, phone: updated.phone, role: input.role ?? currentRole },
  });
  return shapeUser(updated, await staffRoles());
}

/** Active users can sign in; inactive ones are signed out at once and cannot sign in. */
export async function setUserStatus(userId: string, status: 'ACTIVE' | 'SUSPENDED', actor: UserActor) {
  const user = await loadOther(userId, actor);
  const staff = await staffRoles();
  if (status === 'SUSPENDED' && user.role === 'ADMIN' && !staff[user.id]) await keepOneAdmin(user.id);
  const updated = await prisma.user.update({ where: { id: userId }, data: { status }, select: USER_SELECT });
  if (status === 'SUSPENDED') await getIdentity().revokeUserSessions(userId);
  await recordAuditLogSafe({
    entityType: 'User',
    entityId: userId,
    event: status === 'SUSPENDED' ? 'USER_DISABLED' : 'USER_ENABLED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
  });
  return shapeUser(updated, staff);
}

/** Deletes a login. One with bookings or other records cannot go: mark it inactive instead. */
export async function deleteUser(userId: string, actor: UserActor) {
  const user = await loadOther(userId, actor);
  const staff = await staffRoles();
  if (user.role === 'ADMIN' && !staff[user.id]) await keepOneAdmin(user.id);
  try {
    await prisma.user.delete({ where: { id: userId } });
  } catch (err) {
    if ((err as { code?: string }).code === 'P2003') {
      throw ApiError.conflict('This user has bookings or other records, so it cannot be deleted. Mark it inactive instead.');
    }
    throw err;
  }
  // The login itself goes last: if this fails the user row is already gone, so they cannot sign in anyway.
  await getIdentity().deleteUser(userId).catch(() => undefined);
  if (staff[userId]) await setStaffRole(userId, null, actor);
  await recordAuditLogSafe({
    entityType: 'User',
    entityId: userId,
    event: 'USER_DELETED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    before: { email: user.email, name: user.name, role: staff[userId] ?? user.role },
  });
}
