import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AlarmEvent, AlarmRule } from '@dbl-scada/contracts';
import { DiskSpool } from './storage/diskSpool.js';
import { scadaDb, type MinuteRecord, type HourRecord } from './storage/db.js';
import { mqttGateway } from './ingest/mqttGateway.js';
import { alarmEngine } from './alarms/alarmEngine.js';
import { auditService, type AuditRecord } from './auth/audit.js';
import { env, parseEnv } from './config/env.js';
import { buildServer } from './server.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('SCADA Backend Durability, DiskSpool WAL, Hydration & Static SPA Serving', () => {
  const tempDirs: string[] = [];

  const createTempDir = (prefix: string): string => {
    const dir = makeTempDir(prefix);
    tempDirs.push(dir);
    return dir;
  };

  afterEach(async () => {
    scadaDb.stopSpoolReplayLoop();
    scadaDb.setMaintenancePause(false);
    scadaDb.configureSpool(null);
    env.DB_MAINTENANCE_PAUSE_FILE = undefined;
    env.SERVE_STATIC_WEB = false;
    env.WEB_DIST_DIR = undefined;
    await mqttGateway.stop();
    const dbAny = scadaDb as unknown as { pool: unknown };
    dbAny.pool = null;
    scadaDb.isHealthy = true;

    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('ENV-DURABILITY: parses new spool, maintenance pause, and static serving flags while keeping production fail-closed checks', () => {
    const devParsed = parseEnv({
      NODE_ENV: 'development',
      SPOOL_DIR: ' /tmp/scada-spool ',
      SPOOL_MAX_BYTES: '1048576',
      DB_MAINTENANCE_PAUSE_FILE: ' /tmp/pause.flag ',
      SERVE_STATIC_WEB: 'true',
      WEB_DIST_DIR: ' /tmp/dist ',
    });

    expect(devParsed.SPOOL_DIR).toBe('/tmp/scada-spool');
    expect(devParsed.SPOOL_MAX_BYTES).toBe(1048576);
    expect(devParsed.DB_MAINTENANCE_PAUSE_FILE).toBe('/tmp/pause.flag');
    expect(devParsed.SERVE_STATIC_WEB).toBe(true);
    expect(devParsed.WEB_DIST_DIR).toBe('/tmp/dist');

    // Production still fails closed without required secrets
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        SERVE_STATIC_WEB: 'true',
      })
    ).toThrow(/Production startup blocked/);
  });

  it('SPOOL-WAL: appends atomically, rotates chunks, enforces caps & disk floor, quarantines corrupt lines, and replays FIFO', async () => {
    const spoolDir = createTempDir('dbl-spool-');
    const spool = new DiskSpool({
      dir: spoolDir,
      chunkRotateBytes: 300,
      maxBytes: 2500,
      minFreeBytes: 1024,
    });

    for (let i = 1; i <= 6; i++) {
      const ok = spool.append('minute', { seq: i, label: `record-${i}-${'x'.repeat(30)}` });
      expect(ok).toBe(true);
    }

    const chunkFiles = fs
      .readdirSync(spoolDir)
      .filter((f) => /^pending\.\d+\.ndjson$/.test(f))
      .sort();
    expect(chunkFiles.length).toBeGreaterThan(1);
    expect(spool.getPendingCount()).toBe(6);

    // Inject corrupt middle line & partial crash-tail line into first chunk
    const firstChunkPath = path.join(spoolDir, chunkFiles[0]);
    const originalFirst = fs.readFileSync(firstChunkPath, 'utf8');
    fs.writeFileSync(
      firstChunkPath,
      `${originalFirst}{"type":"minute","bad":\n{"type":"unknown","ts":"x","payload":{}}\n{"truncated_crash_tail":`,
      'utf8'
    );

    const replayedSeqs: number[] = [];
    const res1 = await spool.replayBatch(async (entries) => {
      for (const entry of entries) {
        replayedSeqs.push((entry.payload as { seq: number }).seq);
      }
    }, 4);

    expect(res1.replayed).toBe(4);
    expect(res1.quarantined).toBe(3);
    expect(res1.remaining).toBe(2);
    expect(replayedSeqs).toEqual([1, 2, 3, 4]);

    const quarantinePath = path.join(spoolDir, 'quarantine.ndjson');
    expect(fs.existsSync(quarantinePath)).toBe(true);
    const quarantinedLines = fs
      .readFileSync(quarantinePath, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    expect(quarantinedLines).toHaveLength(3);

    // Partial failure in handler leaves uncommitted tail in spool FIFO
    const resPartial = await spool.replayBatch(async () => 1, 10);
    expect(resPartial.replayed).toBe(1);
    expect(resPartial.remaining).toBe(1);

    // Drain last remaining item
    const resFinal = await spool.replayBatch(async (entries) => {
      for (const entry of entries) {
        replayedSeqs.push((entry.payload as { seq: number }).seq);
      }
    }, 10);
    expect(resFinal.replayed).toBe(1);
    expect(resFinal.remaining).toBe(0);
    expect(replayedSeqs).toEqual([1, 2, 3, 4, 6]); // Note: 5 was committed in partial run above

    // Enforce SPOOL_MAX_BYTES cap
    const tinyCapSpool = new DiskSpool({
      dir: createTempDir('dbl-spool-cap-'),
      maxBytes: 120,
      chunkRotateBytes: 1000,
      minFreeBytes: 0,
    });
    expect(tinyCapSpool.append('audit', { a: 'first' })).toBe(true);
    expect(tinyCapSpool.append('audit', { a: 'x'.repeat(150) })).toBe(false);

    // Enforce minFreeBytes safety floor
    const hugeFloorSpool = new DiskSpool({
      dir: createTempDir('dbl-spool-floor-'),
      maxBytes: 1024 * 1024,
      minFreeBytes: Number.MAX_SAFE_INTEGER,
    });
    expect(hugeFloorSpool.append('minute', { test: 1 })).toBe(false);
  });

  it('DB-SPOOL-PAUSE: buffers minute/hour/alarm/audit to DiskSpool on DB outage or maintenance pause file, then replays on recovery', async () => {
    const spoolDir = createTempDir('dbl-db-spool-');
    const pauseDir = createTempDir('dbl-pause-');
    const pauseFile = path.join(pauseDir, 'maintenance.pause');

    scadaDb.configureSpool(spoolDir, { minFreeBytes: 0 });

    const pgQueries: Array<{ sql: string; values?: unknown[] }> = [];
    let failPg = true;
    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }>; end: () => Promise<void> } | null;
    };
    let poolEnded = false;
    dbAny.pool = {
      query: async (sql: string, values?: unknown[]) => {
        if (failPg) {
          throw new Error('ECONNREFUSED simulated Postgres outage');
        }
        pgQueries.push({ sql, values });
        return { rows: [] };
      },
      end: async () => {
        poolEnded = true;
      },
    };

    const minuteRec: MinuteRecord = {
      oht_id: 'OHT-04',
      bucket_at: '2026-12-08T01:00:00.000Z',
      level_pct_avg: 55.2,
      level_pct_min: 54.0,
      level_pct_max: 56.4,
      chlorine_mg_l_avg: 0.35,
      chlorine_mg_l_min: 0.34,
      chlorine_mg_l_max: 0.36,
      flow_m3h_avg: 12.1,
      flow_m3h_min: 11.8,
      flow_m3h_max: 12.4,
      last_totalizer_m3: 900.5,
      sample_count: 3,
      quality_coverage: 'good',
      created_at: '2026-12-08T01:00:00.000Z',
    };
    const hourRec: HourRecord = {
      oht_id: 'OHT-04',
      bucket_at: '2026-12-08T01:00:00.000Z',
      level_pct_avg: 55.2,
      level_pct_min: 54.0,
      level_pct_max: 56.4,
      chlorine_mg_l_avg: 0.35,
      flow_m3h_avg: 12.1,
      last_totalizer_m3: 900.5,
      total_flow_m3: 12.1,
      sample_count: 12,
      created_at: '2026-12-08T01:00:00.000Z',
    };
    const alarmEvt: AlarmEvent = {
      id: crypto.randomUUID(),
      ohtId: 'OHT-04',
      ruleId: 'rule-low-level-warning',
      severity: 'LOW',
      state: 'ACTIVE_UNACK',
      message: 'Low Water Level Advisory on OHT-04',
      metric: 'level_pct',
      measuredValue: 22.5,
      unit: '%',
      source: 'RTU-Telemetry',
      raisedAt: '2026-12-08T01:00:10.000Z',
      clearedAt: null,
      acknowledgedAt: null,
      acknowledgedBy: null,
    };
    const auditRec: AuditRecord = {
      id: crypto.randomUUID(),
      actor: 'operator1',
      sessionId: 'sid_1234567890ab',
      action: 'LOGIN_SUCCESS',
      contextJson: { ip: '127.0.0.1' },
      createdAt: '2026-12-08T01:00:20.000Z',
    };

    // 1. Simulated outage -> all 4 types spool cleanly without throwing
    await scadaDb.saveMinuteRecord(minuteRec);
    await scadaDb.saveHourRecord(hourRec);
    await scadaDb.recordAlarmEvent(alarmEvt);
    await scadaDb.recordAuditLog(auditRec);

    expect(scadaDb.isHealthy).toBe(false);
    expect(scadaDb.getSpoolPendingCount()).toBe(4);

    // 2. Maintenance pause file prevents PG calls even when PG is back up
    failPg = false;
    env.DB_MAINTENANCE_PAUSE_FILE = pauseFile;
    fs.writeFileSync(pauseFile, 'paused\n', 'utf8');
    expect(scadaDb.isMaintenancePaused()).toBe(true);

    await scadaDb.saveMinuteRecord({ ...minuteRec, sample_count: 4 });
    expect(pgQueries).toHaveLength(0);
    expect(scadaDb.getSpoolPendingCount()).toBe(5);

    // Replay must NOT run while maintenance pause file exists
    const pausedReplay = await scadaDb.replaySpoolBatch(100);
    expect(pausedReplay.replayed).toBe(0);
    expect(pausedReplay.remaining).toBe(5);

    // 3. Remove pause file -> drainSpool replays FIFO to Postgres
    fs.unlinkSync(pauseFile);
    expect(scadaDb.isMaintenancePaused()).toBe(false);

    const drainRes = await scadaDb.drainSpool(10, 100);
    expect(drainRes.replayed).toBe(5);
    expect(drainRes.remaining).toBe(0);
    expect(scadaDb.isHealthy).toBe(true);
    expect(pgQueries).toHaveLength(5);
    expect(pgQueries[0].sql).toContain('INSERT INTO telemetry_minute');
    expect(pgQueries[1].sql).toContain('INSERT INTO telemetry_hour');
    expect(pgQueries[2].sql).toContain('INSERT INTO alarm_events');
    expect(pgQueries[3].sql).toContain('INSERT INTO audit_log');
    expect(pgQueries[4].sql).toContain('INSERT INTO telemetry_minute');
    expect(pgQueries[4].values?.[13]).toBe(4);

    // 4. Graceful flushAndClose drains & calls pool.end()
    await scadaDb.flushAndClose();
    expect(poolEnded).toBe(true);
  });

  it('HYDRATE-1M: prevents mid-bucket API restart overwrite by hydrating existing open bucket from Postgres', async () => {
    const nowMs = Date.now();
    const minuteMs = 60 * 1000;
    const currentBucketMs = Math.floor(nowMs / minuteMs) * minuteMs;
    const currentBucketIso = new Date(currentBucketMs).toISOString();
    const postRestartSampleTs = new Date(currentBucketMs + 15000).toISOString();

    const pgStore = new Map<string, MinuteRecord>();
    pgStore.set(`OHT-09|${currentBucketIso}`, {
      oht_id: 'OHT-09',
      bucket_at: currentBucketIso,
      level_pct_avg: 60.0,
      level_pct_min: 55.0,
      level_pct_max: 65.0,
      chlorine_mg_l_avg: 0.4,
      chlorine_mg_l_min: 0.35,
      chlorine_mg_l_max: 0.45,
      flow_m3h_avg: 12.0,
      flow_m3h_min: 10.0,
      flow_m3h_max: 14.0,
      last_totalizer_m3: 1000.0,
      temperature_c_avg: 24.0,
      sample_count: 4,
      quality_coverage: 'good',
      created_at: currentBucketIso,
    });

    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }> } | null;
    };
    dbAny.pool = {
      query: async (sql: string, values?: unknown[]) => {
        if (sql.includes('FROM telemetry_minute') && sql.includes('WHERE oht_id = $1 AND bucket_at = $2')) {
          const rec = pgStore.get(`${values?.[0]}|${values?.[1]}`);
          return { rows: rec ? [rec] : [] };
        }
        if (sql.includes('FROM telemetry_minute') && sql.includes('ANY($1::timestamptz[])')) {
          const list = (values?.[0] as string[]) ?? [];
          const rows = Array.from(pgStore.values()).filter((r) => list.includes(r.bucket_at));
          return { rows };
        }
        if (sql.includes('INSERT INTO telemetry_minute')) {
          const rec: MinuteRecord = {
            oht_id: String(values?.[0]),
            bucket_at: String(values?.[1]),
            level_pct_avg: values?.[2] as number | null,
            level_pct_min: values?.[3] as number | null,
            level_pct_max: values?.[4] as number | null,
            chlorine_mg_l_avg: values?.[5] as number | null,
            chlorine_mg_l_min: values?.[6] as number | null,
            chlorine_mg_l_max: values?.[7] as number | null,
            flow_m3h_avg: values?.[8] as number | null,
            flow_m3h_min: values?.[9] as number | null,
            flow_m3h_max: values?.[10] as number | null,
            last_totalizer_m3: values?.[11] as number | null,
            temperature_c_avg: values?.[12] as number | null,
            sample_count: Number(values?.[13]),
            quality_coverage: String(values?.[14]),
            created_at: currentBucketIso,
          };
          pgStore.set(`${rec.oht_id}|${rec.bucket_at}`, rec);
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    // Simulate clean restart (no in-memory minuteBatches)
    await mqttGateway.stop();

    // Send 1 post-restart sample in the same open one-minute bucket
    const topic = `${env.MQTT_TOPIC_PREFIX}/OHT-09/telemetry`;
    mqttGateway.handleMessage(
      topic,
      Buffer.from(
        JSON.stringify({
          schema_version: 1,
          device_id: 'OHT-09',
          boot_id: 'restart-boot-9',
          seq: 1,
          ts: postRestartSampleTs,
          metrics: {
            level_pct: 80.0,
            chlorine_mg_l: 0.6,
            flow_m3h: 18.0,
            totalizer_m3: 1005.0,
          },
          quality: {
            level_pct: 'good',
            chlorine_mg_l: 'good',
            flow_m3h: 'good',
            totalizer_m3: 'good',
          },
        }),
        'utf8'
      )
    );

    // Calling stop() must flush pending writes instead of discarding them
    await mqttGateway.stop();

    const merged = pgStore.get(`OHT-09|${currentBucketIso}`);
    expect(merged).toBeDefined();
    expect(merged?.sample_count).toBe(5); // 4 prior + 1 post-restart (NOT overwritten to 1!)
    expect(merged?.level_pct_avg).toBe(64.0); // (60*4 + 80) / 5
    expect(merged?.level_pct_min).toBe(55.0);
    expect(merged?.level_pct_max).toBe(80.0);
    expect(merged?.chlorine_mg_l_avg).toBe(0.44); // (0.4*4 + 0.6) / 5
    expect(merged?.flow_m3h_avg).toBe(13.2); // (12*4 + 18) / 5
    expect(merged?.last_totalizer_m3).toBe(1005.0);

    // Also test startup hydrateActiveBuckets() pre-loads open buckets into memory
    await mqttGateway.hydrateActiveBuckets(nowMs);
    mqttGateway.handleMessage(
      topic,
      Buffer.from(
        JSON.stringify({
          schema_version: 1,
          device_id: 'OHT-09',
          boot_id: 'restart-boot-10',
          seq: 1,
          ts: new Date(currentBucketMs + 30000).toISOString(),
          metrics: {
            level_pct: 70.0,
            chlorine_mg_l: 0.5,
            flow_m3h: 16.0,
            totalizer_m3: 1007.0,
          },
          quality: {
            level_pct: 'good',
            chlorine_mg_l: 'good',
            flow_m3h: 'good',
            totalizer_m3: 'good',
          },
        }),
        'utf8'
      )
    );
    await mqttGateway.flushPendingWrites();

    const merged2 = pgStore.get(`OHT-09|${currentBucketIso}`);
    expect(merged2?.sample_count).toBe(6);
    expect(merged2?.level_pct_avg).toBe(65.0); // (64*5 + 70) / 6
    expect(merged2?.last_totalizer_m3).toBe(1007.0);
  });

  it('ALARMS-AUDIT-DB: persists raised/cleared/acked alarms & audit logs and hydrates alarms on boot', async () => {
    const alarmRows = new Map<string, Record<string, unknown>>();
    const auditRows: Array<Record<string, unknown>> = [];

    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }> } | null;
    };
    dbAny.pool = {
      query: async (sql: string, values?: unknown[]) => {
        if (sql.includes('INSERT INTO alarm_events')) {
          alarmRows.set(String(values?.[0]), {
            id: values?.[0],
            oht_id: values?.[1],
            rule_id: values?.[2],
            severity: values?.[3],
            state: values?.[4],
            message: values?.[5],
            metric: values?.[6],
            measured_value: values?.[7],
            unit: values?.[8],
            source: values?.[9],
            raised_at: values?.[10],
            cleared_at: values?.[11],
            acknowledged_at: values?.[12],
            acknowledged_by: values?.[13],
          });
          return { rows: [] };
        }
        if (sql.includes('FROM alarm_events')) {
          return { rows: Array.from(alarmRows.values()) };
        }
        if (sql.includes('INSERT INTO audit_log')) {
          auditRows.push({
            id: values?.[0],
            actor: values?.[1],
            session_id: values?.[2],
            action: values?.[3],
          });
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    const tempRule: AlarmRule = {
      id: 'rule-test-durability',
      ohtId: 'OHT-06',
      metric: 'level_pct',
      comparator: 'LT',
      threshold: 20,
      hysteresis: 5,
      dwellSeconds: 0,
      severity: 'HIGH',
      messageTemplate: 'Test Low Level',
      enabled: true,
      version: 1,
    };
    alarmEngine.rules.set(tempRule.id, tempRule);

    try {
      const raised = alarmEngine.evaluateMetrics('OHT-06', { level_pct: 12 });
      expect(raised).toHaveLength(1);
      const evtId = raised[0].id;
      await new Promise((r) => setTimeout(r, 10));
      expect(alarmRows.get(evtId)?.state).toBe('ACTIVE_UNACK');

      // Clear alarm (still unacked -> CLEARED_UNACK)
      alarmEngine.evaluateMetrics('OHT-06', { level_pct: 30 });
      await new Promise((r) => setTimeout(r, 10));
      expect(alarmRows.get(evtId)?.state).toBe('CLEARED_UNACK');

      // Acknowledge cleared alarm -> CLEARED_ACK + audit log persisted
      const acked = alarmEngine.acknowledgeAlarm(evtId, 'qa_operator', 'verified');
      expect(acked?.state).toBe('CLEARED_ACK');
      await new Promise((r) => setTimeout(r, 10));
      expect(alarmRows.get(evtId)?.state).toBe('CLEARED_ACK');
      expect(alarmRows.get(evtId)?.acknowledged_by).toBe('qa_operator');
      expect(auditRows.some((r) => r.action === 'ALARM_ACKNOWLEDGE')).toBe(true);

      // Simulate restart by clearing in-memory alarms and hydrating from Postgres
      alarmEngine.events = alarmEngine.events.filter((e) => e.id !== evtId);
      const hydrated = await alarmEngine.hydrateFromDb(50);
      expect(hydrated).toBeGreaterThanOrEqual(1);
      expect(alarmEngine.events.find((e) => e.id === evtId)?.state).toBe('CLEARED_ACK');
    } finally {
      alarmEngine.rules.delete(tempRule.id);
      alarmEngine.events = alarmEngine.events.filter((e) => e.ruleId !== tempRule.id);
    }
  });

  it('STATIC-SPA: serves built SPA with immutable asset caching, no-store index.html, and strict path traversal blocks', async () => {
    const parentDir = createTempDir('dbl-web-parent-');
    const distDir = path.join(parentDir, 'dist');
    const assetsDir = path.join(distDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.writeFileSync(path.join(parentDir, 'secret.txt'), 'TOP_SECRET_FILE', 'utf8');
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><body>DBL SCADA</body></html>', 'utf8');
    fs.writeFileSync(path.join(assetsDir, 'index-AbCd1234.js'), 'console.log("scada");', 'utf8');
    fs.writeFileSync(path.join(distDir, 'favicon.svg'), '<svg></svg>', 'utf8');

    const spoolDir = createTempDir('dbl-health-spool-');
    scadaDb.configureSpool(spoolDir, { minFreeBytes: 0 });
    scadaDb.getSpool()?.append('minute', { ping: 1 });

    env.SERVE_STATIC_WEB = true;
    env.WEB_DIST_DIR = distDir;

    const server = await buildServer();
    await server.ready();
    try {
      // /health/ready exposes spoolPending cleanly
      const readyRes = await server.inject({ method: 'GET', url: '/health/ready' });
      expect(readyRes.statusCode).toBe(200);
      expect(JSON.parse(readyRes.payload).spoolPending).toBe(1);

      // Root HTML served with no-store & security headers
      const rootRes = await server.inject({ method: 'GET', url: '/' });
      expect(rootRes.statusCode).toBe(200);
      expect(rootRes.headers['cache-control']).toBe('no-store');
      expect(rootRes.headers['x-content-type-options']).toBe('nosniff');
      expect(rootRes.headers['x-frame-options']).toBe('DENY');
      expect(rootRes.payload).toContain('DBL SCADA');

      // SPA route fallback
      const spaRes = await server.inject({ method: 'GET', url: '/oht/OHT-01' });
      expect(spaRes.statusCode).toBe(200);
      expect(spaRes.headers['cache-control']).toBe('no-store');
      expect(spaRes.payload).toContain('DBL SCADA');

      // Hashed asset served with immutable cache header
      const assetRes = await server.inject({ method: 'GET', url: '/assets/index-AbCd1234.js' });
      expect(assetRes.statusCode).toBe(200);
      expect(assetRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(assetRes.headers['content-type']).toContain('application/javascript');

      // Missing asset extension returns 404 (not index.html)
      const missingAssetRes = await server.inject({ method: 'GET', url: '/assets/missing-123.js' });
      expect(missingAssetRes.statusCode).toBe(404);

      // Unknown /api/* and /health/* return JSON 404 (never index.html)
      const api404 = await server.inject({ method: 'GET', url: '/api/v1/nonexistent' });
      expect(api404.statusCode).toBe(401); // Protected by auth guard first
      const health404 = await server.inject({ method: 'GET', url: '/health/nonexistent' });
      expect(health404.statusCode).toBe(404);
      expect(JSON.parse(health404.payload).code).toBe('NOT_FOUND');

      // Traversal attempts blocked (403/404) and never leak secret.txt
      for (const badUrl of [
        '/../secret.txt',
        '/%2e%2e/secret.txt',
        '/assets/../../secret.txt',
        '/%5c..%5csecret.txt',
      ]) {
        const travRes = await server.inject({ method: 'GET', url: badUrl });
        expect([403, 404]).toContain(travRes.statusCode);
        expect(travRes.payload).not.toContain('TOP_SECRET_FILE');
      }

      // Non-GET/HEAD on static route rejected with 405
      const postRes = await server.inject({ method: 'POST', url: '/' });
      expect(postRes.statusCode).toBe(405);
    } finally {
      await server.close();
    }
  });

  it('SQL-PARTITION: 004_partition_telemetry.sql uses safe idempotent partitioning with default partitions, RLS, and zero DELETE statements', () => {
    const sqlPath = path.resolve(process.cwd(), '../../db/migrations/004_partition_telemetry.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('PARTITION BY RANGE (bucket_at)');
    expect(sql).toContain('telemetry_minute_default');
    expect(sql).toContain('telemetry_hour_default');
    expect(sql).toContain('FORCE ROW LEVEL SECURITY');
    expect(sql).toContain('no_update_audit_log');
    expect(sql).toContain('no_delete_audit_log');
    expect(sql).toContain('v_src_count <> v_dst_count');
    expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
  });

  it('SPOOL-POISON-TAIL-HEADROOM: quarantines non-transient poison pills after 3 attempts, continues FIFO, recovers missing newline, enforces priority headroom & quarantine cap, and rewrites chunk once per pass', async () => {
    const spoolDir = createTempDir('dbl-spool-poison-');
    scadaDb.configureSpool(spoolDir, { minFreeBytes: 0, maxBytes: 1024 * 1024 });
    const spool = scadaDb.getSpool()!;

    // 1. Seed a chunk whose tail is missing trailing '\n', then append a valid record
    const chunkPath = path.join(spoolDir, 'pending.000001.ndjson');
    fs.writeFileSync(chunkPath, '{"truncated_no_newline":true', 'utf8');
    expect(
      spool.append('intake', [
        { signal: 'flow_m3h', value: 'not-a-number', sampledAt: '2026-12-08T01:00:00.000Z', quality: 'good' },
      ])
    ).toBe(true);
    expect(
      spool.append('audit', {
        id: 'audit-after-poison',
        actor: 'op1',
        sessionId: 'sid1',
        action: 'TEST_AFTER_POISON',
        contextJson: {},
        createdAt: '2026-12-08T01:00:01.000Z',
      })
    ).toBe(true);

    const committedAuditIds: string[] = [];
    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }> } | null;
    };
    dbAny.pool = {
      query: async (sql: string, values?: unknown[]) => {
        if (sql.includes('INSERT INTO audit_log')) {
          committedAuditIds.push(String(values?.[0]));
        }
        return { rows: [] };
      },
    };

    // Attempt 1: malformed tail line quarantined immediately; poison pill retained (1/3)
    const r1 = await scadaDb.drainSpool(10, 100);
    expect(r1.quarantined).toBe(1);
    expect(r1.replayed).toBe(0);
    expect(committedAuditIds).toEqual([]);

    // Attempt 2: poison pill retained (2/3)
    const r2 = await scadaDb.drainSpool(10, 100);
    expect(r2.quarantined).toBe(0);
    expect(r2.replayed).toBe(0);
    expect(committedAuditIds).toEqual([]);

    // Attempt 3: poison pill quarantined (3/3) AND subsequent audit record replays FIFO immediately
    const r3 = await scadaDb.drainSpool(10, 100);
    expect(r3.quarantined).toBe(1);
    expect(r3.replayed).toBe(1);
    expect(r3.remaining).toBe(0);
    expect(committedAuditIds).toEqual(['audit-after-poison']);

    // 2. Non-transient PG code (22P02) quarantined after 3 attempts; transient error NEVER quarantined
    let pgCode: string = '08006';
    dbAny.pool = {
      query: async () => {
        throw Object.assign(new Error(`err-${pgCode}`), { code: pgCode });
      },
    };
    spool.append('alarm', {
      id: 'transient-then-permanent',
      ohtId: 'OHT-01',
      ruleId: 'r1',
      severity: 'LOW',
      state: 'ACTIVE_UNACK',
      message: 'test',
      metric: 'level_pct',
      measuredValue: 10,
      unit: '%',
      source: 'test',
      raisedAt: '2026-12-08T01:00:00.000Z',
      clearedAt: null,
      acknowledgedAt: null,
      acknowledgedBy: null,
    });
    for (let i = 0; i < 4; i++) {
      const res = await scadaDb.drainSpool(10, 100);
      expect(res.quarantined).toBe(0);
      expect(res.remaining).toBe(1);
    }
    pgCode = '22P02';
    expect((await scadaDb.drainSpool(10, 100)).quarantined).toBe(0);
    expect((await scadaDb.drainSpool(10, 100)).quarantined).toBe(0);
    const pgQuar = await scadaDb.drainSpool(10, 100);
    expect(pgQuar.quarantined).toBe(1);
    expect(pgQuar.remaining).toBe(0);

    // 3. Priority headroom reserves space for alarm/audit when telemetry hits soft cap
    const headroomSpool = new DiskSpool({
      dir: createTempDir('dbl-spool-headroom-'),
      maxBytes: 400,
      priorityHeadroomBytes: 200,
      minFreeBytes: 0,
    });
    expect(headroomSpool.append('minute', { pad: 'x'.repeat(180) })).toBe(false);
    expect(headroomSpool.append('audit', { pad: 'x'.repeat(180) })).toBe(true);

    // 4. Quarantine file size cap skips unbounded growth
    const qCapDir = createTempDir('dbl-spool-qcap-');
    const qCapSpool = new DiskSpool({
      dir: qCapDir,
      maxBytes: 1024 * 1024,
      maxQuarantineBytes: 200,
      minFreeBytes: 0,
    });
    fs.writeFileSync(
      path.join(qCapDir, 'pending.000001.ndjson'),
      `{bad1\n{bad2\n{bad3\n{bad4\n`,
      'utf8'
    );
    await qCapSpool.replayBatch(async () => {}, 10);
    const qSize = fs.existsSync(path.join(qCapDir, 'quarantine.ndjson'))
      ? fs.statSync(path.join(qCapDir, 'quarantine.ndjson')).size
      : 0;
    expect(qSize).toBeLessThanOrEqual(200);
  });

  it('MONOTONIC-GUARDS-PAUSE: emits monotonic upsert guards for telemetry_minute, telemetry_hour, and alarm_events, and blocks queryHistory during maintenance pause', async () => {
    const capturedSql: string[] = [];
    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }>; connect: () => Promise<unknown> } | null;
    };
    dbAny.pool = {
      query: async (sql: string) => {
        capturedSql.push(sql);
        return { rows: [] };
      },
      connect: async () => ({
        query: async () => ({ rows: [] }),
        release: () => {},
      }),
    };

    const minuteRec: MinuteRecord = {
      oht_id: 'OHT-01',
      bucket_at: '2026-12-08T01:00:00.000Z',
      level_pct_avg: 50,
      level_pct_min: 50,
      level_pct_max: 50,
      chlorine_mg_l_avg: 0.4,
      chlorine_mg_l_min: 0.4,
      chlorine_mg_l_max: 0.4,
      flow_m3h_avg: 10,
      flow_m3h_min: 10,
      flow_m3h_max: 10,
      last_totalizer_m3: 100,
      sample_count: 3,
      quality_coverage: 'good',
      created_at: '2026-12-08T01:00:00.000Z',
    };
    await scadaDb.saveMinuteRecord(minuteRec);
    await scadaDb.saveHourRecord({
      oht_id: 'OHT-01',
      bucket_at: '2026-12-08T01:00:00.000Z',
      level_pct_avg: 50,
      level_pct_min: 50,
      level_pct_max: 50,
      chlorine_mg_l_avg: 0.4,
      flow_m3h_avg: 10,
      last_totalizer_m3: 100,
      total_flow_m3: 10,
      sample_count: 10,
      created_at: '2026-12-08T01:00:00.000Z',
    });
    await scadaDb.recordAlarmEvent({
      id: 'alarm-mono-1',
      ohtId: 'OHT-01',
      ruleId: 'r1',
      severity: 'HIGH',
      state: 'ACTIVE_UNACK',
      message: 'test',
      metric: 'level_pct',
      measuredValue: 15,
      unit: '%',
      source: 'RTU',
      raisedAt: '2026-12-08T01:00:00.000Z',
      clearedAt: null,
      acknowledgedAt: null,
      acknowledgedBy: null,
    });

    expect(capturedSql[0]).toContain('WHERE EXCLUDED.sample_count >= telemetry_minute.sample_count');
    expect(capturedSql[1]).toContain('WHERE EXCLUDED.sample_count >= telemetry_hour.sample_count');
    expect(capturedSql[2]).toContain("WHEN 'CLEARED_ACK' THEN 4");
    expect(capturedSql[2]).toContain("WHEN 'CLEARED_UNACK' THEN 3");
    expect(capturedSql[2]).toContain("WHEN 'ACTIVE_ACK' THEN 2");
    expect(capturedSql[2]).toContain("WHEN 'ACTIVE_UNACK' THEN 1");
    expect(capturedSql[2]).toContain('COALESCE(alarm_events.cleared_at, EXCLUDED.cleared_at)');
    expect(capturedSql[2]).toContain('COALESCE(alarm_events.acknowledged_at, EXCLUDED.acknowledged_at)');
    expect(capturedSql[2]).toContain('COALESCE(alarm_events.acknowledged_by, EXCLUDED.acknowledged_by)');

    scadaDb.setMaintenancePause(true);
    await expect(
      scadaDb.queryHistory({
        fromUtc: '2026-12-08T00:00:00.000Z',
        toUtc: '2026-12-08T02:00:00.000Z',
        limit: 10,
      })
    ).rejects.toThrow(/maintenance pause/i);
  });

  it('HYDRATE-RETRY-AND-DEMO-GATE: keeps hydrated=false when DB hydration fails and never writes demo MQTT packets to Postgres', async () => {
    const nowMs = Date.now();
    const bucketMs = Math.floor(nowMs / 60_000) * 60_000;
    const bucketIso = new Date(bucketMs).toISOString();
    const origDemo = env.ENABLE_DEMO_SIMULATOR;
    env.ENABLE_DEMO_SIMULATOR = true;

    let failHydration = true;
    let hydrationCalls = 0;
    const pgInserts: Array<{ sql: string; values?: unknown[] }> = [];
    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }> } | null;
    };
    dbAny.pool = {
      query: async (sql: string, values?: unknown[]) => {
        if (sql.includes('FROM telemetry_minute')) {
          hydrationCalls++;
          if (failHydration) {
            throw new Error('temporary DB blip');
          }
          return {
            rows: [
              {
                oht_id: 'OHT-02',
                bucket_at: bucketIso,
                level_pct_avg: 40,
                level_pct_min: 40,
                level_pct_max: 40,
                chlorine_mg_l_avg: 0.3,
                chlorine_mg_l_min: 0.3,
                chlorine_mg_l_max: 0.3,
                flow_m3h_avg: 8,
                flow_m3h_min: 8,
                flow_m3h_max: 8,
                last_totalizer_m3: 200,
                temperature_c_avg: null,
                sample_count: 2,
                quality_coverage: 'good',
                created_at: bucketIso,
              },
            ],
          };
        }
        pgInserts.push({ sql, values });
        return { rows: [] };
      },
    };

    try {
      await mqttGateway.stop();

      // Demo topic must NEVER persist to Postgres
      mqttGateway.handleMessage(
        `${env.MQTT_TOPIC_PREFIX}/demo/OHT-02/telemetry`,
        Buffer.from(
          JSON.stringify({
            schema_version: 1,
            device_id: 'OHT-02',
            boot_id: 'demo-boot',
            seq: 1,
            ts: new Date(bucketMs + 5_000).toISOString(),
            metrics: { level_pct: 99, chlorine_mg_l: 0.9, flow_m3h: 50, totalizer_m3: 999 },
            quality: { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
          }),
          'utf8'
        )
      );
      await mqttGateway.flushPendingWrites();
      expect(pgInserts).toHaveLength(0);
      expect(hydrationCalls).toBe(0);

      // First live sample hits hydration failure -> hydrated stays false
      const liveTopic = `${env.MQTT_TOPIC_PREFIX}/OHT-02/telemetry`;
      mqttGateway.handleMessage(
        liveTopic,
        Buffer.from(
          JSON.stringify({
            schema_version: 1,
            device_id: 'OHT-02',
            boot_id: 'live-boot',
            seq: 1,
            ts: new Date(bucketMs + 10_000).toISOString(),
            metrics: { level_pct: 50, chlorine_mg_l: 0.4, flow_m3h: 10, totalizer_m3: 205 },
            quality: { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
          }),
          'utf8'
        )
      );
      await mqttGateway.flushPendingWrites();
      expect(hydrationCalls).toBe(1);

      // DB recovers -> second live sample MUST retry hydration and merge prior sample_count=2
      failHydration = false;
      mqttGateway.handleMessage(
        liveTopic,
        Buffer.from(
          JSON.stringify({
            schema_version: 1,
            device_id: 'OHT-02',
            boot_id: 'live-boot',
            seq: 2,
            ts: new Date(bucketMs + 20_000).toISOString(),
            metrics: { level_pct: 60, chlorine_mg_l: 0.5, flow_m3h: 12, totalizer_m3: 210 },
            quality: { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
          }),
          'utf8'
        )
      );
      await mqttGateway.flushPendingWrites();
      expect(hydrationCalls).toBe(2);
      const minuteInserts = pgInserts.filter((q) => q.sql.includes('INSERT INTO telemetry_minute'));
      const lastInsert = minuteInserts[minuteInserts.length - 1];
      expect(lastInsert?.values?.[13]).toBe(4); // 2 DB prior + 2 live samples
    } finally {
      env.ENABLE_DEMO_SIMULATOR = origDemo;
    }
  });
});
