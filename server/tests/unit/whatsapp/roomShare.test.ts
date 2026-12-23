import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../../src/config/env';
import { verifyMetaSignature } from '../../../src/lib/whatsapp/metaWhatsApp';
import { fileProblem } from '../../../src/modules/whatsapp/roomShare.messages';
import { getShare, handleWebhook, shareRoom } from '../../../src/modules/whatsapp/roomShare.service';

interface Row {
  id?: string;
  entityType: string;
  entityId: string;
  event: string;
  after?: Record<string, unknown>;
  createdAt: Date;
}
interface Where {
  entityType: string;
  entityId?: string;
  event?: string;
  after?: { equals: string };
  createdAt: { gte: Date };
}
interface Posted {
  type: string;
  text?: { body: string };
  image?: { link: string };
  video?: { link: string };
  template?: { name: string; components: { parameters: { text?: string }[] }[] };
}
const rows = vi.hoisted(() => [] as Row[]);

vi.mock('../../../src/lib/prisma', () => ({
  prisma: {
    auditLog: {
      create: async ({ data }: { data: Row }) => {
        if (data.id && rows.some((r) => r.id === data.id)) throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'x' });
        rows.push({ ...data, createdAt: new Date() });
      },
      findMany: async ({ where }: { where: Where }) => rows.filter((r) => r.entityId === where.entityId),
      findFirst: async ({ where }: { where: Where }) =>
        rows.find(
          (r) =>
            r.entityType === where.entityType &&
            (!where.entityId || r.entityId === where.entityId) &&
            (!where.event || r.event === where.event) &&
            (!where.after || r.after?.messageId === where.after.equals) &&
            r.createdAt >= where.createdAt.gte,
        ) ?? null,
    },
  },
}));
vi.mock('../../../src/modules/catalog/sharedRoom.service', () => ({
  getSharedRoom: async () => ({
    resortName: 'Parakkat Nature Resort',
    location: 'Munnar, Kerala',
    roomTypeName: 'Tree House',
    room: '9007',
    maxGuests: 2,
    features: [],
    images: ['https://s.test/a.jpg?token=1', 'https://s.test/b.jpg?token=2'],
    videos: ['https://s.test/v.mp4?token=3'],
  }),
}));

const to = '919876543210';
const actor = { actorId: 'admin', actorRole: 'ADMIN' as const };
const request = (shareId: string, mediaIds = ['/a.jpg', '/b.jpg', '/v.mp4']) => ({ shareId, resortId: 'r', roomTypeId: 'tree-house', room: '9007', to, mediaIds });
const wroteHoursAgo = (hours: number) =>
  rows.push({ entityType: 'WhatsAppContact', entityId: to, event: 'WHATSAPP_MESSAGE_RECEIVED', createdAt: new Date(Date.now() - hours * 3_600_000) });

let posted: Posted[];
/** Meta's error code for the nth message. */
let refuse: Record<number, number>;

beforeEach(() => {
  rows.length = 0;
  posted = [];
  refuse = {};
  Object.assign(env, { WHATSAPP_PROVIDER: 'meta', WHATSAPP_PHONE_NUMBER_ID: '1', WHATSAPP_ACCESS_TOKEN: 't', WHATSAPP_PHOTO_TEMPLATE: undefined, WHATSAPP_VIDEO_TEMPLATE: undefined });
  vi.stubGlobal('fetch', async (_url: string, init: { method: string; body: string }) => {
    if (init.method === 'HEAD') return new Response(null);
    posted.push(JSON.parse(init.body));
    const code = refuse[posted.length];
    return code ? Response.json({ error: { code, message: 'no' } }, { status: 400 }) : Response.json({ messages: [{ id: `wamid.${posted.length}` }] });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('sharing a room on WhatsApp', () => {
  it('sends the details and then every photo and video as its own message', async () => {
    wroteHoursAgo(1);
    const items = await shareRoom(request('s1'), actor);
    expect(items.map((i) => i.state)).toEqual(['sent', 'sent', 'sent', 'sent']);
    expect(posted.map((p) => p.type)).toEqual(['text', 'image', 'image', 'video']);
    expect(posted[0].text?.body).toBe('*Room 9007, Tree House*\nParakkat Nature Resort, Munnar, Kerala\nUp to 2 guests');
    expect(posted[3]).toMatchObject({ to, video: { link: 'https://s.test/v.mp4?token=3' } });
  });

  it('sends only what was selected, and no file of another room', async () => {
    wroteHoursAgo(1);
    await shareRoom(request('s1', ['/b.jpg']), actor);
    expect(posted.map((p) => p.image?.link)).toEqual([undefined, 'https://s.test/b.jpg?token=2']);
    await expect(shareRoom(request('s2', ['/other.jpg']), actor)).rejects.toThrow('have changed');
  });

  it('uses the approved templates after 24 hours, and sends nothing without them', async () => {
    wroteHoursAgo(24);
    await expect(shareRoom(request('s1'), actor)).rejects.toThrow('last 24 hours');
    expect(posted).toHaveLength(0);
    Object.assign(env, { WHATSAPP_PHOTO_TEMPLATE: 'room_photo', WHATSAPP_VIDEO_TEMPLATE: 'room_video' });
    await shareRoom(request('s2'), actor);
    expect(posted.map((p) => p.template?.name)).toEqual(['room_photo', 'room_photo', 'room_video']);
    expect(posted[0].template?.components[1].parameters.map((p) => p.text)).toEqual(['Room 9007, Tree House', 'Parakkat Nature Resort, Munnar, Kerala', '2 guests']);
  });

  it('never sends the same share twice', async () => {
    wroteHoursAgo(1);
    await shareRoom(request('s1'), actor);
    await expect(shareRoom(request('s1'), actor)).rejects.toThrow('already being sent');
    expect(posted).toHaveLength(4);
  });

  it('goes on after one bad file, and stops when the number cannot be reached', async () => {
    wroteHoursAgo(1);
    refuse = { 2: 131053 };
    expect((await shareRoom(request('s1'), actor)).map((i) => i.state)).toEqual(['sent', 'failed', 'sent', 'sent']);
    posted = [];
    refuse = { 1: 131026 };
    const items = await shareRoom(request('s2'), actor);
    expect(items.every((i) => i.state === 'failed' && i.error?.includes('may not be on WhatsApp'))).toBe(true);
    expect(posted).toHaveLength(1);
  });

  it('follows the delivery reports, in any order', async () => {
    wroteHoursAgo(1);
    await shareRoom(request('s1'), actor);
    const report = (id: string, status: string, code?: number) =>
      handleWebhook({ entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id, status, errors: code ? [{ code }] : undefined }] } }] }] });
    await report('wamid.1', 'read');
    await report('wamid.1', 'delivered');
    await report('wamid.2', 'delivered');
    await report('wamid.3', 'failed', 131049);
    const items = await getShare('s1');
    expect(items.map((i) => i.state)).toEqual(['read', 'delivered', 'failed', 'sent']);
    expect(items[2].error).toContain('marketing');
  });

  it('opens the 24 hours when the guest writes, and keeps one row for a chat', async () => {
    await handleWebhook({ entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: to }, { from: to }] } }] }] });
    await handleWebhook({ entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: to }] } }] }] });
    expect(rows).toHaveLength(1);
    await shareRoom(request('s1'), actor);
    expect(posted[0].type).toBe('text');
  });

  it('sends nothing before WhatsApp Business is connected', async () => {
    wroteHoursAgo(1);
    Object.assign(env, { WHATSAPP_ACCESS_TOKEN: undefined });
    await expect(shareRoom(request('s1'), actor)).rejects.toThrow('not connected');
    expect(posted).toHaveLength(0);
  });

  it('knows the limits of WhatsApp for files', () => {
    expect(fileProblem('photo', 'image/jpeg', 300_000)).toBeNull();
    expect(fileProblem('photo', 'image/gif', 1)).toContain('JPG');
    expect(fileProblem('video', 'video/mp4', 17 * 1024 * 1024)).toContain('16 MB');
  });

  it('accepts only reports signed by Meta', () => {
    const body = Buffer.from('{}');
    const good = `sha256=${crypto.createHmac('sha256', 'secret').update(body).digest('hex')}`;
    expect(verifyMetaSignature(body, good, 'secret')).toBe(true);
    expect(verifyMetaSignature(body, good, 'other')).toBe(false);
    expect(verifyMetaSignature(body, undefined, 'secret')).toBe(false);
    expect(verifyMetaSignature(body, good, '')).toBe(false);
  });
});
