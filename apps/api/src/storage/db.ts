import fs from 'fs';
import {
  IpsRecordSchema,
  type IpsRecord,
  WtpRecordSchema,
  type WtpRecord,
  IntakeRecordSchema,
  type IntakeRecord,
  normalizeProcessStoredValue,
} from '@dbl-scada/contracts';
import { Pool } from 'pg';
import {
  CONFIGURED_OHTS,
  OhtIdSchema,
  getOhtCoordinates,
  ohtHasFlowMeter,
  type AlarmEvent,
  type AlarmPriority,
  type AlarmState,
  type HistoryResolution,
  type OhtId,
  type OhtMetadata,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import type { AuditRecord } from '../auth/audit.js';
import { DiskSpool, type SpoolReplayResult } from './diskSpool.js';

const TIME_OF_DAY_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function resolvePostgresSslConfig(databaseUrl: string): false | { rejectUnauthorized: boolean; ca?: string } {
  const host = new URL(databaseUrl).hostname;
  if (
    host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
  ) {
    return false;
  }

  const configuredCa = process.env.DATABASE_SSL_CA?.trim();
  if (configuredCa) {
    const caPem = configuredCa.includes('-----BEGIN')
      ? configuredCa.replace(/\\n/g, '\n')
      : fs.readFileSync(configuredCa, 'utf8');
    return {
      rejectUnauthorized: true,
      ca: caPem,
    };
  }

  if (env.NODE_ENV === 'production') {
    const rejectUnauthorized = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false';
    if (!rejectUnauthorized) {
      console.warn(
        '[Supabase/Postgres] WARNING: DATABASE_SSL_REJECT_UNAUTHORIZED=false in production; provide DATABASE_SSL_CA to verify TLS certificates.'
      );
    }
    return { rejectUnauthorized };
  }

  return {
    rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true',
  };
}

function parseHistoryCursor(cursor: string): { bucketIso: string; bucketMs: number; ohtId: string | null } {
  const parts = cursor.split('|');
  if (parts.length > 2) {
    throw new Error('Invalid history pagination cursor');
  }
  const bucketMs = Date.parse(parts[0]);
  if (!Number.isFinite(bucketMs)) {
    throw new Error('Invalid cursor timestamp');
  }
  let ohtId: string | null = null;
  if (parts.length === 2) {
    const parsedOht = OhtIdSchema.safeParse(parts[1]);
    if (!parsedOht.success) {
      throw new Error('Invalid cursor OHT identifier');
    }
    ohtId = parsedOht.data;
  }
  return {
    bucketIso: new Date(bucketMs).toISOString(),
    bucketMs,
    ohtId,
  };
}

export interface MinuteRecord {
  oht_id: string;
  bucket_at: string; // ISO UTC
  level_pct_avg: number | null;
  level_pct_min: number | null;
  level_pct_max: number | null;
  chlorine_mg_l_avg: number | null;
  chlorine_mg_l_min: number | null;
  chlorine_mg_l_max: number | null;
  flow_m3h_avg: number | null;
  flow_m3h_min: number | null;
  flow_m3h_max: number | null;
  last_totalizer_m3: number | null;
  temperature_c_avg?: number | null;
  sample_count: number;
  quality_coverage: string;
  created_at: string;
}

export interface HourRecord {
  oht_id: string;
  bucket_at: string;
  level_pct_avg: number | null;
  level_pct_min: number | null;
  level_pct_max: number | null;
  chlorine_mg_l_avg: number | null;
  flow_m3h_avg: number | null;
  last_totalizer_m3: number | null;
  total_flow_m3: number | null;
  sample_count: number;
  created_at: string;
}

export interface PersistedSessionRecord {
  sessionHash: string;
  username: string;
  role: string;
  displayName: string;
  ipAddress: string;
  userAgentHash: string;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
  csrfToken: string;
}

function sanitizeMinuteRecordForOht(record: MinuteRecord): MinuteRecord {
  const parsedOht = OhtIdSchema.safeParse(record.oht_id);
  if (parsedOht.success && !ohtHasFlowMeter(parsedOht.data)) {
    return {
      ...record,
      flow_m3h_avg: null,
      flow_m3h_min: null,
      flow_m3h_max: null,
      last_totalizer_m3: null,
    };
  }
  return record;
}

function mapPgMinuteRow(r: any): MinuteRecord {
  const toNum = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
  return sanitizeMinuteRecordForOht({
    oht_id: String(r.oht_id),
    bucket_at: new Date(r.bucket_at).toISOString(),
    level_pct_avg: toNum(r.level_pct_avg),
    level_pct_min: toNum(r.level_pct_min),
    level_pct_max: toNum(r.level_pct_max),
    chlorine_mg_l_avg: toNum(r.chlorine_mg_l_avg),
    chlorine_mg_l_min: toNum(r.chlorine_mg_l_min),
    chlorine_mg_l_max: toNum(r.chlorine_mg_l_max),
    flow_m3h_avg: toNum(r.flow_m3h_avg),
    flow_m3h_min: toNum(r.flow_m3h_min),
    flow_m3h_max: toNum(r.flow_m3h_max),
    last_totalizer_m3: toNum(r.last_totalizer_m3),
    temperature_c_avg: toNum(r.temperature_c_avg),
    sample_count: Number(r.sample_count),
    quality_coverage: String(r.quality_coverage ?? 'missing'),
    created_at: r.created_at ? new Date(r.created_at).toISOString() : new Date(r.bucket_at).toISOString(),
  });
}

function getResolutionStepSeconds(resolution?: HistoryResolution): number | null {
  if (resolution === '5m') return 300;
  if (resolution === '1d') return 86400;
  if (resolution === '15m') return 15 * 60;
  if (resolution === '1h') return 60 * 60;
  return null;
}

function weightedMetricAvg(
  entries: Array<{ value: number | null | undefined; weight: number }>,
  decimals: number
): number | null {
  let sum = 0;
  let totalWeight = 0;
  for (const item of entries) {
    if (typeof item.value === 'number' && Number.isFinite(item.value)) {
      const w = item.weight > 0 ? item.weight : 1;
      sum += item.value * w;
      totalWeight += w;
    }
  }
  if (totalWeight <= 0) return null;
  return parseFloat((sum / totalWeight).toFixed(decimals));
}

function minMetricVal(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return nums.length > 0 ? Math.min(...nums) : null;
}

function maxMetricVal(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return nums.length > 0 ? Math.max(...nums) : null;
}

function mergeQualityCoverage(qualities: string[]): string {
  const normalized = qualities.map((q) => (q || 'missing').toLowerCase());
  const hasGood = normalized.includes('good');
  const hasBad = normalized.includes('bad');
  const hasUncertain = normalized.includes('uncertain') || normalized.includes('partial');
  if (hasGood && (hasBad || hasUncertain)) return 'uncertain';
  if (hasGood) return 'good';
  if (hasUncertain) return 'uncertain';
  if (hasBad) return 'bad';
  return 'missing';
}

function aggregateMinuteRecordsByStep(records: MinuteRecord[], stepSeconds: number): MinuteRecord[] {
  const stepMs = stepSeconds * 1000;
  const groups = new Map<string, MinuteRecord[]>();

  for (const r of records) {
    const ms = Date.parse(r.bucket_at);
    if (!Number.isFinite(ms)) continue;
    const alignedIso = new Date(Math.floor((ms + 19800000) / stepMs) * stepMs - 19800000).toISOString();
    const key = `${r.oht_id}|${alignedIso}`;
    const list = groups.get(key);
    if (list) {
      list.push(r);
    } else {
      groups.set(key, [r]);
    }
  }

  const aggregated: MinuteRecord[] = [];
  for (const [key, items] of groups.entries()) {
    const sepIdx = key.indexOf('|');
    const ohtId = key.slice(0, sepIdx);
    const bucketAt = key.slice(sepIdx + 1);
    items.sort((a, b) => Date.parse(b.bucket_at) - Date.parse(a.bucket_at));

    const latestTotalizer =
      items.find((i) => typeof i.last_totalizer_m3 === 'number' && Number.isFinite(i.last_totalizer_m3))
        ?.last_totalizer_m3 ?? null;

    const totalSamples = items.reduce((acc, i) => acc + (Number.isFinite(i.sample_count) ? i.sample_count : 0), 0);
    const latestCreatedAt = items[0]?.created_at ?? bucketAt;

    aggregated.push({
      oht_id: ohtId,
      bucket_at: bucketAt,
      level_pct_avg: weightedMetricAvg(
        items.map((i) => ({ value: i.level_pct_avg, weight: i.sample_count })),
        1
      ),
      level_pct_min: minMetricVal(items.map((i) => i.level_pct_min)),
      level_pct_max: maxMetricVal(items.map((i) => i.level_pct_max)),
      chlorine_mg_l_avg: weightedMetricAvg(
        items.map((i) => ({ value: i.chlorine_mg_l_avg, weight: i.sample_count })),
        3
      ),
      chlorine_mg_l_min: minMetricVal(items.map((i) => i.chlorine_mg_l_min)),
      chlorine_mg_l_max: maxMetricVal(items.map((i) => i.chlorine_mg_l_max)),
      flow_m3h_avg: weightedMetricAvg(
        items.map((i) => ({ value: i.flow_m3h_avg, weight: i.sample_count })),
        1
      ),
      flow_m3h_min: minMetricVal(items.map((i) => i.flow_m3h_min)),
      flow_m3h_max: maxMetricVal(items.map((i) => i.flow_m3h_max)),
      last_totalizer_m3: latestTotalizer,
      temperature_c_avg: weightedMetricAvg(
        items.map((i) => ({ value: i.temperature_c_avg, weight: i.sample_count })),
        2
      ),
      sample_count: totalSamples,
      quality_coverage: mergeQualityCoverage(items.map((i) => i.quality_coverage)),
      created_at: latestCreatedAt,
    });
  }

  return aggregated;
}

const MAX_PG_MINUTE_CACHE_RECORDS = 230;

function isNonTransientSpoolError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { name?: string }).name === 'ZodError') return true;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && /^(22|23|42)/.test(code);
}

/**
 * Resilient SCADA Storage Engine
 * Manages minute and hour rollups, 23 OHT metadata, alarm history, and audit logs.
 */
class ScadaDatabase {
  public ohts: Map<string, OhtMetadata> = new Map();
  public minuteRecords: MinuteRecord[] = [];
  public hourRecords: HourRecord[] = [];
  public isHealthy: boolean = env.STORAGE_MODE !== 'postgres';
  private maxMinuteRecords =
    env.STORAGE_MODE === 'postgres' ? MAX_PG_MINUTE_CACHE_RECORDS : 50000;
  private minuteRecordIdxByKey = new Map<string, number>();
  private hourRecordIdxByKey = new Map<string, number>();
  /** Dedicated writePool (also kept named `pool` for existing test compatibility). */
  private pool: Pool | null = null;
  /** Dedicated readPool isolating heavy history queries/exports from live ingestion writes. */
  private readPool: Pool | null = null;
  private sessionTableReady: Promise<boolean> | null = null;
  private minuteWriteQueues = new Map<string, Promise<void>>();
  private spool: DiskSpool | null = null;
  private spoolReplayTimer: NodeJS.Timeout | null = null;
  private maintenancePaused = false;

  constructor() {
    this.seedOhts();
    this.initSpool();
    this.initPostgresPool();
  }

  private initSpool(): void {
    if (env.STORAGE_MODE === 'postgres' || env.SPOOL_DIR) {
      this.spool = new DiskSpool({
        dir: env.SPOOL_DIR || '/var/lib/dbl-scada/spool',
        maxBytes: env.SPOOL_MAX_BYTES,
      });
    }
  }

  /**
   * Override or disable the DiskSpool instance (primarily for isolated tests).
   */
  public configureSpool(
    dir: string | null,
    options?: { maxBytes?: number; chunkRotateBytes?: number; minFreeBytes?: number }
  ): void {
    if (!dir) {
      this.spool = null;
      return;
    }
    this.spool = new DiskSpool({
      dir,
      maxBytes: options?.maxBytes ?? env.SPOOL_MAX_BYTES,
      chunkRotateBytes: options?.chunkRotateBytes,
      minFreeBytes: options?.minFreeBytes,
    });
  }

  public getSpool(): DiskSpool | null {
    return this.spool;
  }

  public getSpoolPendingCount(): number {
    return this.spool ? this.spool.getPendingCount() : 0;
  }

  public setMaintenancePause(paused: boolean): void {
    this.maintenancePaused = paused;
  }

  public isMaintenancePaused(): boolean {
    if (this.maintenancePaused) {
      return true;
    }
    const pauseFile = env.DB_MAINTENANCE_PAUSE_FILE?.trim();
    if (!pauseFile) {
      return false;
    }
    try {
      return fs.existsSync(pauseFile);
    } catch {
      return false;
    }
  }

  private initPostgresPool(): void {
    if (env.STORAGE_MODE !== 'postgres' || !env.DATABASE_URL) {
      return;
    }
    try {
      const ssl = resolvePostgresSslConfig(env.DATABASE_URL);
      this.pool = new Pool({
        connectionString: env.DATABASE_URL,
        ssl,
        max: 6,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        query_timeout: 20000,
        statement_timeout: 15000,
      });

      this.pool.on('error', (err) => {
        console.warn('[Supabase/Postgres] Write pool error:', err.message);
        this.isHealthy = false;
      });

      this.readPool = new Pool({
        connectionString: env.DATABASE_URL,
        ssl,
        max: 6,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        query_timeout: 125000,
        statement_timeout: 30000,
      });

      this.readPool.on('error', (err) => {
        console.warn('[Supabase/Postgres] Read pool error:', err.message);
      });

      this.pool
        .query('SELECT 1')
        .then(() => {
          console.log('[Supabase/Postgres] Connected to PostgreSQL database (writePool=6, readPool=6)');
          this.isHealthy = true;
        })
        .catch((err) => {
          this.isHealthy = false;
          console.warn('[Supabase/Postgres] Connection warning (history storage degraded until reachable):', err.message);
        });

      this.readPool.query('SELECT 1').catch((err) => {
        console.warn('[Supabase/Postgres] Read pool warm-up warning:', err.message);
      });
    } catch (err) {
      this.isHealthy = false;
      console.warn('[Supabase/Postgres] Failed to initialize pool:', err);
      this.pool = null;
      this.readPool = null;
    }
  }

  private enrichOhtMetadata(oht: OhtMetadata): OhtMetadata {
    const coords = getOhtCoordinates(oht.id);
    return {
      ...oht,
      hasFlowMeter: ohtHasFlowMeter(oht.id),
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
    };
  }

  private seedOhts(): void {
    for (const oht of CONFIGURED_OHTS) {
      this.ohts.set(oht.id, this.enrichOhtMetadata(oht));
    }
  }

  getOhts(): OhtMetadata[] {
    return Array.from(this.ohts.values())
      .map((oht) => this.enrichOhtMetadata(oht))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }

  getIntakePool(): Pool {
    if (!this.pool || this.isMaintenancePaused()) throw new Error('Intake history storage unavailable');
    return this.pool;
  }

  getReadPool(): Pool {
    const target = this.readPool ?? this.pool;
    if (!target || this.isMaintenancePaused()) throw new Error('History storage unavailable');
    return target;
  }

  private async insertProcessBatch(process: 'intake' | 'wtp' | 'ips01' | 'ips03' | 'ips06' | 'ips08' | 'ips04' | 'ips071' | 'ips12' | 'ips17' | 'ips18' | 'ips20', records: (IntakeRecord | WtpRecord | IpsRecord)[]) {
    const normalized = records.map((r) => ({
      ...r,
      value: normalizeProcessStoredValue(r.signal, r.value),
    }));
    await this.getIntakePool().query(
      `INSERT INTO ${process}_observations(sampled_at,signal,value,quality)
       SELECT "sampledAt", signal, value, quality FROM jsonb_to_recordset($1::jsonb)
       AS r("sampledAt" timestamptz, signal text, value jsonb, quality text)
       ON CONFLICT DO NOTHING`, [JSON.stringify(normalized)]);
  }

  async saveProcessBatch(process: 'intake' | 'wtp' | 'ips01' | 'ips03' | 'ips06' | 'ips08' | 'ips04' | 'ips071' | 'ips12' | 'ips17' | 'ips18' | 'ips20', records: (IntakeRecord | WtpRecord | IpsRecord)[]): Promise<boolean> {
    if (!records.length) return true;
    if (this.isMaintenancePaused()) {
      const spooled = this.spool?.append(process, records) ?? false;
      if (!spooled) {
        console.error(`[DiskSpool] ${process} maintenance pause active and spool refused ${records.length} records`);
      }
      return spooled;
    }
    try {
      await this.insertProcessBatch(process, records);
      this.isHealthy = true;
      return true;
    } catch (err) {
      const pgErr = err as { code?: string; message?: string };
      const detail = `${pgErr?.code ? `${pgErr.code}: ` : ''}${pgErr?.message ?? String(err)}`;
      this.isHealthy = false;
      console.warn(`[Supabase/Postgres] ${process} observation batch write failed (${detail})`);
      const spooled = this.spool?.append(process, records) ?? false;
      if (!spooled) {
        console.error(`[Supabase/Postgres] ${process} unable to preserve observation batch (${records.length} records); retaining in retry queue`);
      }
      return spooled;
    }
  }

  getOhtById(id: string): OhtMetadata | null {
    const oht = this.ohts.get(id);
    if (!oht) return null;
    return this.enrichOhtMetadata(oht);
  }

  async saveMinuteRecord(record: MinuteRecord): Promise<void> {
    const sanitized = sanitizeMinuteRecordForOht(record);
    const key = `${sanitized.oht_id}:${sanitized.bucket_at}`;
    const prev = this.minuteWriteQueues.get(key) ?? Promise.resolve();
    const writeOp = prev
      .catch(() => {})
      .then(() => this.persistMinuteRecord(sanitized));

    const tracked = writeOp.catch(() => {});
    this.minuteWriteQueues.set(key, tracked);
    tracked.finally(() => {
      if (this.minuteWriteQueues.get(key) === tracked) {
        this.minuteWriteQueues.delete(key);
      }
    });

    return writeOp;
  }

  async flushPendingMinuteWrites(): Promise<void> {
    while (this.minuteWriteQueues.size > 0) {
      await Promise.allSettled(Array.from(this.minuteWriteQueues.values()));
    }
  }

  private rebuildMinuteIndexMap(): void {
    this.minuteRecordIdxByKey.clear();
    for (let i = 0; i < this.minuteRecords.length; i++) {
      const r = this.minuteRecords[i];
      this.minuteRecordIdxByKey.set(`${r.oht_id}|${r.bucket_at}`, i);
    }
  }

  private upsertMinuteInMemory(record: MinuteRecord): void {
    const cap = env.STORAGE_MODE === 'postgres' ? MAX_PG_MINUTE_CACHE_RECORDS : this.maxMinuteRecords;
    const key = `${record.oht_id}|${record.bucket_at}`;
    const existingIdx = this.minuteRecordIdxByKey.get(key);
    if (
      existingIdx !== undefined &&
      existingIdx >= 0 &&
      existingIdx < this.minuteRecords.length &&
      this.minuteRecords[existingIdx].oht_id === record.oht_id &&
      this.minuteRecords[existingIdx].bucket_at === record.bucket_at
    ) {
      this.minuteRecords[existingIdx] = record;
      return;
    }

    // Defensive recovery if external test code mutated minuteRecords directly
    if (existingIdx !== undefined) {
      this.rebuildMinuteIndexMap();
      const rebuiltIdx = this.minuteRecordIdxByKey.get(key);
      if (rebuiltIdx !== undefined) {
        this.minuteRecords[rebuiltIdx] = record;
        return;
      }
    }

    this.minuteRecords.push(record);
    this.minuteRecordIdxByKey.set(key, this.minuteRecords.length - 1);
    if (this.minuteRecords.length > cap) {
      this.minuteRecords.splice(0, this.minuteRecords.length - cap);
      this.rebuildMinuteIndexMap();
    }
  }

  private upsertHourInMemory(record: HourRecord): void {
    if (env.STORAGE_MODE === 'postgres') {
      return;
    }
    const key = `${record.oht_id}|${record.bucket_at}`;
    const existingIdx = this.hourRecordIdxByKey.get(key);
    if (
      existingIdx !== undefined &&
      existingIdx >= 0 &&
      existingIdx < this.hourRecords.length &&
      this.hourRecords[existingIdx].oht_id === record.oht_id &&
      this.hourRecords[existingIdx].bucket_at === record.bucket_at
    ) {
      this.hourRecords[existingIdx] = record;
      return;
    }
    this.hourRecords.push(record);
    this.hourRecordIdxByKey.set(key, this.hourRecords.length - 1);
    if (this.hourRecords.length > this.maxMinuteRecords) {
      this.hourRecords.shift();
      this.hourRecordIdxByKey.clear();
      for (let i = 0; i < this.hourRecords.length; i++) {
        const r = this.hourRecords[i];
        this.hourRecordIdxByKey.set(`${r.oht_id}|${r.bucket_at}`, i);
      }
    }
  }

  private async upsertMinuteRecordToPg(record: MinuteRecord): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO telemetry_minute (
        oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
        chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
        flow_m3h_avg, flow_m3h_min, flow_m3h_max,
        last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      ON CONFLICT (oht_id, bucket_at) DO UPDATE SET
        level_pct_avg = EXCLUDED.level_pct_avg,
        level_pct_min = EXCLUDED.level_pct_min,
        level_pct_max = EXCLUDED.level_pct_max,
        chlorine_mg_l_avg = EXCLUDED.chlorine_mg_l_avg,
        chlorine_mg_l_min = EXCLUDED.chlorine_mg_l_min,
        chlorine_mg_l_max = EXCLUDED.chlorine_mg_l_max,
        flow_m3h_avg = EXCLUDED.flow_m3h_avg,
        flow_m3h_min = EXCLUDED.flow_m3h_min,
        flow_m3h_max = EXCLUDED.flow_m3h_max,
        last_totalizer_m3 = EXCLUDED.last_totalizer_m3,
        temperature_c_avg = EXCLUDED.temperature_c_avg,
        sample_count = EXCLUDED.sample_count,
        quality_coverage = EXCLUDED.quality_coverage
      WHERE EXCLUDED.sample_count >= telemetry_minute.sample_count`,
      [
        record.oht_id,
        record.bucket_at,
        record.level_pct_avg,
        record.level_pct_min,
        record.level_pct_max,
        record.chlorine_mg_l_avg,
        record.chlorine_mg_l_min,
        record.chlorine_mg_l_max,
        record.flow_m3h_avg,
        record.flow_m3h_min,
        record.flow_m3h_max,
        record.last_totalizer_m3,
        record.temperature_c_avg ?? null,
        record.sample_count,
        record.quality_coverage,
      ]
    );
  }

  private async upsertHourRecordToPg(record: HourRecord): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO telemetry_hour (
        oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
        chlorine_mg_l_avg, flow_m3h_avg, last_totalizer_m3, total_flow_m3, sample_count
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (oht_id, bucket_at) DO UPDATE SET
        level_pct_avg = EXCLUDED.level_pct_avg,
        level_pct_min = EXCLUDED.level_pct_min,
        level_pct_max = EXCLUDED.level_pct_max,
        chlorine_mg_l_avg = EXCLUDED.chlorine_mg_l_avg,
        flow_m3h_avg = EXCLUDED.flow_m3h_avg,
        last_totalizer_m3 = EXCLUDED.last_totalizer_m3,
        total_flow_m3 = EXCLUDED.total_flow_m3,
        sample_count = EXCLUDED.sample_count
      WHERE EXCLUDED.sample_count >= telemetry_hour.sample_count`,
      [
        record.oht_id,
        record.bucket_at,
        record.level_pct_avg,
        record.level_pct_min,
        record.level_pct_max,
        record.chlorine_mg_l_avg,
        record.flow_m3h_avg,
        record.last_totalizer_m3,
        record.total_flow_m3,
        record.sample_count,
      ]
    );
  }

  private async upsertAlarmEventToPg(event: AlarmEvent): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO alarm_events (
        id, oht_id, rule_id, severity, state, message, metric,
        measured_value, unit, source, raised_at, cleared_at,
        acknowledged_at, acknowledged_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT (id) DO UPDATE SET
        state = CASE
          WHEN (CASE EXCLUDED.state
                  WHEN 'CLEARED_ACK' THEN 4
                  WHEN 'CLEARED_UNACK' THEN 3
                  WHEN 'ACTIVE_ACK' THEN 2
                  WHEN 'ACTIVE_UNACK' THEN 1
                  ELSE 0
                END) >=
               (CASE alarm_events.state
                  WHEN 'CLEARED_ACK' THEN 4
                  WHEN 'CLEARED_UNACK' THEN 3
                  WHEN 'ACTIVE_ACK' THEN 2
                  WHEN 'ACTIVE_UNACK' THEN 1
                  ELSE 0
                END)
            THEN EXCLUDED.state
          ELSE alarm_events.state
        END,
        cleared_at = COALESCE(alarm_events.cleared_at, EXCLUDED.cleared_at),
        acknowledged_at = COALESCE(alarm_events.acknowledged_at, EXCLUDED.acknowledged_at),
        acknowledged_by = COALESCE(alarm_events.acknowledged_by, EXCLUDED.acknowledged_by)`,
      [
        event.id,
        event.ohtId,
        event.ruleId,
        event.severity,
        event.state,
        event.message.slice(0, 255),
        event.metric.slice(0, 32),
        event.measuredValue,
        event.unit.slice(0, 16),
        event.source.slice(0, 64),
        event.raisedAt,
        event.clearedAt,
        event.acknowledgedAt,
        event.acknowledgedBy ? event.acknowledgedBy.slice(0, 64) : null,
      ]
    );
  }

  private async insertAuditLogToPg(record: AuditRecord): Promise<void> {
    if (!this.pool) return;
    try {
      await this.pool.query(
        `INSERT INTO audit_log (id, actor, session_id, action, context_json, created_at)
         SELECT $1::varchar(64), $2::varchar(64), $3::varchar(64), $4::varchar(64), $5::jsonb, $6::timestamptz
         WHERE NOT EXISTS (SELECT 1 FROM audit_log WHERE id = $1::varchar(64))`,
        [
          record.id.slice(0, 64),
          record.actor.slice(0, 64),
          record.sessionId ? record.sessionId.slice(0, 64) : null,
          record.action.slice(0, 64),
          JSON.stringify(record.contextJson ?? {}),
          record.createdAt,
        ]
      );
    } catch (err) {
      // Idempotent duplicate primary key during concurrent replay is safe to treat as persisted
      if ((err as { code?: string })?.code === '23505') {
        return;
      }
      throw err;
    }
  }

  private async persistMinuteRecord(rawRecord: MinuteRecord): Promise<void> {
    const record = sanitizeMinuteRecordForOht(rawRecord);
    this.upsertMinuteInMemory(record);

    if (this.isMaintenancePaused()) {
      if (!this.spool?.append('minute', record)) {
        console.error(`[DiskSpool] Maintenance pause active and spool refused minute record for ${record.oht_id} ${record.bucket_at}`);
      }
      return;
    }

    if (!this.pool) {
      return;
    }

    try {
      await this.upsertMinuteRecordToPg(record);
      this.isHealthy = true;
    } catch (err) {
      this.isHealthy = false;
      const spooled = this.spool?.append('minute', record) ?? false;
      if (!spooled) {
        throw err;
      }
      console.warn(
        '[Supabase/Postgres] Minute write failed, safely spooled to WAL:',
        (err as Error).message
      );
    }
  }

  async saveHourRecord(record: HourRecord): Promise<void> {
    this.upsertHourInMemory(record);

    if (this.isMaintenancePaused()) {
      if (!this.spool?.append('hour', record)) {
        console.error(`[DiskSpool] Maintenance pause active and spool refused hour record for ${record.oht_id} ${record.bucket_at}`);
      }
      return;
    }

    if (!this.pool) {
      return;
    }

    try {
      await this.upsertHourRecordToPg(record);
      this.isHealthy = true;
    } catch (err) {
      this.isHealthy = false;
      const spooled = this.spool?.append('hour', record) ?? false;
      if (!spooled) {
        throw err;
      }
      console.warn(
        '[Supabase/Postgres] Hour write failed, safely spooled to WAL:',
        (err as Error).message
      );
    }
  }

  async recordAlarmEvent(event: AlarmEvent): Promise<void> {
    if (this.isMaintenancePaused()) {
      if (!this.spool?.append('alarm', event)) {
        console.error(`[DiskSpool] Maintenance pause active and spool refused alarm event ${event.id}`);
      }
      return;
    }

    if (!this.pool) {
      this.spool?.append('alarm', event);
      return;
    }

    try {
      await this.upsertAlarmEventToPg(event);
      this.isHealthy = true;
    } catch (err) {
      this.isHealthy = false;
      const spooled = this.spool?.append('alarm', event) ?? false;
      if (!spooled) {
        console.warn('[Supabase/Postgres] Failed to persist alarm event:', (err as Error).message);
      }
    }
  }

  async loadRecentAlarmEvents(limit = 500): Promise<AlarmEvent[]> {
    if (!this.pool || this.isMaintenancePaused()) {
      return [];
    }
    const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 2000));
    try {
      const res = await this.pool.query(
        `SELECT id, oht_id, rule_id, severity, state, message, metric,
                measured_value, unit, source, raised_at, cleared_at,
                acknowledged_at, acknowledged_by
         FROM alarm_events
         ORDER BY raised_at DESC
         LIMIT $1`,
        [safeLimit]
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        ohtId: String(r.oht_id) as OhtId,
        ruleId: String(r.rule_id),
        severity: String(r.severity) as AlarmPriority,
        state: String(r.state) as AlarmState,
        message: String(r.message),
        metric: String(r.metric),
        measuredValue: r.measured_value === null || r.measured_value === undefined ? null : Number(r.measured_value),
        unit: String(r.unit),
        source: String(r.source ?? 'RTU-Telemetry'),
        raisedAt: new Date(r.raised_at).toISOString(),
        clearedAt: r.cleared_at ? new Date(r.cleared_at).toISOString() : null,
        acknowledgedAt: r.acknowledged_at ? new Date(r.acknowledged_at).toISOString() : null,
        acknowledgedBy: r.acknowledged_by ? String(r.acknowledged_by) : null,
      }));
    } catch (err) {
      console.warn('[Supabase/Postgres] loadRecentAlarmEvents warning:', (err as Error).message);
      return [];
    }
  }

  async recordAuditLog(record: AuditRecord): Promise<void> {
    if (this.isMaintenancePaused()) {
      if (!this.spool?.append('audit', record)) {
        console.error(`[DiskSpool] Maintenance pause active and spool refused audit record ${record.id}`);
      }
      return;
    }

    if (!this.pool) {
      // Safe no-op in memory-only tests unless SPOOL_DIR / spool is explicitly configured
      if (this.spool) {
        this.spool.append('audit', record);
      }
      return;
    }

    try {
      await this.insertAuditLogToPg(record);
      this.isHealthy = true;
    } catch (err) {
      this.isHealthy = false;
      const spooled = this.spool?.append('audit', record) ?? false;
      if (!spooled) {
        console.warn('[Supabase/Postgres] Failed to persist audit record:', (err as Error).message);
      }
    }
  }

  async getMinuteBucketForHydration(ohtId: OhtId, bucketAt: string): Promise<MinuteRecord | null> {
    const parsedOht = OhtIdSchema.safeParse(ohtId);
    if (!parsedOht.success) return null;
    const bucketMs = Date.parse(bucketAt);
    if (!Number.isFinite(bucketMs)) return null;
    const bucketIso = new Date(bucketMs).toISOString();

    if (this.pool) {
      if (this.isMaintenancePaused()) {
        throw new Error('Minute bucket hydration deferred during maintenance pause');
      }
      try {
        const res = await this.pool.query(
          `SELECT oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
                  chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
                  flow_m3h_avg, flow_m3h_min, flow_m3h_max,
                  last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
           FROM telemetry_minute
           WHERE oht_id = $1 AND bucket_at = $2
           LIMIT 1`,
          [parsedOht.data, bucketIso]
        );
        if (res.rows.length > 0) {
          const mapped = mapPgMinuteRow(res.rows[0]);
          this.upsertMinuteInMemory(mapped);
          return { ...mapped };
        }
        return null;
      } catch (err) {
        this.isHealthy = false;
        console.warn('[Supabase/Postgres] getMinuteBucketForHydration failed:', (err as Error).message);
        throw err;
      }
    }

    const key = `${parsedOht.data}|${bucketIso}`;
    const idx = this.minuteRecordIdxByKey.get(key);
    if (
      idx !== undefined &&
      idx >= 0 &&
      idx < this.minuteRecords.length &&
      this.minuteRecords[idx].oht_id === parsedOht.data &&
      this.minuteRecords[idx].bucket_at === bucketIso
    ) {
      return { ...this.minuteRecords[idx] };
    }
    const found = this.minuteRecords.find(
      (r) => r.oht_id === parsedOht.data && r.bucket_at === bucketIso
    );
    return found ? { ...found } : null;
  }

  async hydrateActiveMinuteBuckets(bucketAtList: string[]): Promise<MinuteRecord[]> {
    const normalized = Array.from(
      new Set(
        bucketAtList
          .map((b) => Date.parse(b))
          .filter((ms) => Number.isFinite(ms))
          .map((ms) => new Date(ms).toISOString())
      )
    );
    if (normalized.length === 0) return [];

    if (this.pool && !this.isMaintenancePaused()) {
      try {
        const res = await this.pool.query(
          `SELECT oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
                  chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
                  flow_m3h_avg, flow_m3h_min, flow_m3h_max,
                  last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
           FROM telemetry_minute
           WHERE bucket_at = ANY($1::timestamptz[])`,
          [normalized]
        );
        const mapped = res.rows.map(mapPgMinuteRow);
        for (const rec of mapped) {
          this.upsertMinuteInMemory(rec);
        }
        return mapped;
      } catch (err) {
        this.isHealthy = false;
        console.warn('[Supabase/Postgres] hydrateActiveMinuteBuckets warning:', (err as Error).message);
      }
    }

    const bucketSet = new Set(normalized);
    return this.minuteRecords
      .filter((r) => bucketSet.has(r.bucket_at))
      .map((r) => ({ ...sanitizeMinuteRecordForOht(r) }));
  }

  async replaySpoolBatch(batchSize = 100, handlerBatchSize = batchSize): Promise<SpoolReplayResult> {
    if (!this.spool || !this.pool || this.isMaintenancePaused()) {
      return { replayed: 0, quarantined: 0, remaining: this.getSpoolPendingCount() };
    }
    if (this.spool.getPendingCount() === 0) {
      return { replayed: 0, quarantined: 0, remaining: 0 };
    }

    return this.spool.replayBatch(async (entries) => {
      let committed = 0;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        try {
          if (entry.type === 'intake' || entry.type === 'wtp' || entry.type === 'ips01' || entry.type === 'ips03' || entry.type === 'ips06' || entry.type === 'ips08' || entry.type === 'ips04' || entry.type === 'ips071' || entry.type === 'ips12' || entry.type === 'ips17' || entry.type === 'ips18' || entry.type === 'ips20') {
            const schema = entry.type === 'intake' ? IntakeRecordSchema : entry.type === 'wtp' ? WtpRecordSchema : IpsRecordSchema;
            await this.insertProcessBatch(entry.type, schema.array().parse(entry.payload));
          } else if (entry.type === 'minute') {
            await this.upsertMinuteRecordToPg(
              sanitizeMinuteRecordForOht(entry.payload as MinuteRecord)
            );
          } else if (entry.type === 'hour') {
            await this.upsertHourRecordToPg(entry.payload as HourRecord);
          } else if (entry.type === 'alarm') {
            await this.upsertAlarmEventToPg(entry.payload as AlarmEvent);
          } else if (entry.type === 'audit') {
            await this.insertAuditLogToPg(entry.payload as AuditRecord);
          }
          committed++;
        } catch (err) {
          const pgErr = err as { code?: string; message?: string };
          const detail = `${pgErr?.code ? `${pgErr.code}: ` : ''}${pgErr?.message ?? String(err)}`;
          if (isNonTransientSpoolError(err)) {
            console.warn(
              `[DiskSpool] Non-transient replay failure on ${entry.type} entry (${committed}/${entries.length} committed): ${detail}`
            );
            return {
              committed,
              nonTransientFailures: [{ index: i, reason: detail }],
              pause: true,
            };
          }
          this.isHealthy = false;
          console.warn(
            `[DiskSpool] Replay paused after ${committed}/${entries.length} records: ${detail}`
          );
          return { committed, pause: true };
        }
      }
      this.isHealthy = true;
      return { committed };
    }, batchSize, handlerBatchSize);
  }

  async drainSpool(maxBatches = 10, batchSize = 100): Promise<SpoolReplayResult> {
    if (!this.spool || !this.pool || this.isMaintenancePaused()) {
      return { replayed: 0, quarantined: 0, remaining: this.getSpoolPendingCount() };
    }
    const maxEntries = Math.max(1, Math.trunc(maxBatches)) * Math.max(1, Math.trunc(batchSize));
    return this.replaySpoolBatch(maxEntries, batchSize);
  }

  async replaySpoolNow(maxBatches = 10, batchSize = 100): Promise<SpoolReplayResult> {
    try {
      const res = await this.drainSpool(maxBatches, batchSize);
      if (res.replayed > 0 || res.quarantined > 0 || res.remaining > 0) {
        console.log(
          `[DiskSpool] Startup replay: replayed=${res.replayed} quarantined=${res.quarantined} remaining=${res.remaining}`
        );
      }
      return res;
    } catch (err) {
      console.warn('[DiskSpool] Startup replay deferred:', (err as Error).message);
      return { replayed: 0, quarantined: 0, remaining: this.getSpoolPendingCount() };
    }
  }

  startSpoolReplayLoop(intervalMs = 10_000): void {
    if (this.spoolReplayTimer || !this.spool) {
      return;
    }
    this.spoolReplayTimer = setInterval(() => {
      this.drainSpool(10, 100).catch((err) => {
        console.warn('[DiskSpool] Replay loop warning:', (err as Error).message);
      });
    }, intervalMs);
    this.spoolReplayTimer.unref();
  }

  stopSpoolReplayLoop(): void {
    if (this.spoolReplayTimer) {
      clearInterval(this.spoolReplayTimer);
      this.spoolReplayTimer = null;
    }
  }

  async flushAndClose(): Promise<void> {
    await this.flushPendingMinuteWrites();
    this.stopSpoolReplayLoop();
    if (this.pool && this.spool && !this.isMaintenancePaused()) {
      try {
        await Promise.race([
          this.drainSpool(10, 100),
          new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 5_000);
            t.unref();
          }),
        ]);
      } catch {
        // Best-effort final drain on shutdown
      }
    }
    const readPoolToClose = this.readPool && this.readPool !== this.pool ? this.readPool : null;
    this.readPool = null;
    if (readPoolToClose) {
      try {
        await readPoolToClose.end();
      } catch {
        // Ignore readPool close errors
      }
    }
    if (this.pool) {
      try {
        await this.pool.end();
      } catch {
        // Ignore pool close errors
      }
      this.pool = null;
    }
  }

  async ensureSessionTable(): Promise<boolean> {
    if (!this.pool) return false;
    if (!this.sessionTableReady) {
      this.sessionTableReady = (async () => {
        const pool = this.pool;
        if (!pool) return false;
        try {
          await pool.query(
            `CREATE TABLE IF NOT EXISTS scada_sessions (
              session_hash VARCHAR(64) PRIMARY KEY,
              username VARCHAR(128) NOT NULL,
              role VARCHAR(32) NOT NULL,
              display_name VARCHAR(128) NOT NULL,
              ip_address VARCHAR(64) NOT NULL,
              user_agent_hash VARCHAR(64) NOT NULL,
              created_at_ms BIGINT NOT NULL,
              last_accessed_at_ms BIGINT NOT NULL,
              expires_at_ms BIGINT NOT NULL,
              csrf_token VARCHAR(128) NOT NULL
            )`
          );
          await pool.query(
            'CREATE INDEX IF NOT EXISTS idx_scada_sessions_expires ON scada_sessions(expires_at_ms)'
          );
          await pool.query(
            `DO $$
            BEGIN
              ALTER TABLE scada_sessions ENABLE ROW LEVEL SECURITY;
              ALTER TABLE scada_sessions FORCE ROW LEVEL SECURITY;
              REVOKE ALL ON TABLE scada_sessions FROM PUBLIC;
              IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
                REVOKE ALL ON TABLE scada_sessions FROM anon;
              END IF;
              IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
                REVOKE ALL ON TABLE scada_sessions FROM authenticated;
              END IF;
              IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
                GRANT ALL ON TABLE scada_sessions TO service_role;
                DROP POLICY IF EXISTS service_role_all_scada_sessions ON scada_sessions;
                CREATE POLICY service_role_all_scada_sessions ON scada_sessions
                  FOR ALL TO service_role USING (true) WITH CHECK (true);
              END IF;
            END $$;`
          );
          return true;
        } catch (err) {
          const pgErr = err as { code?: string; message?: string };
          // Handle concurrent CREATE TABLE IF NOT EXISTS race (23505 pg_type_typname_nsp_index / 42P07)
          // or non-owner least-privilege role (42501) when migration 003 already created the table
          if (pgErr?.code === '23505' || pgErr?.code === '42P07' || pgErr?.code === '42501') {
            try {
              const checkRes = await pool.query(
                "SELECT to_regclass('public.scada_sessions') AS tbl"
              );
              if (checkRes.rows[0]?.tbl) {
                return true;
              }
            } catch {
              // Fall through to retryable false below
            }
          }
          console.warn(
            '[Supabase/Postgres] Session table unavailable, using in-memory sessions:',
            pgErr?.message ?? 'Unknown error'
          );
          this.sessionTableReady = null;
          return false;
        }
      })();
    }
    return this.sessionTableReady;
  }

  async loadActiveSessions(nowMs = Date.now(), idleTimeoutMs = 2 * 60 * 60 * 1000): Promise<PersistedSessionRecord[]> {
    if (!this.pool) return [];
    try {
      const ready = await this.ensureSessionTable();
      if (!ready) return [];
      const minLastAccess = nowMs - idleTimeoutMs;
      await this.pool.query(
        'DELETE FROM scada_sessions WHERE expires_at_ms <= $1 OR last_accessed_at_ms < $2',
        [nowMs, minLastAccess]
      );
      const res = await this.pool.query(
        `SELECT session_hash, username, role, display_name, ip_address, user_agent_hash,
                created_at_ms, last_accessed_at_ms, expires_at_ms, csrf_token
         FROM scada_sessions
         WHERE expires_at_ms > $1 AND last_accessed_at_ms >= $2`,
        [nowMs, minLastAccess]
      );
      return res.rows.map((r) => ({
        sessionHash: String(r.session_hash),
        username: String(r.username),
        role: String(r.role),
        displayName: String(r.display_name),
        ipAddress: String(r.ip_address),
        userAgentHash: String(r.user_agent_hash),
        createdAt: Number(r.created_at_ms),
        lastAccessedAt: Number(r.last_accessed_at_ms),
        expiresAt: Number(r.expires_at_ms),
        csrfToken: String(r.csrf_token),
      }));
    } catch (err) {
      console.warn('[Supabase/Postgres] loadActiveSessions warning:', (err as Error).message);
      return [];
    }
  }

  async saveSession(rec: PersistedSessionRecord): Promise<void> {
    if (!this.pool) return;
    try {
      const ready = await this.ensureSessionTable();
      if (!ready) return;
      await this.pool.query(
        `INSERT INTO scada_sessions (
          session_hash, username, role, display_name, ip_address, user_agent_hash,
          created_at_ms, last_accessed_at_ms, expires_at_ms, csrf_token
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (session_hash) DO UPDATE SET
          last_accessed_at_ms = EXCLUDED.last_accessed_at_ms,
          expires_at_ms = EXCLUDED.expires_at_ms`,
        [
          rec.sessionHash,
          rec.username,
          rec.role,
          rec.displayName,
          rec.ipAddress,
          rec.userAgentHash,
          rec.createdAt,
          rec.lastAccessedAt,
          rec.expiresAt,
          rec.csrfToken,
        ]
      );
    } catch (err) {
      console.warn('[Supabase/Postgres] saveSession warning:', (err as Error).message);
    }
  }

  async touchSession(sessionHash: string, lastAccessedAt: number): Promise<void> {
    if (!this.pool) return;
    try {
      const ready = await this.ensureSessionTable();
      if (!ready) return;
      await this.pool.query(
        'UPDATE scada_sessions SET last_accessed_at_ms = $2 WHERE session_hash = $1',
        [sessionHash, lastAccessedAt]
      );
    } catch {
      // Non-fatal touch failure
    }
  }

  async deleteSession(sessionHash: string): Promise<void> {
    if (!this.pool) return;
    try {
      const ready = await this.ensureSessionTable();
      if (!ready) return;
      await this.pool.query('DELETE FROM scada_sessions WHERE session_hash = $1', [sessionHash]);
    } catch (err) {
      console.warn('[Supabase/Postgres] deleteSession warning:', (err as Error).message);
    }
  }

  async cleanupExpiredSessions(nowMs = Date.now(), idleTimeoutMs = 2 * 60 * 60 * 1000): Promise<void> {
    if (!this.pool) return;
    try {
      const ready = await this.ensureSessionTable();
      if (!ready) return;
      await this.pool.query(
        'DELETE FROM scada_sessions WHERE expires_at_ms <= $1 OR last_accessed_at_ms < $2',
        [nowMs, nowMs - idleTimeoutMs]
      );
    } catch {
      // Non-fatal cleanup failure
    }
  }

  async queryHistory(params: {
    ohtIds?: string[];
    fromUtc: string;
    toUtc: string;
    timeOfDayStart?: string; // HH:mm
    timeOfDayEnd?: string;   // HH:mm
    resolution?: HistoryResolution;
    quality?: 'good' | 'uncertain' | 'bad' | 'missing';
    limit: number;
    cursor?: string;
  }): Promise<{ records: MinuteRecord[]; nextCursor: string | null; total: number }> {
    const fromTime = Date.parse(params.fromUtc);
    const toTime = Date.parse(params.toUtc);
    if (!Number.isFinite(fromTime) || !Number.isFinite(toTime) || fromTime > toTime) {
      throw new Error('Invalid UTC date range');
    }

    const fromUtcIso = new Date(fromTime).toISOString();
    const toUtcIso = new Date(toTime).toISOString();

    let validatedOhtIds: string[] | undefined;
    if (params.ohtIds && params.ohtIds.length > 0) {
      validatedOhtIds = params.ohtIds.map((id) => {
        const parsed = OhtIdSchema.safeParse(id);
        if (!parsed.success) {
          throw new Error(`Invalid OHT ID in history filter: ${id}`);
        }
        return parsed.data;
      });
    }

    if (params.timeOfDayStart && !TIME_OF_DAY_REGEX.test(params.timeOfDayStart)) {
      throw new Error('Invalid timeOfDayStart format (expected HH:mm)');
    }
    if (params.timeOfDayEnd && !TIME_OF_DAY_REGEX.test(params.timeOfDayEnd)) {
      throw new Error('Invalid timeOfDayEnd format (expected HH:mm)');
    }

    const safeLimit = Number.isFinite(params.limit)
      ? Math.min(Math.max(1, Math.trunc(params.limit)), 10000)
      : 100;

    const parsedCursor = params.cursor ? parseHistoryCursor(params.cursor) : null;
    const stepSeconds = getResolutionStepSeconds(params.resolution);

    if (this.isMaintenancePaused()) {
      throw new Error('History storage unavailable during maintenance pause');
    }

    const queryPool = this.readPool ?? this.pool;
    if (queryPool) {
      const client = await queryPool.connect();
      let discard = false;
      try {
        await client.query('BEGIN READ ONLY');
        await client.query("SET LOCAL statement_timeout = '30000'");
        const conditions: string[] = ['bucket_at >= $1', 'bucket_at < $2'];
        const values: unknown[] = [fromUtcIso, toUtcIso];
        let idx = 3;

        if (validatedOhtIds && validatedOhtIds.length > 0) {
          conditions.push(`oht_id = ANY($${idx}::text[])`);
          values.push(validatedOhtIds);
          idx++;
        }

        if (params.timeOfDayStart && params.timeOfDayEnd && params.timeOfDayStart > params.timeOfDayEnd) {
          conditions.push(
            `(TO_CHAR(bucket_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') >= $${idx} OR TO_CHAR(bucket_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') <= $${idx + 1})`
          );
          values.push(params.timeOfDayStart, params.timeOfDayEnd);
          idx += 2;
        } else {
          if (params.timeOfDayStart) {
            conditions.push(`TO_CHAR(bucket_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') >= $${idx}`);
            values.push(params.timeOfDayStart);
            idx++;
          }

          if (params.timeOfDayEnd) {
            conditions.push(`TO_CHAR(bucket_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') <= $${idx}`);
            values.push(params.timeOfDayEnd);
            idx++;
          }
        }

        let qualityClause = '';
        if (params.quality) {
          const qualities = params.quality === 'uncertain' ? ['uncertain', 'partial'] : [params.quality];
          values.push(qualities);
          const predicate = 'quality_coverage = ANY($' + idx++ + '::text[])';
          if (stepSeconds === null) conditions.push(predicate);
          else qualityClause = ' WHERE ' + predicate;
        }
        const whereSql = conditions.join(' AND ');
        let total = 0;
        let rows: any[] = [];

        if (stepSeconds !== null) {
          const stepIdx = idx;
          const baseValues = [...values, stepSeconds];
          idx += 1;

          const groupedCte = `
            WITH base AS (
              SELECT oht_id,
                     date_bin(make_interval(secs => $${stepIdx}::double precision), bucket_at, timestamptz '2000-01-01 00:00:00+05:30') AS agg_bucket_at,
                     bucket_at,
                     level_pct_avg, level_pct_min, level_pct_max,
                     chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
                     flow_m3h_avg, flow_m3h_min, flow_m3h_max,
                     last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
              FROM telemetry_minute
              WHERE ${whereSql}
            ),
            rollup AS (
              SELECT oht_id,
                     agg_bucket_at AS bucket_at,
                     CASE WHEN SUM(CASE WHEN level_pct_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END) > 0
                          THEN ROUND((SUM(CASE WHEN level_pct_avg IS NOT NULL THEN level_pct_avg * GREATEST(sample_count, 1) ELSE 0 END) / SUM(CASE WHEN level_pct_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END))::numeric, 1)
                          ELSE NULL END AS level_pct_avg,
                     MIN(level_pct_min) AS level_pct_min,
                     MAX(level_pct_max) AS level_pct_max,
                     CASE WHEN SUM(CASE WHEN chlorine_mg_l_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END) > 0
                          THEN ROUND((SUM(CASE WHEN chlorine_mg_l_avg IS NOT NULL THEN chlorine_mg_l_avg * GREATEST(sample_count, 1) ELSE 0 END) / SUM(CASE WHEN chlorine_mg_l_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END))::numeric, 3)
                          ELSE NULL END AS chlorine_mg_l_avg,
                     MIN(chlorine_mg_l_min) AS chlorine_mg_l_min,
                     MAX(chlorine_mg_l_max) AS chlorine_mg_l_max,
                     CASE WHEN SUM(CASE WHEN flow_m3h_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END) > 0
                          THEN ROUND((SUM(CASE WHEN flow_m3h_avg IS NOT NULL THEN flow_m3h_avg * GREATEST(sample_count, 1) ELSE 0 END) / SUM(CASE WHEN flow_m3h_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END))::numeric, 1)
                          ELSE NULL END AS flow_m3h_avg,
                     MIN(flow_m3h_min) AS flow_m3h_min,
                     MAX(flow_m3h_max) AS flow_m3h_max,
                     (ARRAY_AGG(last_totalizer_m3 ORDER BY bucket_at DESC) FILTER (WHERE last_totalizer_m3 IS NOT NULL))[1] AS last_totalizer_m3,
                     CASE WHEN SUM(CASE WHEN temperature_c_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END) > 0
                          THEN ROUND((SUM(CASE WHEN temperature_c_avg IS NOT NULL THEN temperature_c_avg * GREATEST(sample_count, 1) ELSE 0 END) / SUM(CASE WHEN temperature_c_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END))::numeric, 2)
                          ELSE NULL END AS temperature_c_avg,
                     SUM(sample_count)::int AS sample_count,
                     CASE
                       WHEN BOOL_OR(quality_coverage = 'good') AND BOOL_OR(quality_coverage IN ('bad', 'uncertain')) THEN 'uncertain'
                       WHEN BOOL_OR(quality_coverage = 'good') THEN 'good'
                       WHEN BOOL_OR(quality_coverage = 'uncertain') THEN 'uncertain'
                       WHEN BOOL_OR(quality_coverage = 'bad') THEN 'bad'
                       ELSE 'missing'
                     END AS quality_coverage,
                     MAX(created_at) AS created_at
              FROM base
              GROUP BY oht_id, agg_bucket_at
            ), grouped AS (SELECT * FROM rollup${qualityClause})
          `;

          const countRes = await client.query(
            `${groupedCte} SELECT COUNT(*)::int AS cnt FROM grouped`,
            baseValues
          );
          total = countRes.rows[0]?.cnt ?? 0;

          let cursorClause = '';
          const dataValues = [...baseValues];
          if (parsedCursor) {
            if (parsedCursor.ohtId) {
              cursorClause = ` WHERE (bucket_at < $${idx} OR (bucket_at = $${idx} AND oht_id > $${idx + 1}))`;
              dataValues.push(parsedCursor.bucketIso, parsedCursor.ohtId);
              idx += 2;
            } else {
              cursorClause = ` WHERE bucket_at < $${idx}`;
              dataValues.push(parsedCursor.bucketIso);
              idx += 1;
            }
          }

          dataValues.push(safeLimit + 1);
          const rowsRes = await client.query(
            `${groupedCte}
             SELECT oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
                    chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
                    flow_m3h_avg, flow_m3h_min, flow_m3h_max,
                    last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
             FROM grouped
             ${cursorClause}
             ORDER BY bucket_at DESC, oht_id ASC
             LIMIT $${idx}`,
            dataValues
          );
          rows = rowsRes.rows;
        } else {
          const countRes = await client.query(
            `SELECT COUNT(*)::int AS cnt FROM telemetry_minute WHERE ${whereSql}`,
            values
          );
          total = countRes.rows[0]?.cnt ?? 0;

          let cursorClause = '';
          const dataValues = [...values];
          if (parsedCursor) {
            if (parsedCursor.ohtId) {
              cursorClause = ` AND (bucket_at < $${idx} OR (bucket_at = $${idx} AND oht_id > $${idx + 1}))`;
              dataValues.push(parsedCursor.bucketIso, parsedCursor.ohtId);
              idx += 2;
            } else {
              cursorClause = ` AND bucket_at < $${idx}`;
              dataValues.push(parsedCursor.bucketIso);
              idx += 1;
            }
          }

          dataValues.push(safeLimit + 1);
          const rowsRes = await client.query(
            `SELECT oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
                    chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
                    flow_m3h_avg, flow_m3h_min, flow_m3h_max,
                    last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
             FROM telemetry_minute
             WHERE ${whereSql}${cursorClause}
             ORDER BY bucket_at DESC, oht_id ASC
             LIMIT $${idx}`,
            dataValues
          );
          rows = rowsRes.rows;
        }

        const mapped: MinuteRecord[] = rows.slice(0, safeLimit).map(mapPgMinuteRow);

        this.isHealthy = true;
        const hasMore = rows.length > safeLimit;
        const lastRow = mapped[mapped.length - 1];
        const nextCursor = hasMore && lastRow ? `${lastRow.bucket_at}|${lastRow.oht_id}` : null;
        return { records: mapped, nextCursor, total };
      } catch (err) {
        this.isHealthy = false;
        throw err;
      } finally {
        try {
          await client.query('ROLLBACK');
        } catch {
          discard = true;
        }
        client.release(discard);
      }
    }

    if (env.STORAGE_MODE === 'postgres') throw new Error('PostgreSQL history unavailable');
    const filtered = this.minuteRecords.filter((r) => {
      const t = new Date(r.bucket_at).getTime();
      if (t < fromTime || t >= toTime) return false;

      if (validatedOhtIds && validatedOhtIds.length > 0) {
        if (!validatedOhtIds.includes(r.oht_id)) return false;
      }

      // Time of day filtering in IST (UTC+05:30)
      if (params.timeOfDayStart || params.timeOfDayEnd) {
        const d = new Date(r.bucket_at);
        // Convert to IST minutes
        const istOffsetMs = 5.5 * 60 * 60 * 1000;
        const istDate = new Date(d.getTime() + istOffsetMs);
        const hours = istDate.getUTCHours();
        const mins = istDate.getUTCMinutes();
        const curMins = hours * 60 + mins;

        const startMins = params.timeOfDayStart
          ? (() => {
              const [sh, sm] = params.timeOfDayStart!.split(':').map(Number);
              return sh * 60 + sm;
            })()
          : null;
        const endMins = params.timeOfDayEnd
          ? (() => {
              const [eh, em] = params.timeOfDayEnd!.split(':').map(Number);
              return eh * 60 + em;
            })()
          : null;

        if (startMins !== null && endMins !== null && startMins > endMins) {
          if (curMins < startMins && curMins > endMins) return false;
        } else {
          if (startMins !== null && curMins < startMins) return false;
          if (endMins !== null && curMins > endMins) return false;
        }
      }

      return true;
    });

    const aggregated = stepSeconds !== null ? aggregateMinuteRecordsByStep(filtered, stepSeconds) : filtered;
    const resultRows = aggregated.filter(r => !params.quality || r.quality_coverage === params.quality ||
      (params.quality === 'uncertain' && r.quality_coverage === 'partial'));

    // Sort descending by bucket_at, ascending by oht_id for deterministic composite cursor
    resultRows.sort((a, b) => {
      const timeDiff = new Date(b.bucket_at).getTime() - new Date(a.bucket_at).getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.oht_id.localeCompare(b.oht_id);
    });

    const total = resultRows.length;

    // Apply cursor pagination
    let startIndex = 0;
    if (parsedCursor) {
      startIndex = resultRows.findIndex((r) => {
        const t = new Date(r.bucket_at).getTime();
        if (parsedCursor.ohtId) {
          return t < parsedCursor.bucketMs || (t === parsedCursor.bucketMs && r.oht_id > parsedCursor.ohtId);
        }
        return t < parsedCursor.bucketMs;
      });
      if (startIndex < 0) {
        return { records: [], nextCursor: null, total };
      }
    }

    const paged = resultRows.slice(startIndex, startIndex + safeLimit).map(sanitizeMinuteRecordForOht);
    const hasMore = startIndex + safeLimit < resultRows.length;
    const lastRow = paged[paged.length - 1];
    const nextCursor = hasMore && lastRow ? `${lastRow.bucket_at}|${lastRow.oht_id}` : null;

    return { records: paged, nextCursor, total };
  }
}

export const scadaDb = new ScadaDatabase();
