import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { tokenFor } from '../setup/identity';
import { weekdayStay } from '../setup/stayDates';
import { disconnectTestDb, resetDatabase, testPrisma } from '../setup/testDb';

const app = createApp();
const stay = weekdayStay(30);
const ROOM = { resortId: 'resort-goa', roomTypeId: 'goa-deluxe', ...stay };

async function setup() {
  const admin = await testPrisma.user.create({ data: { email: 'admin@example.com', role: 'ADMIN' } });
  const agency = await testPrisma.agency.create({
    data: {
      legalName: 'Agency', gstin: '27AABCU9603R1Z1', pan: 'AABCU96031', status: 'ACTIVE',
      contactEmail: 'agency@example.com', contactPhone: '9876543210', activatedAt: new Date(),
    },
  });
  await testPrisma.commercialConfiguration.create({
    data: {
      agencyId: agency.id, tier: 'A', paymentMode: 'CREDIT', creditLimit: 1000, paymentTerms: 'net 30',
      markupPct: 10, effectiveFrom: new Date(), updatedById: admin.id, isCurrent: true,
    },
  });
  const agent = await testPrisma.user.create({ data: { email: 'agent@example.com', role: 'AGENT', agencyId: agency.id } });
  return { adminToken: await tokenFor(admin), agentToken: await tokenFor(agent) };
}

const get = (token: string, path: string, query: object) =>
  request(app).get(`/api/catalog/${path}`).query(query).set('Authorization', `Bearer ${token}`);

beforeEach(resetDatabase);
afterAll(disconnectTestDb);

describe('live availability of one room', () => {
  it('gives the same count and price as the search across the property', async () => {
    const { agentToken } = await setup();
    const one = await get(agentToken, 'room-availability', { ...ROOM, guests: 2, adults: 2 }).expect(200);
    const all = await get(agentToken, 'availability', { resortId: ROOM.resortId, ...stay, guests: 2, adults: 2 }).expect(200);
    const same = all.body.roomTypes.find((r: { roomTypeId: string }) => r.roomTypeId === ROOM.roomTypeId);
    expect(same.agencyPriceTotal).toBeGreaterThan(0);
    expect(one.body).toEqual({ availableCount: 5, room: same });
  });

  it('still counts rooms that cannot take the guests, without a price', async () => {
    const { agentToken } = await setup();
    const res = await get(agentToken, 'room-availability', { ...ROOM, guests: 3, adults: 3 }).expect(200);
    expect(res.body).toEqual({ availableCount: 5, room: null });
  });

  it('respects stop-sell, and refuses admins, unknown rooms and past dates', async () => {
    const { adminToken, agentToken } = await setup();
    await testPrisma.channelPolicy.create({
      data: { resortId: ROOM.resortId, roomTypeId: ROOM.roomTypeId, kind: 'STOP_SELL', startDate: new Date(stay.checkIn), endDate: new Date(stay.checkOut) },
    });
    const res = await get(agentToken, 'room-availability', { ...ROOM, guests: 2 }).expect(200);
    expect(res.body).toEqual({ availableCount: 0, room: null });
    await get(adminToken, 'room-availability', { ...ROOM, guests: 2 }).expect(403);
    await get(agentToken, 'room-availability', { ...ROOM, roomTypeId: 'nope', guests: 2 }).expect(404);
    await get(agentToken, 'room-availability', { ...ROOM, checkIn: '2020-01-01', guests: 2 }).expect(400);
  });
});
