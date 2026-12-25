import type { ActorRole } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { getIdentity, withNewLogin } from '../../lib/identity';
import { ApiError } from '../../utils/apiError';
import { recordAuditLogSafe } from '../audit/audit.service';
import { ensureAgency } from '../commercial/commercial.service';
import { deliverNotification } from '../notifications/notification.service';

interface Actor {
  actorId: string;
  actorRole: ActorRole;
}

/** The password typed in the approval pop-up: what the agency signs in with until they change it. */
export const AGENCY_PASSWORD_MIN = 6;

/**
 * Refuses up front when the agency's login cannot be opened: the password is too short, or its
 * email already signs in to another account (staff, an agent or another agency). Called before
 * anything is marked verified or approved, so a refusal changes nothing.
 */
export async function assertAgencyLoginPossible(applicationId: string, password?: string): Promise<void> {
  if (password !== undefined && password.length < AGENCY_PASSWORD_MIN) {
    throw ApiError.badRequest(`The password needs at least ${AGENCY_PASSWORD_MIN} characters.`);
  }
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId }, include: { agency: true } });
  if (!application) throw ApiError.notFound('Application not found');
  // The same address ensureAgency gives the agency's login.
  const email = application.agency?.contactEmail ?? application.businessContactEmail ?? application.repEmail;
  if (!email) throw ApiError.badRequest('This registration has no email to sign in with.');
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && (existing.role !== 'AGENCY' || !application.agency || existing.agencyId !== application.agency.id)) {
    throw ApiError.conflict(
      `${email} already signs in to another account, so this agency cannot get a login with it. Ask the agency for a different email, or reject this registration.`,
    );
  }
}

/**
 * Opens the agency's login when its registration is approved (by sales staff, or by an admin
 * approving it directly), with the password the approver chose, and emails it to the agency.
 * The agency can sign in and look around; booking stays closed until the agency is activated
 * (status ACTIVE and activatedAt set). An admin's rejection closes the login again.
 * Approving twice only changes the password and sends the email again.
 */
export async function openAgencyLogin(applicationId: string, password: string, actor: Actor): Promise<{ email: string; emailSent: boolean }> {
  if (password.length < AGENCY_PASSWORD_MIN) {
    throw ApiError.badRequest(`The password needs at least ${AGENCY_PASSWORD_MIN} characters.`);
  }
  const application = await prisma.agencyApplication.findUnique({ where: { id: applicationId } });
  if (!application) throw ApiError.notFound('Application not found');

  const agency = await ensureAgency(applicationId);
  const email = agency.contactEmail;
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing && (existing.role !== 'AGENCY' || existing.agencyId !== agency.id)) {
    throw ApiError.conflict(`${email} already signs in to another account. Change the agency's email first.`);
  }

  if (existing) {
    await getIdentity().setPassword(existing.id, password);
    await prisma.user.update({ where: { id: existing.id }, data: { status: 'ACTIVE', mustChangePassword: false } });
  } else {
    const user = await withNewLogin({ email, password }, (login) =>
      prisma.user.create({
        data: {
          id: login.id,
          email,
          name: application.repName ?? null,
          passwordHash: login.passwordHash,
          role: 'AGENCY',
          agencyId: agency.id,
          // The agency is told it can change it from its dashboard; it is not forced to.
          mustChangePassword: false,
        },
      }),
    );
    await recordAuditLogSafe({
      entityType: 'User',
      entityId: user.id,
      event: 'AGENCY_USER_CREATED',
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      after: { email, agencyId: agency.id, applicationId },
    });
  }

  // Email only: the in-app inbox keeps a copy of every message, and the password must not be stored there.
  const channels = await deliverNotification({
    payload: {
      event: 'AGENCY_WELCOME',
      legalName: application.legalName ?? agency.legalName,
      loginUrl: `${env.APP_BASE_URL.replace(/\/+$/, '')}/login`,
      email,
      password,
    },
    recipient: { email },
    ref: { entityType: 'Agency', entityId: agency.id },
  });
  await recordAuditLogSafe({
    entityType: 'AgencyApplication',
    entityId: applicationId,
    event: 'AGENCY_LOGIN_OPENED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    after: { email, emailSent: channels.includes('email') },
  });
  return { email, emailSent: channels.includes('email') };
}

/** After a rejection: the agency's logins can no longer sign in, and anyone signed in is signed out. */
export async function closeAgencyLogins(applicationId: string, actor: Actor): Promise<void> {
  const agency = await prisma.agency.findUnique({ where: { applicationId }, select: { id: true } });
  if (!agency) return;
  const users = await prisma.user.findMany({ where: { agencyId: agency.id, status: 'ACTIVE' }, select: { id: true } });
  await prisma.$transaction([
    prisma.user.updateMany({ where: { agencyId: agency.id }, data: { status: 'SUSPENDED' } }),
    prisma.agency.update({ where: { id: agency.id }, data: { status: 'SUSPENDED' } }),
  ]);
  for (const u of users) {
    await getIdentity().revokeUserSessions(u.id);
    await recordAuditLogSafe({ entityType: 'User', entityId: u.id, event: 'USER_DISABLED', actorId: actor.actorId, actorRole: actor.actorRole, after: { reason: 'Registration rejected' } });
  }
}

/**
 * A new password for an agency whose login is already open, emailed to them again. Passwords are kept only as
 * one-way hashes, so the old one cannot be shown: staff set a new one to share it. Refused for a rejected
 * registration (its login stays closed) and when no login exists yet (that happens only on approval).
 */
export async function resetAgencyPassword(applicationId: string, password: string, actor: Actor): Promise<{ email: string; emailSent: boolean }> {
  const application = await prisma.agencyApplication.findUnique({
    where: { id: applicationId },
    select: { lifecycleState: true, agency: { select: { users: { where: { role: 'AGENCY' }, select: { id: true }, take: 1 } } } },
  });
  if (!application) throw ApiError.notFound('Application not found');
  if (application.lifecycleState === 'REJECTED') throw ApiError.badRequest('This registration was rejected, so its login stays closed.');
  if (!application.agency?.users.length) throw ApiError.badRequest('This agency has no login yet. It is made when the registration is approved.');
  const result = await openAgencyLogin(applicationId, password, actor);
  await recordAuditLogSafe({
    entityType: 'User', entityId: application.agency.users[0].id, event: 'PASSWORD_SET_BY_OPERATOR',
    actorId: actor.actorId, actorRole: actor.actorRole, after: { applicationId },
  });
  return result;
}
