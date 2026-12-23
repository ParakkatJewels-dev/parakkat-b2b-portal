// The rate sheet's two groups, in its order, under its own headings.
const SEGMENT_TITLES: Record<string, string> = {
  'Family / Group': 'Family & Group Suite Configurations',
  'Couples / Single': 'Couples & Solo Accommodations',
};

/** Room types under their group's title, or one group without a title when the source has no groups. */
export function groupBySegment<T extends { segment?: string }>(rooms: T[]): { title: string; rooms: T[] }[] {
  const groups = Object.entries(SEGMENT_TITLES)
    .map(([segment, title]) => ({ title, rooms: rooms.filter((r) => r.segment === segment) }))
    .filter((g) => g.rooms.length > 0);
  const others = rooms.filter((r) => !r.segment || !(r.segment in SEGMENT_TITLES));
  if (others.length > 0) groups.push({ title: groups.length > 0 ? 'Other' : '', rooms: others });
  return groups;
}

export const ALL_TYPES = 'all';

/** The rooms of one group, by its title. All rooms when these have no such group, as after changing the property. */
export function roomsOfType<T extends { segment?: string }>(rooms: T[], type: string): T[] {
  return groupBySegment(rooms).find((g) => g.title && g.title === type)?.rooms ?? rooms;
}
