import http from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ getSignedUrls: vi.fn() }));
vi.mock('../../../src/lib/storage', () => ({ getStorage: () => ({ getSignedUrls: h.getSignedUrls }) }));

import { createApp } from '../../../src/app';
import { isPhotoKey } from '../../../src/modules/catalog/smallPhotos.service';

const app = createApp();
let storage: http.Server;
let status = 200;

beforeAll(async () => {
  const photo = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#357' } }).jpeg().toBuffer();
  storage = http.createServer((_req, res) => res.writeHead(status).end(photo)).listen(0, '127.0.0.1');
  await new Promise((resolve) => storage.once('listening', resolve));
});
afterAll(() => storage.close());
beforeEach(() => {
  status = 200;
  h.getSignedUrls.mockReset();
  h.getSignedUrls.mockImplementation(async (keys: string[]) => new Map(keys.map((k) => [k, `http://127.0.0.1:${(storage.address() as AddressInfo).port}/`])));
});

describe('small photos', () => {
  it('sends a smaller WebP copy that browsers and the CDN may keep', async () => {
    const res = await request(app).get('/api/catalog/photos/480/catalog/rooms/ab12.jpg');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toContain('public');
    expect(res.headers['cache-control']).toContain('s-maxage');
    expect(await sharp(res.body).metadata()).toMatchObject({ format: 'webp', width: 480, height: 320 });
    expect(h.getSignedUrls).toHaveBeenCalledWith(['catalog/rooms/ab12.jpg'], 60);
  });

  it('never makes a photo larger than it is', async () => {
    const res = await request(app).get('/api/catalog/photos/1600/catalog/ab12.png');
    expect(await sharp(res.body).metadata()).toMatchObject({ width: 1200 });
  });

  it('opens only catalogue photos, never the private documents in the same storage', async () => {
    for (const key of ['applications/1/pan.jpg', 'invoices/a.pdf', 'catalog/rooms/videos/a.mp4', 'catalog/videos/a.jpg', 'catalog/..%2Fapplications%2Fpan.jpg', 'catalog/%2e%2e/applications/pan.jpg', 'catalog/a.jpg%0A', 'catalog/a.svg']) {
      expect((await request(app).get(`/api/catalog/photos/480/${key}`)).status, key).toBe(404);
    }
    expect(h.getSignedUrls).not.toHaveBeenCalled();
    expect(isPhotoKey('catalog/../applications/pan.jpg')).toBe(false);
    expect(isPhotoKey('catalog/a.jpg\n')).toBe(false);
  });

  it('refuses any other width', async () => {
    for (const width of ['481', '0', '-480', 'abc', '99999']) {
      expect((await request(app).get(`/api/catalog/photos/${width}/catalog/a.jpg`)).status, width).toBe(404);
    }
    expect(h.getSignedUrls).not.toHaveBeenCalled();
  });

  it('does not let a failure be kept', async () => {
    h.getSignedUrls.mockResolvedValueOnce(new Map());
    const missing = await request(app).get('/api/catalog/photos/480/catalog/gone.jpg');
    expect(missing.status).toBe(404);
    expect(missing.headers['cache-control']).toBeUndefined();
    status = 500;
    const failed = await request(app).get('/api/catalog/photos/480/catalog/a.jpg');
    expect(failed.status).toBe(503);
    expect(failed.headers['cache-control']).toBeUndefined();
  });
});
