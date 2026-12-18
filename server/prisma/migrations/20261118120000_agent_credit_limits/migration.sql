-- Per-agent, per-property credit caps (set by admin or the agent's agency), bounded by the agency's
-- tier credit limit. No row for a resort means the agent is bounded only by the agency's limit.
CREATE TABLE "AgentCreditLimit" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "resortId" TEXT NOT NULL,
    "resortName" TEXT NOT NULL,
    "creditLimit" DECIMAL(14,2) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentCreditLimit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgentCreditLimit_agentId_resortId_key" ON "AgentCreditLimit"("agentId", "resortId");
CREATE INDEX "AgentCreditLimit_agencyId_idx" ON "AgentCreditLimit"("agencyId");

ALTER TABLE "AgentCreditLimit" ADD CONSTRAINT "AgentCreditLimit_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentCreditLimit" ADD CONSTRAINT "AgentCreditLimit_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentCreditLimit" ADD CONSTRAINT "AgentCreditLimit_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Same posture as the other tables: Prisma (postgres role) bypasses RLS; the PostgREST API roles get nothing.
ALTER TABLE "AgentCreditLimit" ENABLE ROW LEVEL SECURITY;
