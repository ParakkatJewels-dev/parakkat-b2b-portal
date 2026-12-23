import { cache } from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { SharedRoomPage } from '@/shared/SharedRoomPage';
import { mediaText, sharedRoomTitle, type SharedRoom } from '@/shared/sharedRoom';

type Props = { params: Promise<{ room: string[] }> };

/** Asks this same site's API, so the page arrives complete and WhatsApp can show a preview of it. */
const load = cache(async (path: string): Promise<SharedRoom | null> => {
  const [resortId, roomTypeId, room, ...rest] = path.split('/').map(decodeURIComponent);
  if (!resortId || !roomTypeId || rest.length > 0) return null;
  const h = await headers();
  const host = h.get('host') ?? 'localhost:3000';
  const protocol = h.get('x-forwarded-proto')?.split(',')[0] ?? (host.startsWith('localhost') ? 'http' : 'https');
  const query = new URLSearchParams({ resortId, roomTypeId, ...(room ? { room } : {}) });
  const res = await fetch(`${protocol}://${host}/api/catalog/shared-room?${query}`, { cache: 'no-store' });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Shared room could not be loaded: ${res.status}`);
  return res.json();
});

const pathOf = async (params: Props['params']) => (await params).room.join('/');

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const room = await load(await pathOf(params));
  if (!room) return { title: 'Room not found' };
  const title = `${sharedRoomTitle(room)} | ${room.resortName}`;
  const description = [mediaText(room), room.location].filter(Boolean).join(', ');
  return { title, description, openGraph: { title, description, images: room.images.slice(0, 1) } };
}

export default async function Page({ params }: Props) {
  const room = await load(await pathOf(params));
  if (!room) notFound();
  return <SharedRoomPage room={room} />;
}
