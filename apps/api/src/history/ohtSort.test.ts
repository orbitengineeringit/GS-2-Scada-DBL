import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  HistoryQuerySchema,
  ExportHistoryQuerySchema,
  HistorySortFieldSchema,
  type HistoryQuery,
  type HistoryRecord,
} from '@dbl-scada/contracts';
import { scadaDb, type MinuteRecord } from '../storage/db.js';
import { historyService } from './historyService.js';

const start = Date.parse('2026-12-20T00:00:00+05:30');
const time = (minute: number) => new Date(start + minute * 60000).toISOString();
const query: HistoryQuery = {
  preset: 'custom',
  from: time(0),
  to: time(1440),
  resolution: '5m',
  limit: 173,
};

function reading(minute: number, id: string): MinuteRecord {
  const i = minute / 5;
  const level = i % 7 === 0 ? null : i % 11;
  const chlorine = i % 9 === 0 ? null : (i % 4) / 10;
  const flow = i % 5 === 0 ? null : 100 - (i % 20);
  return {
    oht_id: id,
    bucket_at: time(minute),
    created_at: time(minute),
    level_pct_avg: level,
    level_pct_min: level,
    level_pct_max: level,
    chlorine_mg_l_avg: chlorine,
    chlorine_mg_l_min: chlorine,
    chlorine_mg_l_max: chlorine,
    flow_m3h_avg: flow,
    flow_m3h_min: flow,
    flow_m3h_max: flow,
    last_totalizer_m3: i % 13 === 0 ? null : i,
    sample_count: 1,
    quality_coverage: 'good',
  };
}

describe('OHT history report order', () => {
  const original = scadaDb.minuteRecords;
  beforeEach(() => {
    scadaDb.minuteRecords = [];
    // More than the old 250-row batch; reverse insertion, ties and both bounds.
    for (let minute = 1440; minute >= -5; minute -= 5) {
      for (const id of ['OHT-03', 'OHT-02', 'OHT-01']) {
        scadaDb.minuteRecords.push(reading(minute, id));
      }
    }
  });
  afterEach(() => {
    scadaDb.minuteRecords = original;
  });

  it('starts at the first matching IST timestamp and respects filters and legacy newest cursors', async () => {
    const oldest = await historyService.getHistory({
      ...query,
      sortDir: 'asc',
    });
    expect(oldest.records[0].bucketAtIst).toBe('2026-12-20 00:00:00');
    const newest = await historyService.getHistory(query);
    expect(newest.records[0].bucketAtIst).toBe('2026-12-20 23:55:00');
    // Row 173 is the second asset in the 58th five-minute bucket.
    expect(newest.nextCursor).toBe(time(1435 - 57 * 5) + '|OHT-02');
    const next = await historyService.getHistory({
      ...query,
      cursor: time(1435),
    });
    expect(next.records[0].bucketAt).toBe(time(1430));
    const filtered = await historyService.getHistory({
      ...query,
      ohtIds: ['OHT-01'],
      sortDir: 'asc',
      quality: 'good',
      timeOfDayStart: '23:55',
      timeOfDayEnd: '00:05',
    });
    expect(filtered.records.map((r) => r.bucketAt)).toEqual([
      time(0),
      time(5),
      time(1435),
    ]);
  });

  it.each(['1m', '5m'] as const)(
    'globally orders every %s page, with nulls last and stable ties',
    async (resolution) => {
      for (const field of HistorySortFieldSchema.options) {
        for (const dir of ['asc', 'desc'] as const) {
          const rows: HistoryRecord[] = [];
          let cursor: string | undefined;
          do {
            const input = HistoryQuerySchema.parse({
              ...query,
              resolution,
              sortField: field,
              sortDir: dir,
              cursor,
            });
            expect(ExportHistoryQuerySchema.safeParse(input).success).toBe(
              true,
            );
            const response = await historyService.getHistory(input);
            expect(response.totalEstimated).toBe(864);
            expect(response.records.length).toBeGreaterThan(0);
            rows.push(...response.records);
            expect(rows.length).toBeLessThanOrEqual(864);
            cursor = response.nextCursor ?? undefined;
          } while (cursor);
          expect(new Set(rows.map((r) => r.id)).size).toBe(864);
          expect(
            rows
              .filter((r) => r.ohtId === 'OHT-03')
              .every((r) => r.flow_m3h === null && r.totalizer_m3 === null),
          ).toBe(true);
          const key = field === 'time' ? 'bucketAt' : field;
          const expected = [...rows].sort((a, b) => {
            const x = a[key],
              y = b[key];
            if (x === null && y !== null) return 1;
            if (y === null && x !== null) return -1;
            if (x !== null && y !== null && x !== y)
              return (x < y ? -1 : 1) * (dir === 'asc' ? 1 : -1);
            return (
              b.bucketAt.localeCompare(a.bucketAt) ||
              a.ohtId.localeCompare(b.ohtId)
            );
          });
          expect(
            rows.map((r) => r.id),
            field + dir,
          ).toEqual(expected.map((r) => r.id));
        }
      }
    },
  );

  it('rejects unknown sorts, mixed cursors and non-finite or blank sort values for history and exports', () => {
    const base = time(10) + '|OHT-01';
    for (const schema of [HistoryQuerySchema, ExportHistoryQuerySchema]) {
      for (const bad of [
        { sortField: 'fake' },
        { sortDir: 'sideways' },
        { cursor: base, sortDir: 'asc' },
        { cursor: base + '|time|asc', sortField: 'ohtId', sortDir: 'asc' },
        ...['Infinity', 'NaN', '', 'n|extra'].map((value) => ({
          sortField: 'flow_m3h',
          cursor: base + '|flow_m3h|desc|' + value,
        })),
      ])
        expect(schema.safeParse(bad).success).toBe(false);
    }
  });
});
