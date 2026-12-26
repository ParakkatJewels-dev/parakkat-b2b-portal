import { prisma } from '../../lib/prisma';
import { readChecklist } from '../review/reviewChecklist';

/** Most rooms an agent or agency can book in one go here; larger groups go through their sales contact. */
export const MAX_ROOMS_PER_BOOKING = 5;

export interface SalesContact {
  name: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  email: string;
}

/**
 * The agency's sales contact: its relationship manager, or else the sales executive
 * who verified its registration. Null when neither is known.
 */
export async function getSalesContact(agencyId: string): Promise<SalesContact | null> {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { relationshipManagerId: true, application: { select: { reviewChecklist: true } } },
  });
  if (!agency) return null;
  const ids = [agency.relationshipManagerId, readChecklist(agency.application?.reviewChecklist ?? null).SALES_VERIFIED?.byId].filter(
    (id): id is string => !!id,
  );
  for (const id of ids) {
    const user = await prisma.user.findUnique({
      where: { id },
      select: { name: true, phone: true, whatsappNumber: true, email: true, status: true },
    });
    if (user && user.status === 'ACTIVE') {
      return { name: user.name, phone: user.phone, whatsappNumber: user.whatsappNumber, email: user.email };
    }
  }
  return null;
}
