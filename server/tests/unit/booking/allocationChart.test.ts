import { describe, expect, it } from 'vitest';
import { columnName, toChart, type LookCell } from '../../../src/lib/allocation/allocationChart';

const cell = (formattedValue?: string, backgroundColor = { red: 1, green: 1, blue: 1 } as object): LookCell => ({ formattedValue, effectiveFormat: { backgroundColor } });

describe('the allocation chart', () => {
  it('keeps text, colours and sizes, and leaves out the empty rest of the sheet', () => {
    const chart = toChart({
      properties: { gridProperties: { frozenColumnCount: 1 } },
      data: [{
        columnMetadata: [{ pixelSize: 150 }, { pixelSize: 53 }, { pixelSize: 53 }],
        rowMetadata: [{ pixelSize: 25 }, { pixelSize: 28 }, { pixelSize: 25 }],
        rowData: [{ values: [cell('9007'), cell('19-Dec'), cell()] }, { values: [cell(), cell(undefined, { red: 1 })] }, { values: [cell(), cell(), cell()] }],
      }],
    });
    expect(chart.columns).toEqual([{ name: 'A', width: 150 }, { name: 'B', width: 53 }]);
    expect(chart.rows.map((r) => [r.number, r.height])).toEqual([[1, 25], [2, 28]]);
    expect(chart.frozenColumns).toBe(1);
    expect(chart.rows[0].cells).toEqual([['9007', 0], ['19-Dec', 0]]);
    expect(chart.styles[chart.rows[1].cells[1]![1]]).toEqual({ fill: '#ff0000' });
  });

  it('draws merged cells once, and skips hidden columns', () => {
    const chart = toChart({
      merges: [{ startRowIndex: 0, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 3 }],
      data: [{ columnMetadata: [{}, { hiddenByUser: true }, {}, {}], rowData: [{ values: [cell('Tree House'), cell(), cell(), cell('x')] }, { values: [cell(), cell(), cell(), cell('y')] }] }],
    });
    expect(chart.columns.map((c) => c.name)).toEqual(['A', 'C', 'D']);
    expect(chart.rows.map((r) => r.cells)).toEqual([[['Tree House', 0, 2, 2], null, ['x', 0]], [null, null, ['y', 0]]]);
  });

  it('names columns like the sheet', () => {
    expect([0, 25, 26, 77].map(columnName)).toEqual(['A', 'Z', 'AA', 'BZ']);
  });
});
