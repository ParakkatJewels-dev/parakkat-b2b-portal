import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { containsText, pageSlice, type PageParams } from '../../utils/paging';
import { isStaffRole, staffRoles, type StaffRole } from './staffRole';

/**
 * The Activity Log of User Management: the append-only audit log, told in plain words.
 * Who did it (with their role as the admin sees it), what they did, to which record, and when.
 */

export const ACTIVITY_CATEGORIES = ['SIGN_IN', 'USERS', 'AGENCIES', 'REGISTRATIONS', 'BOOKINGS', 'FINANCE', 'PROPERTIES', 'SETTINGS', 'SYSTEM'] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

/** Who did it, as the admin's filter offers it. SYSTEM covers automatic jobs and outside services. */
export const ACTIVITY_ROLES = ['ADMIN', 'SALES', 'SALES_MANAGER', 'SALES_EXECUTIVE', 'VERIFIER', 'AGENCY', 'AGENT', 'APPLICANT', 'SYSTEM'] as const;
export type ActivityRole = (typeof ACTIVITY_ROLES)[number];

type Tone = 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'violet' | 'sky';
interface EventInfo {
  label: string;
  category: ActivityCategory;
  tone?: Tone;
}

const E = (label: string, category: ActivityCategory, tone?: Tone): EventInfo => ({ label, category, tone });

/** Every event the portal writes, in words an admin reads at a glance. */
const EVENTS: Record<string, EventInfo> = {
  LOGIN_SUCCESS: E('Signed in', 'SIGN_IN', 'green'),
  LOGIN_SUCCESS_MFA: E('Signed in with 2-step login', 'SIGN_IN', 'green'),
  LOGIN_FAILED: E('Sign-in failed: wrong password', 'SIGN_IN', 'red'),
  LOGIN_MFA_FAILED: E('Sign-in failed: wrong 2-step code', 'SIGN_IN', 'red'),
  LOGIN_MFA_PENDING: E('Asked for the 2-step code', 'SIGN_IN'),
  LOGIN_MFA_SETUP_REQUIRED: E('Asked to set up 2-step login', 'SIGN_IN'),
  LOGIN_BLOCKED_SUSPENDED: E('Sign-in refused: account inactive', 'SIGN_IN', 'red'),
  LOGIN_BLOCKED_MAINTENANCE: E('Sign-in refused: maintenance mode', 'SIGN_IN', 'amber'),
  TOKEN_REUSE_DETECTED: E('Old sign-in reused: all sessions ended', 'SIGN_IN', 'red'),
  MFA_ENABLED: E('Turned on 2-step login', 'SIGN_IN', 'green'),
  MFA_DISABLED: E('Turned off 2-step login', 'SIGN_IN', 'amber'),
  LOGOUT: E('Signed out', 'SIGN_IN'),

  USER_CREATED: E('Added a user', 'USERS', 'green'),
  USER_UPDATED: E('Changed a user', 'USERS', 'blue'),
  USER_DELETED: E('Deleted a user', 'USERS', 'red'),
  USER_ENABLED: E('Marked a user active', 'USERS', 'green'),
  USER_DISABLED: E('Marked a user inactive', 'USERS', 'red'),
  STAFF_ROLE_SET: E('Changed a sales role', 'USERS', 'blue'),
  SALES_COUPON_SET: E('Set a coupon code', 'USERS', 'violet'),
  PASSWORD_SET_BY_OPERATOR: E('Set a new password', 'USERS', 'amber'),
  AGENT_CREATED: E('Added an agent', 'USERS', 'green'),
  AGENT_UPDATED: E('Changed an agent', 'USERS', 'blue'),
  AGENT_DELETED: E('Deleted an agent', 'USERS', 'red'),
  AGENT_ENABLED: E('Marked an agent active', 'USERS', 'green'),
  AGENT_DISABLED: E('Marked an agent inactive', 'USERS', 'red'),
  AGENT_PASSWORD_RESET: E('Reset an agent\'s password', 'USERS', 'amber'),
  AGENT_FORCE_LOGOUT: E('Signed an agent out', 'USERS', 'amber'),
  AGENT_CREDIT_LIMITS_UPDATED: E('Changed an agent\'s credit limits', 'USERS', 'blue'),
  AGENCY_USER_CREATED: E('Added an agency login', 'USERS', 'green'),

  AGENCY_CREATED: E('Agency created', 'AGENCIES', 'green'),
  AGENCY_CREATED_BY_ADMIN: E('Created an agency', 'AGENCIES', 'green'),
  AGENCY_ENTERED_BY_STAFF: E('Entered an agency directly', 'REGISTRATIONS', 'green'),
  AGENCY_UPDATED: E('Changed an agency', 'AGENCIES', 'blue'),
  AGENCY_DELETED: E('Deleted an agency', 'AGENCIES', 'red'),
  AGENCY_ACTIVATED: E('Activated an agency', 'AGENCIES', 'green'),
  AGENCY_SUSPENDED: E('Suspended an agency', 'AGENCIES', 'red'),
  AGENCY_REACTIVATED: E('Reactivated an agency', 'AGENCIES', 'green'),
  COMMERCIAL_CONFIG_SET: E('Set an agency\'s commercial terms', 'AGENCIES', 'blue'),
  COMMERCIAL_CONFIG_UPDATED: E('Changed an agency\'s commercial terms', 'AGENCIES', 'blue'),
  AGREEMENT_SENT: E('Sent the agreement', 'AGENCIES', 'blue'),
  AGREEMENT_ESIGN_REQUEST: E('Asked for the agreement e-sign', 'AGENCIES', 'blue'),
  ACTIVATION_HELD: E('Activation put on hold', 'AGENCIES', 'amber'),

  APPLICATION_DRAFT_CREATED: E('Started a registration', 'REGISTRATIONS'),
  REGISTRATION_RECEIVED: E('Submitted a registration', 'REGISTRATIONS', 'blue'),
  DOCUMENT_UPLOADED: E('Uploaded a document', 'REGISTRATIONS'),
  APPLICATION_OPENED: E('Opened a registration', 'REGISTRATIONS'),
  DOCUMENT_VIEWED: E('Viewed a document', 'REGISTRATIONS'),
  REVIEW_CHECKLIST_UPDATED: E('Updated the review checklist', 'REGISTRATIONS', 'blue'),
  TIER_CHOSEN: E('Chose a tier', 'REGISTRATIONS', 'violet'),
  SALES_VERIFIED: E('Verified and sent to the admin', 'REGISTRATIONS', 'green'),
  SALES_VERIFY_REFUSED: E('Verification refused', 'REGISTRATIONS', 'red'),
  AGENCY_LOGIN_OPENED: E('Opened the agency\'s login', 'REGISTRATIONS', 'green'),
  APPLICATION_APPROVED: E('Approved a registration', 'REGISTRATIONS', 'green'),
  APPLICATION_REJECTED: E('Rejected a registration', 'REGISTRATIONS', 'red'),
  RESUBMISSION_REQUESTED: E('Asked the agency for more information', 'REGISTRATIONS', 'amber'),
  INFO_RECEIVED: E('Marked the information as received', 'REGISTRATIONS', 'green'),
  VERIFICATION_STARTED: E('Started the automatic checks', 'REGISTRATIONS'),
  VERIFICATION_INITIATED: E('Started a check', 'REGISTRATIONS'),
  VERIFICATION_RESULT: E('Check result received', 'REGISTRATIONS'),
  VERIFICATION_FLAGGED_FOR_REVIEW: E('Check flagged for review', 'REGISTRATIONS', 'amber'),
  VERIFICATION_MANUAL_OVERRIDE: E('Overrode a check by hand', 'REGISTRATIONS', 'amber'),
  ONBOARDING_ANOMALY_DETECTED: E('Unusual registration flagged', 'REGISTRATIONS', 'red'),

  BOOKING_COMMITTED: E('Made a booking', 'BOOKINGS', 'green'),
  BOOKING_PENDING_CONFIRMATION: E('Booking waiting for confirmation', 'BOOKINGS', 'amber'),
  BOOKING_AWAITING_PAYMENT: E('Booking waiting for payment', 'BOOKINGS', 'amber'),
  BOOKING_CONFIRMED: E('Booking confirmed', 'BOOKINGS', 'green'),
  BOOKING_CONFIRMED_ON_CREDIT: E('Booking confirmed on credit', 'BOOKINGS', 'green'),
  BOOKING_CONFIRMATION_FAILED: E('Booking confirmation failed', 'BOOKINGS', 'red'),
  BOOKING_PAID: E('Booking paid', 'BOOKINGS', 'green'),
  BOOKING_CANCELLED: E('Cancelled a booking', 'BOOKINGS', 'red'),
  BOOKING_HOLD_EXPIRED: E('Booking hold expired', 'BOOKINGS', 'amber'),
  NO_SHOW_RECORDED: E('Marked a no-show', 'BOOKINGS', 'amber'),
  CANCELLATION_SETTLED: E('Settled a cancellation', 'BOOKINGS'),

  PAYMENT_RECEIVED: E('Payment received', 'FINANCE', 'green'),
  PAYMENT_COLLECTED: E('Recorded a payment', 'FINANCE', 'green'),
  PAYMENT_CHARGEBACK: E('Payment charged back', 'FINANCE', 'red'),
  OFFLINE_SETTLEMENT_RECORDED: E('Recorded an offline payment', 'FINANCE', 'green'),
  ADVANCE_APPLIED: E('Applied an advance', 'FINANCE'),
  INVOICE_ISSUED: E('Invoice issued', 'FINANCE'),
  INVOICE_DUE_REMINDER: E('Invoice reminder sent', 'FINANCE'),
  INVOICE_OVERDUE: E('Invoice overdue', 'FINANCE', 'red'),
  CREDIT_UTILIZATION_ALERT: E('Credit limit almost used', 'FINANCE', 'amber'),
  DUNNING_RUN: E('Payment reminders run', 'FINANCE'),

  CATALOG_IMAGE_ADDED: E('Added a photo', 'PROPERTIES', 'green'),
  CATALOG_IMAGE_DELETED: E('Deleted a photo', 'PROPERTIES', 'red'),
  CATALOG_IMAGE_SET_AS_COVER: E('Changed a cover photo', 'PROPERTIES', 'blue'),
  ROOM_ADDITIONS_UPDATED: E('Changed rooms or categories', 'PROPERTIES', 'blue'),
  SEASON_PLAN_UPDATED: E('Changed seasons', 'PROPERTIES', 'blue'),
  ALLOTMENT_CREATED: E('Added a room allotment', 'PROPERTIES', 'green'),
  ALLOTMENT_DELETED: E('Removed a room allotment', 'PROPERTIES', 'red'),
  CHANNEL_POLICY_CREATED: E('Added a channel rule', 'PROPERTIES', 'green'),
  CHANNEL_POLICY_DELETED: E('Removed a channel rule', 'PROPERTIES', 'red'),
  PROPERTY_DETAILS_UPDATED: E('Changed property details', 'PROPERTIES', 'blue'),
  PROPERTY_VIDEO_ADDED: E('Added a property video', 'PROPERTIES', 'green'),
  PROPERTY_VIDEO_DELETED: E('Deleted a property video', 'PROPERTIES', 'red'),
  ROOM_PHOTO_ADDED: E('Added a room photo', 'PROPERTIES', 'green'),
  ROOM_PHOTOS_REMOVED: E('Removed room photos', 'PROPERTIES', 'red'),
  ROOM_VIDEO_ADDED: E('Added a room video', 'PROPERTIES', 'green'),

  WHATSAPP_SHARE_STARTED: E('Shared room photos on WhatsApp', 'SYSTEM', 'green'),

  SETTINGS_UPDATED: E('Changed settings', 'SETTINGS', 'blue'),
  ADMIN_BROADCAST: E('Sent an announcement', 'SETTINGS', 'violet'),

  NOTIFICATION_SENT: E('Notification sent', 'SYSTEM'),
  WEBHOOK_SIGNATURE_REJECTED: E('Refused a forged webhook', 'SYSTEM', 'red'),
};

/** Events written by the stored-settings helper are named after the setting; they read as "Changed settings". */
const PREFIXES: [RegExp, EventInfo][] = [
  [/^LOGIN_/, E('Sign-in', 'SIGN_IN')],
  [/^BOOKING_/, E('Booking', 'BOOKINGS')],
  [/^(PAYMENT|INVOICE)_/, E('Payment', 'FINANCE')],
  [/^(AGENCY|COMMERCIAL|AGREEMENT)_/, E('Agency', 'AGENCIES')],
  [/^(APPLICATION|VERIFICATION|REGISTRATION|LIFECYCLE)_/, E('Registration', 'REGISTRATIONS')],
  [/^(USER|AGENT|STAFF)_/, E('User', 'USERS')],
  [/^(CATALOG|ROOM|SEASON|PRICE|RATE|PROPERTY|ALLOTMENT|CHANNEL|VIDEO)_/, E('Property', 'PROPERTIES')],
  [/^(SETTING|SETTINGS|INTEGRATION|SHEET|TIER)_?/, E('Settings', 'SETTINGS')],
];

/** "SEASON_PLAN_UPDATED" → "Season plan updated", for any event without its own words. */
const humanize = (event: string) => {
  const words = event.toLowerCase().replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function describeEvent(event: string): EventInfo {
  const known = EVENTS[event];
  if (known) return known;
  const moved = /^LIFECYCLE_[A-Z_]+?_TO_([A-Z_]+)$/.exec(event);
  if (moved) return E(`Registration moved to ${moved[1].toLowerCase().replace(/_/g, ' ')}`, 'REGISTRATIONS', 'blue');
  const prefix = PREFIXES.find(([re]) => re.test(event));
  return { label: humanize(event), category: prefix?.[1].category ?? 'SYSTEM', tone: prefix?.[1].tone };
}

/** Events of a category, for the database filter: the named ones plus the matching prefixes. */
function categoryWhere(category: ActivityCategory): Prisma.AuditLogWhereInput {
  const named = Object.entries(EVENTS).filter(([, info]) => info.category === category).map(([event]) => event);
  const prefixes: Record<ActivityCategory, string[]> = {
    SIGN_IN: ['LOGIN_', 'MFA_'],
    USERS: ['USER_', 'AGENT_', 'STAFF_'],
    AGENCIES: ['AGENCY_', 'COMMERCIAL_', 'AGREEMENT_'],
    REGISTRATIONS: ['APPLICATION_', 'VERIFICATION_', 'REGISTRATION_', 'LIFECYCLE_'],
    BOOKINGS: ['BOOKING_'],
    FINANCE: ['PAYMENT_', 'INVOICE_'],
    PROPERTIES: ['CATALOG_', 'ROOM_', 'SEASON_', 'ALLOTMENT_', 'CHANNEL_', 'PROPERTY_', 'PRICE_', 'RATE_'],
    SETTINGS: ['SETTINGS_'],
    SYSTEM: [],
  };
  if (category === 'SYSTEM') {
    // Everything no other category claims.
    const others = ACTIVITY_CATEGORIES.filter((c) => c !== 'SYSTEM').map(categoryWhere);
    return { OR: [{ event: { in: named } }, { NOT: { OR: others } }] };
  }
  return { OR: [{ event: { in: named } }, ...prefixes[category].map((p) => ({ event: { startsWith: p } }))] };
}

/** Who-did-it filter. Sales staff are ADMIN logins tagged in settings, so they are told apart by id. */
function roleWhere(role: ActivityRole, staff: Record<string, StaffRole>): Prisma.AuditLogWhereInput {
  const staffIds = Object.keys(staff);
  if (role === 'SALES') return { actorRole: 'ADMIN', actorId: { in: staffIds } };
  if (isStaffRole(role)) return { actorRole: 'ADMIN', actorId: { in: staffIds.filter((id) => staff[id] === role) } };
  if (role === 'ADMIN') return { actorRole: 'ADMIN', OR: [{ actorId: null }, { actorId: { notIn: staffIds } }] };
  if (role === 'SYSTEM') return { actorRole: { in: ['SYSTEM', 'DIGIO'] } };
  return { actorRole: role };
}

export interface ActivityQuery extends PageParams {
  search?: string;
  userId?: string;
  role?: ActivityRole;
  category?: ActivityCategory;
  /** Calendar days, yyyy-mm-dd, both included. */
  from?: string;
  to?: string;
}

const dayStart = (d: string) => new Date(`${d}T00:00:00+05:30`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);

/** Records the activity is about, by type: what to call them in the list. */
async function targetNames(rows: { entityType: string; entityId: string }[]): Promise<Map<string, string>> {
  const ids = (type: string) => [...new Set(rows.filter((r) => r.entityType === type).map((r) => r.entityId))];
  const uuid = /^[0-9a-f-]{36}$/i;
  const only = (list: string[]) => list.filter((id) => uuid.test(id));
  const [users, agencies, applications] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: only(ids('User')) } }, select: { id: true, name: true, email: true } }),
    prisma.agency.findMany({ where: { id: { in: only(ids('Agency')) } }, select: { id: true, legalName: true } }),
    prisma.agencyApplication.findMany({ where: { id: { in: only(ids('AgencyApplication')) } }, select: { id: true, legalName: true } }),
  ]);
  const names = new Map<string, string>();
  for (const u of users) names.set(`User:${u.id}`, u.name || u.email);
  for (const a of agencies) names.set(`Agency:${a.id}`, a.legalName);
  for (const a of applications) if (a.legalName) names.set(`AgencyApplication:${a.id}`, a.legalName);
  return names;
}

const CHECK_WORDS: Record<string, string> = {
  CONTACT_VERIFIED: 'Contact verified',
  DOCUMENTS_MATCH: 'Documents match',
  DUPLICATE_CHECKED: 'Duplicates checked',
  GENUINE_BUSINESS: 'Genuine travel business',
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** One line of what exactly was done: which check, which tier, which file, the reason. */
export function describeDetail(event: string, before: unknown, after: unknown): string | null {
  const a = obj(after);
  switch (event) {
    case 'REVIEW_CHECKLIST_UPDATED': {
      const [item, raw] = Object.entries(a)[0] ?? [];
      if (!item) return null;
      const entry = obj(raw);
      const note = str(entry.note);
      return `${entry.done ? 'Ticked' : 'Unticked'} “${CHECK_WORDS[item] ?? item}”${note ? ` · note: ${note}` : ''}`;
    }
    case 'AGENCY_ENTERED_BY_STAFF':
    case 'TIER_CHOSEN':
    case 'COMMERCIAL_CONFIG_SET':
    case 'COMMERCIAL_CONFIG_UPDATED':
      return str(a.tier) ? `Tier ${str(a.tier)}` : null;
    case 'SALES_VERIFIED':
      return 'All checks done; waiting for the admin';
    case 'SALES_VERIFY_REFUSED':
      return str(a.reason);
    case 'AGENCY_LOGIN_OPENED':
      return str(a.email) ? `Sign-in details ${a.emailSent ? 'emailed to' : 'ready, email not sent, for'} ${str(a.email)}` : null;
    case 'DOCUMENT_VIEWED': {
      const name = str(a.fileName);
      const type = str(a.docType)?.toLowerCase().replace(/_/g, ' ');
      return name ? `${name}${type ? ` (${type})` : ''}` : type ?? null;
    }
    case 'AGENCY_USER_CREATED':
      return str(a.email);
    case 'RESUBMISSION_REQUESTED':
      return str(a.reason);
    case 'INFO_RECEIVED':
      return str(a.note);
    default:
      if (event.startsWith('LIFECYCLE_')) {
        const reason = str(a.reason);
        return reason && !/^(Checked by hand|Application approved|Commercial terms assigned)$/.test(reason) ? reason : null;
      }
      void before;
      return null;
  }
}

const TYPE_WORDS: Record<string, string> = {
  User: 'User',
  Agency: 'Agency',
  AgencyApplication: 'Registration',
  Booking: 'Booking',
  Invoice: 'Invoice',
  Payment: 'Payment',
  Document: 'Document',
  Verification: 'Check',
  CatalogImage: 'Photo',
  SystemSetting: 'Setting',
  CommercialConfiguration: 'Commercial terms',
  Allotment: 'Allotment',
  ChannelPolicy: 'Channel rule',
};

export async function listActivity(q: ActivityQuery) {
  const staff = await staffRoles();
  const text = q.search && containsText(q.search);
  const eventText = q.search && q.search.trim().toUpperCase().replace(/\s+/g, '_');
  const where: Prisma.AuditLogWhereInput = {
    AND: [
      q.userId ? { actorId: q.userId } : {},
      q.role ? roleWhere(q.role, staff) : {},
      q.category ? categoryWhere(q.category) : {},
      q.from || q.to
        ? { createdAt: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lte: dayEnd(q.to) } : {}) } }
        : {},
      text
        ? {
            OR: [
              { actor: { name: text } },
              { actor: { email: text } },
              { event: { contains: eventText, mode: 'insensitive' } },
              { entityId: { startsWith: q.search!.trim() } },
            ],
          }
        : {},
    ],
  };

  const todayStart = dayStart(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));
  const salesIds = Object.keys(staff);
  const [rows, total, today, signInsToday, failedToday, salesToday] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      ...pageSlice(q),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        event: true,
        entityType: true,
        entityId: true,
        actorRole: true,
        createdAt: true,
        before: true,
        after: true,
        actor: { select: { id: true, name: true, email: true, role: true } },
      },
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.auditLog.count({ where: { createdAt: { gte: todayStart }, event: { in: ['LOGIN_SUCCESS', 'LOGIN_SUCCESS_MFA'] } } }),
    prisma.auditLog.count({ where: { createdAt: { gte: todayStart }, event: { in: ['LOGIN_FAILED', 'LOGIN_MFA_FAILED', 'LOGIN_BLOCKED_SUSPENDED'] } } }),
    prisma.auditLog.count({ where: { createdAt: { gte: todayStart }, actorId: { in: salesIds } } }),
  ]);

  const names = await targetNames(rows);
  const items = rows.map((r) => {
    const info = describeEvent(r.event);
    const shownRole = r.actor
      ? ((r.actor.role === 'ADMIN' && staff[r.actor.id]) || r.actor.role)
      : r.actorRole === 'DIGIO' ? 'SYSTEM' : r.actorRole;
    // A sign-in is about the person themselves; naming them twice adds nothing.
    const selfTarget = r.entityType === 'User' && r.entityId === r.actor?.id;
    return {
      id: r.id,
      at: r.createdAt,
      event: r.event,
      label: info.label,
      detail: describeDetail(r.event, r.before, r.after),
      category: info.category,
      tone: info.tone ?? 'slate',
      actor: r.actor ? { id: r.actor.id, name: r.actor.name, email: r.actor.email } : null,
      role: shownRole,
      target: selfTarget
        ? null
        : {
            type: TYPE_WORDS[r.entityType] ?? r.entityType,
            name: names.get(`${r.entityType}:${r.entityId}`) ?? null,
            ref: r.entityId.length > 12 ? r.entityId.slice(0, 8) : r.entityId,
          },
    };
  });

  return { items, total, page: q.page, pageSize: q.pageSize, summary: { today, signInsToday, failedToday, salesToday } };
}
