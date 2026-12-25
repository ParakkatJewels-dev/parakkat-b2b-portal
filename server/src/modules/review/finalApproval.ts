import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import type { ActorRole } from '@prisma/client';
import { setCommercialConfig, getCurrentConfig } from '../commercial/commercial.service';
import { activateAgencyForApplication } from '../agreement/agreement.service';
import { assertAgencyLoginPossible, openAgencyLogin } from '../onboarding/agencyLogin';
import { approveApplication } from './review.service';
import { readChecklist, setChosenTier } from './reviewChecklist';

interface Actor {
  actorId: string;
  actorRole: ActorRole;
}

export interface FinalApprovalResult {
  loginEmail: string | null;
  emailSent: boolean;
}

/**
 * The admin's one-step approval: approves the registration (if not already), applies the tier
 * (prepaid, no credit for now) and activates the agency straight away. There is no separate
 * commercial-setup or agreement step for now.
 *
 * The tier is the one given here, else the one sales chose, else the agency's current one.
 * With a password, the agency's login is opened (or reset) with it and emailed first.
 */
export async function approveAndActivate(
  applicationId: string,
  input: { tier?: string; password?: string },
  actor: Actor,
): Promise<FinalApprovalResult> {
  const application = await prisma.agencyApplication.findUnique({
    where: { id: applicationId },
    include: { agency: true },
  });
  if (!application) throw ApiError.notFound('Application not found');

  const state = application.lifecycleState;
  if (state === 'ACTIVE') throw ApiError.conflict('This agency is already active');
  if (!['VERIFICATION', 'REVIEW', 'APPROVED', 'COMMERCIAL_CONFIGURATION'].includes(state)) {
    throw ApiError.conflict(`Cannot approve a registration that is ${state.toLowerCase().replace(/_/g, ' ')}`);
  }

  const current = application.agency ? await getCurrentConfig(application.agency.id) : null;
  const tier = input.tier ?? readChecklist(application.reviewChecklist).TIER?.tier ?? current?.tier;
  if (!tier) throw ApiError.badRequest('Select a tier.');

  // Checked before anything changes: the agency must be able to get its own login.
  await assertAgencyLoginPossible(applicationId, input.password);

  if (state === 'VERIFICATION' || state === 'REVIEW') {
    await approveApplication(applicationId, actor);
  }
  if (input.tier) await setChosenTier(applicationId, input.tier, actor);

  // Terms: needed to move APPROVED → COMMERCIAL_CONFIGURATION, and again when the tier changed.
  if (!current || current.tier !== tier.toUpperCase()) {
    await setCommercialConfig(applicationId, { tier }, actor);
  }

  // Open the login before activating, so activation finds it and does not make a second password.
  const login = input.password ? await openAgencyLogin(applicationId, input.password, actor) : null;

  await activateAgencyForApplication(applicationId, actor);

  return { loginEmail: login?.email ?? null, emailSent: login?.emailSent ?? false };
}
