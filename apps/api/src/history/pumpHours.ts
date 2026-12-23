import { z } from 'zod';
import {
  pumpLabel,
  isPumpRunSignal,
  type IntakeSignal,
  type PumpHoursRecord,
} from '@dbl-scada/contracts';
import {
  pumpState,
  type FeedbackRequest,
  type PumpEdge,
} from './pumpFeedback.js';

const DAY = 86_400_000;
const IST = 19_800_000;
const stamp = z
  .string()
  .datetime({ offset: true })
  .refine((s) => Number.isFinite(Date.parse(s)));
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const pumpHoursQuery = z
  .object({
    from: stamp,
    to: stamp,
    asOf: stamp.optional(),
    group: z.enum(['range', 'day', 'month', 'year']).default('range'),
    timeOfDayStart: time.optional(),
    timeOfDayEnd: time.optional(),
    order: z.enum(['asc', 'desc']).default('desc'),
    signal: z.string().max(96).refine(isPumpRunSignal).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    cursor: z
      .string()
      .regex(/^[1-9]\d{0,5}$/)
      .optional(),
    format: z.enum(['xlsx', 'csv']).optional(),
  })
  .strict()
  .refine((q) => {
    const duration = Date.parse(q.to) - Date.parse(q.from);
    return duration > 0 && duration <= 3660 * DAY;
  });
type Query = z.infer<typeof pumpHoursQuery>;
type Pump = Pick<PumpHoursRecord, 'signal' | 'label'>;
type Period = { start: number; end: number };

export function mappedPumps(
  plant: string,
  mapping: Partial<Record<string, string>>,
  allowed: Set<string> | null,
): Pump[] {
  return Object.keys(mapping)
    .filter(
      (signal) =>
        mapping[signal] &&
        isPumpRunSignal(signal) &&
        (!allowed || allowed.has(signal)),
    )
    .sort()
    .map((signal) => ({
      signal,
      label: pumpLabel(plant, signal),
    }));
}

function clockMs(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return (60 * h + m) * 60000;
}

// Match the Records filter's inclusive end minute and overnight shifts. Integrate
// the daily selection so even one long uninterrupted run is constant work.
function selectedClock(q: Query) {
  const a = clockMs(q.timeOfDayStart ?? '00:00');
  const b = clockMs(q.timeOfDayEnd ?? '23:59') + 60000;
  const overnight = a >= b;
  const perDay = (overnight ? DAY : 0) + b - a;
  return (at: number) => {
    const date = Math.floor((at + IST) / DAY);
    const time = at + IST - date * DAY;
    return (
      date * perDay +
      (overnight
        ? Math.min(time, b) + Math.max(0, time - a)
        : Math.max(0, Math.min(time, b) - a))
    );
  };
}

function periods(q: Query, asOf: number, clock: (ms: number) => number) {
  const end = Math.min(asOf, Date.parse(q.to));
  const result: Period[] = [];
  for (let start = Date.parse(q.from); start < end; ) {
    let next = end;
    if (q.group !== 'range') {
      const date = new Date(start + IST);
      date.setUTCHours(0, 0, 0, 0);
      if (q.group === 'day') date.setUTCDate(date.getUTCDate() + 1);
      if (q.group === 'month') date.setUTCMonth(date.getUTCMonth() + 1, 1);
      if (q.group === 'year')
        date.setUTCFullYear(date.getUTCFullYear() + 1, 0, 1);
      next = Math.min(end, date.getTime() - IST);
    }
    if (clock(next) > clock(start)) result.push({ start, end: next });
    start = next;
  }
  return q.order === 'desc' ? result.reverse() : result;
}

type Cell = Period &
  Pump & { running: number; stopped: number; starts: number };
type Source = {
  read: (
    request: FeedbackRequest,
  ) => AsyncIterable<PumpEdge> | Iterable<PumpEdge>;
  live: Partial<Record<string, IntakeSignal>>;
  persistedEveryMs: number;
  aborted: () => boolean;
};

// A fresh signal may finish the open interval up to the report snapshot.
// Three nominal five-second sends allow jitter around a retained heartbeat.
// A longer gap invalidates the entire unobserved span including its leading edge.
const JITTER = 15_000;
export function pumpHoursPlan(
  q: Query,
  pumps: Pump[],
  source: Source,
  now = Date.now(),
) {
  const asOf = Math.min(now, q.asOf ? Date.parse(q.asOf) : now);
  const clock = selectedClock(q);
  const windows = periods(q, asOf, clock);
  const selected = pumps.filter((p) => !q.signal || p.signal === q.signal);
  const count = selected.length * windows.length;
  const offset = Number(q.cursor ?? 0);
  const maxGap = source.persistedEveryMs + JITTER;
  const iso = (at: number) => new Date(at).toISOString();

  async function* records(all: boolean): AsyncGenerator<PumpHoursRecord> {
    const end = all ? count : Math.min(count, offset + q.limit);
    // Bound export working memory too. A block ends on a whole period, so no
    // large archive is read repeatedly for individual pumps from that period.
    const block = Math.max(1, selected.length) * 90;
    for (let base = all ? 0 : offset; base < end; base += block) {
      const rows: Cell[] = [];
      const byPump = new Map<string, Cell[]>();
      for (let i = base; i < Math.min(base + block, end); i++) {
        const period = windows[Math.floor(i / selected.length)];
        const pump = selected[i % selected.length];
        const row = { ...period, ...pump, running: 0, stopped: 0, starts: 0 };
        rows.push(row);
        if (!byPump.has(pump.signal)) byPump.set(pump.signal, []);
        byPump.get(pump.signal)!.push(row);
      }
      if (q.order === 'desc')
        for (const cells of byPump.values()) cells.reverse();
      const first = rows[0],
        last = rows[rows.length - 1];
      const lo = Math.min(first.start, last.start);
      const hi = Math.max(first.end, last.end);
      const previous = new Map<string, PumpEdge>();
      const index = new Map<string, number>();
      function apply(edge: PumpEdge) {
        const prev = previous.get(edge.signal);
        if (prev && prev.at >= edge.at) return;
        previous.set(edge.signal, edge);
        if (
          !prev ||
          prev.on === null ||
          !(edge.continuous ?? edge.at - prev.at <= maxGap)
        )
          return;
        const cells = byPump.get(edge.signal)!;
        let i = index.get(edge.signal) ?? 0;
        for (; i < cells.length; i++) {
          const cell = cells[i];
          if (cell.start > edge.at) break;
          const from = Math.max(cell.start, prev.at),
            to = Math.min(cell.end, edge.at);
          if (to > from)
            cell[prev.on ? 'running' : 'stopped'] += clock(to) - clock(from);
          // A start is an observed OFF -> ON edge, never an initial ON or a
          // carried state at midnight. The right boundary belongs to the next row.
          if (
            !prev.on &&
            edge.on &&
            edge.at < cell.end &&
            clock(edge.at + 1) > clock(edge.at)
          )
            cell.starts++;
          if (cell.end > edge.at) break;
        }
        index.set(edge.signal, i);
      }
      const samples = source.read({
        ids: [...byPump.keys()],
        from: lo - maxGap,
        through: Math.min(now, hi + maxGap),
        maxGap,
        aborted: source.aborted,
      });
      for await (const edge of samples) apply(edge);
      for (const [signal, prev] of previous) {
        const live = source.live[signal];
        const at = live?.sampledAt ? Date.parse(live.sampledAt) : NaN;
        if (
          prev.on !== null &&
          prev.at < hi &&
          live &&
          (live.status === 'LIVE' || live.status === 'DEMO') &&
          at >= prev.at &&
          at - prev.at <= maxGap &&
          now - at >= 0 &&
          now - at <= JITTER &&
          pumpState(live) === prev.on
        ) {
          apply({ signal, at: hi, on: prev.on });
        }
      }
      for (const row of rows) {
        const known = row.running + row.stopped;
        yield {
          signal: row.signal,
          label: row.label,
          periodStart: iso(row.start),
          periodEnd: iso(row.end),
          runningMs: known ? row.running : null,
          stoppedMs: known ? row.stopped : null,
          gapMs: clock(row.end) - clock(row.start) - known,
          starts: known || row.starts ? row.starts : null,
        };
      }
    }
  }
  return {
    asOf: iso(asOf),
    records,
    count,
    nextCursor: offset + q.limit < count ? String(offset + q.limit) : null,
  };
}
