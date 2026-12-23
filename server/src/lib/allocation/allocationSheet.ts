import { roomCode, roomKey } from '../inventory/munnarRooms';

/**
 * Reads one month tab of the reservation team's allocation sheet. Layout of a tab:
 * a "Room Category | Room Nos" header row, then one row per room and two columns per date
 * (the date, then the guest or agent name). Below the rooms come other lists (day out, decor).
 */

/** free: nothing written and no colour. named: somebody is written in. marked: coloured, or other text in the date cell. */
export type NightStatus = 'free' | 'named' | 'marked';

export interface SheetCell {
  formattedValue?: string;
  effectiveFormat?: { backgroundColor?: { red?: number; green?: number; blue?: number } };
}

export interface SheetRoom {
  /** The room number, written one way for every month. It is the only thing that tells which room a row is. */
  key: string;
  /** The number as shown to people, with the sheet's ac note. */
  code: string;
  /** Status by date, YYYY-MM-DD. */
  nights: Record<string, NightStatus>;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DATE_TEXT = /^(\d{1,2})-([A-Za-z]{3})$/;
/** A date cell with no more than its date in it, however typed: "24-Dec", "24 Dec", "#ERROR!" or nothing. */
const ONLY_DATE = new RegExp(`^(\\d{1,2}\\W*(${MONTHS.join('|')})\\W*|#(N/A|[A-Z/0]+[!?]))?$`, 'i');

const textOf = (cell?: SheetCell): string => cell?.formattedValue?.trim() ?? '';

/** Google leaves out colour channels that are 0, and leaves out the colour of cells with no format. */
function isWhite(cell?: SheetCell): boolean {
  const c = cell?.effectiveFormat?.backgroundColor;
  return !c || (c.red === 1 && c.green === 1 && c.blue === 1);
}

/** "DEC26" → "2026-12"; null for tabs that are not a month. */
export function monthOfTab(title: string): string | null {
  const m = /^([A-Z]{3})\s*(\d{2})$/.exec(title.trim().toUpperCase());
  const month = m ? MONTHS.indexOf(m[1]) + 1 : 0;
  return m && month ? `20${m[2]}-${String(month).padStart(2, '0')}` : null;
}

/** The date of each date column: what most rooms say, so one mistyped cell cannot move a column. */
export function dateColumns(rows: SheetCell[][], month: string): Map<number, string> {
  const votes = new Map<number, Map<number, number>>();
  for (const row of rows) {
    row.forEach((cell, col) => {
      const m = col >= 2 ? DATE_TEXT.exec(textOf(cell)) : null;
      if (!m || MONTHS.indexOf(m[2].toUpperCase()) + 1 !== Number(month.slice(5))) return;
      const days = votes.get(col) ?? new Map<number, number>();
      days.set(Number(m[1]), (days.get(Number(m[1])) ?? 0) + 1);
      votes.set(col, days);
    });
  }
  const columns = new Map<number, string>();
  for (const [col, days] of votes) {
    const [day, count] = [...days].sort((a, b) => b[1] - a[1])[0];
    if (count > rows.length / 2) columns.set(col, `${month}-${String(day).padStart(2, '0')}`);
  }
  return columns;
}

/**
 * The reservation team's rule: a blank cell without any colour is a vacant room. The column tells the date, so a
 * date typed badly or left out does not matter. Any other text there may be a guest written in the wrong cell.
 */
function statusOf(date?: SheetCell, name?: SheetCell): NightStatus {
  if (textOf(name)) return 'named';
  return isWhite(date) && isWhite(name) && ONLY_DATE.test(textOf(date)) ? 'free' : 'marked';
}

/** The rooms of a month tab. Throws when the tab no longer has the expected layout. */
export function parseMonth(rows: SheetCell[][], month: string): SheetRoom[] {
  const header = rows.findIndex((r) => /^room category$/i.test(textOf(r[0])) && /^room nos?$/i.test(textOf(r[1])));
  if (header < 0) throw new Error('header row not found');

  const found: { code: string; cells: SheetCell[] }[] = [];
  let started = false;
  for (const cells of rows.slice(header + 1)) {
    const code = textOf(cells[1]);
    started ||= textOf(cells[0]) !== '';
    if (!started) continue; // the black row between the header and the first room
    if (!code) break; // "DAY OUT" and the lists below it have no room number
    found.push({ code, cells });
  }

  const columns = dateColumns(found.map((r) => r.cells), month);
  if (!found.length || !columns.size) throw new Error('rooms or dates not found');
  return found.map(({ code, cells }) => ({
    key: roomKey(code),
    code: roomCode(code),
    nights: Object.fromEntries([...columns].map(([col, date]) => [date, statusOf(cells[col], cells[col + 1])])),
  }));
}
