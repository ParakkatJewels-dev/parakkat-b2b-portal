import type { Request, Response } from 'express';
import type { AgencyApplication } from '@prisma/client';
import * as onboardingService from './onboarding.service';
import { checkOnboardingAnomaly } from './anomaly';
import { applicationNumber, renderApplicationSummary } from './applicationSummary';
import { listApplicationDocuments } from '../documents/documents.service';
import { ApiError } from '../../utils/apiError';

/** Applicant-facing view of their own draft — strips the resume token hash. */
function toApplicantView(application: AgencyApplication) {
  // The reviewer's checklist is internal; the privacy tick goes back as the yes/no the form sends.
  const { resumeTokenHash: _omit, reviewChecklist: _review, privacyAcceptedAt, ...rest } = application;
  void _omit;
  void _review;
  return { ...rest, privacyAccepted: !!privacyAcceptedAt };
}

export async function createDraft(req: Request, res: Response): Promise<void> {
  const { application, resumeToken } = await onboardingService.createDraft(req.body);
  // Non-blocking abuse signal on public onboarding activity (§11).
  await checkOnboardingAnomaly(req.ip);
  res.status(201).json({
    applicationId: application.id,
    resumeToken,
    lifecycleState: application.lifecycleState,
    application: toApplicantView(application),
  });
}

export async function getDraft(req: Request, res: Response): Promise<void> {
  res.status(200).json({ application: toApplicantView(req.application!) });
}

export async function updateDraft(req: Request, res: Response): Promise<void> {
  const updated = await onboardingService.updateDraft(req.application!, req.body);
  res.status(200).json({ application: toApplicantView(updated) });
}

export async function submitApplication(req: Request, res: Response): Promise<void> {
  const submitted = await onboardingService.submitApplication(req.application!);
  res.status(200).json({
    applicationId: submitted.id,
    lifecycleState: submitted.lifecycleState,
    submittedAt: submitted.submittedAt,
  });
}

/** A PDF copy of the submitted registration, with its application number, for the agency's records. */
export async function summaryPdf(req: Request, res: Response): Promise<void> {
  const application = req.application!;
  if (application.lifecycleState === 'DRAFT') throw ApiError.conflict('Submit the registration first');
  const documents = await listApplicationDocuments(application.id);
  const pdf = await renderApplicationSummary(application, documents);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${applicationNumber(application.id)}.pdf"`);
  res.send(pdf);
}

export async function lookupStatus(req: Request, res: Response): Promise<void> {
  res.status(200).json(await onboardingService.lookupApplicationStatus(req.body.number, req.body.contact));
}
