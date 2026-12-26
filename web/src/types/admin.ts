import type { LifecycleState, Potential } from './onboarding';

export interface ApplicationListItem {
  id: string;
  /** Other registrations, agencies or logins that share its phone, email, name, GSTIN or PAN. */
  duplicateCount?: number;
  /** The agency's sign-in, once the registration has been approved. */
  login?: { email: string; status: string } | null;
  reviewChecklist?: ReviewChecklistState | null;
  legalName: string | null;
  tradeName?: string | null;
  gstin: string | null;
  repName?: string | null;
  repDesignation?: string | null;
  repMobile?: string | null;
  repEmail?: string | null;
  businessContactEmail?: string | null;
  isIndependent?: boolean;
  lifecycleState: LifecycleState;
  submittedAt: string | null;
  createdAt: string;
  /** The decision, once given: for a rejected registration, why, when and by whom. */
  decisionReason?: string | null;
  decidedAt?: string | null;
  decidedByName?: string | null;
}

export interface VerificationRecord {
  id: string;
  checkType: 'GST' | 'PAN' | 'AADHAAR_EKYC' | 'BANK' | 'DOCUMENT' | 'ESIGN';
  status: 'PENDING' | 'IN_PROGRESS' | 'PASSED' | 'FAILED' | 'MANUAL_REVIEW';
  providerRef: string | null;
  completedAt: string | null;
}

export interface DocumentRecord {
  id: string;
  docType: string;
  status: string;
  fileName: string | null;
  contentType?: string | null;
  uploadedAt: string;
}

export interface CommercialConfig {
  id: string;
  tier: string;
  paymentMode: 'PREPAY' | 'CREDIT';
  creditLimit: string;
  paymentTerms: string;
  markupPct: string;
  creditPeriodDays?: number | null;
  cancellationTerms?: string | null;
}

export interface AgencySummary {
  id: string;
  status: 'ACTIVE' | 'SUSPENDED';
  activatedAt: string | null;
  relationshipManagerId?: string | null;
  agreementVersion?: string | null;
  agreementAcceptedAt?: string | null;
  contractValidUntil?: string | null;
  commercialConfigurations: CommercialConfig[];
}

export type ChecklistItem = 'CONTACT_VERIFIED' | 'DOCUMENTS_MATCH' | 'DUPLICATE_CHECKED' | 'GENUINE_BUSINESS';

/** Sales staff passed the registration to an admin for the final approval. */
export interface SalesVerification {
  byId: string;
  byName: string | null;
  at: string;
}

/** The tier picked in the approve pop-up. */
export interface ChosenTier {
  tier: string;
  byId: string;
  byName: string | null;
  at: string;
}

export interface NeedsInfo {
  reason: string;
  byId: string;
  byName: string | null;
  at: string;
}

export type ReviewChecklistState = Partial<Record<ChecklistItem, ChecklistEntry>> & {
  SALES_VERIFIED?: SalesVerification | null;
  TIER?: ChosenTier | null;
  /** Onboarding SOP §7: waiting for information asked of the agency. */
  NEEDS_INFO?: NeedsInfo | null;
};

export interface ChecklistEntry {
  done: boolean;
  note: string | null;
  byId: string;
  byName: string | null;
  at: string;
}

export interface PossibleDuplicate {
  /** What already exists: another registration, an agency, or a sign-in. */
  kind?: 'application' | 'agency' | 'user';
  id: string;
  applicationId?: string | null;
  agencyId?: string | null;
  legalName: string | null;
  lifecycleState: LifecycleState | null;
  status?: string | null;
  role?: string | null;
  /** Who it is, in words: 'Agency registration', 'Agent of Sunrise Tours', 'Staff login' … */
  type?: string;
  /** The person behind it: name and designation. */
  person?: string | null;
  email?: string | null;
  phone?: string | null;
  submittedAt: string | null;
  /** The shared details, with their values. */
  matches?: { field: string; value: string }[];
  matchedOn: string[];
}

export interface ApplicationDetail {
  id: string;
  legalName: string | null;
  gstin: string | null;
  pan: string | null;
  isIndependent?: boolean;
  repName: string | null;
  repEmail: string | null;
  repMobile: string | null;
  bankAccount: string | null;
  ifsc?: string | null;
  accountHolder?: string | null;
  lifecycleState: LifecycleState;
  submittedAt: string | null;
  decision: string | null;
  decisionReason: string | null;
  verifications: VerificationRecord[];
  documents: DocumentRecord[];
  agency: AgencySummary | null;
  // Onboarding SOP §1, §3, §4
  tradeName?: string | null;
  businessType?: string | null;
  repDesignation?: string | null;
  whatsappNumber?: string | null;
  businessContactEmail?: string | null;
  businessContactPhone?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  yearEstablished?: number | null;
  website?: string | null;
  socialProfile?: string | null;
  googleProfile?: string | null;
  branches?: string | null;
  referralSource?: string | null;
  preferredLanguage?: string | null;
  preferredChannel?: string | null;
  privacyAcceptedAt?: string | null;
  contactConsent?: boolean;
  potential?: Potential | null;
  reviewChecklist?: ReviewChecklistState | null;
  duplicates?: PossibleDuplicate[];
}

export interface TierPreset {
  paymentMode: 'PREPAY' | 'CREDIT';
  creditLimit: number;
  paymentTerms: string;
  markupPct: number;
}

export interface Agency {
  id: string;
  /** Who approved it: its sales contact, or the sales executive who verified it. */
  approvedBy?: string | null;
  legalName: string;
  gstin: string;
  pan: string;
  isIndependent?: boolean;
  status: 'ACTIVE' | 'SUSPENDED';
  contactEmail: string;
  contactPhone: string;
  activatedAt: string | null;
  applicationId: string | null;
  createdAt: string;
  commercialConfigurations?: CommercialConfig[];
  application?: { tradeName: string | null; repName: string | null; repDesignation: string | null } | null;
}

export interface CreateAgencyInput {
  legalName: string;
  gstin?: string;
  pan: string;
  contactEmail: string;
  contactPhone: string;
  tier: string;
  isIndependent?: boolean;
}

export interface AgencyUser {
  id: string;
  email: string;
  name: string | null;
  role: 'ADMIN' | 'VERIFIER' | 'AGENCY' | 'AGENT';
  status: 'ACTIVE' | 'SUSPENDED';
  canBook: boolean;
  canCancel: boolean;
  canModify: boolean;
  canViewReports: boolean;
  createdAt: string;
  phone?: string | null;
  designation?: string | null;
}

/** What the agency gave when it registered, shown in its details. */
export interface AgencyProfile {
  tradeName: string | null; businessType: string | null; yearEstablished: number | null; website: string | null;
  socialProfile: string | null; googleProfile: string | null; branches: string | null; referralSource: string | null;
  preferredLanguage: string | null; preferredChannel: string | null; whatsappNumber: string | null;
  businessContactEmail: string | null; businessContactPhone: string | null;
  addressLine1: string | null; addressLine2: string | null; city: string | null; state: string | null;
  postalCode: string | null; country: string | null;
  repName: string | null; repDesignation: string | null; repEmail: string | null; repMobile: string | null;
  potential: import('./onboarding').Potential | null;
  submittedAt: string | null; decidedAt: string | null; lifecycleState: string;
  privacyAcceptedAt?: string | null; contactConsent?: boolean;
  chosenTier: { tier: string; byName: string | null; at: string } | null;
  salesVerified: { byName: string | null; at: string } | null;
}

export interface AgencyDocument {
  id: string;
  docType: string;
  status: string;
  fileName: string | null;
  uploadedAt: string;
}

export interface AgencyStats {
  bookings: number;
  invoices: number;
  invoiced: number;
  paid: number;
  outstanding: number;
}

export interface AgencyDetail extends Agency {
  commercialConfigurations: CommercialConfig[];
  users: AgencyUser[];
  documents: AgencyDocument[];
  stats: AgencyStats;
  profile?: AgencyProfile | null;
  /** Onboarding SOP §8: how the agency is doing. */
  monitoring?: AgencyMonitoring;
  relationshipManagerId?: string | null;
  relationshipManager?: { id: string; name: string | null; email: string } | null;
  agreementVersion?: string | null;
  agreementAcceptedAt?: string | null;
  contractValidUntil?: string | null;
}

export interface AgencyMonitoring {
  bookings: number;
  confirmedBookings: number;
  roomNights: number;
  netRevenue: number;
  averageDailyRate: number;
  cancellationPct: number;
  bookingsLast90Days: number;
  lastBookingAt: string | null;
}

export interface UpdateAgencyInput {
  legalName?: string;
  gstin?: string;
  pan?: string;
  contactEmail?: string;
  contactPhone?: string;
}

export interface AuditLogEntry {
  id: string;
  entityType: string;
  entityId: string;
  event: string;
  actorId: string | null;
  actorRole: string;
  correlationId: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
}

export interface ReportSummary {
  range: { from: string; to: string };
  totals: { revenue: number; bookings: number; outstanding: number };
  revenueByAgency: { agencyId: string; agencyName: string; bookings: number; revenue: number; outstanding: number }[];
  bookingsByResort: { resortId: string; resortName: string; bookings: number; revenue: number }[];
}
