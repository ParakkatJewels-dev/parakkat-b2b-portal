import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { localDataDir } from '../../src/lib/localData';
import { tokenFor } from '../setup/identity';
import { disconnectTestDb, resetDatabase, testPrisma } from '../setup/testDb';

const app = createApp();
// The smallest bytes each check needs: a real JPEG/PNG signature, and a file that only claims to be one.
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const RESORT = 'resort-goa';
const ROOM = 'goa-deluxe';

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

const upload = (token: string, file: Buffer, fields: Record<string, string>, name = 'photo.jpg') =>
  request(app).post('/api/catalog/images').set('Authorization', `Bearer ${token}`).field(fields).attach('file', file, name);
const overview = async (token: string) => {
  const res = await request(app).get('/api/catalog/admin/overview').set('Authorization', `Bearer ${token}`).expect(200);
  return res.body.resorts.find((r: { id: string }) => r.id === RESORT);
};
const browse = async (token: string) => {
  const res = await request(app).get('/api/catalog/rooms').set('Authorization', `Bearer ${token}`).expect(200);
  return (roomTypeId: string) => res.body.rooms.find((r: { roomTypeId: string }) => r.roomTypeId === roomTypeId).images as string[];
};

beforeEach(resetDatabase);
afterAll(disconnectTestDb);

describe('catalog photos', () => {
  it('keeps property and room photos apart, and shows agents the property photo when a room has none', async () => {
    const { adminToken, agentToken } = await setup();
    await upload(adminToken, JPG, { resortId: RESORT }).expect(201);
    await upload(adminToken, PNG, { resortId: RESORT, roomTypeId: ROOM }, 'photo.png').expect(201);

    const resort = await overview(adminToken);
    expect(resort.images).toHaveLength(1);
    expect(resort.rooms.find((r: { roomTypeId: string }) => r.roomTypeId === ROOM).images).toHaveLength(1);

    const imagesOf = await browse(agentToken);
    expect(imagesOf(ROOM)[0]).toContain('.png');
    expect(imagesOf('goa-suite')[0]).toContain('.jpg');
    expect(imagesOf('munnar-villa')).toEqual([]);
  });

  it('makes a photo the cover and deletes photos with their files', async () => {
    const { adminToken } = await setup();
    const first = (await upload(adminToken, JPG, { resortId: RESORT }).expect(201)).body;
    const second = (await upload(adminToken, JPG, { resortId: RESORT }).expect(201)).body;
    const ids = async () => (await overview(adminToken)).images.map((i: { id: string }) => i.id);
    expect(await ids()).toEqual([first.id, second.id]);

    await request(app).post(`/api/catalog/images/${second.id}/cover`).set('Authorization', `Bearer ${adminToken}`).expect(204);
    expect(await ids()).toEqual([second.id, first.id]);

    const { storageKey } = await testPrisma.catalogImage.findUniqueOrThrow({ where: { id: second.id } });
    const file = path.join(localDataDir(), 'uploads', storageKey);
    expect(fs.existsSync(file)).toBe(true);
    await request(app).delete(`/api/catalog/images/${second.id}`).set('Authorization', `Bearer ${adminToken}`).expect(204);
    expect(await ids()).toEqual([first.id]);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('refuses agents, files that are not photos, unknown rooms and too many photos', async () => {
    const { adminToken, agentToken } = await setup();
    await upload(agentToken, JPG, { resortId: RESORT }).expect(403);
    await upload(adminToken, Buffer.from('<script>'), { resortId: RESORT }).expect(400);
    await upload(adminToken, JPG, { resortId: 'nope' }).expect(404);
    await upload(adminToken, JPG, { resortId: RESORT, roomTypeId: 'nope' }).expect(404);
    for (let i = 0; i < 12; i += 1) await upload(adminToken, JPG, { resortId: RESORT }).expect(201);
    await upload(adminToken, JPG, { resortId: RESORT }).expect(409);
  });
});
