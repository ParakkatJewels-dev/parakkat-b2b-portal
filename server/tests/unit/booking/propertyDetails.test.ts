import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MUNNAR_RESORT } from '../../../src/lib/inventory/munnarRateChart';
import { addVideo, deleteVideo, isGoogleMapsUrl, loadPropertyDetails, setPropertyDetails, startVideo } from '../../../src/modules/catalog/propertyDetails.service';
import { VIDEO_NAME } from '../../../src/modules/catalog/videoFiles';

const store = vi.hoisted(() => ({ value: undefined as unknown, broken: false }));
vi.mock('../../../src/lib/prisma', () => {
  const systemSetting = {
    findUnique: async () => {
      if (store.broken) throw new Error('database down');
      return store.value === undefined ? null : { value: store.value };
    },
    upsert: async ({ update }: { update: { value: unknown } }) => void (store.value = update.value),
  };
  return { prisma: { systemSetting, $transaction: async (run: (tx: unknown) => unknown) => run({ systemSetting }) } };
});
vi.mock('../../../src/lib/inventory', () => ({ getInventoryClient: () => ({ listResorts: async () => [MUNNAR_RESORT] }) }));
vi.mock('../../../src/modules/audit/audit.service', () => ({ recordAuditLogSafe: async () => {} }));

const files = vi.hoisted(() => new Map<string, string>());
vi.mock('../../../src/lib/storage', () => ({
  getStorage: () => ({
    getUploadUrl: async (key: string) => `https://storage.test/upload/${key}`,
    getSignedUrls: async (keys: string[]) => new Map(keys.filter((k) => files.has(k)).map((k) => [k, `https://storage.test/${k}`])),
    delete: async (key: string) => void files.delete(key),
  }),
}));

const actor = { actorId: 'admin', actorRole: 'ADMIN' as const };
const nothing = { description: '', features: [], videos: [] };

describe('the description and features of a property', () => {
  beforeEach(() => Object.assign(store, { value: undefined, broken: false }));

  it('are empty until an admin saves them, and can be emptied again', async () => {
    expect((await loadPropertyDetails())(MUNNAR_RESORT.id)).toEqual(nothing);
    await setPropertyDetails(MUNNAR_RESORT.id, { description: 'In the hills', features: ['Pool', 'Spa'] }, actor);
    expect((await loadPropertyDetails())(MUNNAR_RESORT.id)).toEqual({ description: 'In the hills', features: ['Pool', 'Spa'], videos: [] });
    expect((await loadPropertyDetails())('other')).toEqual(nothing);
    await setPropertyDetails(MUNNAR_RESORT.id, nothing, actor);
    expect((await loadPropertyDetails())(MUNNAR_RESORT.id)).toEqual(nothing);
  });

  it('keep each feature once', async () => {
    await setPropertyDetails(MUNNAR_RESORT.id, { description: '', features: ['Spa', 'Pool', 'spa'] }, actor);
    expect((await loadPropertyDetails())(MUNNAR_RESORT.id).features).toEqual(['Spa', 'Pool']);
  });

  it('are refused for an unknown property, and never stop the catalogue', async () => {
    await expect(setPropertyDetails('other', nothing, actor)).rejects.toThrow('Property not found');
    store.broken = true;
    expect((await loadPropertyDetails())(MUNNAR_RESORT.id)).toEqual(nothing);
  });
});

describe('the map link of a property', () => {
  beforeEach(() => Object.assign(store, { value: undefined, broken: false }));
  const map = { label: 'Parakkat, Munnar', url: 'https://maps.app.goo.gl/abc' };

  it('stays when only the texts are saved, and is removed with null', async () => {
    await setPropertyDetails(MUNNAR_RESORT.id, { ...nothing, map }, actor);
    await setPropertyDetails(MUNNAR_RESORT.id, { description: 'Hills', features: [] }, actor);
    expect((await loadPropertyDetails())(MUNNAR_RESORT.id)).toEqual({ description: 'Hills', features: [], map, videos: [] });
    await setPropertyDetails(MUNNAR_RESORT.id, { description: 'Hills', features: [], map: null }, actor);
    expect((await loadPropertyDetails())(MUNNAR_RESORT.id).map).toBeUndefined();
  });

  it('has to be on Google Maps', () => {
    for (const url of ['https://maps.app.goo.gl/abc', 'https://goo.gl/maps/abc', 'https://www.google.com/maps/place/X', 'https://www.google.co.in/maps?q=1,2', 'https://maps.google.com/?q=Munnar']) expect(isGoogleMapsUrl(url), url).toBe(true);
    for (const url of ['Munnar', 'javascript:alert(1)', 'http://maps.app.goo.gl/abc', 'https://maps.app.goo.gl', 'https://google.com/search?q=maps', 'https://google.com.evil.test/maps', 'https://maps.google.com@evil.test/', 'https://evil.test/maps']) expect(isGoogleMapsUrl(url), url).toBe(false);
  });
});

describe('the videos of a property', () => {
  const MP4 = '\0\0\0\x18ftypmp42';
  beforeEach(() => {
    Object.assign(store, { value: undefined, broken: false });
    files.clear();
    vi.stubGlobal('fetch', async (url: string) => new Response(files.get(url.replace('https://storage.test/', '')), { status: 206 }));
  });
  afterEach(() => vi.unstubAllGlobals());

  async function upload(content = MP4) {
    const { video, uploadUrl } = await startVideo(MUNNAR_RESORT.id, 'video/mp4');
    expect(video).toMatch(VIDEO_NAME);
    files.set(uploadUrl.replace('https://storage.test/upload/', ''), content);
    return video;
  }
  const videos = async () => (await loadPropertyDetails())(MUNNAR_RESORT.id).videos.map((v) => v.id);

  it('are listed once added, survive a change of the texts, and are deleted with their file', async () => {
    const video = await upload();
    expect(await videos()).toEqual([]);
    await addVideo(MUNNAR_RESORT.id, video, actor);
    await setPropertyDetails(MUNNAR_RESORT.id, { description: 'Hills', features: [] }, actor);
    expect(await videos()).toEqual([video]);
    await expect(addVideo(MUNNAR_RESORT.id, video, actor)).rejects.toThrow('already added');
    expect(files.size).toBe(1);
    await deleteVideo(MUNNAR_RESORT.id, video, actor);
    expect(await videos()).toEqual([]);
    expect(files.size).toBe(0);
  });

  it('are refused, and the file removed, when it is no video', async () => {
    await expect(addVideo(MUNNAR_RESORT.id, await upload('<html>not a video'), actor)).rejects.toThrow('MP4, MOV or WebM');
    expect(files.size).toBe(0);
    expect(await videos()).toEqual([]);
  });

  it('are not limited in number, and keep their order', async () => {
    const added: string[] = [];
    for (let i = 0; i < 30; i++) {
      added.push(await upload());
      await addVideo(MUNNAR_RESORT.id, added[i], actor);
    }
    expect(await videos()).toEqual(added);
  });
});
