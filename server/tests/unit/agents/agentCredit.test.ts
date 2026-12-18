import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkAgentCreditLimits } from '../../../src/modules/agents/agentCredit.service';

const findCaps = vi.fn();
const findInvoices = vi.fn();
vi.mock('../../../src/lib/prisma', () => ({
  prisma: {
    agentCreditLimit: { findMany: (...args: unknown[]) => findCaps(...args) },
    invoice: { findMany: (...args: unknown[]) => findInvoices(...args) },
  },
}));
vi.mock('../../../src/modules/audit/audit.service', () => ({ recordAuditLogSafe: vi.fn() }));
vi.mock('../../../src/lib/inventory', () => ({ getInventoryClient: vi.fn() }));
vi.mock('../../../src/modules/commercial/commercial.service', () => ({ getCurrentConfig: vi.fn() }));


const GOA = 'resort-goa';
const cap = (creditLimit: number) => ({ resortId: GOA, resortName: 'Parakkat Goa Beach Resort', creditLimit });
const owed = (amount: number, amountPaid = 0) => ({ amount, amountPaid, booking: { resortId: GOA } });

describe('checkAgentCreditLimits', () => {
  beforeEach(() => {
    findCaps.mockReset();
    findInvoices.mockReset();
  });

  it('passes when the agent has no cap at that property', async () => {
    findCaps.mockResolvedValue([]);
    expect(await checkAgentCreditLimits('agent-1', new Map([[GOA, 500_000]]), 9_999_999)).toBeNull();
    expect(findInvoices).not.toHaveBeenCalled();
  });

  it('passes when owed + this booking stays within the cap', async () => {
    findCaps.mockResolvedValue([cap(1_500_000)]);
    findInvoices.mockResolvedValue([owed(1_000_000, 200_000)]); // owes 8 lakh
    expect(await checkAgentCreditLimits('agent-1', new Map([[GOA, 700_000]]), 9_999_999)).toBeNull();
  });

  it('reports a breach when the booking would go over the cap', async () => {
    findCaps.mockResolvedValue([cap(1_500_000)]);
    findInvoices.mockResolvedValue([owed(1_000_000)]);
    expect(await checkAgentCreditLimits('agent-1', new Map([[GOA, 600_000]]), 9_999_999)).toEqual({
      resortName: 'Parakkat Goa Beach Resort',
      limit: 1_500_000,
      used: 1_000_000,
      requested: 600_000,
    });
  });

  it('never lets a cap exceed the current agency tier limit', async () => {
    findCaps.mockResolvedValue([cap(1_500_000)]);
    findInvoices.mockResolvedValue([]);
    const breach = await checkAgentCreditLimits('agent-1', new Map([[GOA, 600_000]]), 500_000);
    expect(breach?.limit).toBe(500_000);
  });
});
