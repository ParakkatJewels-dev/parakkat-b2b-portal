-- An agent's address, links, proofs and contact preferences, as asked for when the resort's staff
-- create the agent (the same sections as the agency registration form). New and optional.
ALTER TABLE "User" ADD COLUMN "profile" JSONB;
