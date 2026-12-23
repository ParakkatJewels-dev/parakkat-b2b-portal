import { columnName, toChart, type Chart } from '../../lib/allocation/allocationChart';
import { dateColumns, monthOfTab } from '../../lib/allocation/allocationSheet';
import { listTabs, readTabLook } from '../../lib/allocation/googleSheets';
import { ApiError } from '../../utils/apiError';
import { allocationSheetId, reuseReading, toApiError } from './roomStatus.service';

export interface AllocationChart extends Chart {
  /** The tabs the reservation team has not hidden, in their order. */
  tabs: string[];
  tab: string;
  readAt: string;
  /** Name of the column with today's date; absent in other months. */
  todayColumn?: string;
}

/** A tab of the allocation sheet as it looks there, guest names included, so for admins only. Without a tab: this month. */
export async function getAllocationChart(wanted: string | undefined, today: string): Promise<AllocationChart> {
  const id = await allocationSheetId();
  try {
    const tabs = await reuseReading(`${id}|tabs`, () => listTabs(id, { visibleOnly: true }));
    const tab = wanted ?? tabs.find((t) => monthOfTab(t) === today.slice(0, 7)) ?? tabs[0];
    if (!tab || !tabs.includes(tab)) throw ApiError.notFound('This tab is no longer in the allocation sheet.');
    const read = await reuseReading(`${id}|look|${tab}`, async () => {
      const readAt = new Date().toISOString();
      const look = await readTabLook(id, tab);
      const month = monthOfTab(tab);
      const cells = (look.data?.[0]?.rowData ?? []).map((r) => r.values ?? []);
      // Only the rows with a date in them count, not the colour list at the top.
      const dated = cells.filter((row) => row.some((c) => /^\d{1,2}-[A-Za-z]{3}$/.test(c.formattedValue?.trim() ?? '')));
      const column = month ? [...dateColumns(dated, month)].find(([, date]) => date === today)?.[0] : undefined;
      return { readAt, todayColumn: column === undefined ? undefined : columnName(column), ...toChart(look) };
    });
    return { tabs, tab, ...read };
  } catch (err) {
    throw toApiError(err);
  }
}
