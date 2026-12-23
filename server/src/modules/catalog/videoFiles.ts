import crypto from 'node:crypto';
import { getStorage } from '../../lib/storage';
import { ApiError } from '../../utils/apiError';
import { removeFile } from './catalogImages.service';

// Videos go from the browser straight to storage: they are too big for a request to this API.

export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];
const EXTENSIONS: Record<VideoType, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const VIDEO_NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|mov|webm)$/;

/** A new file name and a link to upload the video to. */
export async function newVideo(folder: string, contentType: VideoType): Promise<{ video: string; uploadUrl: string }> {
  const video = `${crypto.randomUUID()}.${EXTENSIONS[contentType]}`;
  return { video, uploadUrl: await getStorage().getUploadUrl(folder + video, contentType) };
}

/** Whether a file starts as a video does: MP4 and MOV, or WebM. */
const looksLikeVideo = (start: Buffer) => start.toString('latin1', 4, 8) === 'ftyp' || start.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));

/** What is wrong with an uploaded file, from its own first bytes; what the browser claims is not trusted. */
async function problemWith(key: string): Promise<string | null> {
  const url = (await getStorage().getSignedUrls([key], 60)).get(key);
  if (!url) return 'The video was not uploaded. Please try again.';
  const res = await fetch(url, { headers: { Range: 'bytes=0-15' }, signal: AbortSignal.timeout(15_000) });
  if (res.status !== 206) {
    await res.body?.cancel();
    throw new Error(`Uploaded video could not be read (${res.status})`);
  }
  return looksLikeVideo(Buffer.from(await res.arrayBuffer())) ? null : 'Videos must be MP4, MOV or WebM files';
}

/** Checks an uploaded video and records it with `save`. If either fails the file is deleted, so it must not be in use yet. */
export async function keepVideo(key: string, save: () => Promise<void>): Promise<void> {
  try {
    const problem = await problemWith(key);
    if (problem) throw ApiError.badRequest(problem);
    await save();
  } catch (err) {
    await removeFile(key); // don't leave a file no record points to
    throw err;
  }
}
