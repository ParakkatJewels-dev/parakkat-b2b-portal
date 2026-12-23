import { roomKey } from '../../lib/inventory/munnarRooms';
import { calendarDay } from '../../utils/businessDate';

/**
 * Understands a typed question without an AI service: it looks for known words, dates, guests,
 * amounts and names. Everything here is plain text work, so it can be tested without any data.
 */

export type Topic =
  | 'help' | 'write' | 'capacity' | 'invoices' | 'owing' | 'summary' | 'waiting' | 'bookings' | 'agencies'
  | 'rooms' | 'free' | 'find' | 'price' | 'seasons' | 'room-type' | 'no-such-day';

/** Days as the user said them. A `range` ends on the day of leaving; a `span` (a week, a month) includes its last day. */
export interface When {
  kind: 'day' | 'range' | 'span';
  from: string;
  to: string;
}

export interface Question {
  topic?: Topic;
  when?: When;
  adults?: number;
  children?: number;
  rooms?: number;
  /** Amounts for the stay, or for one night. */
  budget?: { min?: number; max?: number; perNight: boolean };
  sort?: 'cheapest' | 'dearest';
  tier?: string;
  season?: 'PEAK' | 'OFF';
  withGst?: boolean;
  roomTypeIds?: string[];
  /** `sure` when the user wrote "room" before it; otherwise it may be just a number. */
  room?: { key: string; sure: boolean };
  status?: 'confirmed' | 'waiting_for_payment' | 'draft' | 'cancelled' | 'expired';
  overdueOnly?: boolean;
  byArrival?: boolean;
  /** All or part of an agency name, as the look-ups take it. */
  agency?: string;
}

export interface Names {
  roomTypes: { id: string; name: string }[];
  agencies: string[];
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH = `(?:${MONTHS.map((m) => (m.length > 4 ? `${m}|${m.slice(0, 3)}` : m)).join('|')}|sept|jun|jul)`;
const DAY = '(?:sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday|s|rs)?';

const NUMBERS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12' };
const SHORT: Record<string, string> = { tmrw: 'tomorrow', tmw: 'tomorrow', tomo: 'tomorrow', tdy: 'today', rm: 'room', rms: 'rooms', rom: 'room', avail: 'available', pax: 'guests', pp: 'guests', kids: 'children', kid: 'children', upto: 'up to', chk: 'check' };
/** Real words that look like a mistake in one of the words below. */
const LEAVE_ALONE = new Set(['prime', 'prize', 'class', 'guess', 'match', 'money', 'place', 'there', 'where', 'might', 'right', 'light']);
/** Words that a small typing mistake is corrected to. */
const VOCABULARY = [
  ...MONTHS, ...DAYS, 'today', 'tonight', 'tomorrow', 'yesterday', 'weekend', 'month', 'night', 'nights', 'rooms', 'price', 'prices', 'rates', 'available', 'availability', 'vacant',
  'empty', 'occupancy', 'booking', 'bookings', 'reservation', 'reservations', 'arrivals', 'invoice', 'invoices', 'overdue', 'unpaid', 'agency', 'agencies', 'outstanding', 'cheapest',
  'expensive', 'adults', 'adult', 'children', 'child', 'guests', 'guest', 'people', 'persons', 'between', 'under', 'below', 'above', 'cancelled', 'confirmed', 'expired', 'pending', 'season',
  'business', 'summary', 'couple', 'category', 'categories', 'bedroom', 'capacity', 'applications',
];

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const monthSpan = (year: number, month: number): When => ({ kind: 'span', from: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10), to: new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10) });

/** How many slips separate two words: a letter added, left out, changed or swapped with its neighbour. */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** Lower case, without punctuation that carries no meaning; numbers as digits. */
function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/(\d),(?=\d{2,3}(?:\D|$))|(\d),(?=\d{2},\d{3})/g, '$1$2')
    .replace(/₹|\brs\.?(?=[\s\d])|\binr\b|\brupees?\b/g, ' rs ')
    .replace(/°|\bdegrees?\b/g, ' ')
    .replace(/[–—]/g, '-')
    .replace(/[’']s\b/g, '')
    .replace(/[^a-z0-9/\-\s]/g, ' ')
    .replace(/(\d)(?:st|nd|rd|th)\b/g, '$1')
    .replace(/\bbed\s+room/g, 'bedroom')
    .replace(/\s+/g, ' ')
    .trim();
}

function correct(text: string, extra: string[]): string {
  const known = new Set([...VOCABULARY, ...extra]);
  return text
    .split(' ')
    .map((word) => {
      const full = SHORT[word] ?? NUMBERS[word] ?? word;
      if (full !== word || word.length < 5 || known.has(word) || LEAVE_ALONE.has(word) || /[^a-z]/.test(word)) return full;
      const allowed = word.length >= 8 ? 2 : 1;
      const near = [...known].filter((k) => k[0] === word[0] && k.length >= 5 && Math.abs(k.length - word.length) <= allowed);
      const best = near.map((k) => ({ k, d: distance(word, k) })).sort((a, b) => a.d - b.d)[0];
      return best && best.d <= allowed ? best.k : word;
    })
    .join(' ');
}

// --- Dates ---------------------------------------------------------------

/** A day without a year: the nearest one for records, the next one for stays. */
function withYear(month: number, dayOfMonth: number, today: string, upcoming: boolean): string | null {
  const year = Number(today.slice(0, 4));
  const at = (y: number) => `${y}-${String(month + 1).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
  const days = [year - 1, year, year + 1].map(at).filter((d) => calendarDay(d));
  if (upcoming) return days.find((d) => d >= today) ?? null;
  const away = (d: string) => Math.abs(Date.parse(d) - Date.parse(today));
  return days.sort((a, b) => away(a) - away(b))[0] ?? null;
}

const monthIndex = (word: string) => MONTHS.findIndex((m) => m.startsWith(word.slice(0, 3)));

/** The days in a text, and the text without them. */
export function parseWhen(input: string, today: string, upcoming: boolean): { when?: When; rest: string; impossible?: true } {
  let rest = ` ${input} `;
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const found = pattern.exec(rest);
    if (found) rest = rest.replace(found[0], ' ');
    return found;
  };
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));

  const around = take(/ (next|coming|last|past|previous) (\d{1,2}) (days?|nights?|weeks?)\b/);
  if (around) {
    const n = Math.max(1, Number(around[2]) * (around[3].startsWith('week') ? 7 : 1));
    return { rest, when: /next|coming/.test(around[1]) ? { kind: 'span', from: today, to: addDays(today, n - 1) } : { kind: 'span', from: addDays(today, 1 - n), to: today } };
  }
  const unit = take(/ (this|current|next|coming|last|past|previous)? ?(weekend|week|month|year)\b/);
  if (unit && (unit[1] || unit[2] === 'weekend')) {
    const step = /next/.test(unit[1] ?? '') ? 1 : /last|past|previous/.test(unit[1] ?? '') ? -1 : 0;
    const year = Number(today.slice(0, 4));
    if (unit[2] === 'month') return { rest, when: monthSpan(year, Number(today.slice(5, 7)) - 1 + step) };
    if (unit[2] === 'year') return { rest, when: { kind: 'span', from: `${year + step}-01-01`, to: `${year + step}-12-31` } };
    const start = addDays(monday, 7 * step);
    if (unit[2] === 'week') return { rest, when: { kind: 'span', from: start, to: addDays(start, 6) } };
    // Friday and Saturday nights. On a Sunday, "this weekend" is the coming one.
    const friday = addDays(start, 4 + (upcoming && step === 0 && weekdayOf(today) === 0 ? 7 : 0));
    return { rest, when: { kind: 'range', from: friday, to: addDays(friday, 2) } };
  }

  // "24 to 26 december" and "december 24 to 26" get their month twice.
  rest = rest
    .replace(new RegExp(` (\\d{1,2}) ?(?:to|till|until|-|and) ?(\\d{1,2}) (?:of )?(${MONTH})\\b`), ' $1 $3 to $2 $3')
    .replace(new RegExp(` (${MONTH}) (\\d{1,2}) ?(?:to|till|until|-|and) ?(\\d{1,2})\\b(?! (?:${MONTH}|adults?|guests?|people|children|rooms?)\\b)`), ' $2 $1 to $3 $1');

  const days: { at: number; day: string; length: number }[] = [];
  const scan = (pattern: string, read: (m: RegExpExecArray) => string | null) => {
    const regex = new RegExp(pattern, 'g');
    for (let m = regex.exec(rest); m; m = regex.exec(rest)) {
      const day = read(m);
      if (!day) continue;
      days.push({ at: m.index, day, length: m[0].length });
      rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length);
    }
  };
  const fullYear = (y: string) => (y.length === 2 ? `20${y}` : y);
  const real = (y: string, m: number, d: string) => {
    const day = `${fullYear(y)}-${String(m).padStart(2, '0')}-${d.padStart(2, '0')}`;
    return calendarDay(day) ? day : null;
  };
  scan('\\b(\\d{4})-(\\d{2})-(\\d{2})\\b', (m) => real(m[1], Number(m[2]), m[3]));
  scan('\\b(\\d{1,2})([/-])(\\d{1,2})\\2(\\d{4}|\\d{2})\\b', (m) => real(m[4], Number(m[3]), m[1]));
  scan('\\b(\\d{1,2})/(\\d{1,2})\\b', (m) => withYear(Number(m[2]) - 1, Number(m[1]), today, upcoming));
  scan(`\\b(\\d{1,2}) ?(?:of )?(${MONTH})(?: (20\\d{2}))?\\b`, (m) => (m[3] ? real(m[3], monthIndex(m[2]) + 1, m[1]) : withYear(monthIndex(m[2]), Number(m[1]), today, upcoming)));
  scan(`\\b(${MONTH}) (\\d{1,2})(?: (20\\d{2}))?\\b`, (m) => (m[3] ? real(m[3], monthIndex(m[1]) + 1, m[2]) : withYear(monthIndex(m[1]), Number(m[2]), today, upcoming)));
  scan('\\bday after tomorrow\\b', () => addDays(today, 2));
  scan('\\btomorrow\\b', () => addDays(today, 1));
  scan('\\byesterday\\b', () => addDays(today, -1));
  scan('\\b(?:today|tonight|right now|now)\\b', () => today);
  scan(`\\b(?:(this|coming|next|last) )?(${DAY})\\b`, (m) => {
    const index = DAYS.findIndex((d) => d.startsWith(m[2].slice(0, 3)));
    if (m[1] === 'next') return addDays(monday, 7 + ((index + 6) % 7));
    const ahead = (index - weekdayOf(today) + 7) % 7;
    if (m[1] === 'last') return addDays(today, ahead - 7);
    return addDays(today, !upcoming && !m[1] && ahead > 0 ? ahead - 7 : ahead);
  });
  days.sort((a, b) => a.at - b.at);
  // What is left of a date is not a day of the calendar, such as 31 February.
  if (new RegExp(`\\b(?:3\\d|[12]?\\d) (?:${MONTH})\\b|\\b\\d{1,2}/\\d{1,2}\\b`).test(rest)) return { rest, impossible: true };

  const nights = take(/ (?:for )?(\d{1,2}) nights?\b/) ?? take(/ for (\d{1,2}) days?\b/);
  if (days.length === 0) {
    const month = take(new RegExp(` (?:in |for |during )?(${MONTH})(?: (20\\d{2}))?\\b(?! (?:i|we|be|you)\\b)`));
    if (month) {
      const index = monthIndex(month[1]);
      const thisMonth = Number(today.slice(5, 7)) - 1 === index;
      const near = withYear(index, 15, today, upcoming && !thisMonth);
      const year = month[2] ?? near?.slice(0, 4);
      if (year) return { rest, when: monthSpan(Number(year), index) };
    }
    return nights ? { rest, when: { kind: 'range', from: today, to: addDays(today, Number(nights[1])) } } : { rest };
  }
  const from = days[0].day;
  let to = days[1]?.day;
  // "28 december to 2 january" runs over New Year, and "friday to monday" into the next week.
  if (to && to < from) to = Date.parse(from) - Date.parse(to) > 7 * 86_400_000 ? `${Number(to.slice(0, 4)) + 1}${to.slice(4)}` : addDays(to, 7);
  if (to && to !== from) return { rest, when: { kind: 'range', from, to } };
  return { rest, when: nights ? { kind: 'range', from, to: addDays(from, Number(nights[1])) } : { kind: 'day', from, to: from } };
}

/** The nights of a stay. Nights that are over are left out of a week or a month. */
export function stayOf(when: When | undefined, today: string): { checkIn: string; checkOut: string } {
  if (!when) return { checkIn: today, checkOut: addDays(today, 1) };
  const checkOut = when.kind === 'range' ? when.to : addDays(when.to, 1);
  const checkIn = when.kind !== 'day' && when.from < today && checkOut > today ? today : when.from;
  return { checkIn, checkOut };
}

// --- Names ---------------------------------------------------------------

const words = (name: string) => plain(name).replace(/-/g, ' ').split(' ').map((w) => (w === 'rooms' ? 'room' : w)).filter(Boolean);
/** Words too common to point at a room type on their own. */
const COMMON_ROOM_WORDS = new Set(['room', 'suite', 'series', 'family', 'couple', 'single', 'double', 'bedroom', 'bed', 'view', 'mini', 'premium', 'twin', 'valley', 'house']);
const COMMON_AGENCY_WORDS = new Set(['travel', 'travels', 'tour', 'tours', 'tourism', 'holiday', 'holidays', 'trip', 'trips', 'pvt', 'private', 'ltd', 'limited', 'llp', 'agency', 'and', 'the', 'co', 'company', 'of', 'india', 'kerala', 'munnar', 'services', 'international', 'group']);

/** The room types a text names: full names first, otherwise those that share the most telling words. */
export function findRoomTypes(text: string, types: Names['roomTypes']): string[] {
  const said = new Set(words(text));
  // People leave out "Non-AC" when they name a type.
  const all = types.map((t) => ({ id: t.id, words: words(t.name).filter((w) => w !== 'non' && w !== 'ac') }));
  const full = all.filter((t) => t.words.every((w) => said.has(w)));
  const longest = full.filter((t) => !full.some((o) => o !== t && o.words.length > t.words.length && t.words.every((w) => o.words.includes(w))));
  if (longest.length > 0) return longest.map((t) => t.id);
  const scored = all.map((t) => ({ id: t.id, telling: t.words.filter((w) => said.has(w) && !COMMON_ROOM_WORDS.has(w)).length, shared: t.words.filter((w) => said.has(w)).length })).filter((t) => t.telling > 0);
  const top = Math.max(0, ...scored.map((t) => t.telling * 10 + t.shared));
  return scored.filter((t) => t.telling * 10 + t.shared === top).map((t) => t.id);
}

/** An agency the text names. When several fit, the word they share, so that a look-up finds all of them. */
export function findAgency(text: string, names: string[]): string | undefined {
  const said = ` ${words(text).join(' ')} `;
  const whole = names.filter((n) => said.includes(` ${words(n).join(' ')} `));
  if (whole.length > 0) return whole.sort((a, b) => b.length - a.length)[0];
  const hits = names.map((name) => ({ name, word: words(name).find((w) => w.length >= 3 && !COMMON_AGENCY_WORDS.has(w) && !VOCABULARY.includes(w) && said.includes(` ${w} `)) })).filter((h) => h.word);
  return hits.length === 1 ? hits[0].name : hits[0]?.word;
}

// --- The question --------------------------------------------------------

const WRITE = /^(?:(?:please|kindly|can you|could you|can i|i want to|i need to|want to|need to|help me|to) )*(?:book|reserve|cancel|hold|block|approve|reject|suspend|change|update|edit|delete|remove|add|create|set|increase|decrease|reduce|send|record|confirm)\b/;
/** Things the portal holds no facts about. Guessing here would give a wrong answer. */
const UNKNOWN = /\b(?:what time|timings?|wi-?fi|breakfast|lunch|dinner|food|menu|address|phone|email|policy|refunds?|weather|distance|directions?|password|swimming|gym|spa|parking|pets?|guest names?|who is (?:in|staying))\b/;
const FREE = /\b(?:free|available|availability|vacant|vacancy|vacancies|empty|occupancy|occupied|open rooms?|full|sold out)\b/;
const PRICE = /\b(?:prices?|pricing|rates?|costs?|how much|tariffs?|charges?|amount|rs)\b/;

function topicOf(text: string): Topic | undefined {
  if (/^(?:hi|hello|hey|good (?:morning|afternoon|evening)|help|thanks?|thank you|ok|okay|namaste)\b(?: \w+)?$/.test(text) || /\bwhat can (?:you|i)\b/.test(text)) return 'help';
  if (WRITE.test(text)) return 'write';
  if (/\b(?:invoices?|overdue|unpaid)\b/.test(text)) return 'invoices';
  if (/\b(?:owes?|owing|owed|outstanding|dues?|credit|balance)\b/.test(text)) return 'owing';
  if (/\b(?:applications?|approvals?|tickets?)\b/.test(text)) return 'waiting';
  if (/\b(?:summary|business|revenue|sales|income|money received|collected|top agenc)/.test(text) || /\bhow (?:is|are|was|were|has|have|did)\b.*\b(?:bookings?|week|month|today|yesterday)\b/.test(text)) return 'summary';
  if (/\b(?:bookings?|reservations?|arrivals?|arriving|check-? ?ins)\b/.test(text)) return 'bookings';
  if (/\bagenc(?:y|ies)\b/.test(text) && !PRICE.test(text) && !FREE.test(text)) return 'agencies';
  if (/\bcapacity\b|\bmax(?:imum)? (?:guests?|people|adults|occupancy)\b|\bhow many (?:guests?|people|persons?|adults)\b/.test(text)) return 'capacity';
  if (FREE.test(text)) return 'free';
  if (/\b(?:cheapest|lowest|expensive|costliest|highest|suggest|recommend|budget)\b/.test(text)) return 'find';
  if (PRICE.test(text)) return 'price';
  if (/\bseasons?\b/.test(text)) return 'seasons';
  if (/\bhow many\b.*\b(?:rooms?|villas?|suites?|categor(?:y|ies))\b|\btotal rooms?\b|\b(?:room )?(?:categories|room types)\b|\b(?:list|show|all)\b.*\brooms?\b/.test(text)) return 'rooms';
  return undefined;
}

/** Reads one message. `before` is the question it may continue, such as "and tomorrow?". */
export function understand(message: string, names: Names, today: string, before?: Question): Question | null {
  const raw = plain(message);
  const text = correct(raw, names.roomTypes.flatMap((t) => words(t.name)).filter((w) => /^[a-z]{5,}$/.test(w)));
  if (UNKNOWN.test(text)) return null;
  const own = topicOf(text);
  if (own === 'help' || own === 'write') return { topic: own };

  const continues = !!before?.topic && !['help', 'write', 'no-such-day'].includes(before.topic) && (!own || /^(?:and|also|what about|how about)\b/.test(text) || (text.split(' ').length <= 6 && /\b(?:it|that|them|those|same|there)\b/.test(text)));
  const subject = own ?? (continues ? before!.topic : undefined);
  const records = subject === 'bookings' || subject === 'summary' || subject === 'invoices' || subject === 'waiting';

  const q: Question = { topic: own };
  const dated = parseWhen(text, today, !records);
  if (dated.impossible) return { topic: 'no-such-day' };
  if (dated.when) q.when = dated.when;

  let rest = dated.rest;
  const take = (pattern: RegExp) => {
    const found = pattern.exec(rest);
    if (found) rest = rest.replace(found[0], ' ');
    return found;
  };

  // Amounts come before guests and room numbers, so that "15000" is not taken for a room.
  const amount = '(?:rs )?(\\d+(?:\\.\\d+)?) ?(k\\b)?';
  const money = (digits?: string, k?: string) => (digits ? Number(digits) * (k ? 1000 : 1) : undefined);
  const perNight = /\b(?:per|a|each|every) night\b|\bnightly\b/.test(text);
  const whole = rest;
  const between = take(new RegExp(`(?:between|from|budget(?: of| is)?)? ?${amount} ?(?:to|and|-) ?${amount}`));
  const ends = between && [money(between[1], between[2] ?? between[4])!, money(between[3], between[4])!];
  if (ends && ends[1] >= 1000) q.budget = { min: ends[0], max: ends[1], perNight };
  else {
    rest = whole; // "2 to 4 guests", or room 000-1
    const most = take(new RegExp(`\\b(?:under|below|up to|less than|within|max(?:imum)?|at most|not more than|budget(?: of| is)?) ${amount}(?! (?:adults?|guests?|people|children|rooms?))`));
    const least = take(new RegExp(`\\b(?:above|over|more than|at least|min(?:imum)?) ${amount}(?! (?:adults?|guests?|people|children|rooms?))`));
    const [max, min] = [money(most?.[1], most?.[2]), money(least?.[1], least?.[2])];
    if (max !== undefined || min !== undefined) q.budget = { ...(min !== undefined && { min }), ...(max !== undefined && { max }), perNight };
  }

  const children = take(/\b(\d{1,2}) (?:children|child|babies|baby|infants?)\b/);
  const adults = take(/\b(\d{1,2}) (?:adults?|guests?|people|persons?|members?|men|women|of us)\b/) ?? take(/\b(?:family|group) of (\d{1,2})\b/);
  const rooms = take(/\b(\d{1,2}) (?:rooms?|villas?|suites?)\b/);
  const plainFor = adults ? null : take(/\bfor (\d{1,2})(?= |$)(?! (?:nights?|days?|rooms?))/);
  if (children) q.children = Number(children[1]);
  const people = adults ?? plainFor;
  if (people) q.adults = Number(people[1]);
  if (rooms) q.rooms = Number(rooms[1]);

  const numbered = /\broom (?:no |number )?((?:[a-c]|annex ?)?\d[\d-]*)\b/.exec(rest) ?? /\b(annex \d{1,2})\b/.exec(rest);
  const bare = /\b([a-c]\d|\d{3,5})\b/.exec(rest.replace(/\b(?:180|90)\b/g, ' '));
  const key = (numbered ?? bare)?.[1];
  if (key) q.room = { key: roomKey(key), sure: !!numbered };

  const types = findRoomTypes(rest, names.roomTypes);
  if (types.length > 0) q.roomTypeIds = types;
  if (q.adults === undefined && !types.length && /\bcouples?\b/.test(rest)) q.adults = 2;

  const tier = /\btier ([a-z])\b|\b([abc]) tier\b/.exec(text);
  if (tier) q.tier = (tier[1] ?? tier[2]).toUpperCase();
  if (/\bpeak\b/.test(text)) q.season = 'PEAK';
  else if (/\boff-? ?season\b/.test(text)) q.season = 'OFF';
  if (/\b(?:with|including|incl|include|inclusive|plus|and) (?:of )?(?:gst|tax)\b/.test(text)) q.withGst = true;
  if (/\b(?:cheapest|lowest)\b/.test(text)) q.sort = 'cheapest';
  else if (/\b(?:expensive|costliest|highest)\b/.test(text)) q.sort = 'dearest';

  if (/\bcancell?ed\b|\bcancellations?\b/.test(text)) q.status = 'cancelled';
  else if (/\bconfirmed\b/.test(text)) q.status = 'confirmed';
  else if (/\bexpired\b/.test(text)) q.status = 'expired';
  else if (/\bdrafts?\b/.test(text)) q.status = 'draft';
  else if (/\b(?:waiting|awaiting|pending)\b/.test(text)) q.status = 'waiting_for_payment';
  if (/\boverdue\b/.test(text)) q.overdueOnly = true;
  if (/\b(?:arrivals?|arriving|check-? ?ins|checking in|staying)\b/.test(text)) q.byArrival = true;
  if (!own || records || own === 'owing' || own === 'agencies') {
    const agency = findAgency(raw, names.agencies);
    if (agency) q.agency = agency;
  }

  const hasDetail = Object.entries(q).some(([k, v]) => k !== 'topic' && v !== undefined);
  let full = q;
  if (continues && (own || hasDetail)) {
    const kept = { ...before };
    if (q.room) delete kept.roomTypeIds;
    if (q.roomTypeIds) delete kept.room;
    full = { ...kept, ...q, topic: own ?? before.topic };
    // "for 4 guests?" after a list of free rooms asks for rooms that fit.
    if (!own && full.topic === 'room-type' && (q.adults || q.budget)) full.topic = 'find';
  } else if (!own) {
    if (q.adults || q.budget) full.topic = 'find';
    else if (q.room?.sure || (q.room && text.split(' ').length <= 4)) full.topic = 'free';
    else if (q.roomTypeIds && text.split(' ').length <= 6) full.topic = 'room-type';
    else if (q.agency && text.split(' ').length <= 6) full.topic = 'agencies';
    else return null;
  }
  // Guests, a budget or an order turn "free" and "price" into a search, unless a room type or number is named.
  if ((full.topic === 'free' || full.topic === 'price') && !full.room && (full.adults || full.children || full.budget || full.sort || (full.topic === 'free' && PRICE.test(text) && !full.roomTypeIds))) full.topic = 'find';
  return full;
}
