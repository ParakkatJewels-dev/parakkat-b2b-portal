import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  PiArrowSquareOutBold,
  PiBriefcaseBold,
  PiBuildingsBold,
  PiCalendarCheckBold,
  PiChartLineUpBold,
  PiEnvelopeSimpleBold,
  PiEyeBold,
  PiFileTextBold,
  PiGlobeBold,
  PiMapPinBold,
  PiPhoneBold,
  PiSealCheckBold,
  PiUserCircleBold,
  PiWhatsappLogoBold,
} from 'react-icons/pi';
import type { IconType } from 'react-icons';
import * as adminApi from '../api/admin.api';
import { Button, Modal, inr } from '../components/ui/kit';
import { SkeletonLines } from '../components/ui/Skeleton';
import { useNavigate } from '../lib/router';
import { splitProofName } from '../shared/proofKinds';
import { StatusBadge } from './rowMenu';

const date = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : null;
const words = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const list = (v?: string[] | null) => (v && v.length ? v.map(words).join(', ') : null);
const num = (v?: number | null) => (v === null || v === undefined ? null : v.toLocaleString('en-IN'));

const BUSINESS_TYPE: Record<string, string> = {
  PROPRIETOR: 'Proprietor', PARTNERSHIP: 'Partnership', COMPANY: 'Company', FREELANCER: 'Freelancer', OTHER: 'Other',
};
const MARKET: Record<string, string> = { DOMESTIC: 'Domestic', INTERNATIONAL: 'International', BOTH: 'Domestic and international' };

function link(url?: string | null) {
  if (!url) return null;
  const href = /^https?:\/\//.test(url) ? url : `https://${url}`;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:no-underline">
      {url}
    </a>
  );
}

/** One label / value row. Empty values say so, so every field of the agency is listed. */
/** One fact. A fact that was not given is left out, so the window shows only what is known. */
function Row({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-3 py-2">
      <dt className="text-[14px] font-medium text-[var(--muted)]">{label}</dt>
      <dd className={`min-w-0 text-[15px] font-bold text-[var(--ink)] [overflow-wrap:anywhere] ${mono ? 'font-mono' : ''}`}>{children}</dd>
    </div>
  );
}

function Section({ icon: Icon, title, children, className = '' }: { icon: IconType; title: string; children: ReactNode; className?: string }) {
  return (
    // A section with no facts at all is hidden.
    <section className={`rounded-2xl border border-[var(--line)] p-4 [&:has(>dl:empty)]:hidden ${className}`}>
      <h4 className="mb-1 flex items-center gap-2 text-[15px] font-bold text-[var(--ink)]">
        <Icon className="h-4 w-4" aria-hidden /> {title}
      </h4>
      <dl className="divide-y divide-[var(--line)]">{children}</dl>
    </section>
  );
}

function Kpi({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-2xl bg-[var(--surface-2,rgba(15,23,42,0.04))] px-4 py-3 dark:bg-white/5">
      <div className="text-[13px] text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-xl font-bold text-[var(--ink)]">{value}</div>
    </div>
  );
}

function Chip({ href, icon: Icon, children }: { href: string; icon: IconType; children: ReactNode }) {
  return (
    <a
      href={href}
      target={href.startsWith('http') ? '_blank' : undefined}
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-sm font-semibold text-[var(--ink)] hover:bg-black/5 dark:hover:bg-white/10"
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="truncate">{children}</span>
    </a>
  );
}

/** Everything about an agency on one screen, opened from the ⋮ menu of the Agencies tab. */
export function AgencyDetailsModal({ agencyId, onClose }: { agencyId: string; onClose: () => void }) {
  const { data: a, isLoading, isError } = useQuery({
    queryKey: ['agency-detail', agencyId],
    queryFn: () => adminApi.getAgencyDetail(agencyId),
  });
  const navigate = useNavigate();
  const go = (to: string) => { onClose(); navigate(to); };

  const terms = a?.commercialConfigurations?.[0];
  const p = a?.profile ?? null;
  const pot = p?.potential ?? null;
  const m = a?.monitoring;
  const tierText = terms ? `Tier ${terms.tier}` : p?.chosenTier ? `Tier ${p.chosenTier.tier}` : null;
  const initials = (a?.legalName ?? '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const whatsapp = p?.whatsappNumber?.replace(/\D/g, '');

  async function openDocument(docId: string) {
    if (!a?.applicationId) return;
    const url = await adminApi.documentUrl(a.applicationId, docId);
    window.open(url, '_blank', 'noopener');
  }

  return (
    <Modal
      title="Agency details"
      onClose={onClose}
      large
      footer={
        <>
          {a && (
            <Button onClick={() => go(`/admin/bookings?agency=${a.id}&name=${encodeURIComponent(a.legalName)}`)}>
              <PiCalendarCheckBold className="h-4 w-4" /> View bookings
            </Button>
          )}
          <Button variant="primary" onClick={() => go(`/admin/agencies/${agencyId}`)}>
            <PiArrowSquareOutBold className="h-4 w-4" /> Open full page
          </Button>
        </>
      }
    >
      {isLoading && <SkeletonLines rows={8} />}
      {isError && <p className="text-base text-red-600">Could not load this agency.</p>}
      {a && (
        <div className="space-y-4 pb-2">
          {/* Who it is, at a glance */}
          <header className="flex flex-wrap items-start gap-4 rounded-2xl border border-[var(--line)] p-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--ink)] text-lg font-bold text-[var(--surface)]">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-2xl font-bold leading-tight text-[var(--ink)] [overflow-wrap:anywhere]">{a.legalName}</h3>
              {p?.tradeName && p.tradeName !== a.legalName && (
                <p className="text-base text-[var(--muted)]">Trading as {p.tradeName}</p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={a.status} />
                {tierText && (
                  <span className="rounded-full border border-violet-300 bg-violet-50 px-2.5 py-0.5 text-[13px] font-semibold text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                    {tierText}
                  </span>
                )}
                {a.isIndependent && (
                  <span className="rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-[13px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
                    Independent agent
                  </span>
                )}
                <span className="text-sm text-[var(--muted)]">
                  {a.activatedAt ? `Active since ${date(a.activatedAt)}` : `Added on ${date(a.createdAt)}`}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Chip href={`mailto:${a.contactEmail}`} icon={PiEnvelopeSimpleBold}>{a.contactEmail}</Chip>
                <Chip href={`tel:${a.contactPhone}`} icon={PiPhoneBold}>{a.contactPhone}</Chip>
                {whatsapp && (
                  <Chip href={`https://wa.me/${whatsapp.length === 10 ? `91${whatsapp}` : whatsapp}`} icon={PiWhatsappLogoBold}>
                    {p?.whatsappNumber}
                  </Chip>
                )}
              </div>
            </div>
          </header>

          {/* How it is doing */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Kpi label="Bookings" value={a.stats.bookings} />
            <Kpi label="Net revenue" value={inr(m?.netRevenue ?? 0)} />
            <Kpi label="Outstanding" value={inr(a.stats.outstanding)} />
          </div>

          <div className="gap-4 lg:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
            <Section icon={PiBuildingsBold} title="Business">
              <Row label="Legal name">{a.legalName}</Row>
              <Row label="Trade name">{p?.tradeName}</Row>
              <Row label="Business type">{p?.businessType ? BUSINESS_TYPE[p.businessType] ?? words(p.businessType) : null}</Row>
              <Row label="GSTIN" mono>{a.gstin}</Row>
              <Row label="PAN" mono>{a.pan}</Row>
              <Row label="Established">{p?.yearEstablished}</Row>
              <Row label="Branches">{p?.branches}</Row>
              <Row label="Heard about us">{p?.referralSource}</Row>
            </Section>

            <Section icon={PiPhoneBold} title="Contact">
              <Row label="Sign-in email">{a.contactEmail}</Row>
              <Row label="Phone">{a.contactPhone}</Row>
              <Row label="WhatsApp">{p?.whatsappNumber}</Row>
              <Row label="Business email">{p?.businessContactEmail}</Row>
              <Row label="Business phone">{p?.businessContactPhone}</Row>
              <Row label="Best way to reach">{p?.preferredChannel ? words(p.preferredChannel) : null}</Row>
              <Row label="Language">{p?.preferredLanguage}</Row>
              <Row label="Updates by message">{p ? (p.contactConsent ? 'Agreed' : 'Not agreed') : null}</Row>
            </Section>

            <Section icon={PiUserCircleBold} title="Authorised representative">
              <Row label="Name">{p?.repName}</Row>
              <Row label="Designation">{p?.repDesignation}</Row>
              <Row label="Mobile">{p?.repMobile}</Row>
              <Row label="Email">{p?.repEmail}</Row>
            </Section>

            <Section icon={PiMapPinBold} title="Address">
              <Row label="Address">{[p?.addressLine1, p?.addressLine2].filter(Boolean).join(', ')}</Row>
              <Row label="City">{p?.city}</Row>
              <Row label="State">{p?.state}</Row>
              <Row label="Postal code">{p?.postalCode}</Row>
              <Row label="Country">{p?.country}</Row>
            </Section>

            <Section icon={PiGlobeBold} title="Online presence">
              <Row label="Website">{link(p?.website)}</Row>
              <Row label="Social media">{link(p?.socialProfile)}</Row>
              <Row label="Google profile">{link(p?.googleProfile)}</Row>
            </Section>

            <Section icon={PiChartLineUpBold} title="Business potential (their estimate)">
              <Row label="Bookings a month">{num(pot?.monthlyBookings)}</Row>
              <Row label="Munnar room nights">{num(pot?.munnarRoomNights)}</Row>
              <Row label="Expected Parakkat nights">{num(pot?.expectedRoomNights)}</Row>
              <Row label="Kerala packages a month">{num(pot?.keralaPackages)}</Row>
              <Row label="Average booking value">{pot?.averageBookingValue ? inr(pot.averageBookingValue) : null}</Row>
              <Row label="Market">{pot?.marketType ? MARKET[pot.marketType] : null}</Row>
              <Row label="Source markets">{pot?.sourceMarkets}</Row>
              <Row label="Guest segments">{list(pot?.segments)}</Row>
              <Row label="Price segments">{list(pot?.priceSegments)}</Row>
              <Row label="Preferred seasons">{pot?.preferredSeasons}</Row>
              <Row label="Hotel partnerships">{pot?.partnerships}</Row>
            </Section>

            <Section icon={PiBriefcaseBold} title="Bookings and payments">
              <Row label="Bookings made">{m?.bookings ?? a.stats.bookings}</Row>
              <Row label="Confirmed stays">{m?.confirmedBookings ?? 0}</Row>
              <Row label="Last 90 days">{m?.bookingsLast90Days ?? 0}</Row>
              <Row label="Average daily rate">{inr(m?.averageDailyRate ?? 0)}</Row>
              <Row label="Cancellations">{`${m?.cancellationPct ?? 0}%`}</Row>
              <Row label="Last booking">{date(m?.lastBookingAt)}</Row>
              <Row label="Invoiced">{inr(a.stats.invoiced)}</Row>
              <Row label="Paid">{inr(a.stats.paid)}</Row>
            </Section>

            <Section icon={PiSealCheckBold} title="Onboarding">
              <Row label="Privacy notice">{p?.privacyAcceptedAt ? `Accepted ${date(p.privacyAcceptedAt)}` : null}</Row>
              <Row label="Verified by sales">{p?.salesVerified ? `${p.salesVerified.byName ?? 'Sales'} · ${date(p.salesVerified.at)}` : null}</Row>
              <Row label="Tier chosen by">{p?.chosenTier ? `${p.chosenTier.byName ?? 'Staff'} · ${date(p.chosenTier.at)}` : null}</Row>
              <Row label="Approved">{date(p?.decidedAt)}</Row>
              <Row label="Active since">{date(a.activatedAt)}</Row>
            </Section>

            <Section icon={PiFileTextBold} title={`Documents (${a.documents.length})`} className="lg:col-span-2">
              {a.documents.length === 0 ? (
                <p className="py-2.5 text-[15px] italic text-[var(--muted)]">No documents.</p>
              ) : (
                a.documents.map((d) => {
                  const { kind, name } = splitProofName(d.fileName);
                  return (
                    <div key={d.id} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-[var(--ink)]" title={name}>{name || words(d.docType)}</div>
                        <div className="text-sm text-[var(--muted)]">
                          {kind ?? words(d.docType)} · uploaded {date(d.uploadedAt)}
                        </div>
                      </div>
                      {a.applicationId && (
                        <Button onClick={() => void openDocument(d.id)}>
                          <PiEyeBold className="h-4 w-4" /> View
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </Section>
          </div>
        </div>
      )}
    </Modal>
  );
}
