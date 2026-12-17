import { ProcessTrips } from '../alarms/processTrips.js';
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
      format: z.enum(['xlsx', 'csv']).optional(),
      cursor: cursorSchema.optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    })
    .strict();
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
  private pending = new Set<Promise<void>>();
  private lastPersisted = new Map<
    string,
    { sampledMs: number; value: R['value']; quality: R['quality'] }
  >();
  async drain() {
    await Promise.allSettled([...this.pending]);
  }

  private selectRecordsForPersistence(records: R[], intervalMs: number): R[] {
    const out: R[] = [];
    const nullHeartbeatMs = Math.max(intervalMs, 900_000);
    for (const r of records) {
      const sampledMs = Date.parse(r.sampledAt);
      const prev = this.lastPersisted.get(r.signal);
      if (!prev) {
        out.push(r);
        this.lastPersisted.set(r.signal, {
          sampledMs: Number.isFinite(sampledMs) ? sampledMs : Date.now(),
          value: r.value,
          quality: r.quality,
        });
        continue;
      }
      const currentMs = Number.isFinite(sampledMs) ? sampledMs : prev.sampledMs;
      const elapsed = currentMs - prev.sampledMs;
      const isStateSignal = r.signal.endsWith('_run') || r.signal.endsWith('_trip');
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
          this.lastPersisted.set(r.signal, {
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
      (env.NODE_ENV === 'test' && process.env.PROCESS_PERSIST_INTERVAL_MS === undefined
        ? 0
        : env.PROCESS_PERSIST_INTERVAL_MS);
    const batch =
      persistIntervalMs > 0
        ? this.selectRecordsForPersistence(normalized, persistIntervalMs)
        : normalized;
    if (!batch.length) return;
    if (this.pending.size >= 32) {
      if (!scadaDb.getSpool()?.append(this.process, batch))
        console.error(this.process + ' observation queue exceeded');
      return;
    }
    const write = scadaDb.saveProcessBatch(this.process, batch);
    this.pending.add(write);
    void write.finally(() => this.pending.delete(write));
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
    const { cte, args } = this.buildSql(query, tripsOnly);
    const client = await scadaDb.getIntakePool().connect();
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
    let summary: ProcessSummary[] | undefined;
    let rows: R[];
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
            trend: [],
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
              if (r.count <= 16) r.trend.unshift(num);
              r.average =
                (r.average ?? 0) + (num - (r.average ?? 0)) / r.valid;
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
            (r.sampledAt === date && r.signal > id),
        );
      }
      rows = rows.slice(0, query.limit + 1);
    } else {
      const [cursorDate, cursorId] = query.cursor?.split('|') ?? [];
      const { cte, args } = this.buildSql(query, tripsOnly);
      const client = await scadaDb.getIntakePool().connect();
      try {
        await client.query('BEGIN READ ONLY');
        await client.query("SET LOCAL statement_timeout = '30000'");
        if (query.summary) {
          const stats = await client.query(
            cte +
              `, measured AS (
            SELECT *, row_number() OVER(PARTITION BY signal ORDER BY bucket DESC) AS position,
              CASE
                WHEN quality='good' AND jsonb_typeof(value)='number' THEN value::text::float8
                WHEN quality='good' AND value IN ('true'::jsonb, '"ON"'::jsonb) THEN 1::float8
                WHEN quality='good' AND value IN ('false'::jsonb, '"OFF"'::jsonb) THEN 0::float8
              END AS reading FROM filtered
          ), totals AS (
            SELECT signal,count(*)::int AS count, (count(*) FILTER(WHERE quality='good' AND value <> 'null'::jsonb))::int AS valid,
              avg(reading) AS average,min(reading) AS minimum,max(reading) AS maximum,max(bucket) AS stamp,
              COALESCE(array_agg(reading ORDER BY bucket) FILTER(WHERE position<=16 AND reading IS NOT NULL), '{}'::float8[]) AS trend
            FROM measured GROUP BY signal
          ) SELECT t.signal,t.count,t.valid,t.trend,t.average,t.minimum,t.maximum,CASE WHEN f.quality='good' THEN f.value END AS latest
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
          [...args, cursorDate ?? null, cursorId ?? null, query.limit + 1],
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
    const records = rows.slice(0, query.limit);
    const last = records.at(-1);
    return {
      records,
      summary,
      nextCursor:
        rows.length > query.limit && last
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
