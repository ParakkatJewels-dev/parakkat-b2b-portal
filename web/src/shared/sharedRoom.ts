import { splitPhone } from './phone';

/** A room as its guest sees it. Matches the server's SharedRoom. */
export interface SharedRoom {
  resortName: string;
  location: string;
  roomTypeName: string;
  /** The room number; absent when a whole room type is shared. */
  room?: string;
  maxGuests: number;
  /** Who fits, in words, when known. */
  guestsText?: string;
  features: string[];
  images: string[];
  videos: string[];
}

export interface ShareTarget {
  resortId: string;
  roomTypeId: string;
  /** The room's key; left out to share the whole room type. */
  room?: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** e.g. "5 photos and 1 video" */
export const mediaText = (r: Pick<SharedRoom, 'images' | 'videos'>) =>
  [r.images.length && plural(r.images.length, 'photo'), r.videos.length && plural(r.videos.length, 'video')].filter(Boolean).join(' and ');

export const sharedRoomTitle = (r: SharedRoom) => (r.room ? `Room ${r.room}, ${r.roomTypeName}` : r.roomTypeName);

export const sharedRoomPath = ({ resortId, roomTypeId, room }: ShareTarget) =>
  `/share/${[resortId, roomTypeId, ...(room ? [room] : [])].map(encodeURIComponent).join('/')}`;

/** The message typed into the WhatsApp chat. It goes to the agency's guest, so it has no prices. `link` is left out when guests cannot open it. */
export function shareMessage(r: SharedRoom, link?: string): string {
  return [
    `*${sharedRoomTitle(r)}*`,
    [r.resortName, r.location].filter(Boolean).join(', '),
    ...(r.maxGuests > 0 ? [r.guestsText ?? `Up to ${plural(r.maxGuests, 'guest')}`] : []),
    ...(link ? ['', `See ${mediaText(r) || 'the room'} here:`, link] : []),
  ].join('\n');
}

/** A number (stored as in phone.ts) the way WhatsApp wants it: country code and number, digits only. */
export function whatsAppNumber(phone: string): string {
  const { country, number } = splitPhone(phone);
  return country.dial + number;
}

/** Opens the chat with a number (stored as in phone.ts), with the message typed and not sent yet. */
export function whatsAppLink(phone: string, message: string, onPhone: boolean): string {
  const to = whatsAppNumber(phone);
  const text = encodeURIComponent(message);
  // On a computer wa.me first asks whether to open the app or the website. This goes straight to the chat.
  return onPhone ? `https://wa.me/${to}?text=${text}` : `https://web.whatsapp.com/send?phone=${to}&text=${text}`;
}
