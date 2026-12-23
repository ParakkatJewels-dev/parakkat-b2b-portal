import { env } from '../../config/env';
import type { SharedRoom } from '../catalog/sharedRoom.service';

export type MediaKind = 'photo' | 'video';

export interface ShareMedia {
  /** The file's address without its expiring signature, so it stays the same between requests. */
  id: string;
  kind: MediaKind;
  url: string;
}

export function mediaOf(room: Pick<SharedRoom, 'images' | 'videos'>): ShareMedia[] {
  const list = (urls: string[], kind: MediaKind) => urls.map((url) => ({ id: new URL(url).pathname, kind, url }));
  return [...list(room.images, 'photo'), ...list(room.videos, 'video')];
}

const titleOf = (room: SharedRoom) => (room.room ? `Room ${room.room}, ${room.roomTypeName}` : room.roomTypeName);
const placeOf = (room: SharedRoom) => [room.resortName, room.location].filter(Boolean).join(', ');
const guestsOf = (room: SharedRoom) => room.guestsText ?? `${room.maxGuests} guest${room.maxGuests === 1 ? '' : 's'}`;

/** The room's details, sent once before its photos. It goes to a guest, so it has no prices. */
export const detailsMessage = (room: SharedRoom) => ({
  type: 'text',
  text: { body: [`*${titleOf(room)}*`, placeOf(room), ...(room.maxGuests > 0 ? [room.guestsText ?? `Up to ${guestsOf(room)}`] : [])].join('\n') },
});

const TYPE = { photo: 'image', video: 'video' } as const;

export const mediaMessage = ({ kind, url }: ShareMedia) => ({ type: TYPE[kind], [TYPE[kind]]: { link: url } });

export const templateFor = (kind: MediaKind) => (kind === 'photo' ? env.WHATSAPP_PHOTO_TEMPLATE : env.WHATSAPP_VIDEO_TEMPLATE);

/** A photo or video for a guest who has not written in the last 24 hours. Each one carries the room's details. */
export const templateMessage = (room: SharedRoom, { kind, url }: ShareMedia) => ({
  type: 'template',
  template: {
    name: templateFor(kind),
    language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE },
    components: [
      { type: 'header', parameters: [{ type: TYPE[kind], [TYPE[kind]]: { link: url } }] },
      { type: 'body', parameters: [titleOf(room), placeOf(room), guestsOf(room)].map((text) => ({ type: 'text', text })) },
    ],
  },
});

// Meta's limits: developers.facebook.com/docs/whatsapp/cloud-api/reference/media
const LIMITS = {
  photo: { types: ['image/jpeg', 'image/png', 'image/webp'], mb: 5, text: 'a JPG, PNG or WebP photo' },
  video: { types: ['video/mp4', 'video/3gpp'], mb: 16, text: 'an MP4 or 3GP video' },
};

/** Why WhatsApp would refuse a file, or null when it looks fine. */
export function fileProblem(kind: MediaKind, contentType: string | null, bytes: number): string | null {
  const { types, mb, text } = LIMITS[kind];
  if (contentType && !types.includes(contentType.split(';')[0].trim().toLowerCase())) return `WhatsApp needs ${text}.`;
  return bytes > mb * 1024 * 1024 ? `The file is bigger than WhatsApp's limit of ${mb} MB.` : null;
}

const REASONS: Record<number, string> = {
  190: 'The WhatsApp access token has expired. Ask the developer to renew it.',
  130403: 'This person has blocked the resort on WhatsApp.',
  130429: 'WhatsApp is busy. Try again in a few minutes.',
  131026: 'This number cannot get the message. It may not be on WhatsApp.',
  131047: 'This person has not written to the resort in the last 24 hours, so WhatsApp refused the message.',
  131049: 'WhatsApp held this message back because the person already got many marketing messages. Try again after a day.',
  131050: 'This person has stopped marketing messages from the resort.',
  131053: 'WhatsApp could not read this file.',
  131056: 'Too many messages to this number in a short time. Try again in a few minutes.',
  132001: 'The WhatsApp message template is not approved yet, or its name is wrong.',
  132015: 'Meta has paused the WhatsApp message template.',
  132016: 'Meta has switched off the WhatsApp message template.',
};
/** After one of these, the other messages of the share would be refused too. */
const STOPS = new Set([190, 130403, 130429, 131026, 131047, 131050, 131056]);

export const failureText = (code?: number) => (code !== undefined && REASONS[code]) || 'WhatsApp did not accept this message.';
export const stopsShare = (code?: number) => code !== undefined && STOPS.has(code);
