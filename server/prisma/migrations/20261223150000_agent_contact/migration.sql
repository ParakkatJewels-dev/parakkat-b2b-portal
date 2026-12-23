-- An agent's own contact details, asked for when the resort's staff create the agent: mobile, WhatsApp
-- and designation. Every column is new and optional, so code from before this change keeps working.
ALTER TABLE "User"
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "whatsappNumber" TEXT,
  ADD COLUMN "designation" TEXT;
