import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { BookingState, Prisma } from '@prisma/client';
import { z } from 'zod/v4';
import { prisma } from '../../lib/prisma';
import { businessDateString, calendarDay, startOfBusinessDay } from '../../utils/businessDate';
import { containsText } from '../../utils/paging';
import { listCreditAgencyBalances } from '../finance/finance.service';
import { answer, date } from './assistant.answer';

/** How many rows one answer lists. The totals always cover every match. */
const ROWS = 25;

const BOOKING_STATES = {
  confirmed: ['CONFIRMED_ON_CREDIT', 'PAID', 'CONFIRMED', 'COMMITTED', 'COMMIT_FAILED'],
  waiting_for_payment: ['AWAITING_PAYMENT'],
  draft: ['DRAFT'],
  cancelled: ['CANCELLED'],
  expired: ['EXPIRED'],
} as const satisfies Record<string, BookingState[]>;
type Status = keyof typeof BOOKING_STATES;
const STATUSES = Object.keys(BOOKING_STATES) as [Status, ...Status[]];
const statusOf = (state: BookingState) => STATUSES.find((s) => (BOOKING_STATES[s] as readonly BookingState[]).includes(state)) ?? state;

const rupees = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** From the start of one day to the end of another, in the resort's own time. Either end may be open. */
export function dayRange(from?: string, to?: string): { gte?: Date; lt?: Date } | undefined {
  if (!from && !to) return undefined;
  const after = to && new Date(calendarDay(to)!.getTime() + 86_400_000);
  return { ...(from && { gte: startOfBusinessDay(calendarDay(from)!) }), ...(after && { lt: startOfBusinessDay(after) }) };
}

/** The same for stay dates, which are stored as midnight UTC of the calendar day. */
export function stayRange(from?: string, to?: string): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  return { ...(from && { gte: calendarDay(from)! }), ...(to && { lte: calendarDay(to)! }) };
}

const agencyFilter = (name: string | undefined) => (name ? { agency: { legalName: containsText(name) } } : {});
const agencyName = z.string().min(1).max(100).optional().describe('All or part of the agency name');

export interface BookingSearch {
  agency?: string;
  status?: Status;
  roomType?: string;
  stayFrom?: string;
  stayTo?: string;
  madeFrom?: string;
  madeTo?: string;
}

/** Bookings that match. `scope` limits them to one agency or agent, whatever the search says. */
export async function searchBookings(q: BookingSearch, scope: { agencyId?: string; agentId?: string } = {}) {
  const where: Prisma.BookingWhereInput = {
    ...agencyFilter(q.agency),
    ...(q.status && { state: { in: [...BOOKING_STATES[q.status]] } }),
    ...(q.roomType && { roomTypeName: containsText(q.roomType) }),
    checkIn: stayRange(q.stayFrom, q.stayTo),
    createdAt: dayRange(q.madeFrom, q.madeTo),
    ...scope,
  };
  const [rows, totals] = await prisma.$transaction([
    prisma.booking.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ROWS,
      select: { id: true, roomTypeName: true, checkIn: true, checkOut: true, guests: true, agencyPrice: true, state: true, createdAt: true, agency: { select: { legalName: true } } },
    }),
    prisma.booking.aggregate({ where, _count: { _all: true }, _sum: { agencyPrice: true } }),
  ]);
  return {
    matches: totals._count._all,
    totalValue: rupees(totals._sum.agencyPrice),
    bookings: rows.map((b) => ({
      bookingId: b.id.slice(0, 8),
      agency: b.agency.legalName,
      roomType: b.roomTypeName,
      checkIn: ymd(b.checkIn),
      checkOut: ymd(b.checkOut),
      guests: b.guests,
      price: rupees(b.agencyPrice),
      status: statusOf(b.state),
      madeOn: businessDateString(b.createdAt),
    })),
  };
}

/** Credit invoices with something left to pay. `scope` limits them to one agency. */
export async function searchUnpaidInvoices({ agency, overdueOnly }: { agency?: string; overdueOnly?: boolean }, scope: { agencyId?: string } = {}) {
  const today = startOfBusinessDay();
  const where: Prisma.InvoiceWhereInput = {
    ...agencyFilter(agency),
    paymentMode: 'CREDIT',
    status: { in: ['ISSUED', 'PARTIALLY_PAID'] },
    ...(overdueOnly && { dueDate: { lt: today } }),
    ...scope,
  };
  const [rows, totals] = await prisma.$transaction([
    prisma.invoice.findMany({
      where,
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      take: ROWS,
      select: { number: true, amount: true, amountPaid: true, dueDate: true, agency: { select: { legalName: true } } },
    }),
    prisma.invoice.aggregate({ where, _count: { _all: true }, _sum: { amount: true, amountPaid: true } }),
  ]);
  return {
    matches: totals._count._all,
    totalLeftToPay: rupees(Number(totals._sum.amount ?? 0) - Number(totals._sum.amountPaid ?? 0)),
    invoices: rows.map((i) => ({
      number: i.number,
      agency: i.agency.legalName,
      leftToPay: rupees(Number(i.amount) - Number(i.amountPaid)),
      dueOn: i.dueDate && businessDateString(i.dueDate),
      overdue: !!i.dueDate && i.dueDate < today,
    })),
  };
}

/** Bookings made in a period by one agency or agent, by status. */
export async function countBookings(from: string, to: string, scope: { agencyId: string; agentId?: string }) {
  const rows = await prisma.booking.groupBy({ by: ['state'], where: { createdAt: dayRange(from, to), ...scope }, _count: { _all: true }, _sum: { agencyPrice: true } });
  return byStatus(rows.map((r) => ({ state: r.state, count: r._count._all, value: Number(r._sum.agencyPrice ?? 0) })));
}

function byStatus(rows: { state: BookingState; count: number; value: number }[]) {
  const groups: Record<string, { count: number; value: number }> = {};
  for (const row of rows) {
    const group = (groups[statusOf(row.state)] ??= { count: 0, value: 0 });
    group.count += row.count;
    group.value = rupees(group.value + row.value);
  }
  return groups;
}

/**
 * Look-ups in the portal's own records. They select only the fields below: never a guest, an agent,
 * an email address, a phone number or a tax number, because the answers are sent to the AI provider.
 */
export const businessTools = [
  betaZodTool({
    name: 'get_business_summary',
    description:
      'How the business is doing. For a period: bookings made in the portal by status with their value, money received, and the agencies with the highest booking value. As of now: money agencies owe, overdue invoices, agency applications waiting for approval, and open support tickets. Use it for general questions such as "how was this week".',
    inputSchema: z.object({ from: date.describe('First day, YYYY-MM-DD'), to: date.describe('Last day, YYYY-MM-DD') }),
    run: ({ from, to }) =>
      answer(async () => {
        if (from > to) return { problem: 'The first day is after the last day.' };
        const made = { createdAt: dayRange(from, to) };
        const live = { ...made, state: { in: [...BOOKING_STATES.confirmed] } };
        const today = startOfBusinessDay();
        // One transaction uses one database connection.
        const [byState, received, top, applications, tickets, overdue] = await prisma.$transaction([
          prisma.booking.groupBy({ by: ['state'], where: made, _count: { _all: true }, _sum: { agencyPrice: true }, orderBy: { state: 'asc' } }),
          prisma.payment.aggregate({ where: { direction: 'INBOUND', status: 'SUCCEEDED', completedAt: dayRange(from, to) }, _sum: { amount: true } }),
          prisma.booking.groupBy({ by: ['agencyId'], where: live, _count: { _all: true }, _sum: { agencyPrice: true }, orderBy: { _sum: { agencyPrice: 'desc' } }, take: 5 }),
          prisma.agencyApplication.count({ where: { lifecycleState: 'REVIEW' } }),
          prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'PENDING'] } } }),
          prisma.invoice.count({ where: { paymentMode: 'CREDIT', status: { in: ['ISSUED', 'PARTIALLY_PAID'] }, dueDate: { lt: today } } }),
        ]);
        const names = new Map((await prisma.agency.findMany({ where: { id: { in: top.map((t) => t.agencyId) } }, select: { id: true, legalName: true } })).map((a) => [a.id, a.legalName]));
        const balances = await listCreditAgencyBalances();
        return {
          period: {
            from,
            to,
            bookingsMade: byStatus(byState.map((r) => ({ state: r.state, count: (r._count as { _all: number })._all, value: Number(r._sum?.agencyPrice ?? 0) }))),
            moneyReceived: rupees(received._sum.amount),
            topAgencies: top.map((t) => ({ name: names.get(t.agencyId), bookings: (t._count as { _all: number })._all, value: rupees(t._sum?.agencyPrice) })),
          },
          now: {
            owedByAgencies: rupees(balances.reduce((sum, b) => sum + b.outstanding, 0)),
            overdueInvoices: overdue,
            applicationsWaitingForApproval: applications,
            openSupportTickets: tickets,
          },
        };
      }),
  }),
  betaZodTool({
    name: 'find_bookings',
    description: `Bookings made in this portal, newest first, with how many match and their total value. All filters are optional. Use stayFrom and stayTo for arrivals (the check-in date), and madeFrom and madeTo for when the booking was made. Lists up to ${ROWS}.`,
    inputSchema: z.object({
      agency: agencyName,
      status: z.enum(STATUSES).optional(),
      roomType: z.string().min(1).max(100).optional().describe('All or part of the room type name'),
      stayFrom: date.optional().describe('Check-in on or after this day'),
      stayTo: date.optional().describe('Check-in on or before this day'),
      madeFrom: date.optional(),
      madeTo: date.optional(),
    }),
    run: (q) => answer(() => searchBookings(q)),
  }),
  betaZodTool({
    name: 'find_agencies',
    description: `Agencies with their status, price tier, how they pay, credit limit, money they owe, credit left, and number of agents and bookings. Set owingOnly for agencies that owe money, highest first. Lists up to ${ROWS}.`,
    inputSchema: z.object({ name: agencyName, status: z.enum(['ACTIVE', 'SUSPENDED']).optional(), owingOnly: z.boolean().optional() }),
    run: ({ name, status, owingOnly }) =>
      answer(async () => {
        const balances = new Map((await listCreditAgencyBalances()).map((b) => [b.agencyId, b]));
        const owing = [...balances.values()].filter((b) => b.outstanding > 0).map((b) => b.agencyId);
        const where: Prisma.AgencyWhereInput = { ...(name && { legalName: containsText(name) }), ...(status && { status }), ...(owingOnly && { id: { in: owing } }) };
        const agencies = await prisma.agency.findMany({
          where,
          orderBy: { legalName: 'asc' },
          select: {
            id: true,
            legalName: true,
            status: true,
            activatedAt: true,
            commercialConfigurations: { where: { isCurrent: true }, take: 1, select: { tier: true, paymentMode: true } },
            _count: { select: { bookings: true, users: { where: { role: 'AGENT' } } } },
          },
        });
        const list = agencies.map((a) => {
          const money = balances.get(a.id);
          const terms = a.commercialConfigurations[0];
          return {
            name: a.legalName,
            status: a.status === 'ACTIVE' && !a.activatedAt ? 'NOT ACTIVATED YET' : a.status,
            tier: terms?.tier ?? null,
            pays: terms?.paymentMode ?? null,
            creditLimit: money?.creditLimit ?? 0,
            owes: money?.outstanding ?? 0,
            creditLeft: money?.available ?? 0,
            agents: a._count.users,
            bookings: a._count.bookings,
          };
        });
        if (owingOnly) list.sort((a, b) => b.owes - a.owes);
        return { matches: list.length, totalOwed: rupees(list.reduce((sum, a) => sum + a.owes, 0)), agencies: list.slice(0, ROWS) };
      }),
  }),
  betaZodTool({
    name: 'find_unpaid_invoices',
    description: `Credit invoices that still have something to pay, oldest due date first, with what is left to pay and whether they are overdue. Amounts are before GST, as on the agency balance. Lists up to ${ROWS}.`,
    inputSchema: z.object({ agency: agencyName, overdueOnly: z.boolean().optional() }),
    run: (q) => answer(() => searchUnpaidInvoices(q)),
  }),
];
