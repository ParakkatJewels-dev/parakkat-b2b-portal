import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as applicationsController from './applications.controller';
import { applicationIdParamSchema, listApplicationsQuerySchema } from './applications.schema';
import { getDocumentSignedUrl } from '../documents/documents.service';
import { prisma } from '../../lib/prisma';
import { recordView } from '../audit/viewLog';

export const applicationsRouter = Router();

/**
 * @openapi
 * /applications:
 *   get:
 *     summary: List agency applications, filterable by lifecycle state (ADMIN/VERIFIER)
 *     tags: [Applications]
 *     security: [{ bearerAuth: [] }]
 */
applicationsRouter.get(
  '/',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ query: listApplicationsQuerySchema }),
  asyncHandler(applicationsController.list),
);

/**
 * @openapi
 * /applications/{id}:
 *   get:
 *     summary: Application detail with verifications + documents, PII masked (ADMIN/VERIFIER)
 *     tags: [Applications]
 *     security: [{ bearerAuth: [] }]
 */
applicationsRouter.get(
  '/:id',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ params: applicationIdParamSchema }),
  // For the Activity Log: who opened which registration (once per 10 minutes).
  (req, _res, next) => {
    void recordView({ actorId: req.user!.id, actorRole: req.user!.role, entityType: 'AgencyApplication', entityId: req.params.id, event: 'APPLICATION_OPENED' });
    next();
  },
  asyncHandler(applicationsController.getById),
);

/** A short-lived link to open one of the registration's documents (ADMIN/VERIFIER, sales staff included). */
applicationsRouter.get(
  '/:id/documents/:docId/url',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  validate({ params: applicationIdParamSchema.passthrough() }),
  asyncHandler(async (req, res) => {
    const link = await getDocumentSignedUrl(req.params.id, req.params.docId);
    const doc = await prisma.document.findUnique({ where: { id: req.params.docId }, select: { docType: true, fileName: true } });
    void recordView({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      entityType: 'AgencyApplication',
      entityId: req.params.id,
      event: 'DOCUMENT_VIEWED',
      after: { docId: req.params.docId, docType: doc?.docType ?? null, fileName: doc?.fileName ?? null },
    });
    res.status(200).json(link);
  }),
);
