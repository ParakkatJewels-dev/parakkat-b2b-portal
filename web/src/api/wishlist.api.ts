import { httpClient } from './httpClient';

/** One saved room category. Name, property and photo are kept so the list shows even if the room changes. */
export interface WishlistItem {
  resortId: string;
  roomTypeId: string;
  name: string;
  resortName: string;
  image: string | null;
  /** Set when one room is saved rather than its whole category. */
  roomKey?: string;
  roomNumber?: string;
  savedAt: string;
}

export interface Wishlist {
  id: string;
  name: string;
  createdAt: string;
  items: WishlistItem[];
}

export interface Wishlists {
  lists: Wishlist[];
  /** The last 10 room categories opened, newest first (savedAt is when). */
  recent?: WishlistItem[];
}

export async function getWishlists(): Promise<Wishlists> {
  const res = await httpClient.get('/wishlists');
  return res.data;
}

export async function saveWishlists(value: Wishlists): Promise<Wishlists> {
  const res = await httpClient.put('/wishlists', value);
  return res.data;
}
