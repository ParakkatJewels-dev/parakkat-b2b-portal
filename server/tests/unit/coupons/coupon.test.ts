import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findCoupon, normalizeCode, setCoupon } from '../../../src/modules/coupons/coupon.service';

const findSetting = vi.fn();
const findUser = vi.fn();
const changeStored = vi.fn();
vi.mock('../../../src/lib/prisma', () => ({
  prisma: {
    systemSetting: { findUnique: (...args: unknown[]) => findSetting(...args) },
    user: { findFirst: (...args: unknown[]) => findUser(...args) },
  },
}));
vi.mock('../../../src/modules/catalog/storedSetting', () => ({ changeStored: (...args: unknown[]) => changeStored(...args) }));
vi.mock('../../../src/modules/users/staffRole', () => ({ staffRoles: async () => ({ 'sa-1': 'SALES_EXECUTIVE', 'sm-1': 'SALES_MANAGER' }) }));

const actor = { actorId: 'admin-1', actorRole: 'ADMIN' as const };

describe('sales coupon codes', () => {
  beforeEach(() => {
    findSetting.mockReset();
    findUser.mockReset();
    changeStored.mockReset();
  });

  it('keeps codes in capitals without spaces', () => {
    expect(normalizeCode('  jith4821 ')).toBe('JITH4821');
  });

  it('finds only a working code, whatever its case', async () => {
    findSetting.mockResolvedValue({
      value: { coupons: [{ code: 'JITH4821', userId: 'sa-1', createdAt: '', active: true }, { code: 'JITH1111', userId: 'sa-1', createdAt: '', active: false }] },
    });
    expect((await findCoupon('jith4821'))?.userId).toBe('sa-1');
    expect(await findCoupon('JITH1111')).toBeNull();
    expect(await findCoupon('  ')).toBeNull();
  });

  it('gives codes only to sales staff', async () => {
    await expect(setCoupon('admin-9', 'ADMIN1', actor)).rejects.toThrow(/only for sales staff/);
  });

  it('sets a typed code, but never one someone else has', async () => {
    const list = { coupons: [{ code: 'ANU1234', userId: 'sm-1', createdAt: '', active: false }, { code: 'OLD1', userId: 'sa-1', createdAt: '', active: true }] };
    let saved: { coupons: { code: string; userId: string; active: boolean }[] } | undefined;
    changeStored.mockImplementation(async ({ update }: { update: (c: unknown) => typeof saved }) => {
      saved = update(list);
    });
    await expect(setCoupon('sa-1', 'anu1234', actor)).rejects.toThrow(/already used/);
    const made = await setCoupon('sa-1', ' kerala25 ', actor);
    expect(made.code).toBe('KERALA25');
    expect(saved!.coupons.find((c) => c.code === 'OLD1')?.active).toBe(false);
    await expect(setCoupon('sa-1', 'x', actor)).rejects.toThrow(/3 to 20/);
  });
});
