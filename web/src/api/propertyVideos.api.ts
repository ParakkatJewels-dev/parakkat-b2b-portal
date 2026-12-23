import axios from 'axios';
import { httpClient } from './httpClient';

export interface PropertyVideo {
  id: string;
  url: string;
}

const path = (resortId: string) => `/catalog/admin/properties/${encodeURIComponent(resortId)}/videos`;

/** Sends a video straight to storage, since it is too big for a request to our API, then adds it to what `to` stands for. */
async function send(to: string, details: object, file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<void> {
  const { video, uploadUrl } = (await httpClient.post(`${to}/upload`, { ...details, contentType: file.type }, { signal })).data as { video: string; uploadUrl: string };
  // Plain axios: our sign-in must not go to another site.
  try {
    await axios.put(uploadUrl, file, {
      headers: { 'Content-Type': file.type },
      signal,
      onUploadProgress: (e) => e.total && onProgress(Math.round((e.loaded / e.total) * 100)),
    });
  } catch (err) {
    // The only limit is the storage plan's own. Supabase says 413 in the answer, sometimes under a 400.
    const answer = axios.isAxiosError(err) ? err.response : undefined;
    if (answer && (answer.status === 413 || String(answer.data?.statusCode) === '413')) throw new Error('This video is bigger than your storage plan allows. Use a smaller one.');
    throw err;
  }
  await httpClient.post(to, { ...details, video });
}

export const uploadVideo = (resortId: string, file: File, onProgress: (percent: number) => void, signal: AbortSignal) => send(path(resortId), {}, file, onProgress, signal);

/** Adds one video to each of the rooms. */
export const uploadRoomVideo = (rooms: { roomTypeId: string; codes: string[] }, file: File, onProgress: (percent: number) => void, signal: AbortSignal) =>
  send('/catalog/admin/rooms/videos', rooms, file, onProgress, signal);

export async function deleteVideo(resortId: string, id: string): Promise<void> {
  await httpClient.delete(`${path(resortId)}/${id}`);
}
