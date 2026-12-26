import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PiCheckCircleFill,
  PiCircleBold,
  PiEyeBold,
  PiSealCheckFill,
  PiWarningBold,
} from 'react-icons/pi';
import { Link, useParams } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { Skeleton, SkeletonForm } from '../components/ui/Skeleton';
import { Badge, Button, Card, Field, Input, Modal, Select, inr, type Tone } from '../components/ui/kit';
import * as adminApi from '../api/admin.api';
import { useStaffRole } from '../hooks/useStaffRole';
import { RejectModal } from './RejectModal';
import { NeedsInfoModal } from './NeedsInfoModal';
import type { ApplicationDetail, ChecklistItem, DocumentRecord } from '../types/admin';
import type { LifecycleState } from '../types/onboarding';
import { AlertMessage } from '../components/ui/AlertMessage';
import { passwordOk, suggestPassword } from '../shared/password';
import { PasswordChecklist } from '../shared/PasswordChecklist';

/** The application states of Onboarding SOP §7, as the portal's lifecycle names them. */
const STATE_LABEL: Record<LifecycleState, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Draft', tone: 'slate' },
  VERIFICATION: { label: 'Submitted · checking', tone: 'sky' },
  REVIEW: { label: 'Under review', tone: 'amber' },
  APPROVED: { label: 'Waiting for admin verification', tone: 'violet' },
  COMMERCIAL_CONFIGURATION: { label: 'Waiting for admin verification', tone: 'violet' },
  ACTIVE: { label: 'Active', tone: 'green' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  SUSPENDED: { label: 'Suspended', tone: 'red' },
};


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
  const [viewing, setViewing] = useState<DocumentRecord | null>(null);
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
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[var(--ink)]">{app.legalName ?? 'Application'}</h1>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      {app.tradeName && app.tradeName !== app.legalName && (
        <p className="mt-1 text-base text-[var(--muted)]">Trades as {app.tradeName}</p>
      )}
      {app.decisionReason && (
        <p className="mt-2 text-base text-[var(--muted)]">Reason: {app.decisionReason}</p>
      )}

      <AlertMessage message={error} onClose={() => setError(null)} />

      {(app.duplicates?.length ?? 0) > 0 && (
        <section className="mt-5 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="flex flex-wrap items-center gap-3 px-5 py-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              <PiWarningBold aria-hidden className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-[var(--ink)]">
                Possible duplicate <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{app.duplicates!.length}</span>
              </h2>
              <p className="text-sm text-[var(--muted)]">Some of these details already exist elsewhere. Agents of the same agency can share its PAN and GSTIN, so this is only a warning: check each one before approving.</p>
            </div>
          </div>
          <DuplicateList items={app.duplicates!} />
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Agency">
          <Facts>
          <Row label="Business type" value={app.businessType ? BUSINESS_TYPE[app.businessType] : app.isIndependent ? 'Independent agent' : null} />
          <Row label="Legal name" value={app.legalName} />
          <Row label="Trade name" value={app.tradeName} />
          <Row label="Year established" value={app.yearEstablished ? String(app.yearEstablished) : null} />
          <Row label="Branches" value={app.branches} />
          <Row wide label="Address" value={address || null} />
          <Row label="Website" value={app.website} />
          <Row label="Social media" value={app.socialProfile} />
          <Row label="Google Business" value={app.googleProfile} />
          </Facts>
        </Card>

        <Card title="Contact">
          <Facts>
          <Row wide label="Owner / authorised contact" value={[app.repName, app.repDesignation].filter(Boolean).join(' · ') || null} />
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
          </Facts>
        </Card>

        {viewing && <DocumentViewer applicationId={app.id} doc={viewing} onClose={() => setViewing(null)} />}
        <Card title="Business proof">
          <Facts>
          <Row label="GSTIN" value={app.gstin} />
          <Row label="PAN" value={app.pan} />
          <Row label="Bank account (masked)" value={app.bankAccount} />
          </Facts>
          <div className="mt-3 border-t border-[var(--line)] pt-3">
            <span className="text-base font-bold text-[var(--ink)]">Documents</span>
            <ul className="mt-2 space-y-1.5">
              {app.documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 text-base">
                  <span className="min-w-0 truncate text-[var(--ink)]">
                    {d.fileName ?? d.docType} <span className="text-[var(--muted)]">({d.docType.replace(/_/g, ' ').toLowerCase()})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewing(d)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--line)] px-4 text-base font-bold text-[var(--ink)] transition-colors hover:bg-[var(--inner)]"
                  >
                    <PiEyeBold aria-hidden className="h-4 w-4" /> View
                  </button>
                </li>
              ))}
              {app.documents.length === 0 && <li className="text-base text-[var(--muted)]">No documents yet. Ask for proof if needed.</li>}
            </ul>
          </div>
        </Card>

        <Card title="Business potential">
          {hasPotential ? (
            <Facts>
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
            </Facts>
          ) : (
            <p className="text-base text-[var(--muted)]">Not shared. Ask during the call if it helps set the tier.</p>
          )}
        </Card>
      </div>

      <div className="mt-6 space-y-6">
        <SalesCheck app={app} />
        {(app.lifecycleState === 'VERIFICATION' || app.lifecycleState === 'REVIEW') && (
          <ReviewChecklist app={app} pending={mutation.isPending} run={run} />
        )}
        <Actions app={app} pending={mutation.isPending} run={run} />
      </div>
    </AppShell>
  );
}

const num = (n: number | undefined) => (n != null ? n.toLocaleString('en-IN') : null);

/** Step 1 is the sales approval, step 2 the admin's final approval: this says where the registration is. */
function SalesCheck({ app }: { app: ApplicationDetail }) {
  const staffRole = useStaffRole();
  const state = app.lifecycleState;
  if (state !== 'VERIFICATION' && state !== 'REVIEW') return null;
  const mark = app.reviewChecklist?.SALES_VERIFIED;
  if (mark) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-base dark:border-emerald-900/50 dark:bg-emerald-950/30">
        <PiSealCheckFill aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        <div>
          <span className="block font-bold text-emerald-800 dark:text-emerald-300">
            Approved by {mark.byName ?? 'sales'} (sales) on {new Date(mark.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
          <span className="block text-emerald-700 dark:text-emerald-400">
            {staffRole ? 'Sent to the admin for the final approval.' : 'Please check it again and give the final approval below.'}
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--inner)] p-4 text-base text-[var(--muted)]">
      {staffRole
        ? 'Step 1 of 2: do the four checks below, then verify and submit. An admin checks it again and gives the final approval.'
        : 'Not approved by sales yet. You can still do the checks and approve it yourself.'}
    </div>
  );
}

function ReviewChecklist({ app, pending, run }: { app: ApplicationDetail; pending: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const staffRole = useStaffRole();
  const checklist = app.reviewChecklist ?? {};
  const allDone = CHECKLIST.every(({ item }) => checklist[item]?.done);
  const [notes, setNotes] = useState<Partial<Record<ChecklistItem, string>>>({});
  const [asking, setAsking] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [askingInfo, setAskingInfo] = useState(false);
  const duplicates = app.duplicates ?? [];
  const needsInfo = checklist.NEEDS_INFO;
  return (
    <Card title="Review checklist">
      {needsInfo && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-700 dark:bg-amber-950/30">
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-amber-800 dark:text-amber-300">Needs information from the agency</p>
            <p className="mt-1 text-base text-[var(--ink)]">{needsInfo.reason}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Asked by {needsInfo.byName ?? 'staff'} on {new Date(needsInfo.at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
            </p>
          </div>
          <Button disabled={pending} onClick={() => run(() => adminApi.infoReceived(app.id))}>
            <PiCheckCircleFill aria-hidden className="h-5 w-5" /> Mark as received
          </Button>
        </div>
      )}
      <p className="-mt-2 mb-4 text-base text-[var(--muted)]">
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
                    <span className="block text-base text-[var(--muted)]">{hint}</span>
                    {entry && (
                      <span className="mt-1 block text-sm text-[var(--muted)]">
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
                <div className="mt-3 text-base">
                  {duplicates.length === 0 ? (
                    <span className="text-[var(--muted)]">No other registration, agency or login shares this phone, email, name, GSTIN or PAN.</span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-400">
                        <PiWarningBold aria-hidden /> Possible duplicates (shown at the top of the page): look into these, do not merge.
                      </span>
                      <DuplicateList items={duplicates} />
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {staffRole && !checklist.SALES_VERIFIED && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-5">
          <span className="text-base text-[var(--muted)]">
            {allDone ? 'All four checks done. The admin gives the final approval.' : 'Tick all four checks first.'}
          </span>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {(app.lifecycleState === 'VERIFICATION' || app.lifecycleState === 'REVIEW') && (
              <>
                <Button variant="danger" disabled={pending} onClick={() => setRejecting(true)}>
                  Reject
                </Button>
                <Button disabled={pending} onClick={() => setAskingInfo(true)}>
                  Ask for information
                </Button>
              </>
            )}
            <Button variant="primary" disabled={pending || !allDone} onClick={() => setAsking(true)}>
              <PiSealCheckFill aria-hidden className="h-5 w-5" />
              Verify &amp; submit for final approval
            </Button>
          </div>
        </div>
      )}
      {rejecting && (
        <RejectModal
          name={app.legalName}
          pending={pending}
          onClose={() => setRejecting(false)}
          onConfirm={(text) => {
            run(() => adminApi.reject(app.id, text));
            setRejecting(false);
          }}
        />
      )}
      {askingInfo && (
        <NeedsInfoModal
          name={app.repName || app.legalName}
          pending={pending}
          onClose={() => setAskingInfo(false)}
          onConfirm={(text) => {
            run(() => adminApi.askForInfo(app.id, text));
            setAskingInfo(false);
          }}
        />
      )}
      {asking && (
        <LoginPasswordModal
          app={app}
          title="Verify and open the agency's login"
          confirmLabel="Verify and send email"
          onConfirm={(password, tier) => adminApi.salesVerify(app.id, password, tier)}
          onClose={() => setAsking(false)}
        />
      )}
    </Card>
  );
}

function Actions({ app, pending, run }: { app: ApplicationDetail; pending: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const staffRole = useStaffRole();
  const state = app.lifecycleState;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [asking, setAsking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [askingInfo, setAskingInfo] = useState(false);
  // The tier the agency goes live on: the one sales chose, else its current one; the admin can change it here.
  const [tier, setTier] = useState(app.reviewChecklist?.TIER?.tier ?? app.agency?.commercialConfigurations[0]?.tier ?? '');
  const { data: tiers } = useQuery({ queryKey: ['tiers'], queryFn: adminApi.listTiers, enabled: !staffRole });
  const decided = state === 'APPROVED' || state === 'COMMERCIAL_CONFIGURATION';
  // Checks only matter before the approval; an approved registration has done them all.
  const open = decided ? [] : CHECKLIST.filter(({ item }) => !app.reviewChecklist?.[item]?.done);
  const readyToActivate = decided || !!app.reviewChecklist?.SALES_VERIFIED;

  return (
    <>
      {(state === 'VERIFICATION' || state === 'REVIEW' || decided) && !staffRole && (
        <Card title="Final decision">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-base text-[var(--muted)]">
              {open.length > 0
                ? `Tick ${open.map((c) => c.label.toLowerCase()).join(', ')} first.`
                : readyToActivate
                  ? 'All checks done. Approving makes the agency active, and it can sign in and book.'
                  : 'All checks done. Approving opens the agency\'s login, emails the password and makes it active.'}
            </p>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <Button variant="danger" disabled={pending} onClick={() => setRejecting(true)}>
                Reject
              </Button>
              {!decided && (
                <Button disabled={pending} onClick={() => setAskingInfo(true)}>
                  Ask for information
                </Button>
              )}
              <Button
                variant="primary"
                disabled={pending || open.length > 0}
                onClick={() => (readyToActivate ? setConfirming(true) : setAsking(true))}
              >
                <PiCheckCircleFill aria-hidden className="h-5 w-5" />
                {readyToActivate ? 'Final approve' : 'Approve'}
              </Button>
            </div>
          </div>
          {askingInfo && (
            <NeedsInfoModal
              name={app.repName || app.legalName}
              pending={pending}
              onClose={() => setAskingInfo(false)}
              onConfirm={(text) => {
                run(() => adminApi.askForInfo(app.id, text));
                setAskingInfo(false);
              }}
            />
          )}
          {asking && (
            <LoginPasswordModal
              app={app}
              title="Approve and open the agency's login"
              confirmLabel="Approve and send email"
              onConfirm={(password, tier) => adminApi.approve(app.id, password, tier)}
              onClose={() => setAsking(false)}
            />
          )}
          {confirming && (
            <Modal
              title="Give the final approval?"
              onClose={() => setConfirming(false)}
              footer={
                <>
                  <Button onClick={() => setConfirming(false)}>Cancel</Button>
                  <Button
                    variant="primary"
                    disabled={pending || !tier}
                    onClick={() => {
                      run(() => adminApi.approve(app.id, undefined, tier));
                      setConfirming(false);
                    }}
                  >
                    <PiCheckCircleFill aria-hidden className="h-5 w-5" />
                    Final approve
                  </Button>
                </>
              }
            >
              <p className="text-base text-[var(--muted)]">
                <span className="font-bold text-[var(--ink)]">{app.legalName ?? 'This registration'}</span> becomes active on the tier below, prepaid. It can sign in and book straight away.
              </p>
              <dl className="mt-4 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] text-base">
                {app.reviewChecklist?.SALES_VERIFIED && (
                <div className="flex justify-between gap-4 px-4 py-3">
                  <dt className="text-[var(--muted)]">Verified by sales</dt>
                  <dd className="font-semibold text-[var(--ink)]">
                    {app.reviewChecklist?.SALES_VERIFIED?.byName ?? 'Sales'}
                    {app.reviewChecklist?.SALES_VERIFIED?.at &&
                      ` · ${new Date(app.reviewChecklist.SALES_VERIFIED.at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}`}
                  </dd>
                </div>
                )}
                <div className="flex justify-between gap-4 px-4 py-3">
                  <dt className="self-center text-[var(--muted)]">Tier</dt>
                  <dd>
                    <Select
                      value={tier}
                      onChange={setTier}
                      className="h-10 cursor-pointer rounded-xl bg-[var(--inner)] px-3 text-base font-semibold text-[var(--ink)]"
                      options={[
                        ...(tier ? [] : [{ value: '', label: 'Select tier' }]),
                        ...Object.entries((tiers ?? {}) as Record<string, { markupPct: number }>).map(([code, p]) => ({
                          value: code,
                          label: `Tier ${code} · ${p.markupPct}% markup`,
                        })),
                      ]}
                    />
                  </dd>
                </div>
              </dl>
            </Modal>
          )}
          {rejecting && (
            <Modal
              title="Reject this registration"
              onClose={() => setRejecting(false)}
              footer={
                <>
                  <Button onClick={() => setRejecting(false)}>Cancel</Button>
                  <Button
                    variant="danger"
                    disabled={pending || reason.trim().length < 3}
                    onClick={() => {
                      const text = reason.trim();
                      run(() => adminApi.reject(app.id, text));
                      setRejecting(false);
                      setReason('');
                    }}
                  >
                    Reject
                  </Button>
                </>
              }
            >
              <p className="mb-3 text-base text-[var(--muted)]">
                The agency sees this reason and cannot sign in.
              </p>
              <textarea
                rows={4}
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for rejecting"
                className="w-full resize-none rounded-xl bg-[var(--inner)] px-3.5 py-2.5 text-base text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent placeholder:text-[var(--muted)] focus:ring-[var(--accent)]"
              />
            </Modal>
          )}
        </Card>
      )}

      {staffRole && (state === 'APPROVED' || state === 'COMMERCIAL_CONFIGURATION') && (
        <Card title="Next steps">
          <p className="text-base text-[var(--muted)]">Waiting for admin verification. The agency becomes active once an admin approves it.</p>
        </Card>
      )}


      {app.agency && (state === 'ACTIVE' || state === 'SUSPENDED') && (
        <Card title="Agency">
          <div className="flex flex-wrap items-center gap-3">
            <Link to={`/admin/agencies/${app.agency.id}`} className="inline-flex h-11 items-center rounded-full px-5 text-base font-bold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--inner)]">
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

/** Shows one uploaded proof inside the page: a PDF in a frame, a photo as an image. */
function DocumentViewer({ applicationId, doc, onClose }: { applicationId: string; doc: DocumentRecord; onClose: () => void }) {
  const { data: url, isLoading, isError } = useQuery({
    queryKey: ['document-url', applicationId, doc.id],
    queryFn: () => adminApi.documentUrl(applicationId, doc.id),
    staleTime: 240_000,
  });
  const name = doc.fileName ?? doc.docType;
  const isImage = (doc.contentType ?? '').startsWith('image/') || /\.(jpe?g|png)$/i.test(name);
  return (
    <Modal large closeOutside={false} title={`${doc.docType.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())} · ${name}`} onClose={onClose}>
      {isLoading && <div className="flex h-[70vh] items-center justify-center text-base text-[var(--muted)]">Loading the document…</div>}
      {isError && <div className="flex h-40 items-center justify-center text-base text-red-600">The document could not be opened. Please try again.</div>}
      {url && (isImage ? (
        <img src={url} alt={name} className="mx-auto max-h-[75vh] w-auto rounded-xl border border-[var(--line)]" />
      ) : (
        <iframe src={url} title={name} className="h-[75vh] w-full rounded-xl border border-[var(--line)] bg-white" />
      ))}
    </Modal>
  );
}

/** A card's facts, two to a row, so the answers read like a filled-in form. */
function Facts({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">{children}</dl>;
}

/** One fact: a small grey label with the answer in bold underneath. */
function Row({ label, value, wide }: { label: string; value: ReactNode | null; wide?: boolean }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div className={`min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
      <dt className="text-[15px] text-[var(--muted)]">{label}</dt>
      <dd className={`mt-1 break-words text-[17px] ${empty ? 'text-[var(--muted)]' : 'font-semibold text-[var(--ink)]'}`}>{empty ? '—' : value}</dd>
    </div>
  );
}


/**
 * Approving opens the agency's login: this window shows the password it will get, which can be changed,
 * and sends it to the agency by email in the welcome message.
 */

function LoginPasswordModal({
  app,
  title,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  app: ApplicationDetail;
  title: string;
  confirmLabel: string;
  onConfirm: (password: string, tier: string) => Promise<{ loginEmail: string | null; emailSent: boolean }>;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState(suggestPassword);
  // No default: the tier is picked by hand every time.
  const [tier, setTier] = useState('');
  const { data: tiers } = useQuery({ queryKey: ['tiers'], queryFn: adminApi.listTiers });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [delivered, setDelivered] = useState(true);
  const email = app.businessContactEmail ?? app.repEmail ?? '';
  const tooShort = !passwordOk(password.trim());

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await onConfirm(password.trim(), tier);
      setSentTo(res.loginEmail ?? email);
      setDelivered(res.emailSent);
      for (const key of [['application', app.id], ['applications'], ['agencies'], ['admin-summary']]) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <Modal title="Approved" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
        {delivered ? (
          <div className="flex items-start gap-3">
            <PiCheckCircleFill className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            <p className="text-base">
              The welcome email with the sign-in details has been sent to <strong>{sentTo}</strong>. The agency can sign in now.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <PiWarningBold className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
              <p className="text-base">
                The login is ready, but <strong>the email could not be sent</strong>. Share these details with the agency yourself.
              </p>
            </div>
            <div className="rounded-xl bg-[var(--inner)] px-4 py-3 text-base">
              <div>Email: <strong>{sentTo}</strong></div>
              <div>Password: <strong className="font-mono">{password.trim()}</strong></div>
            </div>
          </div>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      title={title}
      closeOutside={false}
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={confirm} disabled={busy || tooShort || !tier}>
            {busy ? 'Sending…' : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-base text-[var(--muted)]">
          These sign-in details will be emailed to {app.legalName ?? 'the agency'}.
        </p>
        <Field label="Tier *">
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            // choice-select: the project's roomy list with dividers, the markup at the right and a tick.
            className={`choice-select tier-select w-full cursor-pointer rounded-xl bg-[var(--inner)] px-4 py-3 text-base outline-none ring-1 ring-inset focus:ring-[var(--accent)] ${tier ? 'font-semibold text-[var(--ink)] ring-transparent' : 'text-[var(--muted)] ring-amber-300'}`}
          >
            {/* The prompt shows in the box only, never as a row in the list. */}
            <option value="" disabled hidden>Select tier</option>
            {Object.entries(tiers ?? {}).map(([code, p]) => (
              <option key={code} value={code} data-note={`${p.markupPct}% markup`}>
                Tier {code}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Password">
          <div className="flex gap-2">
            <Input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="font-mono text-base"
            />
            <Button type="button" onClick={() => setPassword(suggestPassword())} disabled={busy}>
              New
            </Button>
          </div>
        </Field>
        <PasswordChecklist password={password.trim()} className="mt-2" />
        {error && <AlertMessage message={error} />}
      </div>
    </Modal>
  );
}



/** SOME_STATUS -> Some status, for values without a label of their own. */
const titleCase = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ');

/** Each place the same details already exist, one row each: what it is, who is behind it, its status, and what matches. */
function DuplicateList({ items }: { items: NonNullable<ApplicationDetail['duplicates']> }) {
  return (
    <div className="overflow-x-auto border-t border-[var(--line)]">
      <table className="w-full text-left text-[15px]">
        <thead>
          <tr className="bg-[var(--inner)] text-[13px] text-[var(--muted)]">
            <th className="px-5 py-2.5 font-semibold">Already exists as</th>
            <th className="px-5 py-2.5 font-semibold">Person and contact</th>
            <th className="px-5 py-2.5 font-semibold">Status</th>
            <th className="px-5 py-2.5 font-semibold">Same details</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--line)]">
          {items.map((d) => {
            const to =
              d.kind === 'agency' || (d.kind === 'user' && d.agencyId)
                ? `/admin/agencies/${d.agencyId}`
                : d.kind === 'user'
                  ? null
                  : `/admin/applications/${d.applicationId ?? d.id}`;
            const where =
              d.kind === 'application' || !d.kind
                ? d.lifecycleState
                  ? (STATE_LABEL[d.lifecycleState]?.label ?? titleCase(d.lifecycleState))
                  : null
                : d.status
                  ? titleCase(d.status)
                  : null;
            const matches = d.matches ?? d.matchedOn.map((field) => ({ field, value: '' }));
            const name = d.legalName ?? 'Unnamed';
            return (
              <tr key={`${d.kind ?? 'application'}-${d.id}`} className="align-top">
                <td className="px-5 py-3">
                  {to ? (
                    <Link to={to} className="font-bold text-[var(--ink)] underline-offset-4 hover:underline">{name}</Link>
                  ) : (
                    <span className="font-bold text-[var(--ink)]">{name}</span>
                  )}
                  <span className="block text-[13px] text-[var(--muted)]">{d.type ?? 'Registration'}</span>
                </td>
                <td className="px-5 py-3">
                  {d.person && <span className="block font-semibold text-[var(--ink)]">{d.person}</span>}
                  {d.email && <span className="block text-[13px] text-[var(--muted)] [overflow-wrap:anywhere]">{d.email}</span>}
                  {d.phone && <span className="block text-[13px] tabular-nums text-[var(--muted)]">{d.phone}</span>}
                  {!d.person && !d.email && !d.phone && <span className="text-[var(--muted)]">—</span>}
                </td>
                <td className="whitespace-nowrap px-5 py-3">
                  {where ? (
                    <span className="rounded-full bg-[var(--inner)] px-2.5 py-1 text-[13px] font-semibold text-[var(--ink)]">{where}</span>
                  ) : (
                    <span className="text-[var(--muted)]">—</span>
                  )}
                </td>
                <td className="px-5 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {matches.map((m) => (
                      <span key={m.field} className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[13px] text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:ring-amber-800">
                        <span className="font-semibold">{m.field}</span>
                        {m.value && <span className="text-amber-800/80 dark:text-amber-200/80">{m.value}</span>}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
