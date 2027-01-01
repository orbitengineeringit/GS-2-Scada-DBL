import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  OhtIdSchema,
  ohtHasFlowMeter,
  WsDeltaMessageSchema,
} from '@dbl-scada/contracts';
import { env, parseEnv } from './config/env.js';
import { scadaDb, type MinuteRecord, type OhtRegistryRow } from './storage/db.js';
import { mqttGateway } from './ingest/mqttGateway.js';
import { LiveTelemetryStore } from './telemetry/liveStore.js';
import { alarmEngine } from './alarms/alarmEngine.js';
import { LoginRateLimiter } from './auth/rateLimiter.js';
import { wsManager } from './live/wsServer.js';
import { buildCspPolicy } from './server.js';
import { hashPassword } from './auth/password.js';
import { reportEmailService } from './email/reportEmailService.js';
import { buildEmailReport } from './email/reportEmailBuilder.js';
import { ProcessHistory } from './history/intakeHistory.js';
import { IntakeRecordSchema } from '@dbl-scada/contracts';

function makeMinute(ohtId: string, bucketAt: string, sampleCount = 1, level = 55): MinuteRecord {
  return {
    oht_id: ohtId,
    bucket_at: bucketAt,
    level_pct_avg: level,
    level_pct_min: level,
    level_pct_max: level,
    chlorine_mg_l_avg: 0.45,
    chlorine_mg_l_min: 0.45,
    chlorine_mg_l_max: 0.45,
    flow_m3h_avg: 12.5,
    flow_m3h_min: 12.5,
    flow_m3h_max: 12.5,
    last_totalizer_m3: 1000,
    temperature_c_avg: null,
    sample_count: sampleCount,
    quality_coverage: 'good',
    created_at: bucketAt,
  };
}

describe('318-OHT Scaling, Dual-Write, Rollup, WS Throttle & Security', () => {
  const origStorageMode = env.STORAGE_MODE;
  const origDualWrite = env.PROCESS_DUAL_WRITE_COMPACT;

  afterEach(() => {
    const dbAny = scadaDb as unknown as {
      pool: unknown;
      readPool: unknown;
      ohtsHasLastDataAtColumn: boolean | null;
      ohtsRegistryColumnsAvailable: boolean | null;
      telemetryHourBoundsCache: unknown;
    };
    dbAny.pool = null;
    dbAny.readPool = null;
    dbAny.ohtsHasLastDataAtColumn = null;
    dbAny.ohtsRegistryColumnsAvailable = null;
    dbAny.telemetryHourBoundsCache = null;
    scadaDb.setCompactTablesAvailableForTests(null);
    scadaDb.setMaintenancePause(false);
    scadaDb.isHealthy = true;
    scadaDb.configureSpool(null);
    env.STORAGE_MODE = origStorageMode;
    env.PROCESS_DUAL_WRITE_COMPACT = origDualWrite;
    alarmEngine.events.length = 0;
    for (const rule of alarmEngine.rules.values()) {
      rule.enabled = false;
    }
    reportEmailService.resetForTests();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('supports new 318-OHT env defaults while keeping OHT-01..37 compatibility', () => {
    const parsed = parseEnv({ NODE_ENV: 'test' });
    expect(parsed.PROCESS_PERSIST_INTERVAL_MS).toBe(0); // test override preserved
    expect(parsed.PROCESS_DUAL_WRITE_COMPACT).toBe(true);
    expect(parsed.DB_WRITE_POOL_MAX).toBe(10);
    expect(parsed.DB_READ_POOL_MAX).toBe(12);
    expect(parsed.SPOOL_MAX_BYTES).toBe(2_147_483_648);
    expect(parsed.MQTT_OHT25_TOPIC).toBe('dbl/oht/n15/sighdiyapipalya');
    expect(parsed.MQTT_OHT26_TOPIC).toBe('dbl/oht/n13/bharampura');
    expect(parsed.MQTT_OHT27_TOPIC).toBe('dbl/oht/n63/kanakheda');
    expect(parsed.MQTT_OHT28_TOPIC).toBe('dbl/oht/j06/lasur');
    expect(parsed.MQTT_OHT29_TOPIC).toBe('dbl/oht/n76/dansiya');
    expect(parsed.MQTT_OHT30_TOPIC).toBe('dbl/oht/n68/lolpura');
    expect(parsed.MQTT_OHT31_TOPIC).toBe('dbl/oht/n40/khedi');
    expect(parsed.MQTT_OHT32_TOPIC).toBe('dbl/oht/n44/ankli');
    expect(parsed.MQTT_OHT33_TOPIC).toBe('dbl/oht/s29-1/somya');
    expect(parsed.MQTT_OHT34_TOPIC).toBe('dbl/oht/s29-2/harsol');
    expect(parsed.MQTT_OHT35_TOPIC).toBe('dbl/oht/s23/jharda');
    expect(parsed.MQTT_OHT36_TOPIC).toBe('dbl/oht/n36/bhopali');
    expect(parsed.MQTT_OHT37_TOPIC).toBe('dbl/oht/n21/hanumantiya');

    const devProdInterval = parseEnv({
      NODE_ENV: 'development',
      STORAGE_MODE: 'postgres',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/scada',
    });
    expect(devProdInterval.PROCESS_PERSIST_INTERVAL_MS).toBe(60000);
    expect(devProdInterval.PROCESS_DUAL_WRITE_COMPACT).toBe(true);
  });

  it('registers dynamic OHT-38 and OHT-318 in LiveTelemetryStore and O(1) exact-case topic Map in MqttGateway', async () => {
    expect(OhtIdSchema.safeParse('OHT-38').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-318').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-00').success).toBe(false);
    expect(OhtIdSchema.safeParse('OHT-XYZ').success).toBe(false);

    const store = new LiveTelemetryStore();
    expect(store.getFleetSummary().totalOhts).toBe(37);

    const existingTs = new Date(Date.now() - 2000).toISOString();
    store.updateTelemetry(
      'OHT-01',
      { level_pct: 61.5, chlorine_mg_l: 0.4, flow_m3h: 10, totalizer_m3: 500 },
      { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
      existingTs,
      existingTs,
      1,
      'boot-keep',
      false,
    );

    const dynamicRows: OhtRegistryRow[] = [
      {
        id: 'OHT-38',
        name: 'OHT Dynamic 38',
        siteLabel: 'Site 38',
        zone: 'Zone D',
        capacityKl: 120,
        stagedHeightMeters: 12,
        latitude: 24.41,
        longitude: 75.31,
        hasFlowMeter: true,
        active: true,
        displayOrder: 38,
        mqttTopic: 'dbl/oht/n38/DynamicCase',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: null,
        ltTankHeightMeters: null,
        totalizerMultiplier: 1,
        lastDataAt: '2026-12-27T10:00:00.000Z',
      },
      {
        id: 'OHT-318',
        name: 'OHT Dynamic 318',
        siteLabel: 'Site 318',
        zone: 'Zone D',
        capacityKl: 100,
        stagedHeightMeters: 10,
        latitude: 24.42,
        longitude: 75.32,
        hasFlowMeter: false,
        active: true,
        displayOrder: 318,
        mqttTopic: 'dbl/oht/n318/meterless',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: null,
        ltTankHeightMeters: null,
        totalizerMultiplier: 1,
        lastDataAt: null,
      },
    ];

    const added = store.registerOhts(dynamicRows);
    expect(added).toBe(2);
    expect(store.getFleetSummary().totalOhts).toBe(39);
    // Existing live tank state must NOT be cleared when registering new OHTs
    expect(store.getOhtState('OHT-01')?.metrics.level_pct).toBe(61.5);
    expect(ohtHasFlowMeter('OHT-38')).toBe(true);

    const updated318 = store.updateTelemetry(
      'OHT-318',
      { level_pct: 50, chlorine_mg_l: 0.5, flow_m3h: 44, totalizer_m3: 999 },
      { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
      existingTs,
      existingTs,
      1,
      'boot-318',
      false,
    );
    expect(updated318.metrics.flow_m3h).toBeNull();
    expect(updated318.metrics.totalizer_m3).toBeNull();

    // Register into mqttGateway O(1) topic map and verify exact casing + unknown wildcard rejection
    mqttGateway.registerOhtRegistry(dynamicRows);
    const liveTopic38 = 'dbl/oht/n38/DynamicCase';
    const wrongCaseTopic = 'dbl/oht/n38/dynamiccase';
    const unregisteredTopic = 'dbl/oht/n999/unknown';
    const payload = Buffer.from(
      JSON.stringify({
        params: {
          dir: 'up',
          id: 'rtu-38',
          r_data: [{ name: 'LT_level', value: '30', err: '0' }],
        },
      }),
      'utf8',
    );
    const origResolve = (mqttGateway as unknown as { resolveTopicTarget: (t: string) => { allowed: boolean; expectedOhtId: string | null } }).resolveTopicTarget.bind(mqttGateway);
    expect(origResolve(liveTopic38)).toMatchObject({ allowed: true, expectedOhtId: 'OHT-38', isRtuTopic: true });
    expect(origResolve(wrongCaseTopic).allowed).toBe(false);
    expect(origResolve(unregisteredTopic).allowed).toBe(false);
    // Exact casing of OHT-21, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37 preserved verbatim
    expect(origResolve('dbl/oht/n62-2/piplon')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-21' });
    expect(origResolve('dbl/glmbr/25/tilsawra')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-24' });
    expect(origResolve('dbl/oht/n15/sighdiyapipalya')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-25' });
    expect(origResolve('dbl/oht/n13/bharampura')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-26' });
    expect(origResolve('dbl/oht/n63/kanakheda')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-27' });
    expect(origResolve('dbl/oht/j06/lasur')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-28' });
    expect(origResolve('dbl/oht/n76/dansiya')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-29' });
    expect(origResolve('dbl/oht/n68/lolpura')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-30' });
    expect(origResolve('dbl/oht/n40/khedi')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-31' });
    expect(origResolve('dbl/oht/n44/ankli')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-32' });
    expect(origResolve('dbloht/n44/ankli').allowed).toBe(false);
    expect(origResolve('dbl/oht/s29-1/somya')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-33' });
    expect(origResolve('dbl/oht/s29-1/Somya').allowed).toBe(false);
    expect(origResolve('dbl/oht/S29-1/somya').allowed).toBe(false);
    expect(origResolve('dbl/oht/s29-2/harsol')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-34' });
    expect(origResolve('dbl/oht/s29-2/Harsol').allowed).toBe(false);
    expect(origResolve('dbl/oht/S29-2/harsol').allowed).toBe(false);
    expect(origResolve('dbl/oht/s23/jharda')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-35' });
    expect(origResolve('dbl/oht/s23/Jharda').allowed).toBe(false);
    expect(origResolve('dbl/oht/S23/jharda').allowed).toBe(false);
    expect(origResolve('dbl/oht/n36/bhopali')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-36' });
    expect(origResolve('dbl/oht/n36/Bhopali').allowed).toBe(false);
    expect(origResolve('dbl/oht/N36/bhopali').allowed).toBe(false);
    expect(origResolve('dbl/oht/n21/bhopali').allowed).toBe(false);
    expect(origResolve('dbl/oht/n21/hanumantiya')).toMatchObject({ allowed: true, expectedOhtId: 'OHT-37' });
    expect(origResolve('dbl/oht/n21/Hanumantiya').allowed).toBe(false);
    expect(origResolve('dbl/oht/N21/hanumantiya').allowed).toBe(false);
    expect(origResolve('dbl/oht/n36/hanumantiya').allowed).toBe(false);

    // Handling a message on unregistered topic does nothing
    mqttGateway.handleMessage(unregisteredTopic, payload);
  });

  it('saveMinuteRecordsBatch deduplicates, batches multi-row UPSERT, updates last_data_at safely, and spools on failure', async () => {
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dbl-batch-spool-'));
    try {
      const queries: Array<{ sql: string; values?: unknown[] }> = [];
      let failInsert = false;
      let failLastDataColumn = false;

      const dbAny = scadaDb as unknown as {
        pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number }> } | null;
        ohtsHasLastDataAtColumn: boolean | null;
      };
      dbAny.ohtsHasLastDataAtColumn = true;
      dbAny.pool = {
        query: async (sql: string, values?: unknown[]) => {
          queries.push({ sql, values });
          if (sql.includes('INSERT INTO telemetry_minute') && failInsert) {
            throw new Error('transient pg outage');
          }
          if (sql.includes('UPDATE public.ohts') && failLastDataColumn) {
            throw Object.assign(new Error('column last_data_at does not exist'), { code: '42703' });
          }
          return { rows: [], rowCount: 1 };
        },
      };

      const b1 = '2026-12-27T12:00:00.000Z';
      const b2 = '2026-12-27T12:01:00.000Z';
      await scadaDb.saveMinuteRecordsBatch([
        makeMinute('OHT-01', b1, 2, 40),
        makeMinute('OHT-01', b1, 5, 50), // duplicate key -> higher sample_count wins!
        makeMinute('OHT-03', b1, 3, 60), // unmetered -> flow/totalizer sanitized to null
        makeMinute('OHT-02', b2, 4, 70),
      ]);

      expect(queries).toHaveLength(2);
      expect(queries[0].sql).toContain('INSERT INTO telemetry_minute');
      expect(queries[0].sql).toContain('ON CONFLICT (oht_id, bucket_at) DO UPDATE');
      // 3 deduped rows × 15 params = 45 parameters
      expect(queries[0].values).toHaveLength(45);
      // Verify OHT-01 kept sample_count=5 and OHT-03 flow nulled
      expect(queries[0].values?.[13]).toBe(5);
      expect(queries[0].values?.[23]).toBeNull();
      expect(queries[0].values?.[26]).toBeNull();
      expect(queries[1].sql).toContain('UPDATE public.ohts');
      expect(queries[1].sql).toContain('GREATEST(');

      // Missing last_data_at column (42703 pre-015 DB) must NOT fail telemetry writes
      queries.length = 0;
      failLastDataColumn = true;
      await scadaDb.saveMinuteRecordsBatch([makeMinute('OHT-01', b2, 6, 55)]);
      expect(dbAny.ohtsHasLastDataAtColumn).toBe(false);
      // Next batch skips UPDATE public.ohts entirely
      queries.length = 0;
      await scadaDb.saveMinuteRecordsBatch([makeMinute('OHT-02', b2, 6, 75)]);
      expect(queries.some((q) => q.sql.includes('UPDATE public.ohts'))).toBe(false);

      // Transient DB failure spools every row in the chunk cleanly
      scadaDb.configureSpool(tmpDir, { minFreeBytes: 0 });
      failInsert = true;
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await scadaDb.saveMinuteRecordsBatch([
        makeMinute('OHT-01', b1, 7, 51),
        makeMinute('OHT-02', b2, 7, 71),
      ]);
      expect(scadaDb.getSpoolPendingCount()).toBe(2);
      expect(scadaDb.isHealthy).toBe(false);
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      scadaDb.configureSpool(null);
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps compact dual-write safe when tables absent, flips off on 42P01, and never blocks EAV writes', async () => {
    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number }> } | null;
    };
    const queries: string[] = [];
    dbAny.pool = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.includes('process_minute_snapshots')) {
          throw Object.assign(new Error('relation does not exist'), { code: '42P01' });
        }
        return { rows: [], rowCount: 1 };
      },
    };

    // Flag false -> immediate no-op
    scadaDb.setCompactTablesAvailableForTests(false);
    expect(
      await scadaDb.upsertProcessMinuteSnapshot('wtp', '2026-12-27T12:00:00.000Z', { p01_run: 'ON' }, { p01_run: 'good' }, 1),
    ).toBe(false);
    expect(
      await scadaDb.insertProcessStateEvents([
        { stationId: 'wtp', sampledAt: '2026-12-27T12:00:05.000Z', signal: 'p01_run', value: 'ON', quality: 'good' },
      ]),
    ).toBe(false);
    expect(queries).toHaveLength(0);

    // Flag true + 42P01 -> flips compactTablesAvailable back to false cleanly
    scadaDb.setCompactTablesAvailableForTests(true);
    await expect(
      scadaDb.upsertProcessMinuteSnapshot('wtp', '2026-12-27T12:00:00.000Z', { p01_run: 'ON' }, { p01_run: 'good' }, 1),
    ).rejects.toThrow(/relation does not exist/);
    expect(scadaDb.hasCompactProcessTables()).toBe(false);

    // ProcessHistory dual-write error is non-fatal and never re-queues EAV batch
    env.STORAGE_MODE = 'postgres';
    env.PROCESS_DUAL_WRITE_COMPACT = true;
    scadaDb.setCompactTablesAvailableForTests(true);
    const saveSpy = vi.spyOn(scadaDb, 'saveProcessBatch').mockResolvedValue(true);
    const snapSpy = vi.spyOn(scadaDb, 'upsertProcessMinuteSnapshot').mockRejectedValue(new Error('compact err'));
    const evtSpy = vi.spyOn(scadaDb, 'insertProcessStateEvents').mockResolvedValue(true);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const history = new ProcessHistory('intake', IntakeRecordSchema, 0);
    history.append(
      [
        { sampledAt: '2026-12-27T12:00:05.000Z', signal: 'flow_m3h', value: 120, quality: 'good' },
        { sampledAt: '2026-12-27T12:00:05.000Z', signal: 'p01_run', value: true, quality: 'good' },
      ],
      false,
    );
    await history.drain();

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(snapSpy).toHaveBeenCalledTimes(1);
    expect(evtSpy).not.toHaveBeenCalled(); // skipped after snap error caught non-fatally
    expect(history.getRetryQueueSize()).toBe(0);
    expect(errSpy).toHaveBeenCalled();
  });

  it('rollupCompletedHours aggregates completed UTC hours idempotently and queryHistory reads telemetry_hour when covered', async () => {
    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>>; rowCount: number }> } | null;
      readPool: { connect: () => Promise<{ query: (sql: string, values?: unknown[]) => Promise<unknown>; release: () => void }> } | null;
    };

    const rollupQueries: Array<{ sql: string; values?: unknown[] }> = [];
    dbAny.pool = {
      query: async (sql: string, values?: unknown[]) => {
        rollupQueries.push({ sql, values });
        if (sql.includes('MAX(bucket_at) FROM telemetry_hour')) {
          return {
            rows: [{ current_hour: '2026-12-27T12:00:00.000Z', max_hour: '2026-12-27T09:00:00.000Z' }],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 48 };
      },
    };

    const affected = await scadaDb.rollupCompletedHours();
    expect(affected).toBe(48);
    const insertSql = rollupQueries.find((q) => q.sql.includes('INSERT INTO telemetry_hour'));
    expect(insertSql).toBeDefined();
    expect(insertSql?.sql).toContain('ON CONFLICT (oht_id, bucket_at) DO UPDATE');
    expect(insertSql?.sql).toContain('WHERE EXCLUDED.sample_count >= telemetry_hour.sample_count');
    // Re-processes 2-hour overlap [07:00Z, 12:00Z) to pick up late-arriving/spooled minutes
    expect(insertSql?.values).toEqual(['2026-12-27T07:00:00.000Z', '2026-12-27T12:00:00.000Z']);

    // Verify queryHistory uses telemetry_hour directly for UTC-hour-aligned 1h range
    const clientQueries: string[] = [];
    const clientQuery = vi.fn(async (sql: string) => {
      clientQueries.push(sql);
      if (sql.includes('MIN(bucket_at) AS min_b')) {
        return { rows: [{ min_b: '2026-12-20T00:00:00.000Z', max_b: '2026-12-27T12:00:00.000Z' }] };
      }
      if (sql.includes('SELECT COUNT(*)::int')) {
        return { rows: [{ cnt: 1 }] };
      }
      if (sql.includes('FROM telemetry_hour')) {
        return {
          rows: [
            {
              oht_id: 'OHT-01',
              bucket_at: '2026-12-27T10:00:00.000Z',
              level_pct_avg: 62.5,
              level_pct_min: 60,
              level_pct_max: 65,
              chlorine_mg_l_avg: 0.48,
              chlorine_mg_l_min: null,
              chlorine_mg_l_max: null,
              flow_m3h_avg: 18.2,
              flow_m3h_min: null,
              flow_m3h_max: null,
              last_totalizer_m3: 5500,
              temperature_c_avg: null,
              sample_count: 60,
              quality_coverage: 'good',
              created_at: '2026-12-27T11:00:00.000Z',
            },
          ],
        };
      }
      return { rows: [] };
    });
    dbAny.readPool = {
      connect: async () => ({ query: clientQuery, release: vi.fn() }),
    };

    const res1h = await scadaDb.queryHistory({
      fromUtc: '2026-12-27T09:00:00.000Z',
      toUtc: '2026-12-27T12:00:00.000Z',
      resolution: '1h',
      limit: 50,
    });
    expect(res1h.records).toHaveLength(1);
    expect(res1h.records[0].sample_count).toBe(60);
    expect(clientQueries.some((q) => q.includes('FROM telemetry_hour'))).toBe(true);
    expect(clientQueries.some((q) => q.includes('FROM telemetry_minute'))).toBe(false);
  });

  it('maintains accurate cached active counts in alarmEngine across raise/ack/clear/bulkAck', () => {
    const lowLevel = alarmEngine.rules.get('rule-low-level-critical')!;
    lowLevel.enabled = true;

    expect(alarmEngine.getActiveCountForOht('OHT-01')).toBe(0);
    const raised = alarmEngine.evaluateMetrics('OHT-01', { level_pct: 10 });
    expect(raised).toHaveLength(1);
    expect(alarmEngine.getActiveCountForOht('OHT-01')).toBe(1);
    expect(alarmEngine.getActiveCountsByOht().get('OHT-01')).toBe(1);
    expect(alarmEngine.getSummary()).toMatchObject({
      totalActiveCount: 1,
      unacknowledgedCount: 1,
      highPriorityCount: 1,
      lowPriorityCount: 0,
    });

    // Ack keeps alarm active, decrements unack
    alarmEngine.acknowledgeAlarm(raised[0].id, 'ops_a');
    expect(alarmEngine.getActiveCountForOht('OHT-01')).toBe(1);
    expect(alarmEngine.getSummary()).toMatchObject({
      totalActiveCount: 1,
      unacknowledgedCount: 0,
      highPriorityCount: 1,
    });

    // Raise on OHT-02, clear OHT-01, bulk ack remaining
    alarmEngine.evaluateMetrics('OHT-02', { level_pct: 12 });
    expect(alarmEngine.getActiveCountForOht('OHT-02')).toBe(1);
    alarmEngine.evaluateMetrics('OHT-01', { level_pct: 25 }); // >= 15 + 2 hysteresis -> clears
    expect(alarmEngine.getActiveCountForOht('OHT-01')).toBe(0);
    expect(alarmEngine.getSummary()).toMatchObject({
      totalActiveCount: 1,
      unacknowledgedCount: 1,
    });
    expect(alarmEngine.bulkAcknowledge('ops_a')).toBe(1);
    expect(alarmEngine.getSummary().unacknowledgedCount).toBe(0);
    expect(alarmEngine.getActiveCountForOht('OHT-02')).toBe(1);
  });

  it('throttles FleetSummary broadcast in wsManager while delivering per-OHT deltas immediately', () => {
    vi.useFakeTimers();
    const sentFrames: string[] = [];
    const fakeWs = {
      readyState: 1,
      bufferedAmount: 0,
      send: (data: string) => sentFrames.push(data),
      close: vi.fn(),
      on: vi.fn(),
    };
    const wsAny = wsManager as unknown as {
      clients: Set<typeof fakeWs>;
      sessions: WeakMap<typeof fakeWs, () => boolean>;
      lastSummaryBroadcastAt: number;
      cachedSummary: unknown;
    };
    wsAny.lastSummaryBroadcastAt = 0;
    wsAny.cachedSummary = null;
    wsAny.clients.add(fakeWs);
    wsAny.sessions.set(fakeWs, () => true);

    try {
      const store = new LiveTelemetryStore();
      const ts = new Date().toISOString();
      const d1 = store.updateTelemetry(
        'OHT-01',
        { level_pct: 50 },
        { level_pct: 'good' },
        ts,
        ts,
        1,
        'b1',
        false,
      );
      const d2 = store.updateTelemetry(
        'OHT-02',
        { level_pct: 60 },
        { level_pct: 'good' },
        ts,
        ts,
        1,
        'b2',
        false,
      );

      wsManager.broadcastDelta(d1, store.getFleetSummary());
      wsManager.broadcastDelta(d2); // within 1000ms -> reuses cached summary + schedules trailing edge

      expect(sentFrames).toHaveLength(2);
      const msg1 = WsDeltaMessageSchema.parse(JSON.parse(sentFrames[0]));
      const msg2 = WsDeltaMessageSchema.parse(JSON.parse(sentFrames[1]));
      expect(msg1.ohtId).toBe('OHT-01');
      expect(msg2.ohtId).toBe('OHT-02');
      // Cached summary reused during burst window
      expect(msg2.summary.timestamp).toBe(msg1.summary.timestamp);
      expect(wsManager.getSummaryThrottleState().hasPendingTrailingSummary).toBe(true);

      vi.advanceTimersByTime(1100);
      expect(sentFrames).toHaveLength(3); // trailing-edge summary refresh emitted
      expect(wsManager.getSummaryThrottleState().hasPendingTrailingSummary).toBe(false);
    } finally {
      wsAny.clients.delete(fakeWs);
    }
  });

  it('locks username across rotating IPs, isolates report email unlock per user, and tightens prod CSP', async () => {
    // 1) Username-only rate limiter stops rotating-IP brute force at 15 failures
    const limiter = new LoginRateLimiter(5, 15, 15);
    for (let i = 1; i <= 14; i++) {
      const res = limiter.recordFailedAttempt(`198.51.100.${i}`, 'TargetAdmin');
      expect(res.locked).toBe(false);
    }
    const locked15 = limiter.recordFailedAttempt('198.51.100.15', 'targetadmin');
    expect(locked15.locked).toBe(true);
    expect(limiter.isLocked('203.0.113.99', 'TargetAdmin').locked).toBe(true);
    expect(limiter.isLocked('203.0.113.99', 'OtherOperator').locked).toBe(false);

    // 2) Report email unlock lockout is scoped per user (not global across admins on shared NAT IP)
    const origLockHash = env.REPORT_EMAIL_LOCK_HASH;
    env.REPORT_EMAIL_LOCK_HASH = await hashPassword('CorrectPass-9876!');
    try {
      for (let i = 0; i < 4; i++) {
        const res = await reportEmailService.unlock('sess-a', 'wrong-pass', '10.0.0.5', 'admin_a');
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.status).toBe(401);
      }
      const fifthA = await reportEmailService.unlock('sess-a', 'wrong-pass', '10.0.0.5', 'admin_a');
      expect(fifthA.ok).toBe(false);
      if (!fifthA.ok) expect(fifthA.status).toBe(429);

      // Admin B on the exact same IP is NOT locked out!
      const adminB = await reportEmailService.unlock('sess-b', 'CorrectPass-9876!', '10.0.0.5', 'admin_b');
      expect(adminB.ok).toBe(true);
    } finally {
      env.REPORT_EMAIL_LOCK_HASH = origLockHash;
    }

    // 3) Production CSP tightens connect-src to explicit wss://<host>
    const prodCsp = buildCspPolicy(new Set(['https://scada.orbitengineerings.com']), 'production');
    expect(prodCsp).toContain("connect-src 'self' wss://scada.orbitengineerings.com");
    expect(prodCsp).not.toContain('connect-src \'self\' ws: wss:');

    const devCsp = buildCspPolicy(new Set(['http://localhost:5173']), 'development');
    expect(devCsp).toContain("connect-src 'self' ws: wss:");
  });

  it('auto-rolls up >50 OHT email report from 5m to 1h when initial attachment exceeds byte cap', async () => {
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dbl-email-rollup-'));
    const origMinuteRecords = scadaDb.minuteRecords;
    try {
      const ohtIds = Array.from({ length: 60 }, (_, idx) => `OHT-${String(idx + 1).padStart(2, '0')}`);
      const records: MinuteRecord[] = [];
      for (const id of ohtIds) {
        // Align samples within one IST hour (11:00..11:55 IST = 05:30..06:25 UTC)
        for (let offsetMin = 0; offsetMin < 60; offsetMin += 5) {
          const ts = new Date(Date.UTC(2026, 11, 23, 5, 30 + offsetMin, 0)).toISOString();
          records.push(makeMinute(id, ts, 5, 62.5));
        }
      }
      scadaDb.minuteRecords = records;

      // Measure a tight byte cap that 5m exceeds while 1h fits cleanly
      const result = await buildEmailReport({
        reportName: 'Fleet 60 OHT Report',
        modules: ['oht'],
        ohtIds,
        ipsIds: null,
        windowPreset: '24h',
        format: 'csv',
        nowUtc: new Date('2026-12-23T06:30:00.000Z'),
        maxAttachmentBytes: 8000, // 720 5m CSV rows >> 8KB, 60 1h CSV rows << 8KB
        exportDir: tmpDir,
      });
      try {
        expect(result.status).toBe('ready');
        expect(result.window.resolution).toBe('1h');
        expect(result.totalRows).toBe(60);
        expect(result.html).toContain('Auto-rolled up OHT data from 5m to 1h');
      } finally {
        await result.cleanup();
      }
    } finally {
      scadaDb.minuteRecords = origMinuteRecords;
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
