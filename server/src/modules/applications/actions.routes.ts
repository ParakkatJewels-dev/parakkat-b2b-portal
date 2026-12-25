import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import type { AuthUser } from '../../types/express';
import { checkTypeSchema } from '../verification/verification.schema';
import * as review from '../review/review.service';
import * as commercial from '../commercial/commercial.service';
import * as agreement from '../agreement/agreement.service';
import { contractSchema } from '../commercial/contract.schema';
import { CHECKLIST_ITEMS, clearNeedsInfo, markSalesVerified, readChecklist, setChecklistItem, setChosenTier, setNeedsInfo } from '../review/reviewChecklist';
import { AGENCY_PASSWORD_MIN, assertAgencyLoginPossible, closeAgencyLogins, openAgencyLogin, resetAgencyPassword } from '../onboarding/agencyLogin';
import { prisma } from '../../lib/prisma';
import { approveAndActivate } from '../review/finalApproval';
import { recordAuditLogSafe } from '../audit/audit.service';
import { ApiError } from '../../utils/apiError';

// Mounted under /api/applications/:id
export const applicationActionsRouter = Router({ mergeParams: true });

function actorFrom(user: AuthUser) {
  return { actorId: user.id, actorRole: user.role };
}

const idParam = z.object({ id: z.string().uuid() });
const rejectBody = z.object({ reason: z.string().min(3).max(1000) });
/** The agency's first password, chosen in the approval pop-up and emailed to the agency. */
const agencyPassword = z.string().min(AGENCY_PASSWORD_MIN, `The password needs at least ${AGENCY_PASSWORD_MIN} characters.`).max(100);
const salesVerifyBody = z.object({ password: agencyPassword });
const tierChoice = z.string().min(1, 'Select a tier.').max(20);
/** Approving opens the agency's login, so it takes the password, and the tier chosen by hand (there is no default). */
const salesApproveBody = z.object({ password: agencyPassword, tier: tierChoice });
const approveBody = z.object({ password: agencyPassword.optional(), tier: tierChoice.optional() }).optional();
const resubmitBody = z.object({
  checkTypes: z.array(checkTypeSchema).optional(),
  documentIds: z.array(z.string().uuid()).optional(),
  reason: z.string().min(3).max(1000),
});
const checklistBody = z.object({
  item: z.enum(CHECKLIST_ITEMS),
  done: z.boolean(),
  note: z.string().max(1000).nullable().optional(),
});
const commercialBody = z.object({
  tier: z.string().min(1),
  overrides: z
    .object({
      paymentMode: z.enum(['PREPAY', 'CREDIT']).optional(),
      creditLimit: z.number().nonnegative().optional(),
      paymentTerms: z.string().optional(),
      markupPct: z.number().nonnegative().optional(),
    })
    .optional(),
  contract: contractSchema.optional(),
});

/**
 * @openapi
 * /applications/{id}/approve:
 *   post: { summary: Approve an application (ADMIN/VERIFIER), tags: [Review], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.post(
  '/approve',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ params: idParam, body: approveBody }),
  asyncHandler(async (req, res) => {
    // One step for now: approve, apply the tier (prepaid) and activate the agency. With a password
    // (approved without a sales approval first), the agency's login opens with it and is emailed.
    const result = await approveAndActivate(req.params.id, { tier: req.body?.tier, password: req.body?.password }, actorFrom(req.user!));
    res.status(200).json({ ok: true, ...result });
  }),
);

/**
 * @openapi
 * /applications/{id}/sales-verify:
 *   post: { summary: Sales staff mark a registration verified and pass it to an admin for the final approval, tags: [Review], security: [{ bearerAuth: [] }] }
 */
/**
 * @openapi
 * /applications/{id}/login/password:
 *   post: { summary: Set a new password on the agency's login and email it to them (admin and sales), tags: [Review], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.post(
  '/login/password',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: idParam, body: salesVerifyBody }),
  asyncHandler(async (req, res) => {
    const login = await resetAgencyPassword(req.params.id, req.body.password, actorFrom(req.user!));
    res.status(200).json({ loginEmail: login.email, emailSent: login.emailSent });
  }),
);

applicationActionsRouter.post(
  '/sales-verify',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: idParam, body: salesApproveBody }),
  asyncHandler(async (req, res) => {
    // Checked first: a refused login must not leave the registration marked verified.
    await assertAgencyLoginPossible(req.params.id, req.body.password).catch(async (err: Error) => {
      await recordAuditLogSafe({
        entityType: 'AgencyApplication',
        entityId: req.params.id,
        event: 'SALES_VERIFY_REFUSED',
        actorId: req.user!.id,
        actorRole: req.user!.role,
        after: { reason: err.message },
      });
      throw err;
    });
    await markSalesVerified(req.params.id, actorFrom(req.user!));
    await setChosenTier(req.params.id, req.body.tier, actorFrom(req.user!));
    const checklist = readChecklist((await prisma.agencyApplication.findUnique({ where: { id: req.params.id }, select: { reviewChecklist: true } }))?.reviewChecklist ?? null);
    // The agency can sign in from now on, with the password chosen in the pop-up; it is emailed to them.
    const login = await openAgencyLogin(req.params.id, req.body.password, actorFrom(req.user!));
    res.status(200).json({ checklist, loginEmail: login.email, emailSent: login.emailSent });
  }),
);

/**
 * @openapi
 * /applications/{id}/review-checklist:
 *   put: { summary: Tick or untick one item of the reviewer checklist (ADMIN/VERIFIER), tags: [Review], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.put(
  '/review-checklist',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ params: idParam, body: checklistBody }),
  asyncHandler(async (req, res) => {
    const checklist = await setChecklistItem(req.params.id, req.body, actorFrom(req.user!));
    res.status(200).json({ checklist });
  }),
);

/**
 * @openapi
 * /applications/{id}/reject:
 *   post: { summary: Reject an application with a mandatory reason (ADMIN/VERIFIER), tags: [Review], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.post(
  '/reject',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ params: idParam, body: rejectBody }),
  asyncHandler(async (req, res) => {
    if (req.user!.staffRole) {
      // Sales staff may reject while they are still checking; once sent to the admin, it is the admin's call.
      const app = await prisma.agencyApplication.findUnique({ where: { id: req.params.id }, select: { lifecycleState: true, reviewChecklist: true } });
      const checking = app && (app.lifecycleState === 'VERIFICATION' || app.lifecycleState === 'REVIEW');
      if (!checking || readChecklist(app.reviewChecklist).SALES_VERIFIED) {
        throw ApiError.forbidden('This registration is with the admin now. Only an admin can reject it.');
      }
    }
    await review.rejectApplication(req.params.id, req.body.reason, actorFrom(req.user!));
    // A login opened at the sales approval stops working.
    await closeAgencyLogins(req.params.id, actorFrom(req.user!));
    res.status(200).json({ ok: true });
  }),
);

/**
 * @openapi
 * /applications/{id}/request-resubmission:
 *   post: { summary: Ask the applicant to re-submit specific checks/documents (ADMIN/VERIFIER), tags: [Review], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.post(
  '/request-resubmission',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ params: idParam, body: resubmitBody }),
  asyncHandler(async (req, res) => {
    await review.requestResubmission(req.params.id, req.body, actorFrom(req.user!));
    // Onboarding SOP §7 "Needs information": shown on the registration until the information arrives.
    await setNeedsInfo(req.params.id, req.body.reason, actorFrom(req.user!));
    res.status(200).json({ ok: true });
  }),
);

/** The information asked for has arrived (by email, WhatsApp or a call); sales can finish the checks. */
applicationActionsRouter.post(
  '/info-received',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ params: idParam, body: z.object({ note: z.string().max(1000).optional() }) }),
  asyncHandler(async (req, res) => {
    await clearNeedsInfo(req.params.id, req.body.note?.trim() || null, actorFrom(req.user!));
    res.status(200).json({ ok: true });
  }),
);

/**
 * @openapi
 * /applications/{id}/commercial-config:
 *   post: { summary: Assign/update commercial terms from a tier + overrides (ADMIN), tags: [Commercial], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.post(
  '/commercial-config',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: idParam, body: commercialBody }),
  asyncHandler(async (req, res) => {
    const result = await commercial.setCommercialConfig(req.params.id, req.body, actorFrom(req.user!));
    res.status(200).json(result);
  }),
);

/**
 * @openapi
 * /applications/{id}/agreement/send:
 *   post: { summary: Generate the agreement and send it for Digio eSign (ADMIN), tags: [Agreement], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.post(
  '/agreement/send',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const result = await agreement.generateAndSendAgreement(req.params.id, actorFrom(req.user!));
    res.status(200).json(result);
  }),
);

/**
 * @openapi
 * /applications/{id}/activate:
 *   post: { summary: Manually activate after a signed agreement (ADMIN fallback), tags: [Agreement], security: [{ bearerAuth: [] }] }
 */
applicationActionsRouter.post(
  '/activate',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const result = await agreement.activateIfSigned(req.params.id, actorFrom(req.user!));
    res.status(200).json(result);
  }),
);
