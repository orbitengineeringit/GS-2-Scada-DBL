import { ProcessTrips } from '../alarms/processTrips.js';
import {
  memoryPumpEdges,
  postgresPumpEdges,
  type FeedbackRequest,
} from './pumpFeedback.js';
import { z } from 'zod';
import {
  SensorQualitySchema,
  type ProcessSummary,
  HistoryResolutionSchema,
  IpsSignalIdSchema,
  IpsRecordSchema,
  type IpsRecord,
  IntakeSignalIdSchema,
  IntakeRecordSchema,
  WtpRecordSchema,
  WtpSignalIdSchema,
  normalizeProcessStoredValue,
  toProcessNumericValue,
  type WtpRecord,
  type IntakeRecord,
} from '@dbl-scada/contracts';
import { scadaDb } from '../storage/db.js';
import { env } from '../config/env.js';

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const timestamp = z.string().datetime({ offset: true });
function processQuerySchema(
  signalSchema:
    | typeof IntakeSignalIdSchema
    | typeof WtpSignalIdSchema
    | typeof IpsSignalIdSchema,
) {
  const cursorSchema = z
    .string()
    .max(90)
    .refine((raw) => {
      const [date, signal, ...rest] = raw.split('|');
      return (
        rest.length === 0 &&
        timestamp.safeParse(date).success &&
        signalSchema.safeParse(signal).success
      );
    });
  return z
    .object({
      from: timestamp.optional(),
      to: timestamp.optional(),
      resolution: HistoryResolutionSchema.default('raw'),
      signal: signalSchema.optional(),
      signals: z
        .string()
        .max(6000)
        .transform((s) => s.split(','))
        .pipe(z.array(signalSchema).min(1).max(256))
        .optional(),
      timeOfDayStart: clock.optional(),
      timeOfDayEnd: clock.optional(),
      order: z.enum(['asc', 'desc']).optional(),
      quality: SensorQualitySchema.optional(),
      summary: z.literal('1').optional(),
      layout: z.literal('wide').optional(),
      format: z.enum(['xlsx', 'csv']).optional(),
      cursor: cursorSchema.optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    })
    .strict()
    .refine(
      (q) =>
        !q.layout ||
        (q.signal
          ? !q.signals
          : !!q.signals && new Set(q.signals).size === q.signals.length),
      'A wide report needs an ordered selection of distinct columns',
    );
}
export const intakeQuerySchema = processQuerySchema(IntakeSignalIdSchema);
export const ipsQuerySchema = processQuerySchema(IpsSignalIdSchema);
export const wtpQuerySchema = processQuerySchema(WtpSignalIdSchema);
type Query = z.infer<typeof intakeQuerySchema>;
const SECONDS = {
  raw: 0,
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '1d': 86400,
};

export function resolveIntakeBounds(query: Query, now = Date.now()) {
  const offset = 19_800_000;
  const start = Math.floor((now + offset) / 86_400_000) * 86_400_000 - offset;
  const from = query.from ? Date.parse(query.from) : start;
  const to = query.to ? Date.parse(query.to) : now + 1;
  const maxDays = query.resolution === '1d' ? 3660 : 31;
  if (to <= from || to - from > maxDays * 86_400_000)
    throw new Error('Use daily resolution above 31 days (maximum 3660 days)');
  return {
    ...query,
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
  };
}
type BoundedQuery = ReturnType<typeof resolveIntakeBounds>;

/** Bounded development history. Demo records never enter Postgres or its replay spool. */
const MAX_RETRY_RECORDS = 10_000;
const HARD_MAX_RETRY_RECORDS = 20_000;
const SATURATION_WARN_INTERVAL_MS = 30_000;

const IST_OFFSET_MS = 19_800_000;
const COMPACT_BUCKET_UPSERT_CONCURRENCY = 4;

class CompactFallbackSignal extends Error {
  constructor() {
    super('Fallback to EAV observations');
  }
}

function isProcessStateSignal(signal: string, value: unknown): boolean {
  return (
    typeof value === 'boolean' ||
    signal.endsWith('_run') ||
    signal.endsWith('_trip')
  );
}

export class ProcessHistory<R extends IntakeRecord | WtpRecord | IpsRecord> {
  constructor(
    private process:
      | 'intake'
      | 'wtp'
      | 'ips01'
      | 'ips03'
      | 'ips06'
      | 'ips08'
      | 'ips04'
      | 'ips071'
      | 'ips12'
      | 'ips17'
      | 'ips18'
      | 'ips20',
    private recordSchema: z.ZodType<R>,
    private readonly persistIntervalOverrideMs?: number,
  ) {
    this.trips = new ProcessTrips(process);
  }
  readonly trips: ProcessTrips;
  private memory: R[] = [];
  private demoMemory: R[] = [];
  private retryQueue: R[][] = [];
  private queuedRecordCount = 0;
  private flushing: Promise<boolean> | null = null;
  private retryAttempts = 0;
  private backoffTimer: NodeJS.Timeout | null = null;
  private lastSaturationWarnAt = 0;
  private queuedState = new Map<
    string,
    { sampledMs: number; value: R['value']; quality: R['quality'] }
  >();
  private lastPersisted = new Map<
    string,
    { sampledMs: number; value: R['value']; quality: R['quality'] }
  >();

  getRetryQueueSize(): number {
    return this.queuedRecordCount;
  }

  hasPendingWrites(): boolean {
    return (
      this.queuedRecordCount > 0 ||
      this.flushing !== null ||
      this.backoffTimer !== null
    );
  }

  getLastPersisted(
    signal: string,
  ):
    | { sampledMs: number; value: R['value']; quality: R['quality'] }
    | undefined {
    const entry = this.lastPersisted.get(signal);
    return entry ? { ...entry } : undefined;
  }

  private warnSaturation(message: string): void {
    const now = Date.now();
    if (now - this.lastSaturationWarnAt >= SATURATION_WARN_INTERVAL_MS) {
      this.lastSaturationWarnAt = now;
      console.error(`[ProcessHistory][${this.process}] ${message}`);
    }
  }

  private commitPersistedState(records: R[]): void {
    for (const r of records) {
      const parsedMs = Date.parse(r.sampledAt);
      const currentMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
      const prev = this.lastPersisted.get(r.signal);
      if (!prev || currentMs >= prev.sampledMs) {
        this.lastPersisted.set(r.signal, {
          sampledMs: currentMs,
          value: r.value,
          quality: r.quality,
        });
      }
    }
  }

  private compactRetryQueue(): void {
    if (this.queuedRecordCount <= MAX_RETRY_RECORDS) return;
    // Walk newest -> oldest keeping the latest analog sample per (signal, quality).
    // NEVER drop _run, _trip, boolean, or quality transitions during analog compaction.
    const latestAnalogBySignalQuality = new Set<string>();
    const keptBatches: R[][] = new Array(this.retryQueue.length);
    let keptCount = 0;
    let compacted = 0;

    for (let i = this.retryQueue.length - 1; i >= 0; i--) {
      const batch = this.retryQueue[i];
      const nextBatch: R[] = [];
      for (let j = batch.length - 1; j >= 0; j--) {
        const r = batch[j];
        if (isProcessStateSignal(r.signal, r.value)) {
          nextBatch.push(r);
          continue;
        }
        const key = `${r.signal}\0${r.quality}`;
        if (!latestAnalogBySignalQuality.has(key)) {
          latestAnalogBySignalQuality.add(key);
          nextBatch.push(r);
        } else {
          compacted++;
        }
      }
      nextBatch.reverse();
      keptBatches[i] = nextBatch;
      keptCount += nextBatch.length;
    }

    if (compacted > 0) {
      this.retryQueue = keptBatches.filter((b) => b.length > 0);
      this.queuedRecordCount = keptCount;
      this.warnSaturation(
        `Retry queue saturated; compacted ${compacted} superseded analog samples (retained=${this.queuedRecordCount})`,
      );
    }

    // Hard OOM guard if state/quality transitions alone exceed the container safety ceiling
    while (
      this.queuedRecordCount > HARD_MAX_RETRY_RECORDS &&
      this.retryQueue.length > 0
    ) {
      const dropped = this.retryQueue.shift()!;
      this.queuedRecordCount -= dropped.length;
      this.warnSaturation(
        `Retry queue exceeded hard ceiling (${HARD_MAX_RETRY_RECORDS}); dropped oldest batch of ${dropped.length} records to prevent OOM`,
      );
    }
  }

  private scheduleBackoffFlush(): void {
    if (this.backoffTimer) return;
    const delayMs = Math.min(
      30_000,
      500 * 2 ** Math.min(this.retryAttempts - 1, 6),
    );
    this.backoffTimer = setTimeout(() => {
      this.backoffTimer = null;
      this.startFlushIfIdle();
    }, delayMs);
    this.backoffTimer.unref();
  }

  private startFlushIfIdle(): void {
    if (this.flushing || this.backoffTimer || this.retryQueue.length === 0) {
      return;
    }
    const run = this.runFlushLoop();
    this.flushing = run;
    void run.finally(() => {
      if (this.flushing === run) {
        this.flushing = null;
      }
    });
  }

  private async dualWriteCompact(batch: R[]): Promise<void> {
    if (!env.PROCESS_DUAL_WRITE_COMPACT || !scadaDb.hasCompactProcessTables() || !batch.length) {
      return;
    }
    try {
      const buckets = new Map<
        string,
        {
          payload: Record<string, unknown>;
          qualityMap: Record<string, string>;
          timestamps: Set<string>;
        }
      >();
      const stateEvents: Array<{
        stationId: string;
        sampledAt: string;
        signal: string;
        value: unknown;
        quality: string;
      }> = [];

      const lastSeen = new Map<
        string,
        { value: R['value']; quality: R['quality'] }
      >();

      for (const r of batch) {
        const d = new Date(r.sampledAt);
        if (!Number.isFinite(d.getTime())) continue;
        d.setUTCSeconds(0, 0);
        const bucketIso = d.toISOString();
        let entry = buckets.get(bucketIso);
        if (!entry) {
          entry = {
            payload: {},
            qualityMap: {},
            timestamps: new Set<string>(),
          };
          buckets.set(bucketIso, entry);
        }
        entry.payload[r.signal] = r.value;
        entry.qualityMap[r.signal] = r.quality;
        entry.timestamps.add(r.sampledAt);

        if (isProcessStateSignal(r.signal, r.value)) {
          const prev = lastSeen.has(r.signal)
            ? lastSeen.get(r.signal)
            : this.lastPersisted.get(r.signal);
          if (!prev || prev.value !== r.value || prev.quality !== r.quality) {
            stateEvents.push({
              stationId: this.process,
              sampledAt: r.sampledAt,
              signal: r.signal,
              value: r.value,
              quality: r.quality,
            });
            lastSeen.set(r.signal, { value: r.value, quality: r.quality });
          }
        }
      }

      const bucketEntries = Array.from(buckets.entries());
      if (bucketEntries.length === 1) {
        const [bucketIso, entry] = bucketEntries[0];
        await scadaDb.upsertProcessMinuteSnapshot(
          this.process,
          bucketIso,
          entry.payload,
          entry.qualityMap,
          Math.max(1, entry.timestamps.size),
        );
      } else {
        for (
          let i = 0;
          i < bucketEntries.length;
          i += COMPACT_BUCKET_UPSERT_CONCURRENCY
        ) {
          const chunk = bucketEntries.slice(
            i,
            i + COMPACT_BUCKET_UPSERT_CONCURRENCY,
          );
          await Promise.all(
            chunk.map(([bucketIso, entry]) =>
              scadaDb.upsertProcessMinuteSnapshot(
                this.process,
                bucketIso,
                entry.payload,
                entry.qualityMap,
                Math.max(1, entry.timestamps.size),
              ),
            ),
          );
        }
      }

      if (stateEvents.length > 0) {
        await scadaDb.insertProcessStateEvents(stateEvents);
      }
    } catch (err) {
      this.warnSaturation(
        `Non-fatal compact dual-write skipped: ${(err as Error).message}`,
      );
    }
  }

  private async runFlushLoop(): Promise<boolean> {
    let hadFailure = false;
    while (this.retryQueue.length > 0) {
      const batch = this.retryQueue.shift()!;
      this.queuedRecordCount -= batch.length;

      let persisted = false;
      try {
        const result = await scadaDb.saveProcessBatch(this.process, batch);
        persisted = result !== false;
      } catch (err) {
        persisted = false;
        this.warnSaturation(
          `Unexpected saveProcessBatch error: ${(err as Error).message}`,
        );
      }

      if (persisted) {
        this.retryAttempts = 0;
        await this.dualWriteCompact(batch);
        this.commitPersistedState(batch);
        if (this.retryQueue.length === 0) {
          this.queuedState.clear();
        }
      } else {
        this.retryQueue.unshift(batch);
        this.queuedRecordCount += batch.length;
        this.retryAttempts += 1;
        hadFailure = true;
        this.compactRetryQueue();
        this.scheduleBackoffFlush();
        break;
      }
    }
    return hadFailure;
  }

  async drain(): Promise<void> {
    if (!this.hasPendingWrites()) {
      return;
    }
    const clearedBackoff = this.backoffTimer !== null;
    if (this.backoffTimer) {
      clearTimeout(this.backoffTimer);
      this.backoffTimer = null;
    }
    let activeFailed = false;
    if (this.flushing) {
      activeFailed = await this.flushing;
    }
    if (
      this.retryQueue.length > 0 &&
      (!activeFailed || clearedBackoff) &&
      !this.flushing
    ) {
      const run = this.runFlushLoop();
      this.flushing = run;
      try {
        await run;
      } finally {
        if (this.flushing === run) {
          this.flushing = null;
        }
      }
    }
  }

  private selectRecordsForPersistence(records: R[], intervalMs: number): R[] {
    const out: R[] = [];
    const nullHeartbeatMs = Math.max(intervalMs, 900_000);
    for (const r of records) {
      const sampledMs = Date.parse(r.sampledAt);
      const prev =
        this.queuedState.get(r.signal) ?? this.lastPersisted.get(r.signal);
      if (!prev) {
        out.push(r);
        this.queuedState.set(r.signal, {
          sampledMs: Number.isFinite(sampledMs) ? sampledMs : Date.now(),
          value: r.value,
          quality: r.quality,
        });
        continue;
      }
      const currentMs = Number.isFinite(sampledMs) ? sampledMs : prev.sampledMs;
      const elapsed = currentMs - prev.sampledMs;
      const isStateSignal = isProcessStateSignal(r.signal, r.value);
      const valueChanged = r.value !== prev.value;
      const qualityChanged = r.quality !== prev.quality;
      const isNullOrMissing = r.value === null || r.quality === 'missing';
      const shouldPersist =
        (isStateSignal && (valueChanged || qualityChanged)) ||
        qualityChanged ||
        (!isNullOrMissing && elapsed >= intervalMs) ||
        (isNullOrMissing && elapsed >= nullHeartbeatMs);
      if (shouldPersist) {
        out.push(r);
        if (currentMs >= prev.sampledMs) {
          this.queuedState.set(r.signal, {
            sampledMs: currentMs,
            value: r.value,
            quality: r.quality,
          });
        }
      }
    }
    return out;
  }

  append(records: R[], demo: boolean) {
    if (!records.length) return;
    this.trips.append(records, demo);
    const normalized = records.map((r) => ({
      ...r,
      value: normalizeProcessStoredValue(r.signal, r.value),
    })) as R[];
    if (demo || env.STORAGE_MODE === 'memory') {
      const target = demo ? this.demoMemory : this.memory;
      target.push(...normalized);
      if (target.length > 24_000) target.splice(0, target.length - 24_000);
      return;
    }
    const persistIntervalMs =
      this.persistIntervalOverrideMs ??
      (env.NODE_ENV === 'test' &&
      process.env.PROCESS_PERSIST_INTERVAL_MS === undefined
        ? 0
        : env.PROCESS_PERSIST_INTERVAL_MS);
    const batch =
      persistIntervalMs > 0
        ? this.selectRecordsForPersistence(normalized, persistIntervalMs)
        : normalized;
    if (!batch.length) return;
    this.retryQueue.push(batch);
    this.queuedRecordCount += batch.length;
    if (this.queuedRecordCount > MAX_RETRY_RECORDS) {
      this.compactRetryQueue();
    }
    this.startFlushIfIdle();
  }

  pumpEdges(request: FeedbackRequest, demo: boolean) {
    if (demo || env.STORAGE_MODE === 'memory') {
      return memoryPumpEdges(demo ? this.demoMemory : this.memory, request);
    }
    return postgresPumpEdges(this.process, request);
  }

  private buildSql(query: BoundedQuery, tripsOnly: boolean) {
    const step = SECONDS[query.resolution];
    const start = query.timeOfDayStart ?? '00:00';
    const end = query.timeOfDayEnd ?? '23:59';
    const ids = query.signal ? [query.signal] : query.signals;
    const timeBucket = step
      ? `date_bin(interval '${step} seconds', sampled_at, timestamptz '2000-01-01 00:00:00+05:30')`
      : 'sampled_at';
    const minute = "to_char(sampled_at AT TIME ZONE 'Asia/Kolkata','HH24:MI')";
    const hours =
      !query.timeOfDayStart && !query.timeOfDayEnd
        ? 'TRUE'
        : start <= end
          ? minute + ' BETWEEN $5 AND $6'
          : '(' + minute + ' >= $5 OR ' + minute + ' <= $6)';
    const normalizeValueSql = (col: string, sigCol: string) =>
      `CASE WHEN right(${sigCol},4)='_run' THEN CASE WHEN ${col}='true'::jsonb THEN '"ON"'::jsonb WHEN ${col}='false'::jsonb THEN '"OFF"'::jsonb ELSE ${col} END ELSE ${col} END`;
    const base = `SELECT sampled_at,signal,${normalizeValueSql('value', 'signal')} AS value,quality,${timeBucket} AS bucket FROM ${this.process}_observations
      WHERE sampled_at >= $1 AND sampled_at < $2 AND ($3::text[] IS NULL OR signal=ANY($3))
        AND ($4::boolean = false OR (right(signal,5)='_trip' AND value='true'::jsonb AND quality='good'))
        AND ($5::text IS NULL AND $6::text IS NULL OR ${hours})`;
    const latest = step
      ? 'SELECT DISTINCT ON(bucket,signal) * FROM base ORDER BY bucket,signal,sampled_at DESC'
      : 'SELECT * FROM base';
    // Seek the last observation per IST bucket using (signal, sampled_at).
    // Discover sparse archive keys via index skips, including retired signals.
    const table = this.process + '_observations';
    const daily = step === 86400;
    const indexed =
      !tripsOnly &&
      (daily || (step >= 60 && !query.timeOfDayStart && !query.timeOfDayEnd));
    const dayWindow =
      !daily || (start === '00:00' && end === '23:59')
        ? 'TRUE'
        : start <= end
          ? "sampled_at >= d.bucket + ($5::text::time - time '00:00') AND sampled_at < d.bucket + ($6::text::time - time '00:00') + interval '1 minute'"
          : "(sampled_at >= d.bucket + ($5::text::time - time '00:00') OR sampled_at < d.bucket + ($6::text::time - time '00:00') + interval '1 minute')";
    const archive = `WITH RECURSIVE keys(signal) AS (
      (SELECT signal FROM ${table} ORDER BY signal LIMIT 1)
      UNION ALL
      SELECT n.signal FROM keys k CROSS JOIN LATERAL
        (SELECT signal FROM ${table} WHERE signal > k.signal ORDER BY signal LIMIT 1) n
    ), bounds AS (
      SELECT CASE WHEN mn IS NOT NULL THEN greatest($1::timestamptz, mn) END AS lo,
             CASE WHEN mx IS NOT NULL THEN least($2::timestamptz - interval '1 microsecond', mx) END AS hi
      FROM (
        SELECT (SELECT min(sampled_at) FROM ${table} WHERE sampled_at >= $1 AND sampled_at < $2) AS mn,
               (SELECT max(sampled_at) FROM ${table} WHERE sampled_at >= $1 AND sampled_at < $2) AS mx
      ) b
    ), latest AS (
      SELECT d.bucket,k.signal,${normalizeValueSql('r.value', 'k.signal')} AS value,r.quality FROM bounds
      CROSS JOIN LATERAL generate_series(
        date_bin(interval '${step} seconds', lo, timestamptz '2000-01-01 00:00:00+05:30'),
        hi, interval '${step} seconds') d(bucket)
      CROSS JOIN keys k
      CROSS JOIN LATERAL (
        SELECT value,quality FROM ${table} WHERE signal=k.signal
        AND sampled_at >= greatest(d.bucket,$1::timestamptz)
        AND sampled_at < least(d.bucket + interval '${step} seconds',$2::timestamptz)
        AND ${dayWindow}
        ORDER BY sampled_at DESC LIMIT 1
      ) r
      WHERE ($3::text[] IS NULL OR k.signal=ANY($3)) AND NOT $4::boolean
        AND $5::text IS NOT NULL AND $6::text IS NOT NULL
    ), filtered AS (SELECT * FROM latest WHERE $7::text IS NULL OR quality=$7)`;
    const cte = indexed
      ? archive
      : `WITH base AS (${base}), latest AS (${latest}), filtered AS
      (SELECT * FROM latest WHERE $7::text IS NULL OR quality=$7)`;
    const args = [
      query.from,
      query.to,
      ids ?? null,
      tripsOnly,
      start,
      end,
      query.quality ?? null,
    ];
    return { cte, args };
  }

  private canUseCompactSnapshots(
    query: BoundedQuery,
    demo: boolean,
    tripsOnly: boolean,
  ): boolean {
    if (
      demo ||
      tripsOnly ||
      env.STORAGE_MODE === 'memory' ||
      !scadaDb.hasCompactProcessTables()
    ) {
      return false;
    }
    const step = SECONDS[query.resolution];
    if (step < 60) return false;
    const fromMs = Date.parse(query.from);
    const toMs = Date.parse(query.to);
    if (
      !Number.isFinite(fromMs) ||
      !Number.isFinite(toMs) ||
      fromMs % 60_000 !== 0
    ) {
      return false;
    }
    // Accept minute-aligned exclusive bounds or live "Today" bounds ending near now.
    if (toMs % 60_000 !== 0 && toMs < Date.now() - 120_000) {
      return false;
    }
    return true;
  }

  private buildCompactSql(
    query: BoundedQuery,
    ascending: boolean,
    wide: boolean,
    pushCursor: boolean,
  ) {
    const step = SECONDS[query.resolution];
    const ids = query.signal ? [query.signal] : query.signals;
    const start = query.timeOfDayStart ?? '00:00';
    const end = query.timeOfDayEnd ?? '23:59';
    const hasTimeWindow = Boolean(query.timeOfDayStart || query.timeOfDayEnd);
    const minute =
      "to_char(s.bucket_at AT TIME ZONE 'Asia/Kolkata','HH24:MI')";
    const args: unknown[] = [this.process, query.from, query.to];
    let whereSql =
      's.station_id = $1 AND s.bucket_at >= $2 AND s.bucket_at < $3';

    if (pushCursor && query.cursor) {
      const [cursorDate] = query.cursor.split('|');
      const cursorMs = Date.parse(cursorDate);
      if (Number.isFinite(cursorMs)) {
        if (ascending) {
          const boundMs = wide ? cursorMs + step * 1000 : cursorMs;
          whereSql += ` AND s.bucket_at >= $${args.push(new Date(boundMs).toISOString())}`;
        } else {
          const boundMs = wide ? cursorMs : cursorMs + step * 1000;
          whereSql += ` AND s.bucket_at < $${args.push(new Date(boundMs).toISOString())}`;
        }
      }
    }

    if (hasTimeWindow) {
      const sIdx = args.push(start);
      const eIdx = args.push(end);
      whereSql +=
        start <= end
          ? ` AND ${minute} BETWEEN $${sIdx} AND $${eIdx}`
          : ` AND (${minute} >= $${sIdx} OR ${minute} <= $${eIdx})`;
    }

    let selectCols: string;
    if (ids && ids.length > 0) {
      const idsIdx = args.push(ids);
      whereSql += ` AND s.payload ?| $${idsIdx}::text[]`;
      selectCols = `s.bucket_at,
        (SELECT jsonb_object_agg(k, s.payload -> k) FROM unnest($${idsIdx}::text[]) AS k WHERE s.payload ? k) AS payload,
        (SELECT jsonb_object_agg(k, s.quality_map -> k) FROM unnest($${idsIdx}::text[]) AS k WHERE s.quality_map ? k) AS quality_map,
        (s.quality_map IS NOT NULL) AS has_quality_map`;
    } else {
      whereSql += " AND s.payload <> '{}'::jsonb";
      selectCols =
        's.bucket_at, s.payload, s.quality_map, (s.quality_map IS NOT NULL) AS has_quality_map';
    }

    const sql = `SELECT ${selectCols}
      FROM public.process_minute_snapshots s
      WHERE ${whereSql}
      ORDER BY s.bucket_at ${ascending ? 'ASC' : 'DESC'}`;
    return { sql, args, hasIds: Boolean(ids && ids.length > 0) };
  }

  private flushCompactBucket(
    bucketIso: string,
    bucketMap: Map<string, { value: unknown; quality: string }>,
    qualityFilter: BoundedQuery['quality'],
  ): R[] {
    const keys = Array.from(bucketMap.keys()).sort();
    const out: R[] = [];
    for (const sig of keys) {
      const entry = bucketMap.get(sig)!;
      if (qualityFilter && entry.quality !== qualityFilter) continue;
      const rawVal = entry.value;
      if (
        rawVal !== null &&
        typeof rawVal !== 'number' &&
        typeof rawVal !== 'boolean' &&
        rawVal !== 'ON' &&
        rawVal !== 'OFF'
      ) {
        throw new CompactFallbackSignal();
      }
      const normalizedVal = normalizeProcessStoredValue(sig, rawVal);
      const parsed = this.recordSchema.safeParse({
        sampledAt: bucketIso,
        signal: sig,
        value: normalizedVal,
        quality: entry.quality,
      });
      if (!parsed.success) {
        throw new CompactFallbackSignal();
      }
      out.push(parsed.data);
    }
    bucketMap.clear();
    return out;
  }

  private mergeCompactSnapshotRow(
    row: Record<string, unknown>,
    ascending: boolean,
    bucketMap: Map<string, { value: unknown; quality: string }>,
  ): void {
    if (row.has_quality_map === false) {
      throw new CompactFallbackSignal();
    }
    const payload = row.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return;
    }
    const qMap =
      row.quality_map &&
      typeof row.quality_map === 'object' &&
      !Array.isArray(row.quality_map)
        ? (row.quality_map as Record<string, unknown>)
        : {};
    for (const sig of Object.keys(payload)) {
      if (ascending || !bucketMap.has(sig)) {
        const rawQ = Object.prototype.hasOwnProperty.call(qMap, sig)
          ? qMap[sig]
          : undefined;
        const quality = typeof rawQ === 'string' ? rawQ : 'missing';
        bucketMap.set(sig, {
          value: (payload as Record<string, unknown>)[sig],
          quality,
        });
      }
    }
  }

  private async *exportRowsCompact(query: BoundedQuery): AsyncGenerator<R> {
    const step = SECONDS[query.resolution];
    const stepMs = step * 1000;
    const ascending = query.order === 'asc';
    const { sql, args, hasIds } = this.buildCompactSql(
      query,
      ascending,
      false,
      false,
    );
    const fetchSize = hasIds ? 2000 : 250;
    const alignBucketIso = (ms: number) =>
      new Date(
        Math.floor((ms + IST_OFFSET_MS) / stepMs) * stepMs - IST_OFFSET_MS,
      ).toISOString();

    const client = await scadaDb.getReadPool().connect();
    let discard = false;
    try {
      await client.query('BEGIN READ ONLY');
      await client.query(
        "SET LOCAL idle_in_transaction_session_timeout = '60s'",
      );
      await client.query("SET LOCAL statement_timeout = '120000'");
      await client.query(
        'DECLARE compact_report_rows NO SCROLL CURSOR FOR ' + sql,
        args,
      );

      let currentBucketIso: string | null = null;
      const bucketMap = new Map<string, { value: unknown; quality: string }>();

      for (;;) {
        const page = await client.query(
          `FETCH FORWARD ${fetchSize} FROM compact_report_rows`,
        );
        for (const rawRow of page.rows as Array<Record<string, unknown>>) {
          const snapMs = new Date(rawRow.bucket_at as string | Date).getTime();
          if (!Number.isFinite(snapMs)) throw new CompactFallbackSignal();
          const bucketIso = alignBucketIso(snapMs);
          if (currentBucketIso !== null && bucketIso !== currentBucketIso) {
            yield* this.flushCompactBucket(
              currentBucketIso,
              bucketMap,
              query.quality,
            );
          }
          currentBucketIso = bucketIso;
          this.mergeCompactSnapshotRow(rawRow, ascending, bucketMap);
        }
        if (page.rows.length < fetchSize) break;
      }
      if (currentBucketIso !== null && bucketMap.size > 0) {
        yield* this.flushCompactBucket(
          currentBucketIso,
          bucketMap,
          query.quality,
        );
      }
    } finally {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      client.release(discard);
    }
  }

  private async readCompact(
    query: BoundedQuery,
    fetchLimit: number,
    pageSize: number,
    wide: boolean,
  ): Promise<{ rows: R[]; summary?: ProcessSummary[] } | null> {
    const step = SECONDS[query.resolution];
    const stepMs = step * 1000;
    const ascending = query.order === 'asc';
    const [cursorDate, cursorId] = query.cursor?.split('|') ?? [];
    const { sql, args, hasIds } = this.buildCompactSql(
      query,
      ascending,
      wide,
      !query.summary,
    );
    const alignBucketIso = (ms: number) =>
      new Date(
        Math.floor((ms + IST_OFFSET_MS) / stepMs) * stepMs - IST_OFFSET_MS,
      ).toISOString();

    const collected: R[] = [];
    const statsMap = query.summary ? new Map<string, ProcessSummary>() : null;
    const numericCounts = query.summary ? new Map<string, number>() : null;
    let currentBucketIso: string | null = null;
    const bucketMap = new Map<string, { value: unknown; quality: string }>();

    const consumeBucket = (bucketIso: string): boolean => {
      const records = this.flushCompactBucket(
        bucketIso,
        bucketMap,
        query.quality,
      );
      for (const rec of records) {
        if (statsMap && numericCounts) {
          const s: ProcessSummary = statsMap.get(rec.signal) ?? {
            signal: rec.signal,
            count: 0,
            valid: 0,
            minimum: null,
            maximum: null,
            latest: null,
            average: null,
          };
          s.count++;
          if (ascending || s.count === 1) {
            s.latest = rec.quality === 'good' ? rec.value : null;
          }
          if (rec.quality === 'good' && rec.value !== null) {
            s.valid++;
            const num = toProcessNumericValue(rec.value);
            if (num !== null) {
              const nCount = (numericCounts.get(rec.signal) ?? 0) + 1;
              numericCounts.set(rec.signal, nCount);
              s.average = (s.average ?? 0) + (num - (s.average ?? 0)) / nCount;
              s.minimum = Math.min(s.minimum ?? num, num);
              s.maximum = Math.max(s.maximum ?? num, num);
            }
          }
          statsMap.set(rec.signal, s);
        }
        if (collected.length < fetchLimit) {
          const passesCursor =
            !cursorDate ||
            (ascending
              ? rec.sampledAt > cursorDate
              : rec.sampledAt < cursorDate) ||
            (!wide && rec.sampledAt === cursorDate && rec.signal > cursorId);
          if (passesCursor) {
            collected.push(rec);
          }
        }
      }
      return !statsMap && collected.length >= fetchLimit;
    };

    const consumeRows = (snapRows: Array<Record<string, unknown>>): boolean => {
      for (const rawRow of snapRows) {
        const snapMs = new Date(rawRow.bucket_at as string | Date).getTime();
        if (!Number.isFinite(snapMs)) throw new CompactFallbackSignal();
        const bucketIso = alignBucketIso(snapMs);
        if (currentBucketIso !== null && bucketIso !== currentBucketIso) {
          if (consumeBucket(currentBucketIso)) return true;
        }
        currentBucketIso = bucketIso;
        this.mergeCompactSnapshotRow(rawRow, ascending, bucketMap);
      }
      return false;
    };

    // Single-round-trip fast path for 1m history reads without summary/quality filters
    if (step === 60 && !query.summary && !query.quality) {
      const snapLimit = (wide ? pageSize : fetchLimit) + (query.cursor ? 2 : 1);
      const fastSql = `${sql} LIMIT $${args.push(snapLimit)}`;
      const res = await scadaDb.getReadPool().query(fastSql, args);
      if (res.rows.length === 0 && !query.cursor) {
        return null;
      }
      const done = consumeRows(res.rows as Array<Record<string, unknown>>);
      if (!done && currentBucketIso !== null && bucketMap.size > 0) {
        consumeBucket(currentBucketIso);
      }
      if (collected.length === 0 && !query.cursor) {
        return null;
      }
      return { rows: collected };
    }

    const fetchSize = hasIds ? 500 : query.summary ? 250 : 100;
    const client = await scadaDb.getReadPool().connect();
    let discard = false;
    let sawAnyRow = false;
    try {
      await client.query('BEGIN READ ONLY');
      await client.query("SET LOCAL statement_timeout = '30000'");
      await client.query(
        'DECLARE compact_read_rows NO SCROLL CURSOR FOR ' + sql,
        args,
      );
      let done = false;
      for (;;) {
        const page = await client.query(
          `FETCH FORWARD ${fetchSize} FROM compact_read_rows`,
        );
        if (page.rows.length > 0) sawAnyRow = true;
        done = consumeRows(page.rows as Array<Record<string, unknown>>);
        if (done || page.rows.length < fetchSize) break;
      }
      if (!done && currentBucketIso !== null && bucketMap.size > 0) {
        consumeBucket(currentBucketIso);
      }
    } finally {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      client.release(discard);
    }

    if ((!sawAnyRow || collected.length === 0) && !query.cursor) {
      return null;
    }
    return {
      rows: collected,
      summary: statsMap ? Array.from(statsMap.values()) : undefined,
    };
  }

  // Keep a consistent snapshot for the whole download and never re-sort the
  // full archive for each page. Release the connection on client abort too.
  async *exportRows(
    query: BoundedQuery,
    demo: boolean,
    tripsOnly: boolean,
  ): AsyncGenerator<R> {
    if (demo || env.STORAGE_MODE === 'memory') {
      let cursor: string | undefined;
      do {
        const page = await this.read({ ...query, cursor }, demo, tripsOnly);
        yield* page.records;
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return;
    }
    if (this.canUseCompactSnapshots(query, demo, tripsOnly)) {
      let yielded = 0;
      try {
        for await (const rec of this.exportRowsCompact(query)) {
          yielded++;
          yield rec;
        }
        if (yielded > 0) return;
      } catch (err) {
        if (yielded > 0) throw err;
        if (!(err instanceof CompactFallbackSignal)) {
          this.warnSaturation(
            `Compact snapshot export fallback to EAV: ${(err as Error).message}`,
          );
        }
      }
    }
    const { cte, args } = this.buildSql(query, tripsOnly);
    const client = await scadaDb.getReadPool().connect();
    try {
      await client.query('BEGIN READ ONLY');
      await client.query(
        "SET LOCAL idle_in_transaction_session_timeout = '60s'",
      );
      await client.query("SET LOCAL statement_timeout = '120000'");
      const order = query.order === 'asc' ? 'ASC' : 'DESC';
      await client.query(
        'DECLARE report_rows NO SCROLL CURSOR FOR ' +
          cte +
          ' SELECT bucket,signal,value,quality FROM filtered ORDER BY bucket ' +
          order +
          ',signal ASC',
        args,
      );
      for (;;) {
        const page = await client.query('FETCH FORWARD 2000 FROM report_rows');
        for (const row of page.rows) {
          yield this.recordSchema.parse({
            sampledAt: new Date(row.bucket).toISOString(),
            signal: row.signal,
            value: row.value,
            quality: row.quality,
          });
        }
        if (page.rows.length < 2000) break;
      }
    } finally {
      let discard = false;
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      client.release(discard);
    }
  }

  async read(query: BoundedQuery, demo: boolean, tripsOnly = false) {
    const step = SECONDS[query.resolution];
    const ascending = query.order === 'asc';
    const start = query.timeOfDayStart ?? '00:00',
      end = query.timeOfDayEnd ?? '23:59';
    const ids = query.signal ? [query.signal] : query.signals;
    // Each bucket has at most one record per signal (also the raw table PK).
    // Fetch enough for a full page plus one record, then stop at the first
    // bucket of the next page. Sparse readings must never split a time row.
    const wide = query.layout === 'wide';
    const columns = ids?.length ?? 1;
    const pageSize = wide
      ? Math.min(query.limit, 100, Math.floor(5000 / columns))
      : query.limit;
    const fetchLimit = pageSize * (wide ? columns : 1) + 1;
    let summary: ProcessSummary[] | undefined;
    let rows: R[] = [];
    if (demo || env.STORAGE_MODE === 'memory') {
      const latest = new Map<string, R>();
      for (const row of demo ? this.demoMemory : this.memory) {
        if (
          row.sampledAt < query.from ||
          row.sampledAt >= query.to ||
          (ids && !ids.includes(row.signal)) ||
          (tripsOnly &&
            !(
              row.signal.endsWith('_trip') &&
              row.value === true &&
              row.quality === 'good'
            ))
        )
          continue;
        const time = new Date(Date.parse(row.sampledAt) + 19800000)
          .toISOString()
          .slice(11, 16);
        if (
          start <= end ? time < start || time > end : time < start && time > end
        )
          continue;
        const bucket = step
          ? new Date(
              Math.floor(
                (Date.parse(row.sampledAt) + 19800000) / (step * 1000),
              ) *
                step *
                1000 -
                19800000,
            ).toISOString()
          : row.sampledAt;
        const key = bucket + '|' + row.signal;
        if ((latest.get(key)?.sampledAt ?? '') <= row.sampledAt)
          latest.set(key, row);
      }
      rows = [...latest]
        .filter(([, r]) => !query.quality || r.quality === query.quality)
        .map(([key, r]) => ({ ...r, sampledAt: key.split('|')[0] }))
        .sort(
          (a, b) =>
            b.sampledAt.localeCompare(a.sampledAt) ||
            (a.signal < b.signal ? -1 : 1),
        );
      if (query.summary) {
        const stats = new Map<string, ProcessSummary>();
        for (const row of rows) {
          const r: ProcessSummary = stats.get(row.signal) ?? {
            signal: row.signal,
            count: 0,
            valid: 0,
            minimum: null,
            maximum: null,
            latest: row.value,
            average: null,
          };
          r.count++;
          if (row.quality === 'good' && row.value !== null) {
            r.valid++;
            const num = toProcessNumericValue(row.value);
            if (num !== null) {
              r.average = (r.average ?? 0) + (num - (r.average ?? 0)) / r.valid;
              r.minimum = Math.min(r.minimum ?? num, num);
              r.maximum = Math.max(r.maximum ?? num, num);
            }
          } else if (r.count === 1) r.latest = null;
          stats.set(row.signal, r);
        }
        summary = [...stats.values()];
      }
      if (ascending)
        rows.sort((a, b) => a.sampledAt.localeCompare(b.sampledAt));
      if (query.cursor) {
        const [date, id] = query.cursor.split('|');
        rows = rows.filter(
          (r) =>
            (ascending ? r.sampledAt > date : r.sampledAt < date) ||
            (!wide && r.sampledAt === date && r.signal > id),
        );
      }
      rows = rows.slice(0, fetchLimit);
    } else {
      let usedCompact = false;
      if (this.canUseCompactSnapshots(query, demo, tripsOnly)) {
        try {
          const compactResult = await this.readCompact(
            query,
            fetchLimit,
            pageSize,
            wide,
          );
          if (compactResult !== null) {
            rows = compactResult.rows;
            summary = compactResult.summary;
            usedCompact = true;
          }
        } catch (err) {
          if (!(err instanceof CompactFallbackSignal)) {
            this.warnSaturation(
              `Compact snapshot read fallback to EAV: ${(err as Error).message}`,
            );
          }
        }
      }
      if (!usedCompact) {
        const [cursorDate, cursorId] = query.cursor?.split('|') ?? [];
        const { cte, args } = this.buildSql(query, tripsOnly);
        const client = await scadaDb.getReadPool().connect();
        try {
          await client.query('BEGIN READ ONLY');
          await client.query("SET LOCAL statement_timeout = '30000'");
          if (query.summary) {
            const stats = await client.query(
              cte +
                `, measured AS (
              SELECT *,
                CASE
                  WHEN quality='good' AND jsonb_typeof(value)='number' THEN value::text::float8
                  WHEN quality='good' AND value IN ('true'::jsonb, '"ON"'::jsonb) THEN 1::float8
                  WHEN quality='good' AND value IN ('false'::jsonb, '"OFF"'::jsonb) THEN 0::float8
                END AS reading FROM filtered
            ), totals AS (
              SELECT signal,count(*)::int AS count, (count(*) FILTER(WHERE quality='good' AND value <> 'null'::jsonb))::int AS valid,
                avg(reading) AS average,min(reading) AS minimum,max(reading) AS maximum,max(bucket) AS stamp
              FROM measured GROUP BY signal
            ) SELECT t.signal,t.count,t.valid,t.average,t.minimum,t.maximum,CASE WHEN f.quality='good' THEN f.value END AS latest
              FROM totals t JOIN filtered f ON t.signal=f.signal AND t.stamp=f.bucket`,
              args,
            );
            summary = stats.rows;
          }
          const result = await client.query(
            cte +
              ` SELECT bucket,signal,value,quality FROM filtered
             WHERE ($8::timestamptz IS NULL OR bucket ${ascending ? '>' : '<'} $8 OR (bucket=$8 AND signal>$9))
             ORDER BY bucket ${ascending ? 'ASC' : 'DESC'},signal ASC LIMIT $10`,
            // NULL disables the within-bucket seek for timestamp-based pages.
            [
              ...args,
              cursorDate ?? null,
              wide ? null : (cursorId ?? null),
              fetchLimit,
            ],
          );
          rows = result.rows.map((row) =>
            this.recordSchema.parse({
              sampledAt: new Date(row.bucket).toISOString(),
              signal: row.signal,
              value: row.value,
              quality: row.quality,
            }),
          );
        } finally {
          let discard = false;
          try {
            await client.query('ROLLBACK');
          } catch {
            discard = true;
          }
          client.release(discard);
        }
      }
    }
    let endIndex = pageSize;
    if (wide) {
      let buckets = 0;
      endIndex = rows.length;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].sampledAt !== rows[i - 1]?.sampledAt) buckets++;
        if (buckets > pageSize) {
          endIndex = i;
          break;
        }
      }
    }
    const records = rows.slice(0, endIndex);
    const last = records.at(-1);
    return {
      records,
      summary,
      nextCursor:
        rows.length > records.length && last
          ? last.sampledAt + '|' + last.signal
          : null,
      resolution: query.resolution,
      aggregation: step ? 'latest_per_signal' : 'raw',
      from: query.from,
      to: query.to,
      isDemo: demo,
    };
  }
}
export class IntakeHistory extends ProcessHistory<IntakeRecord> {
  constructor() {
    super('intake', IntakeRecordSchema);
  }
}
export const intakeHistory = new IntakeHistory();
export const ipsHistory = {
  'IPS-01': new ProcessHistory<IpsRecord>('ips01', IpsRecordSchema),
  'IPS-03': new ProcessHistory<IpsRecord>('ips03', IpsRecordSchema),
  'IPS-06': new ProcessHistory<IpsRecord>('ips06', IpsRecordSchema),
  'IPS-08': new ProcessHistory<IpsRecord>('ips08', IpsRecordSchema),
  'IPS-04': new ProcessHistory<IpsRecord>('ips04', IpsRecordSchema),
  'IPS-07.1': new ProcessHistory<IpsRecord>('ips071', IpsRecordSchema),
  'IPS-12': new ProcessHistory<IpsRecord>('ips12', IpsRecordSchema),
  'IPS-17': new ProcessHistory<IpsRecord>('ips17', IpsRecordSchema),
  'IPS-18': new ProcessHistory<IpsRecord>('ips18', IpsRecordSchema),
  'IPS-20': new ProcessHistory<IpsRecord>('ips20', IpsRecordSchema),
};
export const wtpHistory = new ProcessHistory<WtpRecord>('wtp', WtpRecordSchema);
