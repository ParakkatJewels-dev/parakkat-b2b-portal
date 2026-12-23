export type LifecycleState =
  | 'DRAFT'
  | 'VERIFICATION'
  | 'REVIEW'
  | 'APPROVED'
  | 'COMMERCIAL_CONFIGURATION'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED';

export interface DraftFields {
  legalName?: string;
  gstin?: string;
  pan?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  businessContactEmail?: string;
  businessContactPhone?: string;
  repName?: string;
  repDesignation?: string;
  repEmail?: string;
  repMobile?: string;
  repAadhaarRef?: string;
  bankAccount?: string;
  ifsc?: string;
  accountHolder?: string;
  isIndependent?: boolean;
  // Onboarding SOP §1
  tradeName?: string;
  businessType?: BusinessType | '';
  whatsappNumber?: string;
  yearEstablished?: number;
  website?: string;
  socialProfile?: string;
  googleProfile?: string;
  branches?: string;
  referralSource?: string;
  preferredLanguage?: string;
  preferredChannel?: ContactChannel | '';
  privacyAccepted?: boolean;
  contactConsent?: boolean;
  // Onboarding SOP §4
  potential?: Potential;
}

export type BusinessType = 'PROPRIETOR' | 'PARTNERSHIP' | 'COMPANY' | 'FREELANCER' | 'OTHER';
export type ContactChannel = 'WHATSAPP' | 'PHONE' | 'EMAIL';
export type Segment = 'FIT' | 'FAMILY' | 'COUPLES' | 'GROUPS' | 'CORPORATE_MICE';
export type PriceSegment = 'BUDGET' | 'PREMIUM' | 'LUXURY';

/** The agency's own estimate of its business: a proposed target, not a commitment. */
export interface Potential {
  monthlyBookings?: number;
  munnarRoomNights?: number;
  keralaPackages?: number;
  averageBookingValue?: number;
  partnerships?: string;
  sourceMarkets?: string;
  marketType?: 'DOMESTIC' | 'INTERNATIONAL' | 'BOTH';
  segments?: Segment[];
  priceSegments?: PriceSegment[];
  preferredSeasons?: string;
  expectedRoomNights?: number;
}

export interface Application extends DraftFields {
  id: string;
  lifecycleState: LifecycleState;
  submittedAt: string | null;
}

export type DocType =
  | 'REGISTRATION_PROOF'
  | 'ADDRESS_PROOF'
  | 'AGREEMENT'
  | 'SIGNED_AGREEMENT'
  | 'OTHER';

export interface DocumentSummary {
  id: string;
  docType: DocType;
  status: string;
  fileName: string | null;
  uploadedAt: string;
}

export interface ResumeSession {
  applicationId: string;
  resumeToken: string;
}
