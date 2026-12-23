import {
  HistorySortDirectionSchema,
  HistorySortFieldSchema,
  OHT_IDS,
  ohtHasFlowMeter,
  parseHistoryCursor,
  type HistoryOrder,
} from '@dbl-scada/contracts';
import type { MinuteRecord } from './db.js';

const metricColumns = {
  level_pct: 'level_pct_avg',
  chlorine_mg_l: 'chlorine_mg_l_avg',
  flow_m3h: 'flow_m3h_avg',
  totalizer_m3: 'last_totalizer_m3',
} as const;
const unmetered = OHT_IDS.filter((id) => !ohtHasFlowMeter(id));

// The unique (bucket_at, oht_id) pair breaks every tie, including missing metrics.
// Apply this order after aggregation and before LIMIT in both storage modes.
export function historySort(order: HistoryOrder) {
  const field = HistorySortFieldSchema.parse(order.sortField ?? 'time');
  const direction = HistorySortDirectionSchema.parse(order.sortDir ?? 'desc');
  const sign = direction === 'asc' ? 1 : -1;
  const column =
    field === 'time' || field === 'ohtId' ? null : metricColumns[field];
  const cursor = parseHistoryCursor(order);
  if (order.cursor !== undefined && !cursor)
    throw new Error('Invalid history pagination cursor');

  function cursorFor(row: MinuteRecord) {
    const base = row.bucket_at + '|' + row.oht_id;
    if (field === 'time' && direction === 'desc') return base;
    const key = base + '|' + field + '|' + direction;
    return column ? key + '|' + (row[column] ?? 'n') : key;
  }

  function compareKey(
    a: MinuteRecord,
    timestamp: string,
    id: string | null,
    value: number | null,
  ) {
    const timeDelta = Date.parse(a.bucket_at) - Date.parse(timestamp);
    const assetDelta = !id || id === a.oht_id ? 0 : a.oht_id > id ? 1 : -1;
    if (field === 'time') return sign * timeDelta || assetDelta;
    if (field === 'ohtId') return sign * assetDelta || -timeDelta;
    const current = column && a[column];
    if (current === null && value !== null) return 1;
    if (current !== null && value === null) return -1;
    if (current !== null && value !== null && current !== value)
      return sign * (current - value);
    return -timeDelta || assetDelta;
  }

  function sql(values: unknown[]) {
    const bind = (value: unknown) => '$' + values.push(value);
    const op = sign === 1 ? '>' : '<';
    const dir = sign === 1 ? 'ASC' : 'DESC';
    const time = cursor && bind(cursor.bucketIso);
    const id = cursor?.ohtId && bind(cursor.ohtId);
    const nextTime = (operator: string) => {
      if (!time) return '';
      if (!id) return ` AND bucket_at ${operator} ${time}`;
      return ` AND (bucket_at ${operator} ${time} OR (bucket_at = ${time} AND oht_id > ${id}))`;
    };
    if (field === 'time') {
      return { orderBy: `bucket_at ${dir}, oht_id ASC`, seek: nextTime(op) };
    }
    if (field === 'ohtId') {
      const seek = cursor
        ? ` AND (oht_id ${op} ${id} OR (oht_id = ${id} AND bucket_at < ${time}))`
        : '';
      return { orderBy: `oht_id ${dir}, bucket_at DESC`, seek };
    }

    // Sort on the same number returned by mapPgMinuteRow, including legacy
    // readings on assets that do not have a flow meter.
    const masked = field === 'flow_m3h' || field === 'totalizer_m3';
    const expr = masked
      ? `(CASE WHEN oht_id = ANY(${bind(unmetered)}::text[]) THEN NULL ELSE ${column} END)::double precision`
      : `${column}::double precision`;
    const orderBy = `${expr} ${dir} NULLS LAST, bucket_at DESC, oht_id ASC`;
    if (!cursor) return { orderBy, seek: '' };
    if (cursor.value === null)
      return { orderBy, seek: ` AND ${expr} IS NULL${nextTime('<')}` };
    const value = bind(cursor.value);
    const seek = ` AND (${expr} ${op} ${value} OR ${expr} IS NULL OR (${expr} = ${value}${nextTime('<')}))`;
    return { orderBy, seek };
  }

  return {
    sql,
    cursorFor,
    compare: (a: MinuteRecord, b: MinuteRecord) =>
      compareKey(a, b.bucket_at, b.oht_id, column ? b[column] : null),
    after: (row: MinuteRecord) =>
      !cursor ||
      compareKey(row, cursor.bucketIso, cursor.ohtId, cursor.value) > 0,
  };
}
