import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/apiError';
import { changeStored, type Actor } from '../catalog/storedSetting';
import { staffRoles } from '../users/staffRole';

/**
 * Sales agents' coupon codes. One SystemSetting row. Agents and agencies type a code at checkout;
 * the code is saved with each booking ("Coupon code: X"), and every booking made with it counts for
 * the sales agent's incentive. The discount and the incentive amounts are not set yet.
 */
const SETTING = 'salesCoupons';
/** How a code is written into a booking's specialRequests. */
export const COUPON_PREFIX = 'Coupon code: ';

export interface SalesCoupon {
  code: string;
  userId: string;
  createdAt: string;
  /** A new code for the same sales agent retires the old one: it stops working at checkout, but
   *  the bookings made with it still count for the agent. */
  active: boolean;
}

type Db = Pick<typeof prisma, 'systemSetting'>;

export const normalizeCode = (code: string): string => code.trim().toUpperCase();

export async function listCoupons(db: Db = prisma): Promise<SalesCoupon[]> {
  const row = await db.systemSetting.findUnique({ where: { key: SETTING } });
  return (row?.value as unknown as { coupons?: SalesCoupon[] } | undefined)?.coupons ?? [];
}

/** Sales staff: ADMIN logins tagged Sales Manager or Sales Executive (see users/staffRole). */
async function salesAgentIds(): Promise<string[]> {
  return Object.keys(await staffRoles());
}

export const COUPON_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,19}$/;

/** Gives a sales person the code the admin typed. Their earlier code stops working. A code once
 *  given to someone else can never be used again, so old bookings stay with the right person. */
export async function setCoupon(userId: string, code: string, actor: Actor): Promise<SalesCoupon> {
  const wanted = normalizeCode(code);
  if (!COUPON_PATTERN.test(wanted)) throw ApiError.badRequest('A coupon code has 3 to 20 letters, numbers or dashes.');
  if (!(await salesAgentIds()).includes(userId)) throw ApiError.badRequest('Coupon codes are only for sales staff.');

  let made: SalesCoupon | undefined;
  await changeStored({
    key: SETTING,
    event: 'SALES_COUPON_SET',
    load: async (db) => ({ coupons: await listCoupons(db) }),
    update: (current) => {
      const same = current.coupons.find((c) => c.code === wanted);
      if (same && same.userId !== userId) throw ApiError.conflict('This coupon code is already used. Choose another one.');
      made = { code: wanted, userId, createdAt: same?.createdAt ?? new Date().toISOString(), active: true };
      const others = current.coupons.filter((c) => c.code !== wanted).map((c) => (c.userId === userId ? { ...c, active: false } : c));
      return { coupons: [...others, made] };
    },
    actor,
    log: () => ({ userId, code: wanted }),
  });
  return made!;
}

/** The working code as it is saved, or null. */
export async function findCoupon(code: string): Promise<SalesCoupon | null> {
  const wanted = normalizeCode(code);
  if (!wanted) return null;
  return (await listCoupons()).find((c) => c.active && c.code === wanted) ?? null;
}

const CODE_IN_TEXT = new RegExp(`${COUPON_PREFIX}([A-Z0-9-]+)`);

interface CouponBooking {
  id: string;
  groupId: string | null;
  code: string;
  agencyName: string;
  agentName: string;
  resortName: string;
  roomTypeName: string;
  checkIn: Date;
  nights: number;
  value: number;
  state: string;
  createdAt: Date;
}

/** Every booking made with any of these codes, newest first. Cancelled ones count too. */
async function bookingsWith(codes: string[]): Promise<CouponBooking[]> {
  if (codes.length === 0) return [];
  const rows = await prisma.booking.findMany({
    where: { OR: codes.map((c) => ({ specialRequests: { contains: `${COUPON_PREFIX}${c}` } })) },
    select: {
      id: true,
      groupId: true,
      specialRequests: true,
      resortName: true,
      roomTypeName: true,
      checkIn: true,
      nights: true,
      agencyPrice: true,
      state: true,
      createdAt: true,
      agency: { select: { legalName: true } },
      agent: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const wanted = new Set(codes);
  return rows.flatMap((b) => {
    // `contains` also matches a longer code that starts the same; the exact code decides.
    const code = b.specialRequests?.match(CODE_IN_TEXT)?.[1];
    if (!code || !wanted.has(code)) return [];
    return [
      {
        id: b.id,
        groupId: b.groupId,
        code,
        agencyName: b.agency.legalName,
        agentName: b.agent.name || b.agent.email,
        resortName: b.resortName,
        roomTypeName: b.roomTypeName,
        checkIn: b.checkIn,
        nights: b.nights,
        value: Number(b.agencyPrice),
        state: b.state,
        createdAt: b.createdAt,
      },
    ];
  });
}

/** Rooms booked in one checkout share a groupId: that is one booking. */
const checkouts = (bookings: CouponBooking[]) => new Set(bookings.map((b) => b.groupId ?? b.id)).size;

/** Each sales agent with their working code and what was booked with their codes. */
export async function incentiveSummary(onlyUserId?: string) {
  const ids = (await salesAgentIds()).filter((id) => !onlyUserId || id === onlyUserId);
  const [users, coupons] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids }, role: 'ADMIN' }, select: { id: true, name: true, email: true, status: true }, orderBy: { name: 'asc' } }),
    listCoupons(),
  ]);
  const all = await bookingsWith(coupons.filter((c) => ids.includes(c.userId)).map((c) => c.code));
  return users.map((u) => {
    const theirs = coupons.filter((c) => c.userId === u.id);
    const codes = new Set(theirs.map((c) => c.code));
    const bookings = all.filter((b) => codes.has(b.code));
    return {
      userId: u.id,
      name: u.name,
      email: u.email,
      status: u.status,
      code: theirs.find((c) => c.active)?.code ?? null,
      bookings: checkouts(bookings),
      rooms: bookings.length,
      value: bookings.reduce((sum, b) => sum + b.value, 0),
    };
  });
}

/** The bookings made with one sales agent's codes. */
export async function incentiveBookings(userId: string) {
  const codes = (await listCoupons()).filter((c) => c.userId === userId).map((c) => c.code);
  return bookingsWith(codes);
}

/** Every booking made with a sales person's code, newest first, with who that person is. A sales
 *  person asking gets only their own. */
export async function incentiveBookingList(onlyUserId?: string) {
  const ids = (await salesAgentIds()).filter((id) => !onlyUserId || id === onlyUserId);
  const [coupons, users] = await Promise.all([
    listCoupons(),
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }),
  ]);
  const ownerOf = new Map(coupons.filter((c) => ids.includes(c.userId)).map((c) => [c.code, c.userId]));
  const nameOf = new Map(users.map((u) => [u.id, u.name || u.email]));
  return (await bookingsWith([...ownerOf.keys()])).map((b) => {
    const userId = ownerOf.get(b.code)!;
    return { ...b, salesUserId: userId, salesName: nameOf.get(userId) ?? '' };
  });
}
