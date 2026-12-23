import { describe, expect, it } from 'vitest';
import { monthOfTab, parseMonth, type SheetCell } from '../../../src/lib/allocation/allocationSheet';
import { roomCode, roomKey, ROOM_NUMBERS, roomAc } from '../../../src/lib/inventory/munnarRooms';
import { combine, freeByType, nightsBetween } from '../../../src/modules/catalog/roomStatus.service';

const WHITE = { red: 1, green: 1, blue: 1 };
const cell = (formattedValue = '', backgroundColor: object = WHITE): SheetCell => ({ formattedValue, effectiveFormat: { backgroundColor } });
const room = (category: string, code: string, ...nights: SheetCell[]) => [cell(category), cell(code), ...nights];
const RED = { red: 1 };

const TAB = [
  [cell(), cell('staff name'), cell('red', RED)],
  [cell('Room Category'), cell('Room Nos'), cell('Tue')],
  [cell(), cell('3'), cell('1-Dec', {}), cell('', {}), cell('2-Dec', {}), cell('', {})],
  room('Deluxe non ac', '109', cell('1-Dec'), cell(), cell('2-Dec'), cell('Guest')),
  room('', '116 ac', cell('1-Dec', RED), cell('', RED), cell('2-Dec'), cell('', RED)),
  room('Classic ac', '900', cell('1-Dec'), cell(), cell(), cell()),
  room('classic ac', '9015', cell('1-Dec'), cell(), cell('1-Dec'), cell()),
  room('', '105', cell('1 Dec'), cell(), cell('#ERROR!'), cell()),
  room('', '107', cell('Guest'), cell(), cell('2-Dec', RED), cell()),
  room('quadra', '4', cell('1-Dec'), cell(), cell('2-Dec'), cell()),
  room('DAY OUT', '', cell('1-Dec'), cell()),
  room('DRIVER', '1', cell('1-Dec'), cell()),
];

describe('allocation sheet', () => {
  const rooms = parseMonth(TAB, '2026-12');
  const nights = (key: string) => rooms.find((r) => r.key === key)?.nights;

  it('lists only rooms, by number', () => {
    expect(rooms.map((r) => [r.key, r.code])).toEqual([['109', '109'], ['116', '116 AC'], ['900', '900'], ['9015', '9015'], ['105', '105'], ['107', '107'], ['004', '004']]);
  });

  const free = { '2026-12-01': 'free', '2026-12-02': 'free' };
  const marked = { '2026-12-01': 'marked', '2026-12-02': 'marked' };

  it('calls a night free only when its cells are blank and without any colour', () => {
    expect(nights('109')).toEqual({ '2026-12-01': 'free', '2026-12-02': 'named' });
    expect(nights('116')).toEqual(marked);
  });

  it('calls a blank night free however its date is typed, also when the date is wrong, broken or missing', () => {
    expect([nights('900'), nights('9015'), nights('105')]).toEqual([free, free, free]);
  });

  it('does not call a night free when the date cell holds other text or only the date is coloured', () => {
    expect(nights('107')).toEqual(marked);
  });

  it('refuses a tab whose layout changed', () => {
    expect(() => parseMonth(TAB.slice(2), '2026-12')).toThrow();
  });

  it('reads tab names as the sheet writes them', () => {
    expect([monthOfTab('DEC26'), monthOfTab(' JAN26'), monthOfTab('DEC 25'), monthOfTab('Sheet120')]).toEqual(['2026-12', '2026-01', '2025-12', null]);
  });

  it('knows a room number however it is written, and keeps other numbers apart', () => {
    expect(['116 ac', '116ac', '119 AC', '7001-non ac', 'A7ac', '4', '000-1', '. 007', 'ANNEX-1'].map(roomKey)).toEqual(['116', '116', '119', '7001', 'A7', '004', '0001', '007', 'Annex 1']);
    expect(['100-1', '1001-1002', '40', 'T2 ac'].map(roomKey)).toEqual(['100-1', '1001-1002', '40', 'T2']);
    expect(['4', '7001-non ac', 'A7ac', '99', 'T2 ac'].map(roomCode)).toEqual(['004', '7001 Non-AC', 'A7 AC', '99', 'T2 ac']);
  });

  const night = '2026-12-01';
  const sheet = (...rows: [category: string, number: string, name?: string][]) =>
    parseMonth([[cell('Room Category'), cell('Room Nos')], ...rows.map(([category, number, name]) => room(category, number, cell('1-Dec'), cell(name)))], '2026-12');

  it('takes the room type from the number, whatever the sheet calls the category', () => {
    const found = combine([sheet(['quadra', '2001'], ['', '104'], ['', '4'], ['Superior ac', '111'], ['Presidential', '99'], ['', '007'], ['Classic ac', '5555'])], [night]);
    expect(found.flatMap((c) => c.rooms.map((r) => [c.name, r.roomTypeId, r.code]))).toEqual([
      ['Presidential Suite', 'presidential-suite', '007'],
      ['Mini Presidential Suite', 'mini-presidential-suite', '99'],
      ['Premium Quadra Family Room', 'premium-quadra-family-room', '104'],
      ['Premium Quadra Family Room', 'premium-quadra-family-room', '004'],
      ['Honeymoon Suite', 'honeymoon-suite', '2001'],
      ['Premium Room', 'premium-room', '111'],
      ['Not in the room list', null, '5555'],
    ]);
  });

  it('counts a room as free only when every row with its number is free', () => {
    const free = (...rows: Parameters<typeof sheet>) => freeByType({ readAt: '', nights: [night], categories: combine([sheet(...rows)], [night]) }).get('premium-quadra-family-room');
    expect(free(['quadra', '4'], ['', '104'])).toBe(2);
    expect(free(['quadra', '4'], ['', '104'], ['', '004', 'Guest'])).toBe(1);
    expect(free(['quadra', '4', 'Guest'], ['', '104'], ['', '004'])).toBe(1);
  });

  it('joins months for a stay', () => {
    const dec = [{ key: '109', code: '109', nights: { '2026-12-31': 'free' as const } }, { key: '900', code: '900', nights: { '2026-12-31': 'free' as const } }];
    const jan = [{ key: '109', code: '109', nights: { '2027-01-01': 'free' as const } }];
    const stay = nightsBetween('2026-12-31', '2027-01-02');
    expect(stay).toEqual(['2026-12-31', '2027-01-01']);
    expect(combine([dec, jan], stay)).toEqual([
      { name: 'Classic Room', rooms: [{ key: '900', code: '900', ac: true, roomTypeId: 'classic-room', nights: ['free', 'marked'] }] },
      { name: 'Deluxe Non-AC Room', rooms: [{ key: '109', code: '109', ac: false, roomTypeId: 'deluxe-non-ac-room', nights: ['free', 'free'] }] },
    ]);
  });
});

describe('AC or Non-AC', () => {
  it('follows the note beside the number in the sheet, then the list, and says nothing when neither knows', () => {
    expect(roomAc('116', '116 AC')).toBe(true);
    expect(roomAc('119', '119 AC')).toBe(true);
    expect(roomAc('119', '119')).toBe(false);
    expect(roomAc('7001', '7001 Non-AC')).toBe(false);
    expect(roomAc('1007')).toBe(true);
    expect(roomAc('100')).toBeUndefined();
  });

  it('lists only rooms that exist', () => {
    const rooms = Object.values(ROOM_NUMBERS).flat();
    expect(rooms.filter((r) => roomAc(r) === true)).toHaveLength(40);
    expect(rooms.filter((r) => roomAc(r) === false)).toHaveLength(6);
  });
});
