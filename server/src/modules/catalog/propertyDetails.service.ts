import { logger } from '../../lib/logger';
import { getInventoryClient } from '../../lib/inventory';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { removeFile, signUrls } from './catalogImages.service';
import { changeStored, type Actor } from './storedSetting';
import { keepVideo, newVideo, type VideoType } from './videoFiles';

/** What an admin added to each property, by property id. One SystemSetting row, in this portal only. */
const SETTING = 'propertyDetails';

/** A Google Maps link and the name it is shown with. */
export interface PropertyMap {
  label: string;
  url: string;
}
export interface PropertyTexts {
  description: string;
  features: string[];
  /** Absent: stays as it is. Null: none. */
  map?: PropertyMap | null;
}
interface StoredDetails {
  description: string;
  features: string[];
  map?: PropertyMap;
  /** File names in VIDEO_FOLDER. */
  videos?: string[];
}
type Stored = Record<string, StoredDetails>;

export interface PropertyDetailsView {
  description: string;
  features: string[];
  map?: PropertyMap;
  videos: { id: string; url: string }[];
}

const EMPTY: StoredDetails = { description: '', features: [] };

const VIDEO_FOLDER = 'catalog/videos/';
const keyOf = (video: string) => VIDEO_FOLDER + video;

/** Only Google Maps: agents are sent to this link. */
export function isGoogleMapsUrl(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const { protocol, hostname, pathname, username } = new URL(text);
  if (protocol !== 'https:' || username) return false;
  if (hostname === 'maps.app.goo.gl') return pathname.length > 1;
  if (hostname === 'goo.gl') return pathname.startsWith('/maps/');
  const google = /^(maps\.|www\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/.exec(hostname);
  return google !== null && (google[1] === 'maps.' || /^\/maps(\/|$)/.test(pathname));
}

async function load(db: Pick<typeof prisma, 'systemSetting'> = prisma): Promise<Stored> {
  const row = await db.systemSetting.findUnique({ where: { key: SETTING } });
  return (row?.value as unknown as Stored | undefined) ?? {};
}

/** A failure only costs the details, never the catalogue. */
export async function loadPropertyDetails(): Promise<(resortId: string) => PropertyDetailsView> {
  const failed = (what: string) => (err: unknown) => logger.error(`[catalog] ${what} could not be loaded`, { err: (err as Error).message });
  const stored = await load().catch((err): Stored => {
    failed('property details')(err);
    return {};
  });
  const keys = Object.values(stored).flatMap((d) => (d.videos ?? []).map(keyOf));
  const urls = await signUrls(keys).catch((err) => {
    failed('property videos')(err);
    return new Map<string, string>();
  });
  return (resortId) => {
    const { videos = [], ...texts } = stored[resortId] ?? EMPTY;
    return { ...texts, videos: videos.flatMap((id) => (urls.has(keyOf(id)) ? [{ id, url: urls.get(keyOf(id))! }] : [])) };
  };
}

async function requireProperty(resortId: string): Promise<void> {
  if (!(await getInventoryClient().listResorts()).some((r) => r.id === resortId)) throw ApiError.notFound('Property not found');
}

const change = (resortId: string, event: string, actor: Actor, update: (now: StoredDetails) => StoredDetails) =>
  changeStored({ key: SETTING, event, load, actor, update: (all) => ({ ...all, [resortId]: update(all[resortId] ?? EMPTY) }) });

/** Each feature once, as it was first written. */
const uniqueFeatures = (features: string[]): string[] => features.filter((f, i) => features.findIndex((x) => x.toLowerCase() === f.toLowerCase()) === i);

export async function setPropertyDetails(resortId: string, { description, features, map }: PropertyTexts, actor: Actor): Promise<void> {
  await requireProperty(resortId);
  await change(resortId, 'PROPERTY_DETAILS_UPDATED', actor, ({ map: mapNow, ...now }) => {
    const nextMap = map === undefined ? mapNow : map;
    return { ...now, description, features: uniqueFeatures(features), ...(nextMap && { map: nextMap }) };
  });
}

/** A link to upload one video to. It belongs to the property once `addVideo` is called with its name. */
export async function startVideo(resortId: string, contentType: VideoType): Promise<{ video: string; uploadUrl: string }> {
  await requireProperty(resortId);
  return newVideo(VIDEO_FOLDER, contentType);
}

export async function addVideo(resortId: string, video: string, actor: Actor): Promise<void> {
  await requireProperty(resortId);
  // keepVideo deletes a file that it refuses, so never one that is in use.
  if (Object.values(await load()).some((d) => d.videos?.includes(video))) throw ApiError.conflict('This video is already added');
  await keepVideo(keyOf(video), () => change(resortId, 'PROPERTY_VIDEO_ADDED', actor, (now) => ({ ...now, videos: [...(now.videos ?? []), video] })));
}

export async function deleteVideo(resortId: string, video: string, actor: Actor): Promise<void> {
  if (!(await load())[resortId]?.videos?.includes(video)) throw ApiError.notFound('Video not found');
  await change(resortId, 'PROPERTY_VIDEO_DELETED', actor, (now) => ({ ...now, videos: (now.videos ?? []).filter((v) => v !== video) }));
  await removeFile(keyOf(video));
}
