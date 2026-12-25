import type { AgencyApplication, ApplicationLifecycleState, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { maskAadhaarRef, maskAccount, maskPan } from '../../utils/mask';
import { containsText, pageSlice } from '../../utils/paging';
import type { ListApplicationsQuery } from './applications.schema';
import { duplicateCounts, possibleDuplicates } from '../onboarding/onboarding.service';

/** Masks PII before an application is shown to admins/verifiers (§11). */
function toAdminView(application: AgencyApplication) {
  const { resumeTokenHash: _omit, ...rest } = application;
  void _omit;
  return {
    ...rest,
    pan: maskPan(application.pan),
    repAadhaarRef: maskAadhaarRef(application.repAadhaarRef),
    bankAccount: maskAccount(application.bankAccount),
  };
}

/** One page of applications, plus totals over all of them (whatever the search and filter). */
export async function listApplications(query: ListApplicationsQuery) {
  const { lifecycleState, search, page, pageSize, independent: kind } = query;
  const text = search && containsText(search);
  const where: Prisma.AgencyApplicationWhereInput = {
    ...(lifecycleState && { lifecycleState: { in: lifecycleState } }),
    ...(text && { OR: [{ legalName: text }, { gstin: text }, { repName: text }] }),
    ...(kind && { isIndependent: kind === 'true' }),
  };
  const [items, total, byState, submitted, independent] = await Promise.all([
    prisma.agencyApplication.findMany({
      where,
      include: {
        agency: { select: { users: { where: { role: 'AGENCY' }, select: { email: true, status: true }, take: 1 } } },
        decidedBy: { select: { name: true, email: true } },
      },
      ...pageSlice(query),
      orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.agencyApplication.count({ where }),
    prisma.agencyApplication.groupBy({ by: ['lifecycleState'], _count: { _all: true } }),
    prisma.agencyApplication.count({ where: { submittedAt: { not: null } } }),
    prisma.agencyApplication.count({ where: { isIndependent: true } }),
  ]);
  const states = Object.fromEntries(byState.map((s) => [s.lifecycleState, s._count._all])) as Partial<
    Record<ApplicationLifecycleState, number>
  >;
  const all = byState.reduce((sum, s) => sum + s._count._all, 0);
  const dupes = await duplicateCounts(items);
  return {
    items: items.map(({ agency, decidedBy, ...a }) => ({
      ...toAdminView(a),
      // Who gave the decision (for rejected registrations: who rejected it).
      decidedByName: decidedBy ? decidedBy.name ?? decidedBy.email : null,
      duplicateCount: dupes[a.id] ?? 0,
      // The agency's sign-in, once the registration has been approved.
      login: agency?.users[0] ?? null,
    })),
    total, page, pageSize, counts: { all, submitted, independent, states },
  };
}

export async function getApplicationDetail(id: string) {
  const application = await prisma.agencyApplication.findUnique({
    where: { id },
    include: {
      verifications: true,
      documents: {
        select: {
          id: true,
          docType: true,
          status: true,
          fileName: true,
          contentType: true,
          checksum: true,
          uploadedAt: true,
        },
      },
      agency: {
        select: {
          id: true,
          status: true,
          activatedAt: true,
          relationshipManagerId: true,
          agreementVersion: true,
          agreementAcceptedAt: true,
          contractValidUntil: true,
          commercialConfigurations: { where: { isCurrent: true } },
        },
      },
    },
  });
  if (!application) {
    throw ApiError.notFound('Application not found');
  }
  const { verifications, documents, agency, ...base } = application;
  return {
    ...toAdminView(base),
    // The reviewer checks the business PAN against the proof, so the detail shows it in full.
    pan: base.pan,
    verifications,
    documents,
    agency,
    duplicates: application.lifecycleState === 'DRAFT' ? [] : await possibleDuplicates(base),
  };
}
