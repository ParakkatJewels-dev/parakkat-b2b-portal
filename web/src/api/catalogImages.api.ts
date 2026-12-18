import { httpClient } from './httpClient';

/** A photo of a property or room type, kept in this portal only. */
export interface CatalogImage {
  id: string;
  url: string;
}

/** Adds a photo to a property, or to one of its room types when `roomTypeId` is given. */
export async function uploadImage(file: Blob, target: { resortId: string; roomTypeId?: string }): Promise<void> {
  const form = new FormData();
  form.append('resortId', target.resortId);
  if (target.roomTypeId) form.append('roomTypeId', target.roomTypeId);
  form.append('file', file, 'photo.jpg');
  await httpClient.post('/catalog/images', form);
}

export async function makeCover(id: string): Promise<void> {
  await httpClient.post(`/catalog/images/${id}/cover`);
}

export async function deleteImage(id: string): Promise<void> {
  await httpClient.delete(`/catalog/images/${id}`);
}
