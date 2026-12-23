import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PiCheckCircleFill, PiCircleBold, PiWarningBold } from 'react-icons/pi';
import { Link, useParams } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { Skeleton, SkeletonForm } from '../components/ui/Skeleton';
import { Badge, Button, Card, Field, Input, Select, inr, type Tone } from '../components/ui/kit';
import * as adminApi from '../api/admin.api';
import * as usersApi from '../api/users.api';
import { useAuth } from '../hooks/useAuth';
import type { ApplicationDetail, ChecklistItem } from '../types/admin';
import type { LifecycleState } from '../types/onboarding';
import { formatPaymentTerms } from '../shared/format';
import { AlertMessage } from '../components/ui/AlertMessage';

/** The application states of Onboarding SOP §7, as the portal's lifecycle names them. */
const STATE_LABEL: Record<LifecycleState, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Draft', tone: 'slate' },
  VERIFICATION: { label: 'Submitted · checking', tone: 'sky' },
  REVIEW: { label: 'Under review', tone: 'amber' },
  APPROVED: { label: 'Approved', tone: 'green' },
  COMMERCIAL_CONFIGURATION: { label: 'Terms set · awaiting agreement', tone: 'violet' },
  ACTIVE: { label: 'Active', tone: 'green' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  SUSPENDED: { label: 'Suspended', tone: 'red' },
};

const STATUS_TONE: Record<string, Tone> = { PASSED: 'green', FAILED: 'red', MANUAL_REVIEW: 'amber', REJECTED: 'red' };

/** Onboarding SOP §3: what the reviewer checks before approving. */
const CHECKLIST: { item: ChecklistItem; label: string; hint: string }[] = [
  {
    item: 'CONTACT_VERIFIED',
    label: 'Contact verified',
    hint: 'Mobile and email confirmed (OTP, call or reply), and the authorised contact is who they say.',
  },
  {
    item: 'DOCUMENTS_MATCH',
    label: 'Documents match',
    hint: 'The business name matches the proof shared. A small agency without GST may show other proof.',
  },
  {
    item: 'DUPLICATE_CHECKED',
    label: 'Duplicates checked',
    hint: 'Looked into any matches by phone, email, name or GSTIN below. Never merged automatically.',
  },
  {
    item: 'GENUINE_BUSINESS',
    label: 'Genuine travel business',
    hint: 'Confirmed with proportionate evidence: website, references, registration or a call.',
  },
];

const BUSINESS_TYPE: Record<string, string> = {
  PROPRIETOR: 'Proprietor',
  PARTNERSHIP: 'Partnership',
  COMPANY: 'Company',
  FREELANCER: 'Freelancer',
  OTHER: 'Other',
};
const SEGMENT: Record<string, string> = {
  FIT: 'FIT',
  FAMILY: 'Families',
  COUPLES: 'Couples',
  GROUPS: 'Groups',
  CORPORATE_MICE: 'Corporate / MICE',
  BUDGET: 'Budget',
  PREMIUM: 'Premium',
  LUXURY: 'Luxury',
};
const MARKET: Record<string, string> = { DOMESTIC: 'Mostly India', INTERNATIONAL: 'Mostly abroad', BOTH: 'India and abroad' };
const CHANNEL: Record<string, string> = { WHATSAPP: 'WhatsApp', PHONE: 'Phone call', EMAIL: 'Email' };

const errorText = (err: unknown) =>
  (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Action failed';

export function ApplicationDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const { data: app, isLoading } = useQuery({
    queryKey: ['application', id],
    queryFn: () => adminApi.getApplication(id),
  });

  function refresh() {
    // This detail plus everything an action here can change: the queue, the agencies list and the badges.
    queryClient.invalidateQueries({ queryKey: ['application', id] });
    queryClient.invalidateQueries({ queryKey: ['applications'] });
    queryClient.invalidateQueries({ queryKey: ['agencies'] });
    queryClient.invalidateQueries({ queryKey: ['admin-summary'] });
  }

  const mutation = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onMutate: () => setError(null),
    onSuccess: refresh,
    onError: (err) => setError(errorText(err)),
  });
  const run = (fn: () => Promise<unknown>) => mutation.mutate(fn);

  if (isLoading || !app) {
    return (
      <AppShell>
        <div className="space-y-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-7 w-64" />
          <SkeletonForm sections={2} fields={4} />
        </div>
      </AppShell>
    );
  }

  const state = STATE_LABEL[app.lifecycleState];
  const address = [app.addressLine1, app.addressLine2, app.city, app.state, app.postalCode, app.country]
    .filter(Boolean)
    .join(', ');
  const potential = app.potential ?? {};
  const hasPotential = Object.values(potential).some((v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== ''));

  return (
    <AppShell>
      <Link to="/admin/agencies?tab=pending" className="text-sm text-[var(--muted)] hover:text-[var(--ink)]">
        ← Registrations
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-[var(--ink)]">{app.legalName ?? 'Application'}</h1>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      {app.tradeName && app.tradeName !== app.legalName && (
        <p className="mt-1 text-sm text-[var(--muted)]">Trades as {app.tradeName}</p>
      )}
      {app.decisionReason && (
        <p className="mt-2 text-sm text-[var(--muted)]">Reason: {app.decisionReason}</p>
      )}

      <AlertMessage message={error} onClose={() => setError(null)} />

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Agency">
          <Row label="Business type" value={app.businessType ? BUSINESS_TYPE[app.businessType] : app.isIndependent ? 'Independent agent' : null} />
          <Row label="Legal name" value={app.legalName} />
          <Row label="Trade name" value={app.tradeName} />
          <Row label="Year established" value={app.yearEstablished ? String(app.yearEstablished) : null} />
          <Row label="Branches" value={app.branches} />
          <Row label="Address" value={address || null} />
          <Row label="Website" value={app.website} />
          <Row label="Social media" value={app.socialProfile} />
          <Row label="Google Business" value={app.googleProfile} />
        </Card>

        <Card title="Contact">
          <Row label="Owner / authorised contact" value={[app.repName, app.repDesignation].filter(Boolean).join(' · ') || null} />
          <Row label="Mobile" value={app.repMobile} />
          <Row label="WhatsApp" value={app.whatsappNumber} />
          <Row label="Email" value={app.businessContactEmail ?? app.repEmail} />
          <Row label="Best way to reach" value={app.preferredChannel ? CHANNEL[app.preferredChannel] : null} />
          <Row label="Language" value={app.preferredLanguage} />
          <Row label="Heard about us from" value={app.referralSource} />
          <Row
            label="Privacy notice"
            value={app.privacyAcceptedAt ? `Accepted ${new Date(app.privacyAcceptedAt).toLocaleDateString('en-IN')}` : 'Not accepted'}
          />
          <Row label="Offers and updates" value={app.contactConsent ? 'Agreed' : 'Not agreed'} />
        </Card>

        <Card title="Business proof">
          <Row label="GSTIN" value={app.gstin} />
          <Row label="PAN (masked)" value={app.pan} />
          <Row label="Bank account (masked)" value={app.bankAccount} />
          <div className="mt-3 border-t border-[var(--line)] pt-3">
            <span className="text-sm font-bold text-[var(--ink)]">Documents</span>
            <ul className="mt-2 space-y-1.5">
              {app.documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-[var(--ink)]">
                    {d.fileName ?? d.docType} <span className="text-[var(--muted)]">({d.docType.replace(/_/g, ' ').toLowerCase()})</span>
                  </span>
                  <Badge tone={STATUS_TONE[d.status] ?? 'slate'}>{d.status.toLowerCase()}</Badge>
                </li>
              ))}
              {app.documents.length === 0 && <li className="text-sm text-[var(--muted)]">No documents yet. Ask for proof if needed.</li>}
            </ul>
          </div>
          <div className="mt-3 border-t border-[var(--line)] pt-3">
            <span className="text-sm font-bold text-[var(--ink)]">Automatic checks</span>
            <ul className="mt-2 space-y-1.5">
              {app.verifications.map((v) => (
                <li key={v.id} className="flex items-center justify-between text-sm">
                  <span className="text-[var(--ink)]">{v.checkType.replace(/_/g, ' ')}</span>
                  <Badge tone={STATUS_TONE[v.status] ?? 'slate'}>{v.status.replace(/_/g, ' ').toLowerCase()}</Badge>
                </li>
              ))}
              {app.verifications.length === 0 && (
                <li className="text-sm text-[var(--muted)]">None: no GSTIN, PAN or bank details to check. Verify by hand.</li>
              )}
            </ul>
          </div>
        </Card>

        <Card title="Business potential">
          {hasPotential ? (
            <>
              <Row label="Bookings a month" value={num(potential.monthlyBookings)} />
              <Row label="Munnar room nights a month" value={num(potential.munnarRoomNights)} />
              <Row label="Kerala packages a month" value={num(potential.keralaPackages)} />
              <Row label="Average booking value" value={potential.averageBookingValue != null ? inr(potential.averageBookingValue) : null} />
              <Row label="Expected Parakkat room nights" value={num(potential.expectedRoomNights)} />
              <Row label="Guests" value={potential.marketType ? MARKET[potential.marketType] : null} />
              <Row label="Source markets" value={potential.sourceMarkets || null} />
              <Row label="Guest types" value={potential.segments?.map((s) => SEGMENT[s]).join(', ') || null} />
              <Row label="Price range" value={potential.priceSegments?.map((s) => SEGMENT[s]).join(', ') || null} />
              <Row label="Busy seasons" value={potential.preferredSeasons || null} />
              <Row label="Works with" value={potential.partnerships || null} />
            </>
          ) : (
            <p className="text-sm text-[var(--muted)]">Not shared. Ask during the call if it helps set the tier.</p>
          )}
        </Card>
      </div>

      <div className="mt-6 space-y-6">
        {(app.lifecycleState === 'VERIFICATION' || app.lifecycleState === 'REVIEW') && (
          <ReviewChecklist app={app} pending={mutation.isPending} run={run} />
        )}
        <Actions app={app} pending={mutation.isPending} run={run} />
      </div>
    </AppShell>
  );
}

const num = (n: number | undefined) => (n != null ? n.toLocaleString('en-IN') : null);

function ReviewChecklist({ app, pending, run }: { app: ApplicationDetail; pending: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const checklist = app.reviewChecklist ?? {};
  const [notes, setNotes] = useState<Partial<Record<ChecklistItem, string>>>({});
  const duplicates = app.duplicates ?? [];
  return (
    <Card title="Review checklist">
      <p className="-mt-2 mb-4 text-sm text-[var(--muted)]">
        Tick each check once done, with a short note on the evidence. Approval needs all four.
      </p>
      <ul className="space-y-4">
        {CHECKLIST.map(({ item, label, hint }) => {
          const entry = checklist[item];
          const note = notes[item] ?? entry?.note ?? '';
          return (
            <li key={item} className="rounded-2xl bg-[var(--inner)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  {entry?.done ? (
                    <PiCheckCircleFill aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <PiCircleBold aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted)]" />
                  )}
                  <div className="min-w-0">
                    <span className="block font-bold text-[var(--ink)]">{label}</span>
                    <span className="block text-sm text-[var(--muted)]">{hint}</span>
                    {entry && (
                      <span className="mt-1 block text-xs text-[var(--muted)]">
                        {entry.done ? 'Ticked' : 'Unticked'} by {entry.byName ?? 'staff'} on{' '}
                        {new Date(entry.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    )}
                  </div>
                </div>
                <Button
                  variant={entry?.done ? 'secondary' : 'primary'}
                  disabled={pending}
                  onClick={() => run(() => adminApi.setChecklistItem(app.id, item, !entry?.done, note))}
                >
                  {entry?.done ? 'Untick' : 'Mark done'}
                </Button>
              </div>
              <Input
                className="mt-3"
                value={note}
                maxLength={1000}
                placeholder="Note: what you checked (optional)"
                onChange={(e) => setNotes((prev) => ({ ...prev, [item]: e.target.value }))}
              />
              {item === 'DUPLICATE_CHECKED' && (
                <div className="mt-3 text-sm">
                  {duplicates.length === 0 ? (
                    <span className="text-[var(--muted)]">No other registration shares this phone, email, name or GSTIN.</span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-400">
                        <PiWarningBold aria-hidden /> Possible duplicates: look into these, do not merge.
                      </span>
                      <ul className="mt-1.5 space-y-1">
                        {duplicates.map((d) => (
                          <li key={d.id}>
                            <Link to={`/admin/applications/${d.id}`} className="font-semibold text-[var(--ink)] underline-offset-4 hover:underline">
                              {d.legalName ?? 'Unnamed'}
                            </Link>{' '}
                            <span className="text-[var(--muted)]">
                              · {STATE_LABEL[d.lifecycleState].label} · same {d.matchedOn.join(', ')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Actions({ app, pending, run }: { app: ApplicationDetail; pending: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const state = app.lifecycleState;
  const [rejectReason, setRejectReason] = useState('');
  const [infoReason, setInfoReason] = useState('');
  const [signingUrl, setSigningUrl] = useState<string | null>(null);
  const open = CHECKLIST.filter(({ item }) => !app.reviewChecklist?.[item]?.done);

  return (
    <>
      {state === 'REVIEW' && (
        <Card title="Decision">
          <div className="space-y-5">
            <div>
              <Button variant="primary" disabled={pending || open.length > 0} onClick={() => run(() => adminApi.approve(app.id))}>
                Approve
              </Button>
              {open.length > 0 && (
                <p className="mt-2 text-sm text-[var(--muted)]">Tick {open.map((c) => c.label.toLowerCase()).join(', ')} first.</p>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2 border-t border-[var(--line)] pt-5">
              <Field label="Needs information">
                <Input className="sm:w-96" value={infoReason} onChange={(e) => setInfoReason(e.target.value)} placeholder="What the agency should send or correct" />
              </Field>
              <Button disabled={pending || infoReason.trim().length < 3} onClick={() => run(() => adminApi.requestResubmission(app.id, { reason: infoReason.trim() }))}>
                Ask for it
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2 border-t border-[var(--line)] pt-5">
              <Field label="Reject">
                <Input className="sm:w-96" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason (the agency sees it)" />
              </Field>
              <Button variant="danger" disabled={pending || rejectReason.trim().length < 3} onClick={() => run(() => adminApi.reject(app.id, rejectReason.trim()))}>
                Reject
              </Button>
            </div>
          </div>
        </Card>
      )}

      {(state === 'APPROVED' || state === 'COMMERCIAL_CONFIGURATION') && <CommercialSetup app={app} pending={pending} run={run} />}

      {state === 'COMMERCIAL_CONFIGURATION' && (
        <Card title="Agreement & activation">
          <p className="-mt-2 mb-4 text-sm text-[var(--muted)]">
            The agency accepts the versioned terms by signing. Rates and booking stay closed until it is active.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const res = await adminApi.sendAgreement(app.id);
                  setSigningUrl(res.signingUrl);
                })
              }
            >
              Send agreement
            </Button>
            <Button disabled={pending} onClick={() => run(() => adminApi.activate(app.id))}>
              Activate (after signing)
            </Button>
          </div>
          {signingUrl && <p className="mt-3 break-all text-xs text-[var(--muted)]">Signing link: {signingUrl}</p>}
        </Card>
      )}

      {app.agency && (state === 'ACTIVE' || state === 'SUSPENDED') && (
        <Card title="Agency">
          <div className="flex flex-wrap items-center gap-3">
            <Link to={`/admin/agencies/${app.agency.id}`} className="inline-flex h-11 items-center rounded-full px-5 text-sm font-bold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--inner)]">
              Open agency
            </Link>
            {state === 'ACTIVE' ? (
              <Button variant="danger" disabled={pending} onClick={() => run(() => adminApi.suspendAgency(app.agency!.id))}>
                Suspend
              </Button>
            ) : (
              <Button variant="primary" disabled={pending} onClick={() => run(() => adminApi.reactivateAgency(app.agency!.id))}>
                Reactivate
              </Button>
            )}
          </div>
        </Card>
      )}
    </>
  );
}

/** Onboarding SOP §5-6: tier (C by default), payment, credit, cancellation terms, owner and contract. */
function CommercialSetup({ app, pending, run }: { app: ApplicationDetail; pending: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const { user } = useAuth();
  const current = app.agency?.commercialConfigurations[0];
  const { data: tiers } = useQuery({ queryKey: ['tiers'], queryFn: adminApi.listTiers });
  const { data: staff } = useQuery({
    queryKey: ['users', 'staff-for-manager'],
    queryFn: () => usersApi.listUsers({ page: 1, role: 'ADMIN', status: 'ACTIVE' }),
    enabled: user?.role === 'ADMIN',
    retry: false,
  });

  const [tier, setTier] = useState(current?.tier ?? 'C');
  const [paymentMode, setPaymentMode] = useState<'PREPAY' | 'CREDIT'>(current?.paymentMode ?? 'PREPAY');
  const [creditLimit, setCreditLimit] = useState(current ? String(Number(current.creditLimit)) : '');
  const [creditPeriod, setCreditPeriod] = useState(current?.creditPeriodDays != null ? String(current.creditPeriodDays) : '');
  const [cancellation, setCancellation] = useState(current?.cancellationTerms ?? '');
  const [manager, setManager] = useState(app.agency?.relationshipManagerId ?? '');
  const [version, setVersion] = useState(app.agency?.agreementVersion ?? 'v1.0');
  const [validUntil, setValidUntil] = useState(app.agency?.contractValidUntil?.slice(0, 10) ?? '');

  // A new tier brings its own payment mode, until the admin changes it.
  const preset = (tiers as Record<string, { paymentMode: 'PREPAY' | 'CREDIT' }> | undefined)?.[tier];
  useEffect(() => {
    if (!current && preset) setPaymentMode(preset.paymentMode);
  }, [preset, current]);

  const credit = paymentMode === 'CREDIT';
  return (
    <Card title="Commercial setup">
      <p className="-mt-2 mb-4 text-sm text-[var(--muted)]">
        New partners start on tier C, prepaid. Credit needs finance approval first. The agency never picks its own rates.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Tier">
          <Select
            value={tier}
            onChange={setTier}
            className="h-10 w-full cursor-pointer rounded-xl bg-[var(--inner)] px-3 text-sm text-[var(--ink)]"
            options={Object.keys(tiers ?? { C: 1 }).map((t) => ({ value: t, label: `Tier ${t}` }))}
          />
        </Field>
        <Field label="Payment">
          <Select
            value={paymentMode}
            onChange={(v) => setPaymentMode(v as 'PREPAY' | 'CREDIT')}
            className="h-10 w-full cursor-pointer rounded-xl bg-[var(--inner)] px-3 text-sm text-[var(--ink)]"
            options={[
              { value: 'PREPAY', label: 'Prepaid' },
              { value: 'CREDIT', label: 'Credit (finance approved)' },
            ]}
          />
        </Field>
        <Field label="Relationship manager">
          <Select
            value={manager}
            onChange={setManager}
            className="h-10 w-full cursor-pointer rounded-xl bg-[var(--inner)] px-3 text-sm text-[var(--ink)]"
            options={[
              { value: '', label: 'Not assigned' },
              ...(staff?.items ?? []).map((u) => ({ value: u.id, label: u.name || u.email })),
            ]}
          />
        </Field>
        {credit && (
          <>
            <Field label="Credit limit (₹)">
              <Input inputMode="numeric" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value.replace(/\D/g, ''))} placeholder="Tier default" />
            </Field>
            <Field label="Credit period (days)">
              <Input inputMode="numeric" value={creditPeriod} onChange={(e) => setCreditPeriod(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="e.g. 15" />
            </Field>
          </>
        )}
        <Field label="Agreement version">
          <Input value={version} maxLength={50} onChange={(e) => setVersion(e.target.value)} placeholder="e.g. v1.0" />
        </Field>
        <Field label="Contract valid until">
          <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </Field>
      </div>
      <div className="mt-4">
        <Field label="Cancellation, refund and amendment terms">
          <textarea
            value={cancellation}
            maxLength={2000}
            rows={3}
            onChange={(e) => setCancellation(e.target.value)}
            placeholder="e.g. Free cancellation up to 15 days before arrival; 50% after; no refund within 3 days"
            className="w-full rounded-xl bg-[var(--inner)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
        </Field>
      </div>
      {current && (
        <p className="mt-3 text-sm text-[var(--muted)]">
          Now: tier {current.tier} · {current.paymentMode === 'CREDIT' ? `credit ${inr(Number(current.creditLimit))}` : 'prepaid'} ·{' '}
          {formatPaymentTerms(current.paymentTerms)}
        </p>
      )}
      <Button
        variant="primary"
        className="mt-4"
        disabled={pending}
        onClick={() =>
          run(() =>
            adminApi.setCommercialConfig(
              app.id,
              tier,
              { paymentMode, ...(credit && creditLimit ? { creditLimit: Number(creditLimit) } : {}), ...(!credit && { creditLimit: 0 }) },
              {
                creditPeriodDays: credit && creditPeriod ? Number(creditPeriod) : null,
                cancellationTerms: cancellation.trim() || null,
                relationshipManagerId: manager || null,
                agreementVersion: version.trim() || null,
                contractValidUntil: validUntil || null,
              },
            ),
          )
        }
      >
        Save terms
      </Button>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: ReactNode | null }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-[var(--muted)]">{label}</span>
      <span className="min-w-0 break-words text-right text-[var(--ink)]">{value ?? '—'}</span>
    </div>
  );
}
