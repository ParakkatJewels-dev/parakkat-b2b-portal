/**
 * Sample data for exploring the portal locally: an onboarding application at every lifecycle
 * stage, plus bookings, invoices, payments, support tickets and notifications for the seeded
 * "Demo Travels" agency.
 *
 *   npm run db:demo              add the sample data (skipped if it is already there)
 *   npm run db:demo -- --reset   remove the sample data and add it again
 *
 * Every row this script writes has an id starting with `dddddddd-`, so a reset removes exactly
 * this data and nothing else. It creates no user logins (those would be real Supabase Auth
 * accounts); bookings belong to the seeded agency@demo.com / agent@demo.com users, so run
 * `npm run db:seed` first. It refuses to run against anything but a local database.
 */
import crypto from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { env } from '../src/config/env';
import { hashPassword } from '../src/modules/auth/password.service';
import { computeGst } from '../src/modules/finance/gst';

const prisma = new PrismaClient();

const PREFIX = 'dddddddd-';
const DEMO_AGENCY_ID = '00000000-0000-0000-0000-0000000000a1'; // seeded "Demo Travels Pvt Ltd"
const DEMO_AGENCY_GSTIN = '27AABCU9603R1ZM';

/** Demo ids: a valid UUID per kind of record, e.g. id('a', 3) for the third application. */
const KIND: Record<string, string> = {
  app: '0a00', verif: '0a10', doc: '0a20', config: '0a30', agency: '0a90',
  booking: '0b00', corr: '0b01', rebook: '0b10', invoice: '0c00', payment: '0d00', cn: '0e00',
  ticket: '0f00', msg: '0f10', notif: '0f20', audit: '0f30',
};
let counters: Record<string, number> = {};
function id(kind: keyof typeof KIND): string {
  counters[kind] = (counters[kind] ?? 0) + 1;
  return `${PREFIX}${KIND[kind]}-4000-8000-${String(counters[kind]).padStart(12, '0')}`;
}

const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (n: number) => new Date(Date.now() + n * DAY);
/** A calendar date (UTC midnight) n days from today, as stay dates are stored. */
function stayDate(n: number): Date {
  const d = new Date(Date.now() + n * DAY);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');
const round2 = (n: number) => Math.round(n * 100) / 100;

function assertLocalDatabase() {
  const url = process.env.DATABASE_URL ?? '';
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    /* falls through to the refusal below */
  }
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(
      `Refusing to write sample data: DATABASE_URL points at "${host || 'an unknown host'}", not a local database.`,
    );
  }
}

async function removeDemoData() {
  const demo = { startsWith: PREFIX };
  await prisma.notification.deleteMany({ where: { id: demo } });
  await prisma.supportMessage.deleteMany({ where: { id: demo } });
  await prisma.supportTicket.deleteMany({ where: { id: demo } });
  await prisma.payment.deleteMany({ where: { id: demo } });
  await prisma.creditNote.deleteMany({ where: { id: demo } });
  await prisma.invoice.deleteMany({ where: { id: demo } });
  await prisma.rebookTask.deleteMany({ where: { id: demo } });
  await prisma.booking.deleteMany({ where: { id: demo } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ id: demo }, { entityId: demo }] } });
  await prisma.commercialConfiguration.deleteMany({ where: { id: demo } });
  await prisma.document.deleteMany({ where: { id: demo } });
  await prisma.agency.deleteMany({ where: { id: demo } });
  await prisma.verification.deleteMany({ where: { id: demo } });
  await prisma.agencyApplication.deleteMany({ where: { id: demo } });
}

// ---------------------------------------------------------------------------
// Onboarding applications
// ---------------------------------------------------------------------------

type CheckStatus = Prisma.VerificationCreateManyInput['status'];

interface AppSpec {
  state: Prisma.AgencyApplicationCreateInput['lifecycleState'];
  isIndependent?: boolean;
  fields: Partial<Prisma.AgencyApplicationCreateInput>;
  submittedDaysAgo?: number;
  checks?: Partial<Record<'GST' | 'PAN' | 'AADHAAR_EKYC' | 'BANK' | 'DOCUMENT' | 'ESIGN', CheckStatus>>;
  docs?: { type: Prisma.DocumentCreateManyInput['docType']; file: string; status?: Prisma.DocumentCreateManyInput['status'] }[];
  decision?: { decision: 'APPROVED' | 'REJECTED'; reason: string; daysAgo: number };
  resumeToken?: string;
}

const APPLICATIONS: AppSpec[] = [
  {
    // Saved half-way: identity and contact filled, representative/bank not yet.
    state: 'DRAFT',
    resumeToken: 'demo-resume-coastal-trails',
    fields: {
      legalName: 'Coastal Trails Holidays Pvt Ltd',
      gstin: '32AAHCC4521K1Z8',
      pan: 'AAHCC4521K',
      businessContactEmail: 'bookings@coastaltrails.example',
      businessContactPhone: '9846012345',
      addressLine1: '14/220 Marine Drive',
      city: 'Kochi',
      state: 'Kerala',
      postalCode: '682031',
    },
  },
  {
    // Submitted; checks still running.
    state: 'VERIFICATION',
    submittedDaysAgo: 1,
    fields: {
      legalName: 'Malabar Journeys Pvt Ltd',
      gstin: '32AAKCM7781P1Z2',
      pan: 'AAKCM7781P',
      businessContactEmail: 'ops@malabarjourneys.example',
      businessContactPhone: '9895023456',
      addressLine1: '2nd Floor, Mavoor Road',
      city: 'Kozhikode',
      state: 'Kerala',
      postalCode: '673004',
      repName: 'Rahul Nair',
      repDesignation: 'Director',
      repEmail: 'rahul@malabarjourneys.example',
      repMobile: '9895023457',
      repAadhaarRef: 'EKYC-REF-58213',
      bankAccount: '50200012345678',
      ifsc: 'HDFC0001234',
      accountHolder: 'Malabar Journeys Pvt Ltd',
    },
    checks: { GST: 'PASSED', PAN: 'IN_PROGRESS', AADHAAR_EKYC: 'PENDING', BANK: 'PENDING', DOCUMENT: 'PENDING' },
    docs: [
      { type: 'REGISTRATION_PROOF', file: 'certificate-of-incorporation.pdf' },
      { type: 'ADDRESS_PROOF', file: 'office-lease.pdf' },
    ],
  },
  {
    // All checks passed; waiting for a reviewer's decision.
    state: 'REVIEW',
    submittedDaysAgo: 3,
    fields: {
      legalName: 'Spice Route Travels LLP',
      gstin: '29AAPFS3390Q1Z6',
      pan: 'AAPFS3390Q',
      businessContactEmail: 'hello@spiceroute.example',
      businessContactPhone: '9886034567',
      addressLine1: '88 Residency Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560025',
      repName: 'Priya Rao',
      repDesignation: 'Partner',
      repEmail: 'priya@spiceroute.example',
      repMobile: '9886034568',
      repAadhaarRef: 'EKYC-REF-60477',
      bankAccount: '918020045671234',
      ifsc: 'UTIB0000123',
      accountHolder: 'Spice Route Travels LLP',
    },
    checks: { GST: 'PASSED', PAN: 'PASSED', AADHAAR_EKYC: 'PASSED', BANK: 'PASSED', DOCUMENT: 'PASSED' },
    docs: [
      { type: 'REGISTRATION_PROOF', file: 'llp-agreement.pdf', status: 'VERIFIED' },
      { type: 'ADDRESS_PROOF', file: 'gst-certificate.pdf', status: 'VERIFIED' },
    ],
  },
  {
    // Independent agent (no GST); the bank check needs a manual look.
    state: 'REVIEW',
    isIndependent: true,
    submittedDaysAgo: 2,
    fields: {
      legalName: 'Anjali Menon',
      pan: 'BQRPM4412L',
      businessContactEmail: 'anjali.menon@example.com',
      businessContactPhone: '9744045678',
      addressLine1: 'TC 25/1820, Vellayambalam',
      city: 'Thiruvananthapuram',
      state: 'Kerala',
      postalCode: '695010',
      repName: 'Anjali Menon',
      repDesignation: 'Independent Agent',
      repEmail: 'anjali.menon@example.com',
      repMobile: '9744045678',
      repAadhaarRef: 'EKYC-REF-61902',
      bankAccount: '67012345678',
      ifsc: 'SBIN0070123',
      accountHolder: 'Anjali M',
    },
    checks: { PAN: 'PASSED', AADHAAR_EKYC: 'PASSED', BANK: 'MANUAL_REVIEW', DOCUMENT: 'PASSED' },
    docs: [{ type: 'ADDRESS_PROOF', file: 'aadhaar-address-page.pdf', status: 'VERIFIED' }],
  },
  {
    // Approved; commercial terms not assigned yet.
    state: 'APPROVED',
    submittedDaysAgo: 6,
    decision: { decision: 'APPROVED', reason: 'All checks passed; documents in order', daysAgo: 1 },
    fields: {
      legalName: 'Backwater Escapes Pvt Ltd',
      gstin: '32AADCB6620R1Z4',
      pan: 'AADCB6620R',
      businessContactEmail: 'contracts@backwaterescapes.example',
      businessContactPhone: '9847056789',
      addressLine1: 'Finishing Point Road',
      city: 'Alappuzha',
      state: 'Kerala',
      postalCode: '688013',
      repName: 'Thomas Kurian',
      repDesignation: 'Managing Director',
      repEmail: 'thomas@backwaterescapes.example',
      repMobile: '9847056780',
      repAadhaarRef: 'EKYC-REF-55310',
      bankAccount: '10223344556',
      ifsc: 'FDRL0001022',
      accountHolder: 'Backwater Escapes Pvt Ltd',
    },
    checks: { GST: 'PASSED', PAN: 'PASSED', AADHAAR_EKYC: 'PASSED', BANK: 'PASSED', DOCUMENT: 'PASSED' },
    docs: [
      { type: 'REGISTRATION_PROOF', file: 'incorporation.pdf', status: 'VERIFIED' },
      { type: 'ADDRESS_PROOF', file: 'utility-bill.pdf', status: 'VERIFIED' },
    ],
  },
  {
    // Terms assigned (prepaid tier C); agreement sent for eSign.
    state: 'COMMERCIAL_CONFIGURATION',
    submittedDaysAgo: 9,
    decision: { decision: 'APPROVED', reason: 'Verified; prepaid tier to start', daysAgo: 4 },
    fields: {
      legalName: 'Hilltop Holidays',
      gstin: '33AAFFH9081M1Z1',
      pan: 'AAFFH9081M',
      businessContactEmail: 'desk@hilltopholidays.example',
      businessContactPhone: '9443067890',
      addressLine1: '5 Lake Road',
      city: 'Ooty',
      state: 'Tamil Nadu',
      postalCode: '643001',
      repName: 'Suresh Kumar',
      repDesignation: 'Proprietor',
      repEmail: 'suresh@hilltopholidays.example',
      repMobile: '9443067891',
      repAadhaarRef: 'EKYC-REF-49920',
      bankAccount: '33221100998',
      ifsc: 'IOBA0000331',
      accountHolder: 'Hilltop Holidays',
    },
    checks: { GST: 'PASSED', PAN: 'PASSED', AADHAAR_EKYC: 'PASSED', BANK: 'PASSED', DOCUMENT: 'PASSED', ESIGN: 'IN_PROGRESS' },
    docs: [
      { type: 'REGISTRATION_PROOF', file: 'shop-establishment-licence.pdf', status: 'VERIFIED' },
      { type: 'AGREEMENT', file: 'partner-agreement.pdf' },
    ],
  },
  {
    // Fully onboarded: agreement signed, agency active on credit tier B.
    state: 'ACTIVE',
    submittedDaysAgo: 30,
    decision: { decision: 'APPROVED', reason: 'Verified', daysAgo: 25 },
    fields: {
      legalName: 'Western Ghats Tours Pvt Ltd',
      gstin: '27AAECW2210H1Z9',
      pan: 'AAECW2210H',
      businessContactEmail: 'accounts@westernghatstours.example',
      businessContactPhone: '9822078901',
      addressLine1: '301 FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      postalCode: '411004',
      repName: 'Meera Kulkarni',
      repDesignation: 'CEO',
      repEmail: 'meera@westernghatstours.example',
      repMobile: '9822078902',
      repAadhaarRef: 'EKYC-REF-40021',
      bankAccount: '00112233445566',
      ifsc: 'ICIC0000011',
      accountHolder: 'Western Ghats Tours Pvt Ltd',
    },
    checks: { GST: 'PASSED', PAN: 'PASSED', AADHAAR_EKYC: 'PASSED', BANK: 'PASSED', DOCUMENT: 'PASSED', ESIGN: 'PASSED' },
    docs: [
      { type: 'REGISTRATION_PROOF', file: 'incorporation.pdf', status: 'VERIFIED' },
      { type: 'SIGNED_AGREEMENT', file: 'partner-agreement-signed.pdf', status: 'SIGNED' },
    ],
  },
  {
    // Rejected after review.
    state: 'REJECTED',
    submittedDaysAgo: 12,
    decision: { decision: 'REJECTED', reason: 'GSTIN is registered to a different legal name', daysAgo: 8 },
    fields: {
      legalName: 'Quick Tours',
      gstin: '07AAGFQ1234B1Z3',
      pan: 'AAGFQ1235B',
      businessContactEmail: 'info@quicktours.example',
      businessContactPhone: '9811089012',
      addressLine1: '12 Connaught Place',
      city: 'New Delhi',
      state: 'Delhi',
      postalCode: '110001',
      repName: 'Vikram Singh',
      repDesignation: 'Owner',
      repEmail: 'vikram@quicktours.example',
      repMobile: '9811089013',
      repAadhaarRef: 'EKYC-REF-38812',
      bankAccount: '44556677889',
      ifsc: 'PUNB0044500',
      accountHolder: 'Quick Tours',
    },
    checks: { GST: 'FAILED', PAN: 'PASSED', AADHAAR_EKYC: 'PASSED', BANK: 'PASSED', DOCUMENT: 'PASSED' },
    docs: [{ type: 'REGISTRATION_PROOF', file: 'partnership-deed.pdf', status: 'REJECTED' }],
  },
];

async function createApplications(adminId: string) {
  const resumeDetails: { name: string; applicationId: string; resumeToken: string }[] = [];

  for (const spec of APPLICATIONS) {
    const appId = id('app');
    const submittedAt = spec.submittedDaysAgo !== undefined ? daysFromNow(-spec.submittedDaysAgo) : null;
    const createdAt = submittedAt ? new Date(submittedAt.getTime() - 2 * 60 * 60 * 1000) : daysFromNow(-1);

    await prisma.agencyApplication.create({
      data: {
        id: appId,
        ...spec.fields,
        isIndependent: !!spec.isIndependent,
        lifecycleState: spec.state,
        submittedAt,
        resumeTokenHash: sha256(spec.resumeToken ?? `${appId}-token`),
        decision: spec.decision?.decision ?? null,
        decisionReason: spec.decision?.reason ?? null,
        decidedAt: spec.decision ? daysFromNow(-spec.decision.daysAgo) : null,
        decidedById: spec.decision ? adminId : null,
        createdAt,
      },
    });
    if (spec.resumeToken) {
      resumeDetails.push({ name: spec.fields.legalName as string, applicationId: appId, resumeToken: spec.resumeToken });
    }

    for (const [checkType, status] of Object.entries(spec.checks ?? {})) {
      const done = status === 'PASSED' || status === 'FAILED' || status === 'MANUAL_REVIEW';
      await prisma.verification.create({
        data: {
          id: id('verif'),
          applicationId: appId,
          checkType: checkType as Prisma.VerificationCreateManyInput['checkType'],
          status,
          providerRef: `DEMO-DIGIO-${appId.slice(-4)}-${checkType}`,
          initiatedAt: submittedAt,
          completedAt: done && submittedAt ? new Date(submittedAt.getTime() + 20 * 60 * 1000) : null,
          responsePayload: done ? ({ result: status, source: 'demo-data' } as Prisma.InputJsonValue) : undefined,
        },
      });
    }

    for (const doc of spec.docs ?? []) {
      await prisma.document.create({
        data: {
          id: id('doc'),
          applicationId: appId,
          docType: doc.type,
          status: doc.status ?? 'UPLOADED',
          // No file exists behind this key: listing works, downloading does not.
          storageKey: `applications/${appId}/demo-${doc.file}`,
          checksum: sha256(doc.file),
          fileName: doc.file,
          contentType: 'application/pdf',
          uploadedAt: submittedAt ?? createdAt,
        },
      });
    }

    await prisma.auditLog.create({
      data: { id: id('audit'), entityType: 'AgencyApplication', entityId: appId, event: 'APPLICATION_DRAFT_CREATED', actorRole: 'APPLICANT', createdAt },
    });
    if (submittedAt) {
      await prisma.auditLog.create({
        data: {
          id: id('audit'), entityType: 'AgencyApplication', entityId: appId, event: 'APPLICATION_SUBMITTED',
          actorRole: 'APPLICANT', before: { lifecycleState: 'DRAFT' }, after: { lifecycleState: 'VERIFICATION' }, createdAt: submittedAt,
        },
      });
    }
    if (spec.decision) {
      await prisma.auditLog.create({
        data: {
          id: id('audit'), entityType: 'AgencyApplication', entityId: appId,
          event: spec.decision.decision === 'APPROVED' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED',
          actorId: adminId, actorRole: 'ADMIN', before: { lifecycleState: 'REVIEW' },
          after: { lifecycleState: spec.decision.decision, reason: spec.decision.reason },
          createdAt: daysFromNow(-spec.decision.daysAgo),
        },
      });
    }

    // Commercial setup creates the agency; signing the agreement activates it.
    if (spec.state === 'COMMERCIAL_CONFIGURATION' || spec.state === 'ACTIVE') {
      const active = spec.state === 'ACTIVE';
      const agencyId = id('agency');
      await prisma.agency.create({
        data: {
          id: agencyId,
          applicationId: appId,
          legalName: spec.fields.legalName as string,
          gstin: (spec.fields.gstin as string) ?? '',
          pan: spec.fields.pan as string,
          isIndependent: !!spec.isIndependent,
          status: 'ACTIVE',
          contactEmail: spec.fields.businessContactEmail as string,
          contactPhone: spec.fields.businessContactPhone as string,
          defaultResaleMarkupPct: active ? 10 : 0,
          activatedAt: active ? daysFromNow(-20) : null,
        },
      });
      await prisma.commercialConfiguration.create({
        data: active
          ? { id: id('config'), agencyId, tier: 'B', paymentMode: 'CREDIT', creditLimit: 200000, paymentTerms: 'net 4', markupPct: 12, effectiveFrom: daysFromNow(-22), updatedById: adminId }
          : { id: id('config'), agencyId, tier: 'C', paymentMode: 'PREPAY', creditLimit: 0, paymentTerms: 'prepaid', markupPct: 15, effectiveFrom: daysFromNow(-3), updatedById: adminId },
      });
    }
  }

  return resumeDetails;
}

// ---------------------------------------------------------------------------
// Bookings and finance for the seeded Demo Travels agency
// ---------------------------------------------------------------------------

const RESORTS = {
  goa: { id: 'resort-goa', name: 'Parakkat Goa Beach Resort' },
  munnar: { id: 'resort-munnar', name: 'Parakkat Munnar Hills' },
  udaipur: { id: 'resort-udaipur', name: 'Parakkat Udaipur Lake Palace' },
};
const ROOMS = {
  goaDeluxe: { resort: RESORTS.goa, id: 'goa-deluxe', name: 'Deluxe Sea View', rate: 4500 },
  goaSuite: { resort: RESORTS.goa, id: 'goa-suite', name: 'Beach Suite', rate: 8200 },
  munnarCottage: { resort: RESORTS.munnar, id: 'munnar-cottage', name: 'Tea Garden Cottage', rate: 5200 },
  munnarVilla: { resort: RESORTS.munnar, id: 'munnar-villa', name: 'Hilltop Villa', rate: 11000 },
  udaipurLake: { resort: RESORTS.udaipur, id: 'udaipur-lakeview', name: 'Lake View Room', rate: 6800 },
};
const PLAN_UPLIFT = { EP: 1, CP: 1.1, MAP: 1.25, AP: 1.4 } as const;

interface BookingSpec {
  room: (typeof ROOMS)[keyof typeof ROOMS];
  plan: keyof typeof PLAN_UPLIFT;
  checkInIn: number; // days from today
  nights: number; // 0 = day use
  adults: number;
  children?: number;
  guest: { name: string; phone: string; email: string };
  agent: 'agent' | 'agency';
  bookedDaysAgo: number;
  state: Prisma.BookingCreateInput['state'];
  paymentMode: 'CREDIT' | 'PREPAY';
  invoice?: 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'VOID';
  invoiceDueInDays?: number;
  paidFraction?: number;
  cancel?: { reason: string };
  rebook?: { attempts: number; error: string };
  specialRequests?: string;
}

const BOOKINGS: BookingSpec[] = [
  { room: ROOMS.goaDeluxe, plan: 'CP', checkInIn: -40, nights: 3, adults: 2, guest: { name: 'Arjun Sharma', phone: '9820011122', email: 'arjun.sharma@example.com' }, agent: 'agent', bookedDaysAgo: 55, state: 'COMMITTED', paymentMode: 'CREDIT', invoice: 'PAID', invoiceDueInDays: -48 },
  { room: ROOMS.munnarCottage, plan: 'MAP', checkInIn: -18, nights: 2, adults: 2, children: 1, guest: { name: 'Neha Iyer', phone: '9840022233', email: 'neha.iyer@example.com' }, agent: 'agent', bookedDaysAgo: 26, state: 'COMMITTED', paymentMode: 'CREDIT', invoice: 'PARTIALLY_PAID', invoiceDueInDays: -19, paidFraction: 0.5, specialRequests: 'Late check-in around 10 pm' },
  { room: ROOMS.udaipurLake, plan: 'CP', checkInIn: 12, nights: 3, adults: 2, guest: { name: 'Karan Mehta', phone: '9810033344', email: 'karan.mehta@example.com' }, agent: 'agency', bookedDaysAgo: 4, state: 'COMMITTED', paymentMode: 'CREDIT', invoice: 'ISSUED', invoiceDueInDays: 3, specialRequests: 'Anniversary — lake-facing room if possible' },
  { room: ROOMS.munnarVilla, plan: 'AP', checkInIn: 25, nights: 2, adults: 4, children: 2, guest: { name: 'Fernandes family', phone: '9822044455', email: 'r.fernandes@example.com' }, agent: 'agent', bookedDaysAgo: 2, state: 'CONFIRMED_ON_CREDIT', paymentMode: 'CREDIT', invoice: 'ISSUED', invoiceDueInDays: 5 },
  { room: ROOMS.goaDeluxe, plan: 'EP', checkInIn: 18, nights: 2, adults: 2, guest: { name: 'Sneha Pillai', phone: '9847055566', email: 'sneha.pillai@example.com' }, agent: 'agent', bookedDaysAgo: 6, state: 'COMMITTED', paymentMode: 'PREPAY', invoice: 'PAID' },
  { room: ROOMS.goaSuite, plan: 'CP', checkInIn: 30, nights: 2, adults: 3, guest: { name: 'Rohit Verma', phone: '9811066677', email: 'rohit.verma@example.com' }, agent: 'agent', bookedDaysAgo: 0, state: 'AWAITING_PAYMENT', paymentMode: 'PREPAY' },
  { room: ROOMS.munnarCottage, plan: 'CP', checkInIn: 9, nights: 1, adults: 2, guest: { name: 'Divya Nair', phone: '9895077788', email: 'divya.nair@example.com' }, agent: 'agency', bookedDaysAgo: 3, state: 'EXPIRED', paymentMode: 'PREPAY' },
  { room: ROOMS.udaipurLake, plan: 'MAP', checkInIn: 40, nights: 2, adults: 2, guest: { name: 'Aditi Joshi', phone: '9822088899', email: 'aditi.joshi@example.com' }, agent: 'agent', bookedDaysAgo: 10, state: 'CANCELLED', paymentMode: 'CREDIT', invoice: 'VOID', invoiceDueInDays: -3, cancel: { reason: 'Cancelled by agency 30+ days before check-in — no charge' } },
  { room: ROOMS.goaSuite, plan: 'EP', checkInIn: 21, nights: 3, adults: 2, guest: { name: 'Vivek Rao', phone: '9886099900', email: 'vivek.rao@example.com' }, agent: 'agent', bookedDaysAgo: 1, state: 'COMMIT_FAILED', paymentMode: 'PREPAY', invoice: 'PAID', rebook: { attempts: 2, error: 'CRS ingest timed out after 15000 ms' } },
  { room: ROOMS.goaDeluxe, plan: 'EP', checkInIn: 7, nights: 0, adults: 2, guest: { name: 'Leena Thomas', phone: '9746011223', email: 'leena.thomas@example.com' }, agent: 'agency', bookedDaysAgo: 2, state: 'COMMITTED', paymentMode: 'CREDIT', invoice: 'ISSUED', invoiceDueInDays: 5, specialRequests: 'Day use, 10 am to 5 pm' },
];

async function createBookings(users: { agent: string; agency: string }, adminId: string) {
  const agencyMarkup = 10; // Demo Travels' seeded commercial terms
  let invoiceSeq = 0;
  const ym = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

  for (const b of BOOKINGS) {
    const bookingId = id('booking');
    const correlationId = id('corr');
    const createdAt = daysFromNow(-b.bookedDaysAgo);
    const checkIn = stayDate(b.checkInIn);
    const checkOut = stayDate(b.checkInIn + b.nights);
    const dayUse = b.nights === 0;
    const nightly = Math.round(b.room.rate * PLAN_UPLIFT[b.plan]);
    const baseRate = dayUse ? Math.round(b.room.rate * 0.5) : nightly * b.nights;
    const agencyPrice = round2(baseRate * (1 + agencyMarkup / 100));
    const resaleMarkupPct = 8;
    const sellPrice = round2(agencyPrice * (1 + resaleMarkupPct / 100));
    const committed = ['COMMITTED', 'CANCELLED'].includes(b.state as string);

    await prisma.booking.create({
      data: {
        id: bookingId,
        correlationId,
        agencyId: DEMO_AGENCY_ID,
        agentId: users[b.agent],
        resortId: b.room.resort.id,
        resortName: b.room.resort.name,
        roomTypeId: b.room.id,
        roomTypeName: b.room.name,
        checkIn,
        checkOut,
        nights: b.nights,
        guests: b.adults + (b.children ?? 0),
        stayType: dayUse ? 'DAY_USE' : 'OVERNIGHT',
        ratePlan: b.plan,
        adults: b.adults,
        children: b.children ?? 0,
        priceBreakdown: { ratePerNight: dayUse ? baseRate : nightly, nights: b.nights, plan: b.plan, source: 'demo-data' },
        leadGuestName: b.guest.name,
        leadGuestPhone: b.guest.phone,
        leadGuestEmail: b.guest.email,
        specialRequests: b.specialRequests,
        baseRate,
        agencyPrice,
        markupPct: agencyMarkup,
        resaleMarkupPct,
        sellPrice,
        paymentMode: b.paymentMode,
        state: b.state,
        holdExpiresAt:
          b.state === 'AWAITING_PAYMENT' ? new Date(Date.now() + 15 * 60 * 1000) : b.state === 'EXPIRED' ? new Date(createdAt.getTime() + 15 * 60 * 1000) : null,
        crsBookingRef: committed ? `HS-${checkIn.getUTCFullYear()}-${bookingId.slice(-5)}` : null,
        paidAt: b.paymentMode === 'PREPAY' && b.invoice === 'PAID' ? new Date(createdAt.getTime() + 5 * 60 * 1000) : null,
        committedAt: committed ? new Date(createdAt.getTime() + 6 * 60 * 1000) : null,
        cancelledAt: b.state === 'CANCELLED' ? daysFromNow(-3) : null,
        createdAt,
      },
    });

    await prisma.auditLog.create({
      data: {
        id: id('audit'), entityType: 'Booking', entityId: bookingId, event: 'BOOKING_CREATED',
        actorId: users[b.agent], actorRole: b.agent === 'agent' ? 'AGENT' : 'AGENCY',
        after: { state: b.state, agencyPrice }, correlationId, createdAt,
      },
    });

    if (b.rebook) {
      await prisma.rebookTask.create({
        data: { id: id('rebook'), bookingId, status: 'PENDING', attempts: b.rebook.attempts, lastError: b.rebook.error, createdAt },
      });
    }

    if (!b.invoice) continue;

    const gst = computeGst({ taxableValue: agencyPrice, nights: b.nights, resortId: b.room.resort.id, recipientGstin: DEMO_AGENCY_GSTIN });
    const invoiceId = id('invoice');
    invoiceSeq += 1;
    const paidFull = b.invoice === 'PAID';
    const amountPaid = paidFull ? agencyPrice : round2(agencyPrice * (b.paidFraction ?? 0));
    const issuedAt = new Date(createdAt.getTime() + 6 * 60 * 1000);

    await prisma.invoice.create({
      data: {
        id: invoiceId,
        number: `INV-${ym(issuedAt)}-D${String(invoiceSeq).padStart(5, '0')}`,
        agencyId: DEMO_AGENCY_ID,
        bookingId,
        correlationId,
        amount: agencyPrice,
        amountPaid,
        paymentMode: b.paymentMode,
        status: b.invoice,
        dueDate: b.paymentMode === 'CREDIT' && b.invoiceDueInDays !== undefined ? daysFromNow(b.invoiceDueInDays) : null,
        issuedAt,
        paidAt: paidFull ? new Date(issuedAt.getTime() + (b.paymentMode === 'PREPAY' ? 0 : 5 * DAY)) : null,
        gstRate: gst.gstRate,
        sac: gst.sac,
        placeOfSupply: gst.placeOfSupply,
        supplierGstin: gst.supplierGstin,
        recipientGstin: gst.recipientGstin,
        cgst: gst.cgst,
        sgst: gst.sgst,
        igst: gst.igst,
        invoiceTotal: gst.invoiceTotal,
      },
    });

    if (amountPaid > 0) {
      await prisma.payment.create({
        data: {
          id: id('payment'),
          agencyId: DEMO_AGENCY_ID,
          bookingId,
          invoiceId,
          correlationId,
          amount: amountPaid,
          direction: 'INBOUND',
          status: 'SUCCEEDED',
          gateway: 'airpay',
          gatewayRef: `DEMO-PAY-${bookingId.slice(-4)}`,
          createdAt: issuedAt,
          completedAt: issuedAt,
        },
      });
    }

    if (b.cancel) {
      await prisma.creditNote.create({
        data: {
          id: id('cn'),
          number: `CN-${ym(daysFromNow(-3))}-D${String(invoiceSeq).padStart(5, '0')}`,
          invoiceId,
          agencyId: DEMO_AGENCY_ID,
          correlationId,
          reason: b.cancel.reason,
          taxableValue: agencyPrice,
          gstRate: gst.gstRate,
          cgst: gst.cgst,
          sgst: gst.sgst,
          igst: gst.igst,
          total: gst.invoiceTotal,
          createdAt: daysFromNow(-3),
        },
      });
      await prisma.auditLog.create({
        data: {
          id: id('audit'), entityType: 'Booking', entityId: bookingId, event: 'BOOKING_CANCELLED',
          actorId: users[b.agent], actorRole: 'AGENT', after: { reason: b.cancel.reason }, correlationId, createdAt: daysFromNow(-3),
        },
      });
    }
  }
  void adminId;
}

// ---------------------------------------------------------------------------
// Support tickets and notifications
// ---------------------------------------------------------------------------

async function createSupportAndNotifications(users: { agent: string; agency: string }, adminId: string) {
  const open = id('ticket');
  await prisma.supportTicket.create({
    data: {
      id: open, agencyId: DEMO_AGENCY_ID, createdByUserId: users.agent, subject: 'Part payment not reflecting on Munnar invoice',
      category: 'Billing', priority: 'HIGH', status: 'OPEN', createdAt: daysFromNow(-2),
    },
  });
  await prisma.supportMessage.createMany({
    data: [
      { id: id('msg'), ticketId: open, authorUserId: users.agent, authorRole: 'AGENT', body: 'We paid half of the Tea Garden Cottage invoice last week but it still shows as overdue. Can you check?', createdAt: daysFromNow(-2) },
      { id: id('msg'), ticketId: open, authorUserId: adminId, authorRole: 'ADMIN', body: 'Thanks — we can see the part payment. The balance is still due; we will share a statement shortly.', createdAt: daysFromNow(-1) },
      { id: id('msg'), ticketId: open, authorUserId: adminId, authorRole: 'ADMIN', body: 'Internal: follow up with finance on the dunning reminder.', internal: true, createdAt: daysFromNow(-1) },
    ],
  });

  const resolved = id('ticket');
  await prisma.supportTicket.create({
    data: {
      id: resolved, agencyId: DEMO_AGENCY_ID, createdByUserId: users.agency, subject: 'Extra bed for the Hilltop Villa booking',
      category: 'Booking', priority: 'MEDIUM', status: 'RESOLVED', createdAt: daysFromNow(-5),
    },
  });
  await prisma.supportMessage.createMany({
    data: [
      { id: id('msg'), ticketId: resolved, authorUserId: users.agency, authorRole: 'AGENCY', body: 'Can we add one extra bed to the Fernandes family villa booking?', createdAt: daysFromNow(-5) },
      { id: id('msg'), ticketId: resolved, authorUserId: adminId, authorRole: 'ADMIN', body: 'Done — the resort has noted one extra bed; it will be charged at check-out.', createdAt: daysFromNow(-4) },
    ],
  });

  await prisma.notification.createMany({
    data: [
      { id: id('notif'), audience: 'AGENCY', agencyId: DEMO_AGENCY_ID, event: 'BOOKING_CONFIRMED', title: 'Booking confirmed', body: 'Lake View Room at Parakkat Udaipur Lake Palace is confirmed for Karan Mehta.', entityType: 'Booking', createdAt: daysFromNow(-4) },
      { id: id('notif'), audience: 'AGENCY', agencyId: DEMO_AGENCY_ID, event: 'INVOICE_OVERDUE', title: 'Invoice overdue', body: 'The Tea Garden Cottage invoice is past its due date. Please settle the balance.', entityType: 'Invoice', createdAt: daysFromNow(-1) },
      { id: id('notif'), audience: 'AGENCY', agencyId: DEMO_AGENCY_ID, event: 'BOOKING_COMMIT_FAILED', title: 'Booking pending with the resort', body: 'Beach Suite for Vivek Rao is paid; we are retrying the reservation with the resort.', entityType: 'Booking', read: false, createdAt: daysFromNow(-1) },
      { id: id('notif'), audience: 'ADMIN', event: 'APPLICATION_SUBMITTED', title: 'New partner application', body: 'Malabar Journeys Pvt Ltd submitted an application; verification is running.', entityType: 'AgencyApplication', createdAt: daysFromNow(-1) },
      { id: id('notif'), audience: 'ADMIN', event: 'APPLICATION_READY_FOR_REVIEW', title: 'Application ready for review', body: 'Spice Route Travels LLP passed all checks and is waiting for a decision.', entityType: 'AgencyApplication', createdAt: daysFromNow(-3) },
      { id: id('notif'), audience: 'ADMIN', event: 'REBOOK_PENDING', title: 'Booking needs a rebook', body: 'A paid Beach Suite booking could not be pushed to the CRS; automatic retries are running.', entityType: 'Booking', createdAt: daysFromNow(-1) },
    ],
  });
}

/**
 * With local sign-in (IDENTITY_PROVIDER=mock) passwords live in User.passwordHash. Users that came
 * from a Supabase project have none, so give the seeded logins the seed's development passwords.
 * Existing local passwords are left alone.
 */
async function ensureLocalPasswords(): Promise<string[]> {
  if (env.IDENTITY_PROVIDER !== 'mock') return [];
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' } });
  const logins = [
    { email: admin?.email, password: process.env.ADMIN_SEED_PASSWORD || 'admin123' },
    { email: 'agency@demo.com', password: 'agency123' },
    { email: 'agent@demo.com', password: 'agent123' },
  ];
  const set: string[] = [];
  for (const login of logins) {
    if (!login.email) continue;
    const user = await prisma.user.findUnique({ where: { email: login.email } });
    if (!user || user.passwordHash) continue;
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(login.password) } });
    set.push(`${login.email} / ${login.password}`);
  }
  return set;
}

async function main() {
  assertLocalDatabase();
  const passwords = await ensureLocalPasswords();
  /* eslint-disable no-console */
  for (const p of passwords) console.log(`Local sign-in password set: ${p}`);
  /* eslint-enable no-console */
  const reset = process.argv.includes('--reset');

  const [admin, agent, agencyUser, demoAgency] = await Promise.all([
    prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' } }),
    prisma.user.findUnique({ where: { email: 'agent@demo.com' } }),
    prisma.user.findUnique({ where: { email: 'agency@demo.com' } }),
    prisma.agency.findUnique({ where: { id: DEMO_AGENCY_ID } }),
  ]);
  if (!admin || !agent || !agencyUser || !demoAgency) {
    throw new Error('Run `npm run db:seed` first: the admin, agency@demo.com, agent@demo.com and Demo Travels are needed.');
  }

  const existing = await prisma.agencyApplication.count({ where: { id: { startsWith: PREFIX } } });
  if (existing && !reset) {
    // eslint-disable-next-line no-console
    console.log('Sample data is already there. Run `npm run db:demo -- --reset` to recreate it.');
    return;
  }
  if (reset) await removeDemoData();
  counters = {};

  const resume = await createApplications(admin.id);
  const users = { agent: agent.id, agency: agencyUser.id };
  await createBookings(users, admin.id);
  await createSupportAndNotifications(users, admin.id);

  /* eslint-disable no-console */
  console.log('Sample data added:');
  console.log(`  ${APPLICATIONS.length} onboarding applications (Draft, Verification, 2× Review, Approved, Commercial setup, Active, Rejected)`);
  console.log(`  ${BOOKINGS.length} bookings for Demo Travels, with invoices, payments, a credit note and a rebook task`);
  console.log('  2 support tickets and 6 notifications');
  for (const r of resume) {
    console.log(`  Resume the "${r.name}" draft at /onboarding/resume with`);
    console.log(`    Application Reference ID: ${r.applicationId}`);
    console.log(`    Resume Token:             ${r.resumeToken}`);
  }
  /* eslint-enable no-console */
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
