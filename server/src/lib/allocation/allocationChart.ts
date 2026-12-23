/** Turns a tab of the allocation sheet, with its colours, sizes and merged cells, into what the portal draws. */

interface Color {
  red?: number;
  green?: number;
  blue?: number;
}
interface Border {
  style?: string;
  width?: number;
  color?: Color;
}
type Side = 'top' | 'right' | 'bottom' | 'left';

export interface LookCell {
  formattedValue?: string;
  effectiveFormat?: {
    backgroundColor?: Color;
    borders?: Partial<Record<Side, Border>>;
    horizontalAlignment?: string;
    verticalAlignment?: string;
    wrapStrategy?: string;
    textFormat?: { foregroundColor?: Color; fontFamily?: string; fontSize?: number; bold?: boolean; italic?: boolean; strikethrough?: boolean; underline?: boolean };
  };
}
interface Size {
  pixelSize?: number;
  hiddenByUser?: boolean;
  hiddenByFilter?: boolean;
}
/** One tab as Google's API gives it. */
export interface LookTab {
  properties?: { gridProperties?: { frozenColumnCount?: number } };
  merges?: { startRowIndex: number; endRowIndex: number; startColumnIndex: number; endColumnIndex: number }[];
  data?: { rowData?: { values?: LookCell[] }[]; rowMetadata?: Size[]; columnMetadata?: Size[] }[];
}

/** Only what differs from a plain white cell with black 10 point Arial. */
export interface ChartStyle {
  fill?: string;
  color?: string;
  font?: string;
  size?: number;
  bold?: true;
  italic?: true;
  strike?: true;
  underline?: true;
  align?: 'center' | 'right';
  valign?: 'top' | 'middle';
  wrap?: true;
  borders?: Partial<Record<Side, string>>;
}

/** Text, number of its style, and how many columns and rows it covers. Null when a merged cell covers it. */
export type ChartCell = [text: string, style: number, columns?: number, rows?: number] | null;

export interface Chart {
  frozenColumns: number;
  columns: { name: string; width: number }[];
  styles: ChartStyle[];
  rows: { number: number; height: number; cells: ChartCell[] }[];
}

/** Google leaves out colour channels that are 0. */
const hex = (c: Color) => `#${[c.red, c.green, c.blue].map((v) => Math.round((v ?? 0) * 255).toString(16).padStart(2, '0')).join('')}`;

const LINE: Record<string, string> = { DOTTED: 'dotted', DASHED: 'dashed', DOUBLE: 'double' };
const borderOf = (b: Border) => `${b.style === 'DOUBLE' ? 3 : (b.width ?? 1)}px ${LINE[b.style ?? ''] ?? 'solid'} ${hex(b.color ?? {})}`;

function styleOf(cell?: LookCell): ChartStyle {
  const f = cell?.effectiveFormat;
  if (!f) return {};
  const t = f.textFormat ?? {};
  const fill = f.backgroundColor ? hex(f.backgroundColor) : '#ffffff';
  const color = hex(t.foregroundColor ?? {});
  const borders = Object.entries(f.borders ?? {}).flatMap(([side, b]) => (b.style && b.style !== 'NONE' ? [[side, borderOf(b)]] : []));
  return {
    ...(fill !== '#ffffff' && { fill }),
    ...(color !== '#000000' && { color }),
    ...(t.fontFamily && t.fontFamily !== 'Arial' && { font: t.fontFamily }),
    ...(t.fontSize && t.fontSize !== 10 && { size: t.fontSize }),
    ...(t.bold && { bold: true as const }),
    ...(t.italic && { italic: true as const }),
    ...(t.strikethrough && { strike: true as const }),
    ...(t.underline && { underline: true as const }),
    ...(f.horizontalAlignment === 'CENTER' && { align: 'center' as const }),
    ...(f.horizontalAlignment === 'RIGHT' && { align: 'right' as const }),
    ...(f.verticalAlignment === 'TOP' && { valign: 'top' as const }),
    ...(f.verticalAlignment === 'MIDDLE' && { valign: 'middle' as const }),
    ...(f.wrapStrategy === 'WRAP' && { wrap: true as const }),
    ...(borders.length > 0 && { borders: Object.fromEntries(borders) }),
  };
}

/** 0 → "A", 26 → "AA" */
export const columnName = (i: number): string => (i < 26 ? '' : columnName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

export function toChart(tab: LookTab): Chart {
  const { rowData = [], rowMetadata = [], columnMetadata = [] } = tab.data?.[0] ?? {};
  const cells = rowData.map((r) => r.values ?? []);
  const styles: ChartStyle[] = [{}];
  const known = new Map([['{}', 0]]);
  const numberOf = (cell?: LookCell) => {
    const style = styleOf(cell);
    const key = JSON.stringify(style);
    const found = known.get(key) ?? styles.push(style) - 1;
    known.set(key, found);
    return found;
  };

  // The sheet goes on for hundreds of empty rows and columns. It ends where the last written or coloured cell is.
  let lastRow = -1;
  let lastColumn = -1;
  cells.forEach((row, r) =>
    row.forEach((cell, c) => {
      const { fill, borders } = styleOf(cell);
      if (!cell.formattedValue?.trim() && !fill && !borders) return;
      lastRow = r;
      lastColumn = Math.max(lastColumn, c);
    }),
  );
  const shown = (sizes: Size[], last: number) =>
    Array.from({ length: last + 1 }, (_, i) => i).filter((i) => !sizes[i]?.hiddenByUser && !sizes[i]?.hiddenByFilter);
  const rows = shown(rowMetadata, lastRow);
  const columns = shown(columnMetadata, lastColumn);

  // A merged cell is drawn at its first visible place, with the content of its first cell.
  const merged = new Map<string, ChartCell>();
  for (const m of tab.merges ?? []) {
    const inRows = rows.filter((r) => r >= m.startRowIndex && r < m.endRowIndex);
    const inColumns = columns.filter((c) => c >= m.startColumnIndex && c < m.endColumnIndex);
    const first = cells[m.startRowIndex]?.[m.startColumnIndex];
    for (const r of inRows) {
      for (const c of inColumns) {
        const anchor = r === inRows[0] && c === inColumns[0];
        merged.set(`${r},${c}`, anchor ? [first?.formattedValue ?? '', numberOf(first), inColumns.length, inRows.length] : null);
      }
    }
  }

  const frozen = tab.properties?.gridProperties?.frozenColumnCount ?? 0;
  return {
    frozenColumns: columns.filter((c) => c < frozen).length,
    columns: columns.map((c) => ({ name: columnName(c), width: columnMetadata[c]?.pixelSize ?? 100 })),
    rows: rows.map((r) => ({
      number: r + 1,
      height: rowMetadata[r]?.pixelSize ?? 21,
      cells: columns.map((c): ChartCell => {
        const known = merged.get(`${r},${c}`);
        return known !== undefined ? known : [cells[r]?.[c]?.formattedValue ?? '', numberOf(cells[r]?.[c])];
      }),
    })),
    styles,
  };
}
