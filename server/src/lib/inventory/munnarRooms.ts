/**
 * Every room of Parakkat Nature Resort, Munnar, by room type: the resort's own list of room numbers and
 * categories (19 December 2026). The number alone decides which category a room belongs to and which row
 * of the reservation team's sheet is about it. The category names written in that sheet are not used.
 */
export const ROOM_NUMBERS: Record<string, string[]> = {
  'double-bedroom-pool-villa': ['100'],
  'presidential-suite': ['007'],
  'mini-pool-villa': ['103'],
  'mini-presidential-suite': ['99'],
  'jacuzzi-family-room': ['101'],
  'family-club-suite': ['6001', '6002', '6003', '6004'],
  'premium-octave-family-room': ['1002', '2002'],
  'premium-quadra-family-room': ['104', '004'],
  'family-twin-bed-superior': ['114', '115'],
  'family-snow-valley-series': ['A6', 'A7', 'A8', 'B1', 'B2', 'B3', 'Annex 1', 'Annex 2', 'Annex 3', 'Annex 4', 'Annex 5', '120', '121', '122'],
  'exotic-cave-room': ['9002', '9003'],
  'single-bedroom-pool-villa': ['108', '9018'],
  '180-degree-jacuzzi-suite': ['1000', '2000'],
  'premium-cave-room': ['9005', '9006'],
  'honeymoon-suite': ['1001', '3001', '2001'],
  '180-degree-view-club-suite': ['4001', '5001'],
  'jacuzzi-club-suite': ['5004', '4004'],
  '90-degree-view-club-suite': ['4002', '4003', '5002', '5003'],
  'hidden-cave': ['9004'],
  'tree-house': ['9007', '9008', '9009'],
  'premium-room': ['102', '112', '0001', '1005', '1003', '2005', '2003', '3003', '106', '111'],
  'jungle-room': ['9000', '9001'],
  'superior-room': ['1004', '1006', '2004', '2006', '10000', '9016', '9017'],
  'classic-room': ['105', '107', '1007', '1008', '1009', '1010', '2007', '2008', '2009', '2010', '900', '1990', '999', '1999', '7001', '7002', '7003', '7004', '7005', '9015', '003'],
  'deluxe-non-ac-room': ['109', '110', '116', '117', '118', '119'],
  // The list counts 12 rooms here but writes 11. A5 is the only room of the sheet that it does not name.
  'couple-snow-valley-series': ['A1', 'A2', 'A3', 'A4', 'A5', 'B4', 'B5', 'B6', 'B7', '123', '124', '125'],
};

/**
 * Rooms known to have AC or not, from the reservation sheet (19 December 2026): its note beside the number, or
 * "ac" in its name for the category. Rooms the sheet says nothing about are left out, not guessed.
 */
const WITH_AC = new Set([
  '105', '107', '900', '999', '1007', '1008', '1009', '1010', '1990', '1999', '2007', '2008', '2009', '2010', '7002', '7003', '7004', '7005', '9015',
  '111', '9016', '9017', '116', '117', '118', '120', '121', '122', '123', '124', '125', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2', 'B3',
]);
const WITHOUT_AC = new Set(['109', '110', '119', '7001', '9005', '9006']);

const AC_NOTE = /[\s-]*(non[\s-]*)?ac$/i;

/** Equal for every way of writing one number: "004" and "4", "0001" and "000-1", "Annex 1" and "ANNEX-1". */
const plain = (text: string) =>
  text.trim().replace(AC_NOTE, '').toUpperCase().replace(/\s+/g, '').replace(/^([A-Z]+)-/, '$1').replace(/^[0.-]+(?=\d)/, '');

const LISTED = new Map(Object.values(ROOM_NUMBERS).flat().map((number) => [plain(number), number]));

/** A room number as the resort's list writes it, however it was typed and without an ac note. One that is not on the list is only tidied. */
export const roomKey = (text: string): string => LISTED.get(plain(text)) ?? plain(text);

/** What people see for a number in the sheet: as on the list, with the sheet's ac note. "4" → "004", "7001-non ac" → "7001 Non-AC". */
export function roomCode(text: string): string {
  const number = LISTED.get(plain(text));
  if (!number) return text.trim();
  const note = AC_NOTE.exec(text.trim());
  return note ? `${number} ${note[1] ? 'Non-AC' : 'AC'}` : number;
}

/** Whether a room has AC; undefined when that is not known. A note beside the number in the sheet (`code`) wins over the list above. */
export function roomAc(key: string, code = ''): boolean | undefined {
  const note = AC_NOTE.exec(code.trim());
  if (note) return !note[1];
  return WITH_AC.has(key) ? true : WITHOUT_AC.has(key) ? false : undefined;
}
