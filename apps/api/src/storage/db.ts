import fs from 'fs';
import { Pool } from 'pg';
import { CONFIGURED_OHTS, OhtIdSchema, type OhtMetadata } from '@dbl-scada/contracts';
import { env } from '../config/env.js';

const TIME_OF_DAY_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function resolvePostgresSslConfig(databaseUrl: string): false | { rejectUnauthorized: boolean; ca?: string } {
  const lower = databaseUrl.toLowerCase();
  if (
    lower.includes('localhost') ||
    lower.includes('127.0.0.1') ||
    lower.includes('sslmode=disable')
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

/**
 * Resilient SCADA Storage Engine
 * Manages minute and hour rollups, 12 OHT metadata, alarm history, and audit logs.
 */
class ScadaDatabase {
  public ohts: Map<string, OhtMetadata> = new Map();
  public minuteRecords: MinuteRecord[] = [];
  public hourRecords: HourRecord[] = [];
  public isHealthy: boolean = true;
  private maxMinuteRecords = 50000;
  private pool: Pool | null = null;

  constructor() {
    this.seedOhts();
    this.initPostgresPool();
  }

  private initPostgresPool(): void {
    if (env.STORAGE_MODE !== 'postgres' || !env.DATABASE_URL) {
      return;
    }
    try {
      this.pool = new Pool({
        connectionString: env.DATABASE_URL,
        ssl: resolvePostgresSslConfig(env.DATABASE_URL),
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        query_timeout: 15000,
        statement_timeout: 15000,
      });

      this.pool.on('error', (err) => {
        console.warn('[Supabase/Postgres] Pool error:', err.message);
        this.isHealthy = false;
      });

      this.pool
        .query('SELECT 1')
        .then(() => {
          console.log('[Supabase/Postgres] Connected to PostgreSQL database');
          this.isHealthy = true;
        })
        .catch((err) => {
          this.isHealthy = false;
          console.warn('[Supabase/Postgres] Connection warning (history storage degraded until reachable):', err.message);
        });
    } catch (err) {
      this.isHealthy = false;
      console.warn('[Supabase/Postgres] Failed to initialize pool:', err);
      this.pool = null;
    }
  }

  private seedOhts(): void {
    for (const oht of CONFIGURED_OHTS) {
      this.ohts.set(oht.id, { ...oht });
    }
  }

  getOhts(): OhtMetadata[] {
    return Array.from(this.ohts.values()).sort((a, b) => a.displayOrder - b.displayOrder);
  }

  getOhtById(id: string): OhtMetadata | null {
    return this.ohts.get(id) ?? null;
  }

  async saveMinuteRecord(record: MinuteRecord): Promise<void> {
    try {
      // Upsert: replace if matching (oht_id, bucket_at)
      const existingIdx = this.minuteRecords.findIndex(
        (r) => r.oht_id === record.oht_id && r.bucket_at === record.bucket_at
      );

      if (existingIdx >= 0) {
        this.minuteRecords[existingIdx] = record;
      } else {
        this.minuteRecords.push(record);
        if (this.minuteRecords.length > this.maxMinuteRecords) {
          this.minuteRecords.shift(); // Evict oldest
        }
      }

      if (this.pool) {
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
            quality_coverage = EXCLUDED.quality_coverage`,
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

      this.isHealthy = true;
    } catch (err) {
      this.isHealthy = false;
      throw err;
    }
  }

  async queryHistory(params: {
    ohtIds?: string[];
    fromUtc: string;
    toUtc: string;
    timeOfDayStart?: string; // HH:mm
    timeOfDayEnd?: string;   // HH:mm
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

    if (this.pool) {
      try {
        const conditions: string[] = ['bucket_at >= $1', 'bucket_at < $2'];
        const values: unknown[] = [fromUtcIso, toUtcIso];
        let idx = 3;

        if (validatedOhtIds && validatedOhtIds.length > 0) {
          conditions.push(`oht_id = ANY($${idx}::text[])`);
          values.push(validatedOhtIds);
          idx++;
        }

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

        const whereSql = conditions.join(' AND ');
        const countRes = await this.pool.query(
          `SELECT COUNT(*)::int AS cnt FROM telemetry_minute WHERE ${whereSql}`,
          values
        );
        const total: number = countRes.rows[0]?.cnt ?? 0;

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
        const rowsRes = await this.pool.query(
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

        const toNum = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
        const mapped: MinuteRecord[] = rowsRes.rows.slice(0, safeLimit).map((r) => ({
          oht_id: r.oht_id,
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
          quality_coverage: r.quality_coverage,
          created_at: new Date(r.created_at).toISOString(),
        }));

        this.isHealthy = true;
        const hasMore = rowsRes.rows.length > safeLimit;
        const lastRow = mapped[mapped.length - 1];
        const nextCursor = hasMore && lastRow ? `${lastRow.bucket_at}|${lastRow.oht_id}` : null;
        return { records: mapped, nextCursor, total };
      } catch (err) {
        this.isHealthy = false;
        console.warn('[Supabase/Postgres] queryHistory fallback to memory:', (err as Error).message);
      }
    }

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

        if (params.timeOfDayStart) {
          const [sh, sm] = params.timeOfDayStart.split(':').map(Number);
          if (curMins < sh * 60 + sm) return false;
        }

        if (params.timeOfDayEnd) {
          const [eh, em] = params.timeOfDayEnd.split(':').map(Number);
          if (curMins > eh * 60 + em) return false;
        }
      }

      return true;
    });

    // Sort descending by bucket_at, ascending by oht_id for deterministic composite cursor
    filtered.sort((a, b) => {
      const timeDiff = new Date(b.bucket_at).getTime() - new Date(a.bucket_at).getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.oht_id.localeCompare(b.oht_id);
    });

    const total = filtered.length;

    // Apply cursor pagination
    let startIndex = 0;
    if (parsedCursor) {
      startIndex = filtered.findIndex((r) => {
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

    const paged = filtered.slice(startIndex, startIndex + safeLimit);
    const hasMore = startIndex + safeLimit < filtered.length;
    const lastRow = paged[paged.length - 1];
    const nextCursor = hasMore && lastRow ? `${lastRow.bucket_at}|${lastRow.oht_id}` : null;

    return { records: paged, nextCursor, total };
  }
}

export const scadaDb = new ScadaDatabase();
