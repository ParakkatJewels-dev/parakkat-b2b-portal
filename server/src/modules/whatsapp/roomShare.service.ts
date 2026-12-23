import { Prisma, type ActorRole } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { postMessage, type WhatsAppError } from '../../lib/whatsapp/metaWhatsApp';
import { ApiError } from '../../utils/apiError';
import { recordAuditLog, recordAuditLogSafe } from '../audit/audit.service';
import { getSharedRoom } from '../catalog/sharedRoom.service';
import { detailsMessage, failureText, fileProblem, mediaMessage, mediaOf, stopsShare, templateFor, templateMessage, type ShareMedia } from './roomShare.messages';

/**
 * Sends a room's photos and videos to a guest through the WhatsApp Business Cloud API, each as its own
 * message. The history is kept in the append-only audit log: one STARTED row for a share, one SENT or
 * FAILED row for every message, and the delivery reports that Meta sends later.
 */
const SHARE = 'WhatsAppShare';
const CONTACT = 'WhatsAppContact';
const EVENT = {
  started: 'WHATSAPP_SHARE_STARTED',
  sent: 'WHATSAPP_MESSAGE_SENT',
  failed: 'WHATSAPP_MESSAGE_FAILED',
  delivered: 'WHATSAPP_MESSAGE_DELIVERED',
  read: 'WHATSAPP_MESSAGE_READ',
  received: 'WHATSAPP_MESSAGE_RECEIVED',
} as const;
/** Stands for the text message with the room's details, next to the ids of the files. */
const DETAILS = 'details';

const HOUR = 60 * 60 * 1000;

interface Actor {
  actorId: string;
  actorRole: ActorRole;
}

export interface ShareRequest {
  /** Made by the browser for one click, so that a repeated request cannot send twice. */
  shareId: string;
  resortId: string;
  roomTypeId: string;
  room?: string;
  /** Country code and number, digits only. */
  to: string;
  mediaIds: string[];
}

export interface ShareItem {
  id: string;
  state: 'waiting' | 'sent' | 'delivered' | 'read' | 'failed';
  error?: string;
}

/** The settings that are still missing before anything can be sent. Names only, never values. */
export function missingSettings(): string[] {
  return [
    ...(env.WHATSAPP_PROVIDER === 'meta' ? [] : ['WHATSAPP_PROVIDER=meta']),
    ...(['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'] as const).filter((name) => !env[name]),
  ];
}

/** Whether delivery reports can arrive. Without them "sent" is the last thing known. */
export const reportsDelivery = () => !!env.WHATSAPP_APP_SECRET && !!env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

/** Whether the guest wrote in the last 24 hours, which is when Meta allows messages without a template. */
async function windowOpen(to: string): Promise<boolean> {
  // Ten minutes early, so that it does not close halfway through a share.
  const since = new Date(Date.now() - 24 * HOUR + 10 * 60 * 1000);
  return !!(await prisma.auditLog.findFirst({ where: { entityType: CONTACT, entityId: to, event: EVENT.received, createdAt: { gte: since } }, select: { id: true } }));
}

/** Asks the storage about a file before sending. When it does not tell, WhatsApp decides. */
async function checkFile({ kind, url }: ShareMedia): Promise<string | null> {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    return res.ok ? fileProblem(kind, res.headers.get('content-type'), Number(res.headers.get('content-length') ?? 0)) : null;
  } catch {
    return null;
  }
}

export async function shareRoom(request: ShareRequest, actor: Actor): Promise<ShareItem[]> {
  if (missingSettings().length > 0) throw ApiError.serviceUnavailable('WhatsApp Business is not connected yet.');
  const room = await getSharedRoom(request.resortId, request.roomTypeId, request.room);
  // Only files of this room can be sent, whatever the browser asks for.
  const wanted = new Set(request.mediaIds);
  const media = mediaOf(room).filter((m) => wanted.has(m.id));
  if (media.length !== wanted.size) throw ApiError.conflict('The photos of this room have changed. Close this window and open it again.');

  const open = await windowOpen(request.to);
  if (!open && media.some((m) => !templateFor(m.kind))) {
    throw ApiError.conflict('This person has not written to the resort on WhatsApp in the last 24 hours. Ask them to send a message first, then try again.');
  }

  const photos = media.filter((m) => m.kind === 'photo').length;
  try {
    await recordAuditLog({
      id: request.shareId, // the database refuses a second row with this id
      entityType: SHARE,
      entityId: request.shareId,
      event: EVENT.started,
      ...actor,
      after: {
        recipient: request.to,
        resortId: request.resortId,
        roomTypeId: request.roomTypeId,
        room: request.room ?? null,
        photos,
        videos: media.length - photos,
        items: [...(open ? [DETAILS] : []), ...media.map((m) => m.id)],
        template: !open,
        clientAgreed: true,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw ApiError.conflict('These photos are already being sent.');
    throw err;
  }

  const items: ShareItem[] = [];
  let stopped: string | undefined;
  async function deliver(id: string, message: Record<string, unknown>, file?: ShareMedia) {
    let error = stopped ?? (file && (await checkFile(file))) ?? undefined;
    let messageId: string | undefined;
    if (!error) {
      try {
        messageId = await postMessage(request.to, message);
      } catch (err) {
        const { code, message: reason } = err as WhatsAppError;
        logger.error('[whatsapp] message not accepted', { shareId: request.shareId, code, error: reason });
        error = code === undefined ? 'No clear answer from WhatsApp. Check the chat before sending this one again.' : failureText(code);
        if (stopsShare(code)) stopped = error;
      }
    }
    items.push({ id, state: error ? 'failed' : 'sent', error });
    await recordAuditLogSafe({
      entityType: SHARE,
      entityId: request.shareId,
      event: error ? EVENT.failed : EVENT.sent,
      ...actor,
      after: { item: id, recipient: request.to, ...(messageId ? { messageId } : {}), ...(error ? { error } : {}) },
    });
  }

  if (open) await deliver(DETAILS, detailsMessage(room));
  // One after the other, so the progress can be followed.
  for (const m of media) await deliver(m.id, open ? mediaMessage(m) : templateMessage(room, m), m);
  return items;
}

const RANK = { waiting: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
const STATE_OF: Record<string, ShareItem['state']> = { [EVENT.sent]: 'sent', [EVENT.delivered]: 'delivered', [EVENT.read]: 'read', [EVENT.failed]: 'failed' };

/** How far every message of a share is. */
export async function getShare(shareId: string): Promise<ShareItem[]> {
  const rows = await prisma.auditLog.findMany({ where: { entityType: SHARE, entityId: shareId }, select: { event: true, after: true } });
  const start = rows.find((r) => r.event === EVENT.started);
  if (!start) throw ApiError.notFound('Nothing was sent yet');
  const items = new Map((start.after as { items: string[] }).items.map((id): [string, ShareItem] => [id, { id, state: 'waiting' }]));
  for (const row of rows) {
    const { item, error } = (row.after ?? {}) as { item?: string; error?: string };
    const found = item === undefined ? undefined : items.get(item);
    const state = STATE_OF[row.event];
    // Reports can arrive in any order.
    if (found && state && RANK[state] > RANK[found.state]) Object.assign(found, { state, error });
  }
  return [...items.values()];
}

interface MetaValue {
  statuses?: { id?: string; status?: string; errors?: { code?: number }[] }[];
  messages?: { from?: string }[];
}

const findSent = (messageId: string) =>
  prisma.auditLog.findFirst({
    where: { entityType: SHARE, event: EVENT.sent, createdAt: { gte: new Date(Date.now() - 31 * 24 * HOUR) }, after: { path: ['messageId'], equals: messageId } },
    select: { entityId: true, after: true },
  });

/** Meta's delivery reports, and the fact that somebody wrote. What they wrote is not kept. */
export async function handleWebhook(body: unknown): Promise<void> {
  const entries = (body as { entry?: { changes?: { field?: string; value?: MetaValue }[] }[] } | undefined)?.entry ?? [];
  const values = entries.flatMap((e) => e.changes ?? []).flatMap((c) => (c.field === 'messages' && c.value ? [c.value] : []));
  for (const value of values) {
    for (const from of new Set((value.messages ?? []).flatMap((m) => m.from ?? []))) {
      const recent = await prisma.auditLog.findFirst({ where: { entityType: CONTACT, entityId: from, createdAt: { gte: new Date(Date.now() - HOUR) } }, select: { id: true } });
      // A long chat adds one row an hour.
      if (!recent) await recordAuditLog({ entityType: CONTACT, entityId: from, event: EVENT.received, actorRole: 'SYSTEM' });
    }
    for (const { id, status, errors } of value.statuses ?? []) {
      const event = status === 'delivered' ? EVENT.delivered : status === 'read' ? EVENT.read : status === 'failed' ? EVENT.failed : undefined;
      if (!id || !event) continue;
      let sent = await findSent(id);
      if (!sent) {
        // A report can overtake the row that says the message was sent.
        await new Promise((resolve) => setTimeout(resolve, 1500));
        sent = await findSent(id);
      }
      if (!sent) continue; // not a room share
      const { item, recipient } = sent.after as { item: string; recipient: string };
      await recordAuditLog({
        entityType: SHARE,
        entityId: sent.entityId,
        event,
        actorRole: 'SYSTEM',
        after: { item, recipient, messageId: id, ...(event === EVENT.failed ? { error: failureText(errors?.[0]?.code) } : {}) },
      });
    }
  }
}
