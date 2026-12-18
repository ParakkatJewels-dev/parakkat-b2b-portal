import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { BookingState, Prisma } from '@prisma/client';
import { createApp } from '../../src/app';
import { tokenFor } from '../setup/identity';
import { disconnectTestDb, resetDatabase, testPrisma } from '../setup/testDb';

const app = createApp();
const DAY = 86_400_000;
const get = (url: string, token: string) => request(app).get(url).set('Authorization', `Bearer ${token}`);

async function agency(name: string, n: number, extra: Partial<Prisma.AgencyUncheckedCreateInput> = {}) {
  const row = await testPrisma.agency.create({
    data: {
      legalName: name,
      gstin: `27AABCU9603R1Z${n}`,
      pan: `AABCU960${n}R`,
      status: 'ACTIVE',
      contactEmail: `a${n}@example.com`,
      contactPhone: '9876543210',
      ...extra,
    },
  });
  const user = await testPrisma.user.create({ data: { email: `u${n}@example.com`, passwordHash: 'x', role: 'AGENCY', agencyId: row.id } });
  return { id: row.id, userId: user.id, token: await tokenFor({ id: user.id, role: 'AGENCY', agencyId: row.id, mfaVerified: true }) };
}

function booking(owner: { id: string; userId: string }, i: number, state: BookingState, over: Partial<Prisma.BookingUncheckedCreateInput> = {}) {
  return {
    id: crypto.randomUUID(),
    agencyId: owner.id,
    agentId: owner.userId,
    resortId: 'r1',
    resortName: 'Munnar Hills',
    roomTypeId: 'rt1',
    roomTypeName: 'Deluxe',
    checkIn: new Date(Date.now() + 10 * DAY),
    checkOut: new Date(Date.now() + 11 * DAY),
    nights: 1,
    guests: 2,
    baseRate: 100,
    agencyPrice: 110,
    markupPct: 10,
    paymentMode: 'CREDIT' as const,
    state,
    // Same moment for all, so paging has to settle ties itself.
    createdAt: new Date('2026-01-01T00:00:00Z'),
    leadGuestName: `Guest ${i}`,
    ...over,
  };
}

let admin: string;
beforeEach(async () => {
  await resetDatabase();
  const user = await testPrisma.user.create({ data: { email: 'admin@example.com', passwordHash: 'x', role: 'ADMIN' } });
  admin = await tokenFor({ id: user.id, role: 'ADMIN', agencyId: null, mfaVerified: true });
});
afterAll(disconnectTestDb);

describe('booking lists', () => {
  it('reaches every booking page by page, with totals over all of them', async () => {
    const mine = await agency('Alpha Travels', 1);
    const other = await agency('Beta Tours', 2);
    const past = { checkIn: new Date(Date.now() - 5 * DAY), checkOut: new Date(Date.now() - 4 * DAY) };
    await testPrisma.booking.createMany({
      data: [
        ...Array.from({ length: 30 }, (_, i) => booking(mine, i, 'COMMITTED')),
        ...Array.from({ length: 8 }, (_, i) => booking(mine, 100 + i, 'COMMITTED', past)),
        ...Array.from({ length: 4 }, (_, i) => booking(mine, 200 + i, 'AWAITING_PAYMENT')),
        ...Array.from({ length: 3 }, (_, i) => booking(mine, 300 + i, 'CANCELLED', past)),
        booking(other, 1, 'COMMITTED'),
      ],
    });

    const seen = new Set<string>();
    for (const page of [1, 2, 3]) {
      const res = await get(`/api/bookings?page=${page}`, mine.token);
      expect(res.body.total).toBe(45);
      expect(res.body.counts).toEqual({ all: 45, upcoming: 30, completed: 8, pending: 4, cancelled: 3 });
      expect(res.body.items[0]).not.toHaveProperty('agency');
      res.body.items.forEach((b: { id: string }) => seen.add(b.id));
    }
    expect(seen.size).toBe(45);

    for (const [category, total] of Object.entries({ upcoming: 30, completed: 8, pending: 4, cancelled: 3, confirmed: 38 })) {
      expect((await get(`/api/bookings?category=${category}`, mine.token)).body.total).toBe(total);
    }
    expect((await get('/api/bookings/admin', admin)).body.total).toBe(46);
  });

  it('searches all bookings, not just the loaded page, and only admins by agency', async () => {
    const mine = await agency('Alpha Travels', 1);
    const other = await agency('Beta Tours', 2);
    await testPrisma.booking.createMany({
      data: [
        ...Array.from({ length: 25 }, (_, i) => booking(mine, i, 'COMMITTED')),
        booking(mine, 0, 'COMMITTED', { leadGuestName: 'Anitha Menon', createdAt: new Date('2020-01-01') }),
        booking(other, 0, 'COMMITTED', { leadGuestName: 'Anitha Rao' }),
      ],
    });
    const found = await get('/api/bookings?search=%20anitha%20', mine.token);
    expect(found.body.items.map((b: { leadGuestName: string }) => b.leadGuestName)).toEqual(['Anitha Menon']);
    expect((await get('/api/bookings?search=beta', mine.token)).body.total).toBe(0);
    expect((await get('/api/bookings/admin?search=beta', admin)).body.items).toMatchObject([{ agencyName: 'Beta Tours' }]);
  });

  it('counts the rooms of a checkout that is split over two pages', async () => {
    const mine = await agency('Alpha Travels', 1);
    const groupId = crypto.randomUUID();
    await testPrisma.booking.createMany({ data: [1, 2, 3].map((i) => booking(mine, i, 'COMMITTED', { groupId })) });
    const res = await get('/api/bookings?pageSize=1', mine.token);
    expect(res.body.items).toMatchObject([{ roomsInGroup: 3 }]);
  });
});

describe('finance lists', () => {
  it('lists open invoices on their own and totals all payments', async () => {
    const mine = await agency('Alpha Travels', 1);
    const rows = Array.from({ length: 25 }, (_, i) => booking(mine, i, 'COMMITTED'));
    await testPrisma.booking.createMany({ data: rows });
    await testPrisma.invoice.createMany({
      data: rows.map((b, i) => ({
        number: `INV-${i}`,
        agencyId: mine.id,
        bookingId: b.id,
        correlationId: crypto.randomUUID(),
        amount: 110,
        paymentMode: 'CREDIT' as const,
        status: i < 22 ? ('PAID' as const) : ('ISSUED' as const),
      })),
    });
    expect((await get('/api/finance/invoices', mine.token)).body.total).toBe(25);
    expect((await get('/api/finance/invoices?page=2', mine.token)).body.items).toHaveLength(5);
    expect((await get('/api/finance/invoices?open=true', mine.token)).body.total).toBe(3);

    const payment = (over: object) => ({ agencyId: mine.id, correlationId: crypto.randomUUID(), amount: 100, status: 'SUCCEEDED' as const, ...over });
    await testPrisma.payment.createMany({
      data: [
        ...Array.from({ length: 21 }, () => payment({})),
        payment({ gatewayRef: 'good' }),
        payment({ gatewayRef: 'reversed' }),
        payment({ gatewayRef: 'reversed', status: 'CHARGEBACK', direction: 'OUTBOUND' }),
        payment({ status: 'PENDING', amount: 40 }),
      ],
    });
    const payments = (await get('/api/finance/payments', admin)).body;
    expect(payments.items).toHaveLength(20);
    expect(payments.summary).toEqual({ collected: 2200, pending: 40 });
  });
});

describe('admin agency and application lists', () => {
  it('filters agencies on the server', async () => {
    await agency('Alpha Travels', 1);
    await agency('Beta Tours', 2, { status: 'SUSPENDED' });
    await agency('Gamma Agent', 3, { isIndependent: true });
    const names = async (query: string) =>
      (await get(`/api/agencies?${query}`, admin)).body.items.map((a: { legalName: string }) => a.legalName).sort();
    expect(await names('')).toHaveLength(3);
    expect(await names('search=ALPHA')).toEqual(['Alpha Travels']);
    expect(await names('status=SUSPENDED')).toEqual(['Beta Tours']);
    expect(await names('type=independent')).toEqual(['Gamma Agent']);
    expect(await names('type=standard')).toEqual(['Alpha Travels', 'Beta Tours']);
  });

  it('counts applications in every state whatever the filter', async () => {
    await testPrisma.agencyApplication.createMany({
      data: [
        ...Array.from({ length: 22 }, (_, i) => ({ legalName: `Applicant ${i}`, lifecycleState: 'REVIEW' as const, submittedAt: new Date() })),
        { legalName: 'Solo', lifecycleState: 'DRAFT' as const, isIndependent: true },
      ],
    });
    const res = await get('/api/applications?lifecycleState=DRAFT', admin);
    expect(res.body.total).toBe(1);
    expect(res.body.counts).toEqual({ all: 23, submitted: 22, independent: 1, states: { REVIEW: 22, DRAFT: 1 } });
    expect((await get('/api/applications?search=applicant%2021', admin)).body.total).toBe(1);
  });
});
