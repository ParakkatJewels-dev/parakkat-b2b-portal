-- Travel Agency Onboarding SOP (v1.0): extra registration details, booking potential, the reviewer's
-- checklist, the relationship manager and the agreed contract. Every column is new and optional, so
-- code from before this change keeps working against the changed tables.
ALTER TABLE "AgencyApplication"
  ADD COLUMN "tradeName" TEXT,
  ADD COLUMN "businessType" TEXT,
  ADD COLUMN "whatsappNumber" TEXT,
  ADD COLUMN "yearEstablished" INTEGER,
  ADD COLUMN "website" TEXT,
  ADD COLUMN "socialProfile" TEXT,
  ADD COLUMN "googleProfile" TEXT,
  ADD COLUMN "branches" TEXT,
  ADD COLUMN "referralSource" TEXT,
  ADD COLUMN "preferredLanguage" TEXT,
  ADD COLUMN "preferredChannel" TEXT,
  ADD COLUMN "privacyAcceptedAt" TIMESTAMP(3),
  ADD COLUMN "contactConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "potential" JSONB,
  ADD COLUMN "reviewChecklist" JSONB;

ALTER TABLE "Agency"
  ADD COLUMN "relationshipManagerId" TEXT,
  ADD COLUMN "agreementVersion" TEXT,
  ADD COLUMN "agreementAcceptedAt" TIMESTAMP(3),
  ADD COLUMN "contractValidUntil" TIMESTAMP(3);

ALTER TABLE "Agency" ADD CONSTRAINT "Agency_relationshipManagerId_fkey" FOREIGN KEY ("relationshipManagerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CommercialConfiguration"
  ADD COLUMN "creditPeriodDays" INTEGER,
  ADD COLUMN "cancellationTerms" TEXT;
