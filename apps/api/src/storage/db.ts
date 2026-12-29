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
  type HistoryOrder,
  type OhtId,
  type OhtMetadata,
} from '@dbl-scada/contracts';
import { env, type LtMode } from '../config/env.js';
import { historySort } from './historySort.js';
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

export interface OhtRegistryRow extends OhtMetadata {
  mqttTopic: string | null;
  ltMode: LtMode;
  ltFullOffsetMeters: number | null;
  ltTankHeightMeters: number | null;
  totalizerMultiplier: number;
  lastDataAt: string | null;
}

export interface ProcessStateEventRow {
  stationId: string;
  sampledAt: string;
  signal: string;
  value: unknown;
  quality: string;
}

export interface ScadaHealthMeta {
  spoolPending: number;
  spoolBytes: number;
  registeredOhts: number;
  compactTablesAvailable: boolean;
}

function sanitizeMinuteRecordForOht(
  record: MinuteRecord,
  registry?: ReadonlyMap<string, Pick<OhtMetadata, 'hasFlowMeter'>>
): MinuteRecord {
  const parsedOht = OhtIdSchema.safeParse(record.oht_id);
  if (parsedOht.success && !ohtHasFlowMeter(parsedOht.data, registry)) {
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

function mapPgMinuteRow(
  r: any,
  registry?: ReadonlyMap<string, Pick<OhtMetadata, 'hasFlowMeter'>>
): MinuteRecord {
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
  }, registry);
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

const MAX_PG_MINUTE_CACHE_RECORDS = 2000;
const MINUTE_BATCH_CHUNK_SIZE = 500;
const TELEMETRY_HOUR_BOUNDS_TTL_MS = 60_000;

function isNonTransientSpoolError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { name?: string }).name === 'ZodError') return true;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && /^(22|23|42)/.test(code);
}

/**
 * Resilient SCADA Storage Engine
 * Manages minute and hour rollups, dynamic OHT metadata (OHT-01..OHT-9999), alarm history, and audit logs.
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
  private registryById = new Map<string, OhtRegistryRow>();
  private compactTablesAvailable: boolean | null = null;
  private ohtsRegistryColumnsAvailable: boolean | null = null;
  private ohtsHasLastDataAtColumn: boolean | null = null;
  private telemetryHourBoundsCache: {
    minMs: number;
    maxMs: number;
    distinctHours: number | null;
    isContiguous: boolean;
    checkedAt: number;
  } | null = null;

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

  public hasCompactProcessTables(): boolean {
    return this.compactTablesAvailable === true;
  }

  public setCompactTablesAvailableForTests(available: boolean | null): void {
    this.compactTablesAvailable = available;
  }

  public getHealthMeta(): ScadaHealthMeta {
    return {
      spoolPending: this.getSpoolPendingCount(),
      spoolBytes: this.spool ? this.spool.getTotalBytes() : 0,
      registeredOhts: this.ohts.size,
      compactTablesAvailable: this.compactTablesAvailable === true,
    };
  }

  public async probeSchemaCapabilities(): Promise<{
    compactTables: boolean;
    ohtsRegistryColumns: boolean;
    ohtsLastDataAt: boolean;
  }> {
    const queryPool = this.pool ?? this.readPool;
    if (!queryPool || this.isMaintenancePaused()) {
      return {
        compactTables: this.compactTablesAvailable === true,
        ohtsRegistryColumns: this.ohtsRegistryColumnsAvailable === true,
        ohtsLastDataAt: this.ohtsHasLastDataAtColumn === true,
      };
    }

    try {
      const compactRes = await queryPool.query(
        `SELECT to_regclass('public.process_minute_snapshots') AS snap_tbl,
                to_regclass('public.process_state_events') AS evt_tbl`
      );
      const row = compactRes.rows[0];
      this.compactTablesAvailable = Boolean(row?.snap_tbl && row?.evt_tbl);
    } catch {
      this.compactTablesAvailable = false;
    }

    try {
      const colRes = await queryPool.query(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'ohts'
           AND column_name IN ('mqtt_topic', 'lt_mode', 'has_flow_meter', 'last_data_at')`
      );
      const cols = new Set(colRes.rows.map((r) => String(r.column_name)));
      this.ohtsRegistryColumnsAvailable =
        cols.has('mqtt_topic') && cols.has('lt_mode') && cols.has('has_flow_meter');
      this.ohtsHasLastDataAtColumn = cols.has('last_data_at');
    } catch {
      this.ohtsRegistryColumnsAvailable = false;
      this.ohtsHasLastDataAtColumn = false;
    }

    return {
      compactTables: this.compactTablesAvailable === true,
      ohtsRegistryColumns: this.ohtsRegistryColumnsAvailable === true,
      ohtsLastDataAt: this.ohtsHasLastDataAtColumn === true,
    };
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
      const writePoolMax = env.DB_WRITE_POOL_MAX;
      const readPoolMax = env.DB_READ_POOL_MAX;
      this.pool = new Pool({
        connectionString: env.DATABASE_URL,
        ssl,
        max: writePoolMax,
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
        max: readPoolMax,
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
        .then(async () => {
          console.log(
            `[Supabase/Postgres] Connected to PostgreSQL database (writePool=${writePoolMax}, readPool=${readPoolMax})`
          );
          this.isHealthy = true;
          await this.probeSchemaCapabilities();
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
    const registryEntry = this.registryById.get(oht.id);
    const hasFlowMeter =
      typeof registryEntry?.hasFlowMeter === 'boolean'
        ? registryEntry.hasFlowMeter
        : typeof oht.hasFlowMeter === 'boolean'
          ? oht.hasFlowMeter
          : ohtHasFlowMeter(oht.id, this.registryById);
    const latitude = oht.latitude ?? registryEntry?.latitude ?? coords?.latitude ?? null;
    const longitude = oht.longitude ?? registryEntry?.longitude ?? coords?.longitude ?? null;
    return {
      ...oht,
      hasFlowMeter,
      latitude,
      longitude,
    };
  }

  private buildFallbackRegistryRows(): OhtRegistryRow[] {
    return this.getOhts().map((oht) => {
      const existing = this.registryById.get(oht.id);
      return {
        ...oht,
        mqttTopic: existing?.mqttTopic ?? null,
        ltMode: existing?.ltMode ?? 'inverted_pct',
        ltFullOffsetMeters: existing?.ltFullOffsetMeters ?? null,
        ltTankHeightMeters: existing?.ltTankHeightMeters ?? null,
        totalizerMultiplier: existing?.totalizerMultiplier ?? 1,
        lastDataAt: existing?.lastDataAt ?? null,
      };
    });
  }

  public getOhtRegistrySync(): OhtRegistryRow[] {
    return this.buildFallbackRegistryRows();
  }

  /**
   * Load dynamic OHT registry rows from public.ohts.
   * Gracefully falls back to configured defaults if DB is unavailable or pre-015 columns are absent.
   */
  async getOhtRegistry(): Promise<OhtRegistryRow[]> {
    const queryPool = this.readPool ?? this.pool;
    if (!queryPool || this.isMaintenancePaused()) {
      return this.buildFallbackRegistryRows();
    }

    if (this.ohtsRegistryColumnsAvailable === null || this.ohtsHasLastDataAtColumn === null) {
      await this.probeSchemaCapabilities();
    }

    const toNumOrNull = (v: unknown): number | null => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const normalizeLtMode = (v: unknown): LtMode =>
      v === 'meters_ullage' || v === 'direct_pct' ? v : 'inverted_pct';

    try {
      const useExtended = this.ohtsRegistryColumnsAvailable === true;
      const includeLastDataAt = this.ohtsHasLastDataAtColumn === true;
      const sql = useExtended
        ? `SELECT id, name, site_label, zone, capacity_kl, staged_height_meters, active, display_order,
                  mqtt_topic, lt_mode, lt_full_offset_meters, lt_tank_height_meters,
                  totalizer_multiplier, latitude, longitude, has_flow_meter
                  ${includeLastDataAt ? ', last_data_at' : ''}
           FROM public.ohts
           WHERE active = TRUE
           ORDER BY display_order ASC, id ASC`
        : `SELECT id, name, site_label, zone, capacity_kl, staged_height_meters, active, display_order
           FROM public.ohts
           WHERE active = TRUE
           ORDER BY display_order ASC, id ASC`;

      const res = await queryPool.query(sql);
      if (res.rows.length === 0) {
        return this.buildFallbackRegistryRows();
      }

      const configuredById = new Map<string, OhtMetadata>(CONFIGURED_OHTS.map((o) => [o.id, o]));
      const loaded: OhtRegistryRow[] = [];
      for (const r of res.rows) {
        const parsedId = OhtIdSchema.safeParse(String(r.id ?? '').trim());
        if (!parsedId.success) continue;
        const id = parsedId.data;
        const fallback = configuredById.get(id);
        const rawTopic = useExtended && typeof r.mqtt_topic === 'string' ? r.mqtt_topic.trim() : '';
        const lat = useExtended ? toNumOrNull(r.latitude) : (fallback?.latitude ?? null);
        const lng = useExtended ? toNumOrNull(r.longitude) : (fallback?.longitude ?? null);
        const hasFlowMeter =
          useExtended && typeof r.has_flow_meter === 'boolean'
            ? r.has_flow_meter
            : (fallback?.hasFlowMeter ?? true);
        const lastDataMs =
          includeLastDataAt && r.last_data_at ? new Date(r.last_data_at).getTime() : Number.NaN;
        const displayOrderRaw = Number(r.display_order);
        const displayOrder =
          Number.isInteger(displayOrderRaw) && displayOrderRaw >= 1 && displayOrderRaw <= 9999
            ? displayOrderRaw
            : (fallback?.displayOrder ?? loaded.length + 1);

        const row: OhtRegistryRow = {
          id,
          name: String(r.name ?? fallback?.name ?? id),
          siteLabel: String(r.site_label ?? fallback?.siteLabel ?? id),
          zone: String(r.zone ?? fallback?.zone ?? 'Neemuch Sector'),
          capacityKl: toNumOrNull(r.capacity_kl) ?? fallback?.capacityKl ?? null,
          stagedHeightMeters: toNumOrNull(r.staged_height_meters) ?? fallback?.stagedHeightMeters ?? null,
          latitude: lat ?? fallback?.latitude ?? null,
          longitude: lng ?? fallback?.longitude ?? null,
          hasFlowMeter,
          active: r.active !== false,
          displayOrder,
          mqttTopic: rawTopic || null,
          ltMode: useExtended ? normalizeLtMode(r.lt_mode) : 'inverted_pct',
          ltFullOffsetMeters: useExtended ? toNumOrNull(r.lt_full_offset_meters) : null,
          ltTankHeightMeters: useExtended ? toNumOrNull(r.lt_tank_height_meters) : null,
          totalizerMultiplier: useExtended ? (toNumOrNull(r.totalizer_multiplier) ?? 1) : 1,
          lastDataAt: Number.isFinite(lastDataMs) ? new Date(lastDataMs).toISOString() : null,
        };
        loaded.push(row);
        this.registryById.set(id, row);
        this.ohts.set(id, {
          id: row.id,
          name: row.name,
          siteLabel: row.siteLabel,
          zone: row.zone,
          capacityKl: row.capacityKl,
          stagedHeightMeters: row.stagedHeightMeters,
          latitude: row.latitude,
          longitude: row.longitude,
          hasFlowMeter: row.hasFlowMeter,
          active: row.active,
          displayOrder: row.displayOrder,
        });
      }

      return loaded.length > 0 ? loaded : this.buildFallbackRegistryRows();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '42703') {
        this.ohtsRegistryColumnsAvailable = false;
        this.ohtsHasLastDataAtColumn = false;
      }
      console.warn('[Supabase/Postgres] getOhtRegistry fallback:', (err as Error).message);
      return this.buildFallbackRegistryRows();
    }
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
    const sanitized = sanitizeMinuteRecordForOht(record, this.registryById);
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

  /**
   * Batch-upsert one-minute OHT aggregates in a single multi-row INSERT per chunk,
   * then best-effort advance ohts.last_data_at without rolling back telemetry writes.
   */
  async saveMinuteRecordsBatch(records: MinuteRecord[]): Promise<void> {
    if (!records.length) return;

    // Deduplicate within the batch keeping the highest sample_count (or latest created_at on tie)
    const deduped = new Map<string, MinuteRecord>();
    for (const raw of records) {
      const sanitized = sanitizeMinuteRecordForOht(raw, this.registryById);
      const key = `${sanitized.oht_id}|${sanitized.bucket_at}`;
      const existing = deduped.get(key);
      if (
        !existing ||
        sanitized.sample_count > existing.sample_count ||
        (sanitized.sample_count === existing.sample_count &&
          sanitized.created_at >= existing.created_at)
      ) {
        deduped.set(key, sanitized);
      }
    }

    const batch = Array.from(deduped.values());
    for (const rec of batch) {
      this.upsertMinuteInMemory(rec);
    }

    if (this.isMaintenancePaused()) {
      for (const rec of batch) {
        if (!this.spool?.append('minute', rec)) {
          console.error(
            `[DiskSpool] Maintenance pause active and spool refused minute record for ${rec.oht_id} ${rec.bucket_at}`
          );
        }
      }
      return;
    }

    if (!this.pool) {
      return;
    }

    const latestByOht = new Map<string, string>();
    for (let offset = 0; offset < batch.length; offset += MINUTE_BATCH_CHUNK_SIZE) {
      const chunk = batch.slice(offset, offset + MINUTE_BATCH_CHUNK_SIZE);
      try {
        await this.upsertMinuteRecordsChunkToPg(chunk);
        this.isHealthy = true;
        for (const rec of chunk) {
          const prevIso = latestByOht.get(rec.oht_id);
          if (!prevIso || Date.parse(rec.bucket_at) > Date.parse(prevIso)) {
            latestByOht.set(rec.oht_id, rec.bucket_at);
          }
        }
      } catch (err) {
        this.isHealthy = false;
        let allSpooled = true;
        for (const rec of chunk) {
          if (!(this.spool?.append('minute', rec) ?? false)) {
            allSpooled = false;
          }
        }
        if (!allSpooled) {
          throw err;
        }
        console.warn(
          `[Supabase/Postgres] Batched minute write failed (${chunk.length} rows), safely spooled to WAL:`,
          (err as Error).message
        );
      }
    }

    if (latestByOht.size > 0 && this.ohtsHasLastDataAtColumn !== false) {
      await this.updateOhtsLastDataAt(latestByOht);
    }
  }

  private async upsertMinuteRecordsChunkToPg(chunk: MinuteRecord[]): Promise<void> {
    if (!this.pool || !chunk.length) return;
    if (chunk.length === 1) {
      await this.upsertMinuteRecordToPg(chunk[0]);
      return;
    }

    const placeholders: string[] = [];
    const values: unknown[] = [];
    for (const record of chunk) {
      const base = values.length;
      placeholders.push(
        `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11},$${base + 12},$${base + 13},$${base + 14},$${base + 15})`
      );
      values.push(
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
        record.quality_coverage
      );
    }

    await this.pool.query(
      `INSERT INTO telemetry_minute (
        oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
        chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
        flow_m3h_avg, flow_m3h_min, flow_m3h_max,
        last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage
      ) VALUES ${placeholders.join(',')}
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
      values
    );
  }

  private async updateOhtsLastDataAt(latestByOht: Map<string, string>): Promise<void> {
    if (!this.pool || latestByOht.size === 0) return;
    const rows = Array.from(latestByOht.entries()).map(([oht_id, bucket_at]) => ({
      oht_id,
      bucket_at,
    }));
    try {
      await this.pool.query(
        `UPDATE public.ohts AS o
         SET last_data_at = GREATEST(COALESCE(o.last_data_at, v.max_bucket), v.max_bucket)
         FROM (
           SELECT oht_id, MAX(bucket_at) AS max_bucket
           FROM jsonb_to_recordset($1::jsonb) AS r(oht_id text, bucket_at timestamptz)
           GROUP BY oht_id
         ) v
         WHERE o.id = v.oht_id
           AND (o.last_data_at IS NULL OR o.last_data_at < v.max_bucket)`,
        [JSON.stringify(rows)]
      );
      if (this.ohtsHasLastDataAtColumn === null) {
        this.ohtsHasLastDataAtColumn = true;
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '42703') {
        this.ohtsHasLastDataAtColumn = false;
        return;
      }
      console.warn('[Supabase/Postgres] Non-fatal last_data_at update warning:', (err as Error).message);
    }
  }

  /**
   * Compact wide-row dual-write into public.process_minute_snapshots (1 row per station per UTC minute).
   * Safe no-op when pool unavailable, paused, or migration 016 is absent.
   */
  async upsertProcessMinuteSnapshot(
    stationId: string,
    bucketAtIso: string,
    payload: Record<string, unknown>,
    qualityMap: Record<string, string>,
    sampleCount = 1
  ): Promise<boolean> {
    if (!this.pool || this.isMaintenancePaused() || this.compactTablesAvailable !== true) {
      return false;
    }
    const safeCount = Math.max(1, Math.trunc(sampleCount));
    try {
      await this.pool.query(
        `INSERT INTO public.process_minute_snapshots (station_id, bucket_at, payload, quality_map, sample_count)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
         ON CONFLICT (station_id, bucket_at) DO UPDATE SET
           payload = public.process_minute_snapshots.payload || EXCLUDED.payload,
           quality_map = COALESCE(public.process_minute_snapshots.quality_map, '{}'::jsonb) || COALESCE(EXCLUDED.quality_map, '{}'::jsonb),
           sample_count = GREATEST(public.process_minute_snapshots.sample_count, 0) + EXCLUDED.sample_count`,
        [stationId, bucketAtIso, JSON.stringify(payload), JSON.stringify(qualityMap), safeCount]
      );
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '42P01') {
        this.compactTablesAvailable = false;
      }
      throw err;
    }
  }

  /**
   * Batch insert instant discrete state transitions (*_run / *_trip / boolean) into public.process_state_events.
   * Safe no-op when pool unavailable, paused, or migration 016 is absent.
   */
  async insertProcessStateEvents(events: ProcessStateEventRow[]): Promise<boolean> {
    if (!events.length || !this.pool || this.isMaintenancePaused() || this.compactTablesAvailable !== true) {
      return false;
    }
    try {
      await this.pool.query(
        `INSERT INTO public.process_state_events (station_id, sampled_at, signal, value, quality)
         SELECT r."stationId", r."sampledAt", r.signal, COALESCE(r.value, 'null'::jsonb), r.quality
         FROM jsonb_to_recordset($1::jsonb)
           AS r("stationId" text, "sampledAt" timestamptz, signal text, value jsonb, quality text)
         ON CONFLICT (station_id, sampled_at, signal) DO NOTHING`,
        [JSON.stringify(events)]
      );
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '42P01') {
        this.compactTablesAvailable = false;
      }
      throw err;
    }
  }

  /**
   * Idempotently aggregate completed UTC hours from telemetry_minute into telemetry_hour.
   * Zero deletion; bounds each run to maxHoursPerRun to stay safely within statement_timeout.
   */
  async rollupCompletedHours(maxHoursPerRun = 168): Promise<number> {
    if (!this.pool || this.isMaintenancePaused()) {
      return 0;
    }
    const safeMaxHours = Math.max(1, Math.min(Math.trunc(maxHoursPerRun), 720));
    const endCapRes = await this.pool.query(
      `SELECT date_trunc('hour', NOW()) AS current_hour,
              (SELECT MAX(bucket_at) FROM telemetry_hour) AS max_hour`
    );
    const currentHourMs = new Date(endCapRes.rows[0]?.current_hour ?? Date.now()).getTime();
    if (!Number.isFinite(currentHourMs)) return 0;

    let startMs: number;
    if (endCapRes.rows[0]?.max_hour) {
      const maxHourMs = new Date(endCapRes.rows[0].max_hour).getTime();
      if (!Number.isFinite(maxHourMs)) return 0;
      startMs = maxHourMs - 2 * 3_600_000;
    } else {
      const minMinRes = await this.pool.query(
        `SELECT date_trunc('hour', MIN(bucket_at)) AS min_hour
         FROM telemetry_minute
         WHERE bucket_at < $1`,
        [new Date(currentHourMs).toISOString()]
      );
      if (!minMinRes.rows[0]?.min_hour) {
        return 0;
      }
      startMs = new Date(minMinRes.rows[0].min_hour).getTime();
      if (!Number.isFinite(startMs)) return 0;
    }

    const endMs = Math.min(currentHourMs, startMs + safeMaxHours * 3_600_000);
    if (endMs <= startMs) return 0;

    const res = await this.pool.query(
      `INSERT INTO telemetry_hour (
         oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
         chlorine_mg_l_avg, flow_m3h_avg, last_totalizer_m3, total_flow_m3, sample_count
       )
       SELECT
         oht_id,
         date_trunc('hour', bucket_at) AS hour_bucket,
         CASE WHEN SUM(CASE WHEN level_pct_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END) > 0
              THEN ROUND((SUM(CASE WHEN level_pct_avg IS NOT NULL THEN level_pct_avg * GREATEST(sample_count, 1) ELSE 0 END) /
                          SUM(CASE WHEN level_pct_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END))::numeric, 2)
              ELSE NULL END AS level_pct_avg,
         MIN(level_pct_min) AS level_pct_min,
         MAX(level_pct_max) AS level_pct_max,
         CASE WHEN SUM(CASE WHEN chlorine_mg_l_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END) > 0
              THEN ROUND((SUM(CASE WHEN chlorine_mg_l_avg IS NOT NULL THEN chlorine_mg_l_avg * GREATEST(sample_count, 1) ELSE 0 END) /
                          SUM(CASE WHEN chlorine_mg_l_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END))::numeric, 3)
              ELSE NULL END AS chlorine_mg_l_avg,
         CASE WHEN SUM(CASE WHEN flow_m3h_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END) > 0
              THEN ROUND((SUM(CASE WHEN flow_m3h_avg IS NOT NULL THEN flow_m3h_avg * GREATEST(sample_count, 1) ELSE 0 END) /
                          SUM(CASE WHEN flow_m3h_avg IS NOT NULL THEN GREATEST(sample_count, 1) ELSE 0 END))::numeric, 2)
              ELSE NULL END AS flow_m3h_avg,
         (ARRAY_AGG(last_totalizer_m3 ORDER BY bucket_at DESC) FILTER (WHERE last_totalizer_m3 IS NOT NULL))[1] AS last_totalizer_m3,
         CASE WHEN MIN(last_totalizer_m3) IS NOT NULL
                   AND MAX(last_totalizer_m3) >= MIN(last_totalizer_m3)
                   AND (MAX(last_totalizer_m3) - MIN(last_totalizer_m3)) <= 99999999.99
              THEN ROUND((MAX(last_totalizer_m3) - MIN(last_totalizer_m3))::numeric, 2)
              ELSE NULL END AS total_flow_m3,
         SUM(sample_count)::int AS sample_count
       FROM telemetry_minute
       WHERE bucket_at >= $1 AND bucket_at < $2
       GROUP BY oht_id, date_trunc('hour', bucket_at)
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
      [new Date(startMs).toISOString(), new Date(endMs).toISOString()]
    );
    this.telemetryHourBoundsCache = null;
    return res.rowCount ?? 0;
  }

  private async getTelemetryHourCoverage(client: {
    query: (sql: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
  }): Promise<{ minMs: number; maxMs: number; distinctHours: number | null; isContiguous: boolean } | null> {
    const now = Date.now();
    if (
      this.telemetryHourBoundsCache &&
      now - this.telemetryHourBoundsCache.checkedAt < TELEMETRY_HOUR_BOUNDS_TTL_MS
    ) {
      return {
        minMs: this.telemetryHourBoundsCache.minMs,
        maxMs: this.telemetryHourBoundsCache.maxMs,
        distinctHours: this.telemetryHourBoundsCache.distinctHours,
        isContiguous: this.telemetryHourBoundsCache.isContiguous,
      };
    }
    try {
      const res = await client.query(
        `SELECT MIN(bucket_at) AS min_b,
                MAX(bucket_at) AS max_b,
                COUNT(DISTINCT bucket_at)::int AS distinct_hours
         FROM telemetry_hour`
      );
      const minRaw = res.rows[0]?.min_b;
      const maxRaw = res.rows[0]?.max_b;
      if (!minRaw || !maxRaw) {
        return null;
      }
      const minMs = new Date(minRaw as string | Date).getTime();
      const maxMs = new Date(maxRaw as string | Date).getTime();
      if (!Number.isFinite(minMs) || !Number.isFinite(maxMs) || maxMs < minMs) {
        return null;
      }
      const rawDistinct = res.rows[0]?.distinct_hours;
      const distinctHours =
        rawDistinct === undefined || rawDistinct === null ? null : Number(rawDistinct);
      const expectedHours = Math.floor((maxMs - minMs) / 3_600_000) + 1;
      const isContiguous =
        distinctHours === null
          ? true
          : Number.isFinite(distinctHours) && distinctHours >= expectedHours;
      this.telemetryHourBoundsCache = {
        minMs,
        maxMs,
        distinctHours: distinctHours !== null && Number.isFinite(distinctHours) ? distinctHours : null,
        isContiguous,
        checkedAt: now,
      };
      return {
        minMs,
        maxMs,
        distinctHours: this.telemetryHourBoundsCache.distinctHours,
        isContiguous,
      };
    } catch {
      return null;
    }
  }

  private async isTelemetryHourRangeContiguous(
    client: {
      query: (sql: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
    },
    coverage: { isContiguous: boolean },
    fromMs: number,
    toMs: number
  ): Promise<boolean> {
    if (toMs <= fromMs) return false;
    if (coverage.isContiguous) return true;
    const expectedHours = Math.ceil((toMs - fromMs) / 3_600_000);
    try {
      const res = await client.query(
        `SELECT COUNT(DISTINCT bucket_at)::int AS distinct_hours
         FROM telemetry_hour
         WHERE bucket_at >= $1 AND bucket_at < $2`,
        [new Date(fromMs).toISOString(), new Date(toMs).toISOString()]
      );
      const rawDistinct = res.rows[0]?.distinct_hours;
      if (rawDistinct === undefined || rawDistinct === null) return false;
      const distinctHours = Number(rawDistinct);
      return Number.isFinite(distinctHours) && distinctHours >= expectedHours;
    } catch {
      return false;
    }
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
        const mapped = res.rows.map((r) => mapPgMinuteRow(r, this.registryById));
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

  /**
   * Read-only indexed lookup of the latest recorded telemetry_minute bucket timestamp per OHT.
   * Uses idx_telemetry_minute_oht_bucket (oht_id, bucket_at DESC) via LATERAL LIMIT 1 so cost stays O(N).
   * Returns an empty map in memory mode, during maintenance pause, or when no rows exist.
   */
  async getLatestOhtBucketTimes(ohtIds: readonly string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const validIds = Array.from(
      new Set(
        ohtIds
          .map((id) => OhtIdSchema.safeParse(id))
          .filter((parsed): parsed is { success: true; data: OhtId } => parsed.success)
          .map((parsed) => parsed.data)
      )
    );
    if (validIds.length === 0) return result;

    const queryPool = this.readPool ?? this.pool;
    if (!queryPool || this.isMaintenancePaused()) {
      return result;
    }

    try {
      const res = await queryPool.query(
        `SELECT t.id AS oht_id, m.bucket_at
         FROM unnest($1::text[]) AS t(id)
         LEFT JOIN LATERAL (
           SELECT bucket_at
           FROM telemetry_minute
           WHERE oht_id = t.id
           ORDER BY bucket_at DESC
           LIMIT 1
         ) m ON TRUE
         WHERE m.bucket_at IS NOT NULL`,
        [validIds]
      );
      for (const row of res.rows) {
        if (!row?.oht_id || !row?.bucket_at) continue;
        const parsedId = OhtIdSchema.safeParse(String(row.oht_id));
        if (!parsedId.success) continue;
        const ms = new Date(row.bucket_at).getTime();
        if (!Number.isFinite(ms)) continue;
        result.set(parsedId.data, new Date(ms).toISOString());
      }
      return result;
    } catch (err) {
      this.isHealthy = false;
      console.warn('[Supabase/Postgres] getLatestOhtBucketTimes warning:', (err as Error).message);
      return result;
    }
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

  async queryHistory(params: HistoryOrder & {
    ohtIds?: string[];
    fromUtc: string;
    toUtc: string;
    timeOfDayStart?: string; // HH:mm
    timeOfDayEnd?: string;   // HH:mm
    resolution?: HistoryResolution;
    quality?: 'good' | 'uncertain' | 'bad' | 'missing';
    limit: number;
    includeTotal?: boolean;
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

    const sort = historySort(params);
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
        let source = `telemetry_minute WHERE ${whereSql}`;
        let prefix = '';
        const canUseHourRollup =
          (params.resolution === '1h' || params.resolution === '1d') &&
          !params.quality &&
          !params.timeOfDayStart &&
          !params.timeOfDayEnd;

        const includeTotal = params.includeTotal !== false;
        if (canUseHourRollup) {
          const hourCoverage = await this.getTelemetryHourCoverage(client);
          const isUtcHourAligned =
            fromTime % 3_600_000 === 0 && toTime % 3_600_000 === 0;
          if (
            hourCoverage &&
            params.resolution === '1h' &&
            isUtcHourAligned &&
            hourCoverage.minMs <= fromTime &&
            hourCoverage.maxMs + 3_600_000 >= toTime &&
            (await this.isTelemetryHourRangeContiguous(client, hourCoverage, fromTime, toTime))
          ) {
            source = `telemetry_hour WHERE ${whereSql}`;
            const dataValues = [...values];
            const { seek, orderBy } = sort.sql(dataValues);
            const limitIndex = dataValues.push(safeLimit + 1);
            const useWindowTotal = includeTotal && !params.cursor;
            let total = 0;
            if (includeTotal && params.cursor) {
              const countRes = await client.query(
                `SELECT COUNT(*)::int AS cnt FROM ${source}`,
                values
              );
              total = countRes.rows[0]?.cnt ?? 0;
            }
            const { rows } = await client.query(
              `SELECT oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
                      chlorine_mg_l_avg, NULL::numeric AS chlorine_mg_l_min, NULL::numeric AS chlorine_mg_l_max,
                      flow_m3h_avg, NULL::numeric AS flow_m3h_min, NULL::numeric AS flow_m3h_max,
                      last_totalizer_m3, NULL::numeric AS temperature_c_avg,
                      sample_count, 'good'::varchar AS quality_coverage, created_at${useWindowTotal ? ', COUNT(*) OVER()::int AS __total_count' : ''}
               FROM ${source}${seek}
               ORDER BY ${orderBy}
               LIMIT $${limitIndex}`,
              dataValues
            );
            const mapped: MinuteRecord[] = rows
              .slice(0, safeLimit)
              .map((r) => mapPgMinuteRow(r, this.registryById));
            if (useWindowTotal) {
              total = rows.length > 0 ? Number(rows[0].__total_count ?? mapped.length) : 0;
            } else if (!includeTotal) {
              total = mapped.length;
            }
            this.isHealthy = true;
            const hasMore = rows.length > safeLimit;
            const lastRow = mapped[mapped.length - 1];
            const nextCursor = hasMore && lastRow ? sort.cursorFor(lastRow) : null;
            return { records: mapped, nextCursor, total };
          }
          if (hourCoverage && params.resolution === '1d') {
            const ceilHourMs = Math.ceil(fromTime / 3_600_000) * 3_600_000;
            const floorHourMs = Math.floor(toTime / 3_600_000) * 3_600_000;
            const midFromMs = Math.max(ceilHourMs, hourCoverage.minMs);
            const midToMs = Math.min(floorHourMs, hourCoverage.maxMs + 3_600_000);
            if (
              midToMs > midFromMs &&
              (await this.isTelemetryHourRangeContiguous(client, hourCoverage, midFromMs, midToMs))
            ) {
              const stepIdx = values.push(stepSeconds);
              const midFromIdx = values.push(new Date(midFromMs).toISOString());
              const midToIdx = values.push(new Date(midToMs).toISOString());
              const ohtFilterSql =
                validatedOhtIds && validatedOhtIds.length > 0
                  ? ' AND oht_id = ANY($3::text[])'
                  : '';
              source = 'grouped WHERE TRUE';
              prefix = `
                WITH base AS (
                  SELECT oht_id,
                         date_bin(make_interval(secs => $${stepIdx}::double precision), bucket_at, timestamptz '2000-01-01 00:00:00+05:30') AS agg_bucket_at,
                         bucket_at,
                         level_pct_avg, level_pct_min, level_pct_max,
                         chlorine_mg_l_avg, NULL::numeric AS chlorine_mg_l_min, NULL::numeric AS chlorine_mg_l_max,
                         flow_m3h_avg, NULL::numeric AS flow_m3h_min, NULL::numeric AS flow_m3h_max,
                         last_totalizer_m3, NULL::numeric AS temperature_c_avg,
                         sample_count, 'good'::varchar AS quality_coverage, created_at
                  FROM telemetry_hour
                  WHERE bucket_at >= $${midFromIdx} AND bucket_at < $${midToIdx}${ohtFilterSql}
                  UNION ALL
                  SELECT oht_id,
                         date_bin(make_interval(secs => $${stepIdx}::double precision), bucket_at, timestamptz '2000-01-01 00:00:00+05:30') AS agg_bucket_at,
                         bucket_at,
                         level_pct_avg, level_pct_min, level_pct_max,
                         chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
                         flow_m3h_avg, flow_m3h_min, flow_m3h_max,
                         last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
                  FROM telemetry_minute
                  WHERE ${whereSql} AND (bucket_at < $${midFromIdx} OR bucket_at >= $${midToIdx})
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
                         'good'::varchar AS quality_coverage,
                         MAX(created_at) AS created_at
                  FROM base
                  GROUP BY oht_id, agg_bucket_at
                ), grouped AS (SELECT * FROM rollup)
              `;
            }
          }
        }

        if (!prefix && stepSeconds !== null) {
          const stepIdx = values.push(stepSeconds);
          source = 'grouped WHERE TRUE';
          prefix = `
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
                       WHEN BOOL_OR(quality_coverage = 'good') AND BOOL_OR(quality_coverage IN ('bad', 'uncertain', 'partial')) THEN 'uncertain'
                       WHEN BOOL_OR(quality_coverage = 'good') THEN 'good'
                       WHEN BOOL_OR(quality_coverage IN ('uncertain', 'partial')) THEN 'uncertain'
                       WHEN BOOL_OR(quality_coverage = 'bad') THEN 'bad'
                       ELSE 'missing'
                     END AS quality_coverage,
                     MAX(created_at) AS created_at
              FROM base
              GROUP BY oht_id, agg_bucket_at
            ), grouped AS (SELECT * FROM rollup${qualityClause})
          `;
        }

        const useWindowTotal = includeTotal && !params.cursor;
        let total = 0;
        if (includeTotal && params.cursor) {
          const countRes = await client.query(
            `${prefix} SELECT COUNT(*)::int AS cnt FROM ${source}`,
            values
          );
          total = countRes.rows[0]?.cnt ?? 0;
        }
        const dataValues = [...values];
        const { seek, orderBy } = sort.sql(dataValues);
        const limitIndex = dataValues.push(safeLimit + 1);
        const { rows } = await client.query(
          `${prefix}
           SELECT oht_id, bucket_at, level_pct_avg, level_pct_min, level_pct_max,
                  chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
                  flow_m3h_avg, flow_m3h_min, flow_m3h_max,
                  last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at${useWindowTotal ? ', COUNT(*) OVER()::int AS __total_count' : ''}
           FROM ${source}${seek}
           ORDER BY ${orderBy}
           LIMIT $${limitIndex}`,
          dataValues
        );

        const mapped: MinuteRecord[] = rows
          .slice(0, safeLimit)
          .map((r) => mapPgMinuteRow(r, this.registryById));

        if (useWindowTotal) {
          total = rows.length > 0 ? Number(rows[0].__total_count ?? mapped.length) : 0;
        } else if (!includeTotal) {
          total = mapped.length;
        }

        this.isHealthy = true;
        const hasMore = rows.length > safeLimit;
        const lastRow = mapped[mapped.length - 1];
        const nextCursor = hasMore && lastRow ? sort.cursorFor(lastRow) : null;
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
    const resultRows = aggregated
      .filter(r => !params.quality || r.quality_coverage === params.quality ||
        (params.quality === 'uncertain' && r.quality_coverage === 'partial'))
      .map((r) => sanitizeMinuteRecordForOht(r, this.registryById))
      .sort(sort.compare);
    const total = resultRows.length;
    const startIndex = params.cursor ? resultRows.findIndex(sort.after) : 0;
    if (startIndex < 0) return { records: [], nextCursor: null, total };
    const paged = resultRows.slice(startIndex, startIndex + safeLimit);
    const hasMore = startIndex + safeLimit < total;
    const lastRow = paged[paged.length - 1];
    const nextCursor = hasMore && lastRow ? sort.cursorFor(lastRow) : null;

    return { records: paged, nextCursor, total };
  }
}

export const scadaDb = new ScadaDatabase();
