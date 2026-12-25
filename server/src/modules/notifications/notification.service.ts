import type { NotificationAudience } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { getMailer } from '../../lib/mailer';
import { getSms } from '../../lib/sms';
import { getWhatsApp } from '../../lib/whatsapp';
import { logger } from '../../lib/logger';
import { maskTail } from '../../utils/mask';
import { recordAuditLogSafe } from '../audit/audit.service';
import { broadcast } from '../../lib/realtime';
import { type NotificationPayload, renderNotification } from './templates';

export interface Recipient {
  email?: string | null;
  phone?: string | null;
}

export interface EntityRef {
  entityType: string;
  entityId: string;
}

export interface NotificationJob {
  payload: NotificationPayload;
  recipient: Recipient;
  ref: EntityRef;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return maskTail(email, 2) ?? email;
  return `${maskTail(local, 1) ?? ''}@${domain}`;
}

/**
 * Actually delivers a notification: renders the template, sends email and
 * (when enabled + time-sensitive) SMS, and audit-logs the send. Never throws —
 * a delivery failure must not break the business flow that triggered it. The
 * audit record intentionally omits the message body so sensitive content
 * (e.g. a temporary password) is never persisted to the log.
 */
/** Sends the message and returns the channels it actually went out on (an email in console mode is only logged). */
export async function deliverNotification(job: NotificationJob): Promise<string[]> {
  const rendered = renderNotification(job.payload);
  const channels: string[] = [];

  if (job.recipient.email) {
    try {
      await getMailer().send({
        to: job.recipient.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
      // In console mode the email is only printed to the server log: it is not delivered.
      if (env.MAILER_PROVIDER !== 'console') channels.push('email');
    } catch (err) {
      logger.error('Notification email failed', {
        event: job.payload.event,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (env.SMS_NOTIFICATIONS_ENABLED && rendered.sms && job.recipient.phone) {
    try {
      await getSms().sendOtp(job.recipient.phone, rendered.sms);
      channels.push('sms');
    } catch (err) {
      logger.error('Notification SMS failed', {
        event: job.payload.event,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const whatsappBody = rendered.whatsapp ?? rendered.sms;
  if (env.WHATSAPP_NOTIFICATIONS_ENABLED && whatsappBody && job.recipient.phone) {
    try {
      await getWhatsApp().send(job.recipient.phone, whatsappBody);
      channels.push('whatsapp');
    } catch (err) {
      logger.error('Notification WhatsApp failed', {
        event: job.payload.event,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  await recordAuditLogSafe({
    entityType: job.ref.entityType,
    entityId: job.ref.entityId,
    event: 'NOTIFICATION_SENT',
    actorId: null,
    actorRole: 'SYSTEM',
    after: {
      notification: job.payload.event,
      channels,
      to: job.recipient.email ? maskEmail(job.recipient.email) : null,
    },
  });
  return channels;
}

/**
 * Public entry point for emitting a notification. Delivers synchronously and
 * never throws into the caller's flow. (Async/queued delivery is a future
 * enhancement — it would reintroduce a Redis-backed worker.)
 */
export async function notify(
  payload: NotificationPayload,
  recipient: Recipient,
  ref: EntityRef,
): Promise<void> {
  if (!recipient.email && !recipient.phone) {
    logger.warn('Notification skipped: no recipient', { event: payload.event });
    return;
  }
  await deliverNotification({ payload, recipient, ref });
  await persistNotification(payload, ref);
}

/** Resolves which inbox a notification belongs to from its entity ref. */
async function resolveTarget(ref: EntityRef): Promise<{ audience: NotificationAudience; agencyId: string | null } | null> {
  switch (ref.entityType) {
    case 'Agency':
      return { audience: 'AGENCY', agencyId: ref.entityId };
    case 'Invoice': {
      const inv = await prisma.invoice.findUnique({ where: { id: ref.entityId }, select: { agencyId: true } });
      return inv ? { audience: 'AGENCY', agencyId: inv.agencyId } : null;
    }
    case 'Booking': {
      const b = await prisma.booking.findUnique({ where: { id: ref.entityId }, select: { agencyId: true } });
      return b ? { audience: 'AGENCY', agencyId: b.agencyId } : null;
    }
    case 'Payment': {
      const p = await prisma.payment.findUnique({ where: { id: ref.entityId }, select: { agencyId: true } });
      return p ? { audience: 'AGENCY', agencyId: p.agencyId } : null;
    }
    case 'AgencyApplication':
    case 'Application':
      // These messages are written for the applicant; staff get their own
      // wording through addToInbox at the point where the event happens.
      return null;
    default:
      return null;
  }
}

/** Events that staff should also see in their own bell, with the agency's name in front. */
const STAFF_COPY = new Set<NotificationPayload['event']>([
  'BOOKING_CONFIRMED',
  'BOOKING_CANCELLED',
  'BOOKING_PENDING_CONFIRMATION',
  'BOOKING_CONFIRMATION_FAILED',
  'NO_SHOW_RECORDED',
  'PAYMENT_RECEIVED',
  'PAYMENT_CHARGEBACK',
  'AGENCY_SUSPENDED',
  'AGENCY_REACTIVATED',
]);

export interface InboxItem {
  audience: NotificationAudience;
  agencyId?: string | null;
  event: string;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
}

/** A short line for staff, written about the agency rather than to it. */
function staffLine(p: NotificationPayload): string {
  switch (p.event) {
    case 'BOOKING_CONFIRMED':
      return `${p.rooms} room(s) at ${p.resortName}, check-in ${p.checkIn.slice(0, 10)}.`;
    case 'BOOKING_CANCELLED':
      return `Booking at ${p.resortName} cancelled.${p.reason ? ` Reason: ${p.reason}.` : ''}`;
    case 'BOOKING_PENDING_CONFIRMATION':
      return `Booking at ${p.resortName} is waiting for the property's confirmation.`;
    case 'BOOKING_CONFIRMATION_FAILED':
      return `Booking at ${p.resortName} could not be confirmed. Please follow up.`;
    case 'NO_SHOW_RECORDED':
      return `No-show at ${p.resortName}, check-in ${p.checkIn.slice(0, 10)}.`;
    case 'PAYMENT_RECEIVED':
      return `Paid ₹${p.amount.toLocaleString('en-IN')} against invoice ${p.number}.`;
    case 'PAYMENT_CHARGEBACK':
      return `₹${p.amount.toLocaleString('en-IN')} on ${p.number} was reversed. Reason: ${p.reason}.`;
    case 'AGENCY_SUSPENDED':
      return 'The agency was marked inactive.';
    case 'AGENCY_REACTIVATED':
      return 'The agency was marked active again.';
    default:
      return renderNotification(p).subject;
  }
}

/** Puts one item straight into an in-app inbox (the bell). Never throws into the caller. */
export async function addToInbox(item: InboxItem): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        audience: item.audience,
        agencyId: item.agencyId ?? null,
        event: item.event,
        title: item.title.slice(0, 200),
        body: item.body.slice(0, 1000),
        entityType: item.entityType ?? null,
        entityId: item.entityId ?? null,
      },
    });
    await broadcast(['notifications'], { agencyId: item.agencyId ?? null });
  } catch (err) {
    logger.error('Adding to the notification inbox failed', {
      event: item.event,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Records the notification into the in-app inbox. Never throws into the caller. */
async function persistNotification(payload: NotificationPayload, ref: EntityRef): Promise<void> {
  try {
    const target = await resolveTarget(ref);
    if (!target) return;
    const rendered = renderNotification(payload);
    await prisma.notification.create({
      data: {
        audience: target.audience,
        agencyId: target.agencyId,
        event: payload.event,
        title: rendered.subject,
        body: rendered.text.slice(0, 1000),
        entityType: ref.entityType,
        entityId: ref.entityId,
      },
    });
    await broadcast(['notifications'], { agencyId: target.agencyId });
    if (target.audience === 'AGENCY' && target.agencyId && STAFF_COPY.has(payload.event)) {
      const agency = await prisma.agency.findUnique({ where: { id: target.agencyId }, select: { legalName: true } });
      await addToInbox({
        audience: 'ADMIN',
        event: payload.event,
        title: `${agency?.legalName ?? 'Agency'} · ${rendered.subject}`,
        body: staffLine(payload),
        entityType: ref.entityType,
        entityId: ref.entityId,
      });
    }
  } catch (err) {
    logger.error('Persisting notification to inbox failed', {
      event: payload.event,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export interface NotificationActor {
  role: 'ADMIN' | 'VERIFIER' | 'AGENCY' | 'AGENT';
  agencyId: string | null;
}

/** Messages written to the applicant. Older ones reached the staff inbox by mistake, so staff never see them. */
const APPLICANT_EVENTS = ['REGISTRATION_RECEIVED', 'VERIFICATION_STARTED', 'APPLICATION_APPROVED', 'APPLICATION_REJECTED', 'RESUBMISSION_REQUESTED', 'AGREEMENT_ESIGN_REQUEST', 'AGENCY_ACTIVATED', 'AGENCY_WELCOME', 'AGENT_LOGIN'];

function inboxWhere(actor: NotificationActor) {
  return actor.role === 'ADMIN' || actor.role === 'VERIFIER'
    ? { audience: 'ADMIN' as NotificationAudience, event: { notIn: APPLICANT_EVENTS } }
    : { audience: 'AGENCY' as NotificationAudience, agencyId: actor.agencyId ?? '__none__' };
}

export async function listNotifications(actor: NotificationActor) {
  const items = await prisma.notification.findMany({
    where: inboxWhere(actor),
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  const unread = items.filter((n) => !n.read).length;
  return { items, unread };
}

export async function unreadCount(actor: NotificationActor): Promise<number> {
  return prisma.notification.count({ where: { ...inboxWhere(actor), read: false } });
}

export async function markRead(id: string, actor: NotificationActor): Promise<void> {
  await prisma.notification.updateMany({ where: { id, ...inboxWhere(actor) }, data: { read: true } });
}

export async function markAllRead(actor: NotificationActor): Promise<void> {
  await prisma.notification.updateMany({ where: { ...inboxWhere(actor), read: false }, data: { read: true } });
}

/** Admin broadcast — drops an in-app notification into the inbox of active agencies. */
export async function broadcastToAgencies(input: { subject: string; body: string; agencyIds?: string[] }): Promise<{ sent: number }> {
  const agencies = input.agencyIds?.length
    ? await prisma.agency.findMany({ where: { id: { in: input.agencyIds } }, select: { id: true } })
    : await prisma.agency.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
  if (agencies.length === 0) return { sent: 0 };
  await prisma.notification.createMany({
    data: agencies.map((a) => ({
      audience: 'AGENCY' as NotificationAudience,
      agencyId: a.id,
      event: 'ADMIN_BROADCAST',
      title: input.subject,
      body: input.body,
    })),
  });
  return { sent: agencies.length };
}
