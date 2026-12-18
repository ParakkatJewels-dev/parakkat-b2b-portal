import { prisma } from '../../lib/prisma';
import { getInventoryClient } from '../../lib/inventory';
import { ApiError } from '../../utils/apiError';
import { recordAuditLogSafe } from '../audit/audit.service';
import { getCurrentConfig } from '../commercial/commercial.service';
import { loadAgent, type AgentActor } from './agents.service';

/**
 * Per-agent, per-property credit limits.
 *
 * Admin (any agent) or the agent's own agency sets a cap for each resort. A cap can never exceed the
 * agency's tier credit limit; a PREPAY agency has a tier limit of ₹0, so no caps can be set. At
 * booking time an agent's credit booking at a resort must fit inside BOTH the agency's limit (the
 * existing gate) and the agent's cap for that resort. No cap for a resort = only the agency limit.
 */

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** What the agency allows overall: its tier credit limit (₹0 when prepay or not configured). */
async function tierLimitFor(agencyId: string): Promise<{ tierLimit: number; paymentMode: 'CREDIT' | 'PREPAY' | null }> {
  const config = await getCurrentConfig(agencyId);
  if (!config) return { tierLimit: 0, paymentMode: null };
  return { tierLimit: config.paymentMode === 'PREPAY' ? 0 : Number(config.creditLimit), paymentMode: config.paymentMode };
}

/** Unpaid credit owed by an agent, grouped by resort (same AR basis as the agency's outstanding). */
export async function agentOutstandingByResort(agentId: string, resortIds?: string[]): Promise<Map<string, number>> {
  const invoices = await prisma.invoice.findMany({
    where: {
      paymentMode: 'CREDIT',
      status: { in: ['ISSUED', 'PARTIALLY_PAID'] },
      booking: { agentId, ...(resortIds ? { resortId: { in: resortIds } } : {}) },
    },
    select: { amount: true, amountPaid: true, booking: { select: { resortId: true } } },
  });
  const byResort = new Map<string, number>();
  for (const inv of invoices) {
    const owed = Math.max(0, Number(inv.amount) - Number(inv.amountPaid));
    byResort.set(inv.booking.resortId, round2((byResort.get(inv.booking.resortId) ?? 0) + owed));
  }
  return byResort;
}

export interface AgentCreditOverview {
  agentId: string;
  agencyId: string;
  paymentMode: 'CREDIT' | 'PREPAY' | null;
  /** The agency's tier credit limit: the ceiling for every per-resort cap. */
  tierLimit: number;
  resorts: {
    resortId: string;
    resortName: string;
    location: string;
    /** The agent's cap at this resort, or null when none is set (agency limit applies). */
    creditLimit: number | null;
    /** What the agent currently owes on credit for bookings at this resort. */
    used: number;
  }[];
}

export async function getAgentCreditLimits(agentId: string, actor: AgentActor): Promise<AgentCreditOverview> {
  const agent = await loadAgent(agentId, actor);
  const agencyId = agent.agencyId!;
  const [{ tierLimit, paymentMode }, resorts, limits, used] = await Promise.all([
    tierLimitFor(agencyId),
    getInventoryClient().listResorts(),
    prisma.agentCreditLimit.findMany({ where: { agentId } }),
    agentOutstandingByResort(agentId),
  ]);
  const limitByResort = new Map(limits.map((l) => [l.resortId, Number(l.creditLimit)]));
  return {
    agentId,
    agencyId,
    paymentMode,
    tierLimit,
    resorts: resorts.map((r) => ({
      resortId: r.id,
      resortName: r.name,
      location: r.location,
      creditLimit: limitByResort.get(r.id) ?? null,
      used: used.get(r.id) ?? 0,
    })),
  };
}

export interface CreditLimitInput {
  resortId: string;
  /** null (or omitted) removes the cap for that resort. */
  creditLimit: number | null;
}

/** Saves the caps for the listed resorts; resorts not listed are left as they are. */
export async function setAgentCreditLimits(agentId: string, input: CreditLimitInput[], actor: AgentActor): Promise<AgentCreditOverview> {
  const agent = await loadAgent(agentId, actor);
  const agencyId = agent.agencyId!;
  const { tierLimit, paymentMode } = await tierLimitFor(agencyId);
  const resorts = await getInventoryClient().listResorts();
  const resortById = new Map(resorts.map((r) => [r.id, r]));

  for (const item of input) {
    if (!resortById.has(item.resortId)) throw ApiError.badRequest(`Unknown property: ${item.resortId}`);
    if (item.creditLimit === null) continue;
    if (paymentMode !== 'CREDIT') {
      throw ApiError.badRequest('This agency pays before booking (prepay), so agent credit limits cannot be set');
    }
    if (item.creditLimit > tierLimit) {
      const name = resortById.get(item.resortId)!.name;
      throw ApiError.badRequest(
        `${name}: ₹${item.creditLimit.toLocaleString('en-IN')} is above the agency's tier credit limit of ₹${tierLimit.toLocaleString('en-IN')}`,
      );
    }
  }

  const before = await prisma.agentCreditLimit.findMany({ where: { agentId } });
  await prisma.$transaction(async (tx) => {
    for (const item of input) {
      if (item.creditLimit === null) {
        await tx.agentCreditLimit.deleteMany({ where: { agentId, resortId: item.resortId } });
      } else {
        const resortName = resortById.get(item.resortId)!.name;
        await tx.agentCreditLimit.upsert({
          where: { agentId_resortId: { agentId, resortId: item.resortId } },
          create: { agentId, agencyId, resortId: item.resortId, resortName, creditLimit: item.creditLimit, updatedById: actor.actorId },
          update: { resortName, creditLimit: item.creditLimit, updatedById: actor.actorId },
        });
      }
    }
  });

  await recordAuditLogSafe({
    entityType: 'User',
    entityId: agentId,
    event: 'AGENT_CREDIT_LIMITS_UPDATED',
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    before: Object.fromEntries(before.map((l) => [l.resortName, Number(l.creditLimit)])),
    after: Object.fromEntries(input.map((i) => [resortById.get(i.resortId)!.name, i.creditLimit])),
  });
  return getAgentCreditLimits(agentId, actor);
}

export interface AgentGateBreach {
  resortName: string;
  limit: number;
  used: number;
  requested: number;
}

/**
 * Booking-time check: would these credit amounts (per resort) push the agent past any of their caps?
 * Returns the first breach, or null when everything fits. Caps are clamped to the agency's current
 * tier limit, in case the tier was lowered after the cap was set.
 */
export async function checkAgentCreditLimits(
  agentId: string,
  amountByResort: Map<string, number>,
  tierLimit: number,
): Promise<AgentGateBreach | null> {
  const resortIds = [...amountByResort.keys()];
  const caps = await prisma.agentCreditLimit.findMany({ where: { agentId, resortId: { in: resortIds } } });
  if (caps.length === 0) return null;
  const used = await agentOutstandingByResort(agentId, caps.map((c) => c.resortId));
  for (const cap of caps) {
    const limit = Math.min(Number(cap.creditLimit), tierLimit);
    const owed = used.get(cap.resortId) ?? 0;
    const requested = amountByResort.get(cap.resortId) ?? 0;
    if (round2(owed + requested) > limit) return { resortName: cap.resortName, limit, used: owed, requested };
  }
  return null;
}

export interface AgencyCreditByProperty {
  paymentMode: 'CREDIT' | 'PREPAY' | null;
  tierLimit: number;
  resorts: {
    resortId: string;
    resortName: string;
    location: string;
    /** Unpaid credit across all of the agency's bookings at this property. */
    owed: number;
    /** Agents with a cap at this property, with what each owes there. */
    agents: { agentId: string; label: string; limit: number; owed: number }[];
  }[];
}

/** Agency dashboard view: per property, what the agency owes and each agent's cap and usage there. */
export async function getAgencyCreditByProperty(agencyId: string): Promise<AgencyCreditByProperty> {
  const [{ tierLimit, paymentMode }, resorts, caps, invoices] = await Promise.all([
    tierLimitFor(agencyId),
    getInventoryClient().listResorts(),
    prisma.agentCreditLimit.findMany({
      where: { agencyId },
      include: { agent: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.invoice.findMany({
      where: { agencyId, paymentMode: 'CREDIT', status: { in: ['ISSUED', 'PARTIALLY_PAID'] } },
      select: { amount: true, amountPaid: true, booking: { select: { resortId: true, agentId: true } } },
    }),
  ]);

  const owedByResort = new Map<string, number>();
  const owedByAgentResort = new Map<string, number>();
  for (const inv of invoices) {
    const owed = Math.max(0, Number(inv.amount) - Number(inv.amountPaid));
    const { resortId, agentId } = inv.booking;
    owedByResort.set(resortId, round2((owedByResort.get(resortId) ?? 0) + owed));
    const key = `${agentId}:${resortId}`;
    owedByAgentResort.set(key, round2((owedByAgentResort.get(key) ?? 0) + owed));
  }

  return {
    paymentMode,
    tierLimit,
    resorts: resorts.map((r) => ({
      resortId: r.id,
      resortName: r.name,
      location: r.location,
      owed: owedByResort.get(r.id) ?? 0,
      agents: caps
        .filter((c) => c.resortId === r.id)
        .map((c) => ({
          agentId: c.agentId,
          label: c.agent.name || c.agent.email,
          // Same clamp as the booking check: never above the agency's current tier limit.
          limit: Math.min(Number(c.creditLimit), tierLimit),
          owed: owedByAgentResort.get(`${c.agentId}:${r.id}`) ?? 0,
        })),
    })),
  };
}
