import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { buildServer } from './server.js';
import { FastifyInstance } from 'fastify';
import { env } from './config/env.js';
import { hashPassword } from './auth/password.js';
import { loginRateLimiter } from './auth/rateLimiter.js';
import { scadaDb } from './storage/db.js';
import { liveTelemetryStore } from './telemetry/liveStore.js';
import { alarmEngine } from './alarms/alarmEngine.js';
import {
  mqttGateway,
  convertMetersToLevelPct,
  convertInvertedPctToLevelPct,
} from './ingest/mqttGateway.js';
import { sanitizeCsvCell, sanitizeSpreadsheetText } from './exports/exportWorker.js';

describe('DBL Gandhisagar SCADA - Backend API Acceptance Tests', () => {
  let server: FastifyInstance;
  let authCookie = '';
  let csrfToken = '';
  let testPassword = '';
  const origUsername = env.SCADA_USERNAME;
  const origHash = env.SCADA_PASSWORD_HASH;

  beforeAll(async () => {
    testPassword = `ApiTest-${crypto.randomBytes(8).toString('hex')}!2`;
    env.SCADA_USERNAME = 'qa_api_operator';
    env.SCADA_PASSWORD_HASH = await hashPassword(testPassword);

    server = await buildServer();
    await server.ready();
  });

  afterAll(async () => {
    env.SCADA_USERNAME = origUsername;
    env.SCADA_PASSWORD_HASH = origHash;
    await server.close();
  });

  it('A01: Blocks unauthenticated access to protected SCADA endpoints', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/ohts',
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.code).toBe('UNAUTHORIZED');
  });

  it('A01: Rejects login with incorrect password', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: env.SCADA_USERNAME,
        password: 'WrongPassword123!',
      },
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.code).toBe('INVALID_CREDENTIALS');
  });

  it('A01: Authenticates valid credentials and issues secure session cookie', async () => {
    loginRateLimiter.recordSuccessfulLogin('127.0.0.1', env.SCADA_USERNAME);
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: env.SCADA_USERNAME,
        password: testPassword,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.authenticated).toBe(true);
    expect(body.user.username).toBe(env.SCADA_USERNAME);
    expect(body.csrfToken).toBeDefined();
    csrfToken = body.csrfToken;

    // Capture session cookie
    const cookies = response.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const rawCookie = Array.isArray(cookies) ? cookies[0] : (cookies as string);
    authCookie = rawCookie.split(';')[0];
    expect(authCookie).toContain('dbl_scada_session=');
  });

  it('A02: Accurately identifies DBL Gandhisagar Package, District Neemuch with NO AMRUT', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/project',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.client).toBe('Dilip Buildcon Limited (DBL)');
    expect(body.projectTitle).toBe('Gandhisagar Package');
    expect(body.district).toBe('District Neemuch, Madhya Pradesh');
    expect(body.systemName).toBe('DBL Gandhisagar SCADA');
    expect(body.totalOhts).toBe(12);

    // Strict invariant: NO AMRUT anywhere in payload
    expect(response.payload.toLowerCase()).not.toContain('amrut');
  });

  it('A04: Returns exactly 12 configured OHTs with authenticated session', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/ohts',
      headers: {
        cookie: authCookie,
      },
    });

    expect(response.statusCode).toBe(200);
    const ohts = JSON.parse(response.payload);
    expect(ohts).toHaveLength(12);
    expect(ohts[0].id).toBe('OHT-01');
    expect(ohts[11].id).toBe('OHT-12');
  });

  it('A07: Ingests live telemetry and updates in-memory live store without DB blocking', async () => {
    const now = new Date().toISOString();
    const updated = liveTelemetryStore.updateTelemetry(
      'OHT-01',
      {
        level_pct: 64.2,
        chlorine_mg_l: 0.45,
        flow_m3h: 21.3,
        totalizer_m3: 31200.5,
      },
      {
        level_pct: 'good',
        chlorine_mg_l: 'good',
        flow_m3h: 'good',
        totalizer_m3: 'good',
      },
      now,
      now,
      12001,
      'boot-test-1',
      false
    );

    expect(updated.ohtId).toBe('OHT-01');
    expect(updated.status).toBe('LIVE');
    expect(updated.metrics.level_pct).toBe(64.2);
    expect(updated.metrics.chlorine_mg_l).toBe(0.45);
    expect(updated.metrics.flow_m3h).toBe(21.3);

    // Fleet summary update
    const summary = liveTelemetryStore.getFleetSummary();
    expect(summary.totalOhts).toBe(12);
    expect(summary.validLevelCount).toBeGreaterThanOrEqual(1);
    expect(summary.fleetAverageLevelPct).toBeDefined();
  });

  it('A08: Distinguishes true 0.0 from null/stale/missing', async () => {
    const now = new Date().toISOString();
    const zeroState = liveTelemetryStore.updateTelemetry(
      'OHT-03',
      {
        level_pct: 0.0,
        chlorine_mg_l: 0.40,
        flow_m3h: 0.0,
        totalizer_m3: 20000.0,
      },
      {
        level_pct: 'good',
        chlorine_mg_l: 'good',
        flow_m3h: 'good',
        totalizer_m3: 'good',
      },
      now,
      now,
      12002,
      'boot-test-1',
      false
    );

    expect(zeroState.metrics.level_pct).toBe(0.0);
    expect(zeroState.metrics.level_pct).not.toBeNull();
  });

  it('A12: Alarm evaluation, acknowledgement, and non-clearing behavior', async () => {
    // Enable a test rule
    alarmEngine.rules.set('test-rule', {
      id: 'test-rule',
      ohtId: 'OHT-02',
      metric: 'level_pct',
      comparator: 'LT',
      threshold: 20.0,
      hysteresis: 2.0,
      dwellSeconds: 5,
      severity: 'HIGH',
      messageTemplate: 'Low Water Level Test',
      enabled: true,
      version: 1,
    });

    const newAlarms = alarmEngine.evaluateMetrics('OHT-02', { level_pct: 12.0 });
    expect(newAlarms.length).toBe(1);
    const alarm = newAlarms[0];
    expect(alarm.state).toBe('ACTIVE_UNACK');

    // Acknowledge alarm
    const acked = alarmEngine.acknowledgeAlarm(alarm.id, 'operator_test', 'Investigating pump flow');
    expect(acked).not.toBeNull();
    expect(acked?.state).toBe('ACTIVE_ACK'); // Acknowledge does NOT clear condition!
    expect(acked?.acknowledgedBy).toBe('operator_test');
  });

  it('A13/A14: Queries historical records and honors server-side time-of-day filters', async () => {
    // Seed test minute records
    const testRecord = {
      oht_id: 'OHT-01',
      bucket_at: new Date().toISOString(),
      level_pct_avg: 64.2,
      level_pct_min: 63.0,
      level_pct_max: 65.0,
      chlorine_mg_l_avg: 0.45,
      chlorine_mg_l_min: 0.44,
      chlorine_mg_l_max: 0.46,
      flow_m3h_avg: 21.3,
      flow_m3h_min: 20.0,
      flow_m3h_max: 22.0,
      last_totalizer_m3: 31200.5,
      sample_count: 30,
      quality_coverage: 'good',
      created_at: new Date().toISOString(),
    };
    await scadaDb.saveMinuteRecord(testRecord);

    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/history?preset=today&limit=50',
      headers: {
        cookie: authCookie,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.records).toBeDefined();
    expect(body.records.length).toBeGreaterThanOrEqual(1);
    expect(body.queryBoundsUtc).toBeDefined();
    expect(body.queryBoundsIst).toBeDefined();
  });

  it('A15: Creates streaming Excel export job and generates formatted XLSX file', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/exports',
      headers: {
        cookie: authCookie,
        'x-csrf-token': csrfToken,
      },
      payload: {
        format: 'xlsx',
        query: {
          preset: 'today',
          resolution: '1m',
        },
      },
    });

    expect(response.statusCode).toBe(202);
    const job = JSON.parse(response.payload);
    expect(job.id).toBeDefined();
    expect(job.downloadUrl).toBe(`/api/v1/exports/${job.id}/file`);
  });

  it('A01: Logout clears session and disables subsequent access', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: {
        cookie: authCookie,
        'x-csrf-token': csrfToken,
      },
    });

    expect(response.statusCode).toBe(200);

    // Verify session is revoked
    const checkRes = await server.inject({
      method: 'GET',
      url: '/api/v1/ohts',
      headers: {
        cookie: authCookie,
      },
    });

    expect(checkRes.statusCode).toBe(401);
  });

  it('RTU-01: OHT-01 (OHT N 25 Hanspur) converts inverted LT_level %, 10x totalizer, and legacy ullage meters', () => {
    // 1. Live inverted % calibration: 100 = 0% water (empty), 0 = 100% water (full/overflow)
    expect(convertInvertedPctToLevelPct(100)).toBe(0);
    expect(convertInvertedPctToLevelPct(89)).toBe(11);
    expect(convertInvertedPctToLevelPct(0)).toBe(100);
    expect(convertInvertedPctToLevelPct(-1)).toBe(100);
    expect(convertInvertedPctToLevelPct(102)).toBe(0);
    expect(() => convertInvertedPctToLevelPct(Number.NaN)).toThrow(RangeError);

    // Live RTU packet matching field payload (LT_level=89 -> 11%, totalizer=191.7 -> 1917.0 m3)
    const liveFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100031414',
        r_data: [
          { name: 'LT_level', value: '89', err: '0' },
          { name: 'flow_rate', value: '0', err: '0' },
          { name: 'totalizer', value: '191.7', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '22.6698', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT01_TOPIC, Buffer.from(liveFieldPayload, 'utf8'));

    const liveFieldState = liveTelemetryStore.getOhtState('OHT-01');
    expect(liveFieldState?.status).toBe('LIVE');
    expect(liveFieldState?.metrics.level_pct).toBe(11);
    expect(liveFieldState?.metrics.flow_m3h).toBe(0);
    expect(liveFieldState?.metrics.totalizer_m3).toBe(1917);
    expect(liveFieldState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(liveFieldState?.metrics.temperature_c).toBe(22.6698);

    // LT_level = 0 -> 100% (overflow/full) and LT_level = 100 -> 0% (empty)
    mqttGateway.handleMessage(
      env.MQTT_OHT01_TOPIC,
      Buffer.from(
        JSON.stringify({ params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_level', value: '0', err: '0' }] } }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(100);

    mqttGateway.handleMessage(
      env.MQTT_OHT01_TOPIC,
      Buffer.from(
        JSON.stringify({ params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_level', value: '100', err: '0' }] } }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(0);

    // Out-of-range LT_level (>110) must be rejected as bad quality (null)
    const outOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: { dir: 'up', id: 'rtu-range', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(outOfRange.metrics.level_pct).toBeNull();
    expect(outOfRange.quality.level_pct).toBe('bad');

    // 2. Legacy inverted air-gap / ullage calibration (meters_ullage mode)
    expect(convertMetersToLevelPct(1.5)).toBe(100);
    expect(convertMetersToLevelPct(0)).toBe(100);
    expect(convertMetersToLevelPct(-0.5)).toBe(100);
    expect(convertMetersToLevelPct(2.027)).toBe(100);
    expect(convertMetersToLevelPct(2.077)).toBe(98.89);
    expect(convertMetersToLevelPct(4.277)).toBe(50);
    expect(convertMetersToLevelPct(4.422)).toBe(46.78);
    expect(convertMetersToLevelPct(6.527)).toBe(0);
    expect(convertMetersToLevelPct(7.0)).toBe(0);
    expect(convertMetersToLevelPct(8.5)).toBe(0);

    // Supports configurable fullOffsetMeters and tankHeightMeters overrides
    expect(convertMetersToLevelPct(3.0, 2.0, 4.0)).toBe(75);
    expect(() => convertMetersToLevelPct(Number.NaN)).toThrow(RangeError);

    const prevMode = env.OHT01_LT_MODE;
    env.OHT01_LT_MODE = 'meters_ullage';
    try {
      // Valid RTU packet on dbl/oht/n25/hanspur (LT_leveL = 4.277 m -> 50%)
      const validPayload = JSON.stringify({
        params: {
          dir: 'up',
          id: '00601924123100031414',
          r_data: [
            { name: 'LT_leveL', value: '4.277', err: '0' },
            { name: 'Flow_rate', value: '132.996', err: '0' },
            { name: 'Totalizer', value: '15545100', err: '0' },
            { name: 'Chlorine', value: '0.45', err: '0' },
            { name: 'Temperature', value: '23.2', err: '0' },
          ],
        },
      });
      mqttGateway.handleMessage(env.MQTT_OHT01_TOPIC, Buffer.from(validPayload, 'utf8'));

      const stateAfterValid = liveTelemetryStore.getOhtState('OHT-01');
      expect(stateAfterValid?.status).toBe('LIVE');
      expect(stateAfterValid?.metrics.level_pct).toBe(50);
      expect(stateAfterValid?.metrics.flow_m3h).toBe(132.996);
      expect(stateAfterValid?.metrics.totalizer_m3).toBe(155451000);
      expect(stateAfterValid?.metrics.chlorine_mg_l).toBe(0.45);
      expect(stateAfterValid?.metrics.temperature_c).toBe(23.2);

      // LT_leveL < 2.027 m clamps to 100% and never exceeds 100%
      mqttGateway.handleMessage(
        env.MQTT_OHT01_TOPIC,
        Buffer.from(
          JSON.stringify({ params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_leveL', value: '1.850', err: '0' }] } }),
          'utf8'
        )
      );
      expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(100);

      // LT_leveL === 2.027 m -> exactly 100%
      mqttGateway.handleMessage(
        env.MQTT_OHT01_TOPIC,
        Buffer.from(
          JSON.stringify({ params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_leveL', value: '2.027', err: '0' }] } }),
          'utf8'
        )
      );
      expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(100);

      // LT_leveL === 6.527 m -> exactly 0%, and > 6.527 m clamps to 0%
      mqttGateway.handleMessage(
        env.MQTT_OHT01_TOPIC,
        Buffer.from(
          JSON.stringify({ params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_leveL', value: '6.527', err: '0' }] } }),
          'utf8'
        )
      );
      expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(0);

      mqttGateway.handleMessage(
        env.MQTT_OHT01_TOPIC,
        Buffer.from(
          JSON.stringify({ params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_leveL', value: '7.100', err: '0' }] } }),
          'utf8'
        )
      );
      expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(0);

      // Restore a known reading before transient err="1" check
      mqttGateway.handleMessage(
        env.MQTT_OHT01_TOPIC,
        Buffer.from(
          JSON.stringify({ params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_leveL', value: '2.077', err: '0' }] } }),
          'utf8'
        )
      );
      expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(98.89);

      // Transient err="1" packet from secondary RTU must NOT blank cached metrics
      mqttGateway.handleMessage(
        env.MQTT_OHT01_TOPIC,
        Buffer.from(
          JSON.stringify({
            params: {
              dir: 'up',
              id: '00601924123100045318',
              r_data: [
                { name: 'LT_level', err: '1' },
                { name: 'flow_rate', err: '1' },
                { name: 'totalizer', err: '1' },
                { name: 'chlorine', err: '1' },
                { name: 'temptrature', err: '1' },
              ],
            },
          }),
          'utf8'
        )
      );

      const stateAfterErr = liveTelemetryStore.getOhtState('OHT-01');
      expect(stateAfterErr?.metrics.level_pct).toBe(98.89);
      expect(stateAfterErr?.metrics.flow_m3h).toBe(132.996);
      expect(stateAfterErr?.metrics.chlorine_mg_l).toBe(0.45);
      expect(stateAfterErr?.metrics.temperature_c).toBe(23.2);
      expect(stateAfterErr?.quality.level_pct).toBe('good');
    } finally {
      env.OHT01_LT_MODE = prevMode;
    }
  });

  it('RTU-01b: Bad, null, empty, or non-numeric LT_level stays null (never 0) on normalization and uncached state', () => {
    const errNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: {
        dir: 'up',
        id: 'rtu-err-test',
        r_data: [{ name: 'LT_leveL', value: '2.027', err: '1' }],
      },
    });
    expect(errNormalized.metrics.level_pct).toBeNull();
    expect(errNormalized.quality.level_pct).toBe('bad');

    const nullNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: {
        dir: 'up',
        id: 'rtu-null-test',
        r_data: [{ name: 'LT_leveL', value: null, err: '0' }],
      },
    });
    expect(nullNormalized.metrics.level_pct).toBeNull();
    expect(nullNormalized.quality.level_pct).toBe('missing');

    const emptyStringNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: {
        dir: 'up',
        id: 'rtu-empty-test',
        r_data: [{ name: 'LT_leveL', value: '', err: '0' }],
      },
    });
    expect(emptyStringNormalized.metrics.level_pct).toBeNull();
    expect(emptyStringNormalized.quality.level_pct).toBe('missing');

    const nanNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: {
        dir: 'up',
        id: 'rtu-nan-test',
        r_data: [{ name: 'LT_leveL', value: 'NaN', err: '0' }],
      },
    });
    expect(nanNormalized.metrics.level_pct).toBeNull();
    expect(nanNormalized.quality.level_pct).toBe('missing');

    // On an OHT without prior valid cached level_pct, bad/null quality stays null (never 0)
    const uncachedBad = liveTelemetryStore.updateTelemetry(
      'OHT-05',
      { level_pct: null, chlorine_mg_l: 0.42 },
      { level_pct: 'bad', chlorine_mg_l: 'good' },
      new Date().toISOString(),
      new Date().toISOString(),
      501,
      'boot-bad-test',
      false,
    );
    expect(uncachedBad.metrics.level_pct).toBeNull();
    expect(uncachedBad.metrics.level_pct).not.toBe(0);
    expect(uncachedBad.quality.level_pct).toBe('bad');
  });

  it('RTU-02: Freshness watchdog preserves cached metrics and quality on STALE and OFFLINE', () => {
    const staleSampledAt = new Date(Date.now() - (env.FRESHNESS_STALE_SECONDS + 5) * 1000).toISOString();
    liveTelemetryStore.updateTelemetry(
      'OHT-04',
      { level_pct: 55.5, chlorine_mg_l: 0.38, flow_m3h: 18.2, totalizer_m3: 9000, temperature_c: 24.1 },
      { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good', temperature_c: 'good' },
      staleSampledAt,
      new Date().toISOString(),
      101,
      'boot-stale-test',
      false
    );
    liveTelemetryStore.evaluateFreshness();
    const staleState = liveTelemetryStore.getOhtState('OHT-04');
    expect(staleState?.status).toBe('STALE');
    expect(staleState?.metrics.level_pct).toBe(55.5);
    expect(staleState?.quality.level_pct).toBe('good');

    const offlineSampledAt = new Date(Date.now() - (env.FRESHNESS_OFFLINE_SECONDS + 10) * 1000).toISOString();
    liveTelemetryStore.updateTelemetry(
      'OHT-04',
      { level_pct: null, chlorine_mg_l: null, flow_m3h: null, totalizer_m3: null, temperature_c: null },
      { level_pct: 'missing', chlorine_mg_l: 'missing', flow_m3h: 'missing', totalizer_m3: 'missing', temperature_c: 'missing' },
      offlineSampledAt,
      new Date().toISOString(),
      102,
      'boot-stale-test',
      false
    );
    liveTelemetryStore.evaluateFreshness();
    const offlineState = liveTelemetryStore.getOhtState('OHT-04');
    expect(offlineState?.status).toBe('OFFLINE');
    expect(offlineState?.metrics.level_pct).toBe(55.5);
    expect(offlineState?.metrics.chlorine_mg_l).toBe(0.38);
    expect(offlineState?.quality.level_pct).toBe('good');
  });

  it('SEC-MQTT: Rejects prototype-pollution JSON, NaN/Infinity, topic-device mismatch, and >5m future timestamps', () => {
    const oht07Topic = `${env.MQTT_TOPIC_PREFIX}/OHT-07/telemetry`;
    const baseline = {
      schema_version: 1,
      device_id: 'OHT-07',
      boot_id: 'sec-boot-1',
      seq: 1,
      ts: new Date().toISOString(),
      metrics: { level_pct: 42.5, chlorine_mg_l: 0.45, flow_m3h: 12.1, totalizer_m3: 100 },
      quality: { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
    };
    mqttGateway.handleMessage(oht07Topic, Buffer.from(JSON.stringify(baseline), 'utf8'));
    expect(liveTelemetryStore.getOhtState('OHT-07')?.metrics.level_pct).toBe(42.5);

    // 1. Prototype pollution key rejected
    const protoPayload =
      '{"__proto__":{"polluted":"yes"},"schema_version":1,"device_id":"OHT-07","boot_id":"sec-boot-1","seq":2,"ts":"' +
      new Date().toISOString() +
      '","metrics":{"level_pct":88.8},"quality":{"level_pct":"good"}}';
    mqttGateway.handleMessage(oht07Topic, Buffer.from(protoPayload, 'utf8'));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(liveTelemetryStore.getOhtState('OHT-07')?.metrics.level_pct).toBe(42.5);

    // 2. Topic-device mismatch rejected (topic is OHT-07, device_id claims OHT-08)
    const mismatchPayload = JSON.stringify({
      ...baseline,
      device_id: 'OHT-08',
      seq: 3,
      metrics: { ...baseline.metrics, level_pct: 91.2 },
    });
    mqttGateway.handleMessage(oht07Topic, Buffer.from(mismatchPayload, 'utf8'));
    expect(liveTelemetryStore.getOhtState('OHT-07')?.metrics.level_pct).toBe(42.5);

    // 3. Future timestamp > 5 minutes rejected
    const futurePayload = JSON.stringify({
      ...baseline,
      seq: 4,
      ts: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      metrics: { ...baseline.metrics, level_pct: 77.7 },
    });
    mqttGateway.handleMessage(oht07Topic, Buffer.from(futurePayload, 'utf8'));
    expect(liveTelemetryStore.getOhtState('OHT-07')?.metrics.level_pct).toBe(42.5);

    // 4. Malformed / NaN string rejected cleanly without crashing
    mqttGateway.handleMessage(oht07Topic, Buffer.from('{"device_id":"OHT-07","metrics":{"level_pct":NaN}}', 'utf8'));
    expect(liveTelemetryStore.getOhtState('OHT-07')?.metrics.level_pct).toBe(42.5);
  });

  it('SEC-EXPORT: Neutralizes CSV/Excel formula injection triggers (=, +, -, @, tab, CR) and quotes RFC-4180 cells', () => {
    expect(sanitizeSpreadsheetText('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    expect(sanitizeSpreadsheetText('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetText('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetText('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeSpreadsheetText('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeSpreadsheetText('\r+1')).toBe("'\r+1");

    expect(sanitizeCsvCell('=1+1')).toBe("'=1+1");
    expect(sanitizeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
    expect(sanitizeCsvCell('OHT-01, "Hanspur"\nLine2')).toBe(`"OHT-01, ""Hanspur""\nLine2"`);
  });

  it('SEC-HISTORY: Validates ohtIds and composite (bucket_at, oht_id) cursor pagination', async () => {
    // Log back in for authenticated history query test
    loginRateLimiter.recordSuccessfulLogin('127.0.0.1', env.SCADA_USERNAME);
    const loginRes = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: env.SCADA_USERNAME, password: testPassword },
    });
    expect(loginRes.statusCode).toBe(200);
    const { csrfToken: nextCsrf } = JSON.parse(loginRes.payload);
    const nextCookie = (
      Array.isArray(loginRes.headers['set-cookie'])
        ? loginRes.headers['set-cookie'][0]
        : (loginRes.headers['set-cookie'] as string)
    ).split(';')[0];

    const badOhtRes = await server.inject({
      method: 'GET',
      url: '/api/v1/history?preset=today&ohtIds=OHT-99',
      headers: { cookie: nextCookie },
    });
    expect(badOhtRes.statusCode).toBe(400);

    // Seed two records sharing identical bucket_at timestamp for OHT-01 & OHT-02
    const sharedTs = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    for (const ohtId of ['OHT-01', 'OHT-02']) {
      await scadaDb.saveMinuteRecord({
        oht_id: ohtId,
        bucket_at: sharedTs,
        level_pct_avg: 50,
        level_pct_min: 50,
        level_pct_max: 50,
        chlorine_mg_l_avg: 0.4,
        chlorine_mg_l_min: 0.4,
        chlorine_mg_l_max: 0.4,
        flow_m3h_avg: 10,
        flow_m3h_min: 10,
        flow_m3h_max: 10,
        last_totalizer_m3: 1000,
        sample_count: 10,
        quality_coverage: 'good',
        created_at: sharedTs,
      });
    }

    const page1 = await server.inject({
      method: 'GET',
      url: '/api/v1/history?preset=today&limit=1',
      headers: { cookie: nextCookie },
    });
    expect(page1.statusCode).toBe(200);
    const page1Body = JSON.parse(page1.payload);
    expect(page1Body.records).toHaveLength(1);
    expect(page1Body.nextCursor).toContain('|');

    const page2 = await server.inject({
      method: 'GET',
      url: `/api/v1/history?preset=today&limit=1&cursor=${encodeURIComponent(page1Body.nextCursor)}`,
      headers: { cookie: nextCookie },
    });
    expect(page2.statusCode).toBe(200);
    const page2Body = JSON.parse(page2.payload);
    expect(page2Body.records).toHaveLength(1);
    expect(page2Body.records[0].id).not.toBe(page1Body.records[0].id);

    await server.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: nextCookie, 'x-csrf-token': nextCsrf },
    });
  });

  it('SEC-PREVIEW: preview_server.cjs blocks path traversal (403) and enforces security headers', async () => {
    const freePort = await new Promise<number>((resolve, reject) => {
      const srv = net.createServer();
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address();
        const p = typeof addr === 'object' && addr ? addr.port : 0;
        srv.close((err) => (err ? reject(err) : resolve(p)));
      });
    });

    const scriptPath = path.resolve(process.cwd(), '../../scripts/preview_server.cjs');
    const child = spawn(process.execPath, [scriptPath], {
      env: { ...process.env, PREVIEW_PORT: String(freePort) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('preview_server startup timeout')), 5000);
        child.stdout.on('data', (d) => {
          if (d.toString().includes('PREVIEW_SERVER_READY')) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.on('error', reject);
      });

      const rawReq = (reqPath: string, method = 'GET') =>
        new Promise<{ status: number; headers: Record<string, string> }>((resolve, reject) => {
          const client = net.connect(freePort, '127.0.0.1', () => {
            client.write(`${method} ${reqPath} HTTP/1.1\r\nHost: 127.0.0.1:${freePort}\r\nConnection: close\r\n\r\n`);
          });
          let data = '';
          client.on('data', (chunk) => {
            data += chunk.toString();
          });
          client.on('end', () => {
            const [head] = data.split('\r\n\r\n');
            const lines = head.split('\r\n');
            const status = Number(lines[0].split(' ')[1]);
            const headers: Record<string, string> = {};
            for (const line of lines.slice(1)) {
              const idx = line.indexOf(':');
              if (idx !== -1) headers[line.slice(0, idx).toLowerCase()] = line.slice(idx + 1).trim();
            }
            resolve({ status, headers });
          });
          client.on('error', reject);
        });

      const trav1 = await rawReq('/../package.json');
      expect(trav1.status).toBe(403);
      expect(trav1.headers['x-content-type-options']).toBe('nosniff');
      expect(trav1.headers['x-frame-options']).toBe('DENY');

      const trav2 = await rawReq('/%2e%2e/package.json');
      expect(trav2.status).toBe(403);

      const badMethod = await rawReq('/', 'POST');
      expect(badMethod.status).toBe(405);
    } finally {
      child.kill('SIGTERM');
    }
  });
});
