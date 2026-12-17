import { toNumericProcessValue } from './displayStatus.js';
import type { IntakeSignal } from '@dbl-scada/contracts';
import { apiFetch } from '../../lib/apiFetch.js';
import { available } from '../intake/readings.js';
import type { ProcessSource } from './ProcessRecords.js';
import type { RangeKey } from './TrendControls.js';

export type Point = [number, number | null];
export type TrendState<Id extends string> = {
  signals: Record<Id, IntakeSignal>;
  isDemo: boolean;
} | null;
export type Samples<Id extends string> = Map<Id, Point[]>;
const day = 86400000;
export function trendWindow(
  range: RangeKey,
  from: string,
  to: string,
  end: number,
) {
  const duration = {
    '15m': 900000,
    '1h': 3600000,
    '6h': 21600000,
    '24h': day,
    '7d': 7 * day,
  };
  const start =
    range === 'custom'
      ? Date.parse(from + 'T00:00:00+05:30')
      : end - duration[range];
  const until =
    range === 'custom' ? Date.parse(to + 'T00:00:00+05:30') + day : end;
  const span = until - start;
  if (!(span > 0 && span <= 31 * day)) return null;
  return {
    start,
    until,
    resolution:
      span <= 6 * 3600000
        ? '1m'
        : span <= day
          ? '5m'
          : span <= 7 * day
            ? '15m'
            : '1h',
  };
}

export async function readTrendHistory<Id extends string>(
  source: ProcessSource<Id>,
  params: string,
  signal: AbortSignal,
) {
  const query = new URLSearchParams(params);
  const samples: Samples<Id> = new Map();
  let demo: boolean | undefined;
  // 31 days at hourly resolution for six signals fits in ten pages.
  for (let page = 0; page < 10; page++) {
    const response = await apiFetch(
      '/api/v1/' + source.api + '/history?' + query,
      { signal },
    );
    if (!response.ok)
      throw new Error('History unavailable (' + response.status + ').');
    const result = source.parse(await response.json());
    if (page > 0 && demo !== result.isDemo)
      throw new Error('Data source changed. Refresh trends.');
    demo = result.isDemo;
    for (const row of result.records) {
      const points = samples.get(row.signal) ?? [];
      points.push([
        Date.parse(row.sampledAt),
        row.quality === 'good' ? toNumericProcessValue(row.value) : null,
      ]);
      samples.set(row.signal, points);
    }
    if (!result.nextCursor) return { samples, demo, partial: false };
    query.set('cursor', result.nextCursor);
  }
  return { samples, demo, partial: true };
}

export function appendReadings<Id extends string>(
  previous: Samples<Id>,
  ids: Id[],
  state: NonNullable<TrendState<Id>>,
) {
  const next: Samples<Id> = new Map();
  for (const id of ids) {
    const reading = state.signals[id];
    const points = previous.get(id) ?? [];
    if (!reading?.sampledAt) {
      next.set(id, points);
      continue;
    }
    const time = Date.parse(reading.sampledAt);
    const value = available(reading)
      ? toNumericProcessValue(reading.value)
      : null;
    const last = points.at(-1);
    if (last && last[0] >= time) {
      next.set(id, points);
      continue;
    }
    next.set(id, [...points.slice(-599), [time, value]]);
  }
  return next;
}

export function summarize(
  history: Point[] = [],
  recent: Point[] = [],
  start: number,
) {
  const merged = new Map(history);
  for (const [time, value] of recent) merged.set(time, value);
  const points = [...merged]
    .filter(([time]) => time >= start)
    .sort(([a], [b]) => a - b);
  const valid = points.filter(
    (p): p is [number, number] => p[1] !== null && Number.isFinite(p[1]),
  );
  const values = valid.map((p) => p[1]);
  const first = valid[0],
    last = valid.at(-1);
  return {
    points,
    count: valid.length,
    current: last?.[1] ?? null,
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
    avg: values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null,
    rate:
      first && last && last[0] > first[0]
        ? ((last[1] - first[1]) * 3600000) / (last[0] - first[0])
        : null,
  };
}
