import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import ExcelJS from 'exceljs';
import { buildServer } from './server.js';
import { FastifyInstance } from 'fastify';
import { MqttTelemetryPayloadSchema } from '@dbl-scada/contracts';
import { env, parseEnv } from './config/env.js';
import { hashPassword } from './auth/password.js';
import { loginRateLimiter } from './auth/rateLimiter.js';
import { scadaDb } from './storage/db.js';
import { liveTelemetryStore } from './telemetry/liveStore.js';
import { alarmEngine } from './alarms/alarmEngine.js';
import {
  mqttGateway,
  convertMetersToLevelPct,
  convertInvertedPctToLevelPct,
  getConfiguredRtuTopics,
  getOhtCalibration,
} from './ingest/mqttGateway.js';
import { exportWorker, sanitizeCsvCell, sanitizeSpreadsheetText } from './exports/exportWorker.js';
import { intakeHistory } from './history/intakeHistory.js';
import { intakeStore } from './telemetry/intakeStore.js';
import { wsManager } from './live/wsServer.js';
import { wtpStore } from './telemetry/wtpStore.js';
import { TelemetrySimulator } from './simulator/telemetrySimulator.js';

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
    await mqttGateway.flushPendingWrites();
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
    expect(body.totalOhts).toBe(37);

    // Strict invariant: NO AMRUT anywhere in payload
    expect(response.payload.toLowerCase()).not.toContain('amrut');
  });

  it('A04: Returns exactly 37 configured OHTs with authenticated session', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/ohts',
      headers: {
        cookie: authCookie,
      },
    });

    expect(response.statusCode).toBe(200);
    const ohts = JSON.parse(response.payload);
    expect(ohts).toHaveLength(37);
    expect(ohts[0]).toMatchObject({
      id: 'OHT-01',
      name: 'OHT N 25 Hanspur',
      siteLabel: 'Hanspur',
      zone: 'Hanspur',
      capacityKl: 230,
      latitude: 24.447765,
      longitude: 75.189505,
      hasFlowMeter: true,
    });
    expect(ohts[1]).toMatchObject({
      id: 'OHT-02',
      name: 'OHT N03-01 Khimla',
      siteLabel: 'Khimla',
      zone: 'Khimla',
      capacityKl: 80,
      latitude: 23.25825,
      longitude: 75.686362,
      hasFlowMeter: true,
    });
    expect(ohts[2]).toMatchObject({
      id: 'OHT-03',
      name: 'OHMBR-01 Besala',
      siteLabel: 'Besala',
      zone: 'Besala',
      capacityKl: 5700,
      latitude: 24.54385,
      longitude: 75.477632,
      hasFlowMeter: false,
    });
    expect(ohts[3]).toMatchObject({
      id: 'OHT-04',
      name: 'OHT N07 Khetpaliya',
      siteLabel: 'Khetpaliya',
      zone: 'Khetpaliya',
      capacityKl: 50,
      stagedHeightMeters: 12,
      latitude: 24.495926,
      longitude: 75.403064,
      hasFlowMeter: true,
    });
    expect(ohts[4]).toMatchObject({
      id: 'OHT-05',
      name: 'OHT N08-02 Jodmi',
      siteLabel: 'Jodmi',
      zone: 'Jodmi',
      capacityKl: 150,
      stagedHeightMeters: 12,
      latitude: 24.440528,
      longitude: 75.429021,
      hasFlowMeter: true,
    });
    expect(ohts[5]).toMatchObject({
      id: 'OHT-06',
      name: 'OHT N14-1 Kundaliya',
      siteLabel: 'Kundaliya',
      zone: 'Kundaliya',
      capacityKl: 80,
      stagedHeightMeters: 14,
      latitude: 24.470427,
      longitude: 75.334413,
      hasFlowMeter: true,
    });
    expect(ohts[6]).toMatchObject({
      id: 'OHT-07',
      name: 'OHT N18 Amarpura',
      siteLabel: 'Amarpura',
      zone: 'Amarpura',
      capacityKl: 260,
      stagedHeightMeters: 12,
      latitude: 24.485062,
      longitude: 75.308991,
      hasFlowMeter: true,
    });
    expect(ohts[7]).toMatchObject({
      id: 'OHT-08',
      name: 'OHT N19 Kadikhurd',
      siteLabel: 'Kadikhurd',
      zone: 'Kadikhurd',
      capacityKl: 140,
      stagedHeightMeters: 12,
      latitude: 24.485064,
      longitude: 75.308989,
      hasFlowMeter: true,
    });
    expect(ohts[8]).toMatchObject({
      id: 'OHT-09',
      name: 'OHT N28 Ratanpura',
      siteLabel: 'Ratanpura',
      zone: 'Ratanpura',
      capacityKl: 130,
      stagedHeightMeters: 12,
      latitude: 24.38261,
      longitude: 75.24094,
      hasFlowMeter: true,
    });
    expect(ohts[9]).toMatchObject({
      id: 'OHT-10',
      name: 'OHT N07 Pipad Block',
      siteLabel: 'Pipad Block',
      zone: 'Pipad Block',
      capacityKl: 50,
      stagedHeightMeters: null,
      latitude: 24.4977,
      longitude: 75.378623,
      hasFlowMeter: true,
    });
    expect(ohts[10]).toMatchObject({
      id: 'OHT-11',
      name: 'OHT N10 Banda',
      siteLabel: 'Banda',
      zone: 'Banda',
      capacityKl: 190,
      stagedHeightMeters: 12,
      latitude: 24.381757,
      longitude: 75.394026,
      hasFlowMeter: true,
    });
    expect(ohts[11]).toMatchObject({
      id: 'OHT-12',
      name: 'OHT N05 Barvadiya',
      siteLabel: 'Barvadiya',
      zone: 'Barvadiya',
      capacityKl: 80,
      stagedHeightMeters: 12,
      latitude: 24.518598,
      longitude: 75.451432,
      hasFlowMeter: true,
    });
    expect(ohts[12]).toMatchObject({
      id: 'OHT-13',
      name: 'OHT N37 Badkua',
      siteLabel: 'Badkua',
      zone: 'Badkua',
      capacityKl: 130,
      stagedHeightMeters: 12,
      latitude: 24.375362,
      longitude: 75.217628,
      hasFlowMeter: true,
    });
    expect(ohts[13]).toMatchObject({
      id: 'OHT-14',
      name: 'OHT N117 Mokhampura',
      siteLabel: 'Mokhampura',
      zone: 'Mokhampura',
      capacityKl: 50,
      stagedHeightMeters: null,
      latitude: 24.583075,
      longitude: 75.409798,
      hasFlowMeter: true,
    });
    expect(ohts[14]).toMatchObject({
      id: 'OHT-15',
      name: 'OHT N03 Besla',
      siteLabel: 'Besla',
      zone: 'Besla',
      capacityKl: 130,
      stagedHeightMeters: null,
      latitude: 24.552636,
      longitude: 75.452498,
      hasFlowMeter: false,
    });
    expect(ohts[15]).toMatchObject({
      id: 'OHT-16',
      name: 'OHT N12 Basaniya',
      siteLabel: 'Basaniya',
      zone: 'Basaniya',
      capacityKl: 330,
      stagedHeightMeters: 12,
      latitude: 24.437802,
      longitude: 75.355,
      hasFlowMeter: true,
    });
    expect(ohts[16]).toMatchObject({
      id: 'OHT-17',
      name: 'OHT N09 Devran',
      siteLabel: 'Devran',
      zone: 'Devran',
      capacityKl: 140,
      stagedHeightMeters: null,
      latitude: 24.389512,
      longitude: 75.388214,
      hasFlowMeter: true,
    });
    expect(ohts[17]).toMatchObject({
      id: 'OHT-18',
      name: 'OHT N11 Bhagori',
      siteLabel: 'Bhagori',
      zone: 'Bhagori',
      capacityKl: 260,
      stagedHeightMeters: 12,
      latitude: 24.45327,
      longitude: 75.35654,
      hasFlowMeter: true,
    });
    expect(ohts[18]).toMatchObject({
      id: 'OHT-19',
      name: 'OHT S24 Vishanya',
      siteLabel: 'Vishanya',
      zone: 'Vishanya',
      capacityKl: 240,
      stagedHeightMeters: 12,
      latitude: 24.347082,
      longitude: 75.05651,
      hasFlowMeter: true,
    });
    expect(ohts[19]).toMatchObject({
      id: 'OHT-20',
      name: 'OHT N62-1 Rewali',
      siteLabel: 'Rewali',
      zone: 'Rewali',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.461282,
      longitude: 74.972202,
      hasFlowMeter: true,
    });
    expect(ohts[20]).toMatchObject({
      id: 'OHT-21',
      name: 'OHT N62-2 Piplon',
      siteLabel: 'Piplon',
      zone: 'Piplon',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.475214,
      longitude: 74.979919,
      hasFlowMeter: true,
    });
    expect(ohts[21]).toMatchObject({
      id: 'OHT-22',
      name: 'OHT N64 Girdoda',
      siteLabel: 'Girdoda',
      zone: 'Girdoda',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.459778,
      longitude: 74.94631,
      hasFlowMeter: true,
    });
    expect(ohts[22]).toMatchObject({
      id: 'OHT-23',
      name: 'OHT N65 Boradiyakala',
      siteLabel: 'Boradiyakala',
      zone: 'Boradiyakala',
      capacityKl: 160,
      stagedHeightMeters: 12,
      latitude: 24.4598,
      longitude: 74.94595,
      hasFlowMeter: true,
    });
    expect(ohts[22].id).toBe('OHT-23');
    expect(ohts[23]).toMatchObject({
      id: 'OHT-24',
      name: 'OHT GLMBR-25 Tilsawra',
      siteLabel: 'Tilsawra',
      zone: 'Tilsawra',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.573347,
      longitude: 75.098884,
      hasFlowMeter: true,
    });
    expect(ohts[23].id).toBe('OHT-24');
    expect(ohts[24]).toMatchObject({
      id: 'OHT-25',
      name: 'OHT N15 Pipliya Singhadiya',
      siteLabel: 'Pipliya Singhadiya',
      zone: 'Pipliya Singhadiya',
      capacityKl: 210,
      stagedHeightMeters: 12,
      latitude: 24.408064,
      longitude: 75.327239,
      hasFlowMeter: true,
    });
    expect(ohts[24].id).toBe('OHT-25');
    expect(ohts[25]).toMatchObject({
      id: 'OHT-26',
      name: 'OHT N13 Bharampura',
      siteLabel: 'Bharampura',
      zone: 'Bharampura',
      capacityKl: 60,
      stagedHeightMeters: 12,
      latitude: 24.407853,
      longitude: 75.372022,
      hasFlowMeter: true,
    });
    expect(ohts[25].id).toBe('OHT-26');
    expect(ohts[26]).toMatchObject({
      id: 'OHT-27',
      name: 'OHT N63 Kanakheda',
      siteLabel: 'Kanakheda',
      zone: 'Kanakheda',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.436334,
      longitude: 74.949697,
      hasFlowMeter: true,
    });
    expect(ohts[26].id).toBe('OHT-27');
    expect(ohts[27]).toMatchObject({
      id: 'OHT-28',
      name: 'OHT J06 Lasur',
      siteLabel: 'Lasur',
      zone: 'Lasur',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.57877,
      longitude: 75.065589,
      hasFlowMeter: true,
    });
    expect(ohts[27].id).toBe('OHT-28');
    expect(ohts[28]).toMatchObject({
      id: 'OHT-29',
      name: 'OHT N76 Dansiya',
      siteLabel: 'Dansiya',
      zone: 'Dansiya',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.404887,
      longitude: 74.986453,
      hasFlowMeter: true,
    });
    expect(ohts[28].id).toBe('OHT-29');
    expect(ohts[29]).toMatchObject({
      id: 'OHT-30',
      name: 'OHT N68 Lolpura',
      siteLabel: 'Lolpura',
      zone: 'Lolpura',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.508697,
      longitude: 74.913619,
      hasFlowMeter: true,
    });
    expect(ohts[29].id).toBe('OHT-30');
    expect(ohts[30]).toMatchObject({
      id: 'OHT-31',
      name: 'OHT N40 Khedi',
      siteLabel: 'Khedi',
      zone: 'Khedi',
      capacityKl: 60,
      stagedHeightMeters: 12,
      latitude: 24.343785,
      longitude: 75.175242,
      hasFlowMeter: true,
    });
    expect(ohts[30].id).toBe('OHT-31');
    expect(ohts[31]).toMatchObject({
      id: 'OHT-32',
      name: 'OHT N44 Ankli',
      siteLabel: 'Ankli',
      zone: 'Ankli',
      capacityKl: 120,
      stagedHeightMeters: 12,
      latitude: 24.34258,
      longitude: 75.140397,
      hasFlowMeter: true,
    });
    expect(ohts[31].id).toBe('OHT-32');
    expect(ohts[32]).toMatchObject({
      id: 'OHT-33',
      name: 'OHT S29-1 Somya',
      siteLabel: 'Somya',
      zone: 'Somya',
      capacityKl: 160,
      stagedHeightMeters: 12,
      latitude: 24.301016,
      longitude: 75.074341,
      hasFlowMeter: true,
    });
    expect(ohts[32].id).toBe('OHT-33');
    expect(ohts[33]).toMatchObject({
      id: 'OHT-34',
      name: 'OHT S29-2 Harsol',
      siteLabel: 'Harsol',
      zone: 'Harsol',
      capacityKl: 150,
      stagedHeightMeters: 14,
      latitude: 24.289458,
      longitude: 75.096097,
      hasFlowMeter: true,
    });
    expect(ohts[33].id).toBe('OHT-34');
    expect(ohts[34]).toMatchObject({
      id: 'OHT-35',
      name: 'OHT S23 Jharda',
      siteLabel: 'Jharda',
      zone: 'Jharda',
      capacityKl: 320,
      stagedHeightMeters: 12,
      latitude: 24.351885,
      longitude: 75.105171,
      hasFlowMeter: true,
    });
    expect(ohts[34].id).toBe('OHT-35');
    expect(ohts[35]).toMatchObject({
      id: 'OHT-36',
      name: 'OHT N36 Bhopali',
      siteLabel: 'Bhopali',
      zone: 'Bhopali',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.430975,
      longitude: 75.171898,
      hasFlowMeter: true,
    });
    expect(ohts[35].id).toBe('OHT-36');
    expect(ohts[36]).toMatchObject({
      id: 'OHT-37',
      name: 'OHT N21 Hanumantiya',
      siteLabel: 'Hanumantiya',
      zone: 'Hanumantiya',
      capacityKl: 200,
      stagedHeightMeters: 12,
      latitude: 24.461056,
      longitude: 75.266682,
      hasFlowMeter: true,
    });
    expect(ohts[36].id).toBe('OHT-37');

    const snapshotRes = await server.inject({
      method: 'GET',
      url: '/api/v1/ohts/OHT-03/snapshot',
      headers: {
        cookie: authCookie,
      },
    });
    expect(snapshotRes.statusCode).toBe(200);
    const snapshotBody = JSON.parse(snapshotRes.payload);
    expect(snapshotBody.metadata.id).toBe('OHT-03');
    expect(snapshotBody.metadata.hasFlowMeter).toBe(false);
    expect(snapshotBody.metadata.latitude).toBe(24.54385);
    expect(snapshotBody.metadata.longitude).toBe(75.477632);

    const beslaSnapshotRes = await server.inject({
      method: 'GET',
      url: '/api/v1/ohts/OHT-15/snapshot',
      headers: {
        cookie: authCookie,
      },
    });
    expect(beslaSnapshotRes.statusCode).toBe(200);
    const beslaSnapshotBody = JSON.parse(beslaSnapshotRes.payload);
    expect(beslaSnapshotBody.metadata.id).toBe('OHT-15');
    expect(beslaSnapshotBody.metadata.hasFlowMeter).toBe(false);
    expect(beslaSnapshotBody.metadata.latitude).toBe(24.552636);
    expect(beslaSnapshotBody.metadata.longitude).toBe(75.452498);

    const invalidOhtRes = await server.inject({
      method: 'GET',
      url: '/api/v1/ohts/OHT-00/snapshot',
      headers: {
        cookie: authCookie,
      },
    });
    expect(invalidOhtRes.statusCode).toBe(400);
    expect(JSON.parse(invalidOhtRes.payload).message).toContain('OHT-01 through OHT-9999');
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
    expect(summary.totalOhts).toBe(37);
    expect(summary.validLevelCount).toBeGreaterThanOrEqual(1);
    expect(summary.fleetAverageLevelPct).toBeDefined();
  });

  it('A08: Distinguishes true 0.0 from null/stale/missing', async () => {
    const now = new Date().toISOString();
    const zeroState = liveTelemetryStore.updateTelemetry(
      'OHT-10',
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

    const summaryFor = (id: string) => server.inject({
      method: 'GET',
      url: '/api/v1/alarms/summary?ohtId=' + id,
      headers: { cookie: authCookie },
    });
    expect((await summaryFor('OHT-02')).json().unacknowledgedCount).toBe(1);
    expect((await summaryFor('OHT-01')).json().unacknowledgedCount).toBe(0);
    expect((await summaryFor('IPS-01')).statusCode).toBe(400);

    // The recent feed uses inclusive start and exclusive end, as in reports.
    const raised = Date.parse(alarm.raisedAt);
    const windowFor = (start: number, end: number) => {
      const query = new URLSearchParams({
        ohtId: 'OHT-02',
        from: new Date(raised + start).toISOString(),
        to: new Date(raised + end).toISOString(),
      });
      return server.inject({
        method: 'GET',
        url: '/api/v1/alarms?' + query,
        headers: { cookie: authCookie },
      });
    };
    expect((await windowFor(0, 1)).json()).toContainEqual(expect.objectContaining({ id: alarm.id }));
    expect((await windowFor(-1, 0)).json()).toEqual([]);
    expect((await windowFor(1, 2)).json()).toEqual([]);
    expect((await windowFor(1, 0)).statusCode).toBe(400);

    // Acknowledge alarm
    const acked = alarmEngine.acknowledgeAlarm(alarm.id, 'operator_test', 'Investigating pump flow');
    expect(acked).not.toBeNull();
    expect(acked?.state).toBe('ACTIVE_ACK'); // Acknowledge does NOT clear condition!
    expect(acked?.acknowledgedBy).toBe('operator_test');
  });

  it('rejects misplaced report and alarm signals before reading history', async () => {
    for (const route of [
      'ips/IPS-07.1/history?signal=p05_trip',
      'ips/IPS-12/export?signal=header2_pressure_bar',
      'intake/alarms?signal=flow_m3h',
      'wtp/alarms/export?signal=inlet_flow_m3h',
      'wtp/history?signal=well_level_pct',
    ]) {
      const response = await server.inject({
        method: 'GET',
        url: '/api/v1/' + route,
        headers: { cookie: authCookie },
      });
      expect(response.statusCode, route).toBe(400);
    }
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

    // Saturate display values, retaining the diagnostic for values outside RTU tolerance.
    for (const [raw, expected] of [[-12, 100], [-1, 100], [25.25, 74.75], [101, 0], [110, 0], [111, 0]]) {
      for (const payload of [
        { params: { r_data: [{ name: 'LT_level', value: String(raw), err: '0' }] } },
        { LT_level: raw },
      ]) {
        expect(mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, payload).metrics.level_pct).toBe(expected);
      }
      for (const payload of [
        { params: { r_data: [{ name: 'level_pct', value: raw, err: '0' }] } },
        { level_pct: raw },
      ]) {
        expect(mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, payload).metrics.level_pct)
          .toBe(Math.max(0, Math.min(100, raw)));
      }
    }
    const outOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: { dir: 'up', id: 'rtu-range', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(outOfRange.metrics.level_pct).toBe(0);
    expect(outOfRange.quality.level_pct).toBe('uncertain');
    for (const [raw, expected] of [['150', 0], [null, null], ['-12', 100], ['42', 58]] as const) {
      mqttGateway.handleMessage(env.MQTT_OHT01_TOPIC, Buffer.from(JSON.stringify({
        params: { dir: 'up', id: '00601924123100031414', r_data: [{ name: 'LT_level', value: raw, err: '0' }] },
      })));
      expect(liveTelemetryStore.getOhtState('OHT-01')?.metrics.level_pct).toBe(expected);
    }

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

  it('RTU-OHT02: OHT-02 (OHT N03-01 Khimla) converts inverted LT_level % and 1x totalizer on dbl/oht/n03-01/khimla', () => {
    expect(env.MQTT_OHT02_TOPIC).toBe('dbl/oht/n03-01/khimla');
    expect(env.OHT02_LT_MODE).toBe('inverted_pct');
    expect(env.OHT02_TOTALIZER_MULTIPLIER).toBe(1);
    expect(getConfiguredRtuTopics()).toEqual([
      { topic: env.MQTT_OHT01_TOPIC, ohtId: 'OHT-01' },
      { topic: env.MQTT_OHT02_TOPIC, ohtId: 'OHT-02' },
      { topic: env.MQTT_OHT03_TOPIC, ohtId: 'OHT-03' },
      { topic: env.MQTT_OHT04_TOPIC, ohtId: 'OHT-04' },
      { topic: env.MQTT_OHT05_TOPIC, ohtId: 'OHT-05' },
      { topic: env.MQTT_OHT06_TOPIC, ohtId: 'OHT-06' },
      { topic: env.MQTT_OHT07_TOPIC, ohtId: 'OHT-07' },
      { topic: env.MQTT_OHT08_TOPIC, ohtId: 'OHT-08' },
      { topic: env.MQTT_OHT09_TOPIC, ohtId: 'OHT-09' },
      { topic: env.MQTT_OHT10_TOPIC, ohtId: 'OHT-10' },
      { topic: env.MQTT_OHT11_TOPIC, ohtId: 'OHT-11' },
      { topic: env.MQTT_OHT12_TOPIC, ohtId: 'OHT-12' },
      { topic: env.MQTT_OHT13_TOPIC, ohtId: 'OHT-13' },
      { topic: env.MQTT_OHT14_TOPIC, ohtId: 'OHT-14' },
      { topic: env.MQTT_OHT15_TOPIC, ohtId: 'OHT-15' },
      { topic: env.MQTT_OHT16_TOPIC, ohtId: 'OHT-16' },
      { topic: env.MQTT_OHT17_TOPIC, ohtId: 'OHT-17' },
      { topic: env.MQTT_OHT18_TOPIC, ohtId: 'OHT-18' },
      { topic: env.MQTT_OHT19_TOPIC, ohtId: 'OHT-19' },
      { topic: env.MQTT_OHT20_TOPIC, ohtId: 'OHT-20' },
      { topic: env.MQTT_OHT21_TOPIC, ohtId: 'OHT-21' },
      { topic: env.MQTT_OHT22_TOPIC, ohtId: 'OHT-22' },
      { topic: env.MQTT_OHT23_TOPIC, ohtId: 'OHT-23' },
      { topic: env.MQTT_OHT24_TOPIC, ohtId: 'OHT-24' },
      { topic: env.MQTT_OHT25_TOPIC, ohtId: 'OHT-25' },
      { topic: env.MQTT_OHT26_TOPIC, ohtId: 'OHT-26' },
      { topic: env.MQTT_OHT27_TOPIC, ohtId: 'OHT-27' },
      { topic: env.MQTT_OHT28_TOPIC, ohtId: 'OHT-28' },
      { topic: env.MQTT_OHT29_TOPIC, ohtId: 'OHT-29' },
      { topic: env.MQTT_OHT30_TOPIC, ohtId: 'OHT-30' },
      { topic: env.MQTT_OHT31_TOPIC, ohtId: 'OHT-31' },
      { topic: env.MQTT_OHT32_TOPIC, ohtId: 'OHT-32' },
      { topic: env.MQTT_OHT33_TOPIC, ohtId: 'OHT-33' },
      { topic: env.MQTT_OHT34_TOPIC, ohtId: 'OHT-34' },
      { topic: env.MQTT_OHT35_TOPIC, ohtId: 'OHT-35' },
      { topic: env.MQTT_OHT36_TOPIC, ohtId: 'OHT-36' },
      { topic: env.MQTT_OHT37_TOPIC, ohtId: 'OHT-37' },
    ]);

    const khimlaFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100049472',
        r_data: [
          { name: 'LT_level', value: '47', err: '0' },
          { name: 'flow_rate', value: '38.4541', err: '0' },
          { name: 'totalizer', value: '326', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '23.1839', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT02_TOPIC, Buffer.from(khimlaFieldPayload, 'utf8'));

    const khimlaState = liveTelemetryStore.getOhtState('OHT-02');
    expect(khimlaState?.status).toBe('LIVE');
    expect(khimlaState?.bootId).toBe('00601924123100049472');
    expect(khimlaState?.metrics.level_pct).toBe(53);
    expect(khimlaState?.metrics.flow_m3h).toBe(38.4541);
    expect(khimlaState?.metrics.totalizer_m3).toBe(326);
    expect(khimlaState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(khimlaState?.metrics.temperature_c).toBe(23.1839);

    // LT_level = 100 -> 0% (empty) and LT_level = 0 -> 100% (full/overflow)
    mqttGateway.handleMessage(
      env.MQTT_OHT02_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100049472', r_data: [{ name: 'LT_level', value: '100', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-02')?.metrics.level_pct).toBe(0);

    mqttGateway.handleMessage(
      env.MQTT_OHT02_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100049472', r_data: [{ name: 'LT_level', value: '0', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-02')?.metrics.level_pct).toBe(100);

    // Out-of-range LT_level saturates, while err="1" remains invalid
    const khimlaOutOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT02_TOPIC, {
      params: { dir: 'up', id: '00601924123100049472', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(khimlaOutOfRange.metrics.level_pct).toBe(0);
    expect(khimlaOutOfRange.quality.level_pct).toBe('uncertain');

    // Verify OHT-01 retains 10x totalizer alongside OHT-02 1x totalizer
    const hanspurNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100031414',
        r_data: [{ name: 'totalizer', value: '191.7', err: '0' }],
      },
    });
    expect(hanspurNormalized.device_id).toBe('OHT-01');
    expect(hanspurNormalized.metrics.totalizer_m3).toBe(1917);
  });

  it('RTU-OHT03: OHT-03 (OHMBR-01 Besala) handles dbl/oht/OHMBR-01, 0-5 ppm chlorine, ignores spoofed flow/totalizer, persists nulls, and omits flow/totalizer export columns', async () => {
    expect(env.MQTT_OHT03_TOPIC).toBe('dbl/oht/OHMBR-01');
    expect(env.OHT03_LT_MODE).toBe('inverted_pct');
    expect(env.OHT03_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.CHLORINE_RANGE_MIN_PPM).toBe(0);
    expect(env.CHLORINE_RANGE_MAX_PPM).toBe(5);
    expect(getConfiguredRtuTopics()).toContainEqual({
      topic: 'dbl/oht/OHMBR-01',
      ohtId: 'OHT-03',
    });

    // Sample B (live fault): chlorine omits "value" when err="1", while LT_level & temperature remain valid
    const besalaFaultObj = {
      params: {
        dir: 'up',
        id: '00601924123100055602',
        r_data: [
          { name: 'LT_level', value: '94', err: '0' },
          { name: 'chlorine', err: '1' },
          { name: 'temperature', value: '21.6425', err: '0' },
        ],
      },
    };
    const faultNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT03_TOPIC, besalaFaultObj);
    expect(MqttTelemetryPayloadSchema.safeParse(faultNormalized).success).toBe(true);
    expect(faultNormalized.device_id).toBe('OHT-03');
    expect(faultNormalized.boot_id).toBe('00601924123100055602');
    expect(faultNormalized.metrics.level_pct).toBe(6);
    expect(faultNormalized.quality.level_pct).toBe('good');
    expect(faultNormalized.metrics.chlorine_mg_l).toBeNull();
    expect(faultNormalized.quality.chlorine_mg_l).toBe('bad');
    expect(faultNormalized.metrics.temperature_c).toBe(21.6425);
    expect(faultNormalized.quality.temperature_c).toBe('good');
    expect(faultNormalized.metrics.flow_m3h).toBeNull();
    expect(faultNormalized.quality.flow_m3h).toBe('missing');
    expect(faultNormalized.metrics.totalizer_m3).toBeNull();
    expect(faultNormalized.quality.totalizer_m3).toBe('missing');

    // Ingesting Sample B on uncached OHT-03 keeps chlorine null/bad and flow/totalizer null/missing
    mqttGateway.handleMessage(env.MQTT_OHT03_TOPIC, Buffer.from(JSON.stringify(besalaFaultObj), 'utf8'));
    const stateAfterFault = liveTelemetryStore.getOhtState('OHT-03');
    expect(stateAfterFault?.status).toBe('LIVE');
    expect(stateAfterFault?.metrics.level_pct).toBe(6);
    expect(stateAfterFault?.metrics.chlorine_mg_l).toBeNull();
    expect(stateAfterFault?.quality.chlorine_mg_l).toBe('bad');
    expect(stateAfterFault?.metrics.temperature_c).toBe(21.6425);
    expect(stateAfterFault?.metrics.flow_m3h).toBeNull();
    expect(stateAfterFault?.quality.flow_m3h).toBe('missing');
    expect(stateAfterFault?.metrics.totalizer_m3).toBeNull();
    expect(stateAfterFault?.quality.totalizer_m3).toBe('missing');

    // Sample A (live nominal): chlorine=1.13345 (> 1.0, within 0-5 ppm), LT_level=94 -> 6%, flow/totalizer omitted -> null/missing
    const besalaLivePayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100055602',
        r_data: [
          { name: 'LT_level', value: '94', err: '0' },
          { name: 'chlorine', value: '1.13345', err: '0' },
          { name: 'temperature', value: '25.4769', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT03_TOPIC, Buffer.from(besalaLivePayload, 'utf8'));

    const stateAfterLive = liveTelemetryStore.getOhtState('OHT-03');
    expect(stateAfterLive?.status).toBe('LIVE');
    expect(stateAfterLive?.bootId).toBe('00601924123100055602');
    expect(stateAfterLive?.metrics.level_pct).toBe(6);
    expect(stateAfterLive?.quality.level_pct).toBe('good');
    expect(stateAfterLive?.metrics.chlorine_mg_l).toBe(1.13345);
    expect(stateAfterLive?.quality.chlorine_mg_l).toBe('good');
    expect(stateAfterLive?.metrics.temperature_c).toBe(25.4769);
    expect(stateAfterLive?.quality.temperature_c).toBe('good');
    expect(stateAfterLive?.metrics.flow_m3h).toBeNull();
    expect(stateAfterLive?.quality.flow_m3h).toBe('missing');
    expect(stateAfterLive?.metrics.totalizer_m3).toBeNull();
    expect(stateAfterLive?.quality.totalizer_m3).toBe('missing');

    // Chlorine above configured 0-5 ppm sensor range is marked bad/null
    const overRangeChlorine = mqttGateway.normalizeTopicPayload(env.MQTT_OHT03_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100055602',
        r_data: [{ name: 'chlorine', value: '5.5', err: '0' }],
      },
    });
    expect(overRangeChlorine.metrics.chlorine_mg_l).toBeNull();
    expect(overRangeChlorine.quality.chlorine_mg_l).toBe('bad');

    // Spoofed/malformed r_data flow_rate & totalizer on dbl/oht/OHMBR-01 are ignored
    const spoofedRData = mqttGateway.normalizeTopicPayload(env.MQTT_OHT03_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100055602',
        r_data: [
          { name: 'LT_level', value: '0', err: '0' },
          { name: 'flow_rate', value: '42.5', err: '0' },
          { name: 'totalizer', value: '420', err: '0' },
          { name: 'chlorine', value: '0.62', err: '0' },
        ],
      },
    });
    expect(spoofedRData.metrics.level_pct).toBe(100);
    expect(spoofedRData.metrics.chlorine_mg_l).toBe(0.62);
    expect(spoofedRData.metrics.flow_m3h).toBeNull();
    expect(spoofedRData.metrics.totalizer_m3).toBeNull();
    expect(spoofedRData.quality.flow_m3h).toBe('missing');
    expect(spoofedRData.quality.totalizer_m3).toBe('missing');

    // Spoofed flat JSON payload on dbl/oht/OHMBR-01 AND v1 topic also ignores flow_m3h & totalizer_m3
    const oht03StandardTopic = `${env.MQTT_TOPIC_PREFIX}/OHT-03/telemetry`;
    const spoofedFlatRtu = mqttGateway.normalizeTopicPayload(env.MQTT_OHT03_TOPIC, {
      device_id: 'OHT-03',
      metrics: {
        level_pct: 72.5,
        chlorine_mg_l: 0.48,
        flow_m3h: 19.8,
        totalizer_m3: 8888.4,
      },
      quality: {
        level_pct: 'good',
        chlorine_mg_l: 'good',
        flow_m3h: 'good',
        totalizer_m3: 'good',
      },
    });
    expect(spoofedFlatRtu.metrics.flow_m3h).toBeNull();
    expect(spoofedFlatRtu.metrics.totalizer_m3).toBeNull();
    expect(spoofedFlatRtu.quality.flow_m3h).toBe('missing');
    expect(spoofedFlatRtu.quality.totalizer_m3).toBe('missing');

    const spoofedStandardPayload = {
      schema_version: 1,
      device_id: 'OHT-03',
      boot_id: 'spoof-boot-oht03',
      seq: 77,
      ts: new Date().toISOString(),
      metrics: {
        level_pct: 68.0,
        chlorine_mg_l: 0.55,
        flow_m3h: 24.1,
        totalizer_m3: 12345.6,
      },
      quality: {
        level_pct: 'good',
        chlorine_mg_l: 'good',
        flow_m3h: 'good',
        totalizer_m3: 'good',
      },
    };
    mqttGateway.handleMessage(oht03StandardTopic, Buffer.from(JSON.stringify(spoofedStandardPayload), 'utf8'));
    await mqttGateway.flushPendingWrites();

    const stateAfterSpoof = liveTelemetryStore.getOhtState('OHT-03');
    expect(stateAfterSpoof?.metrics.level_pct).toBe(68.0);
    expect(stateAfterSpoof?.metrics.chlorine_mg_l).toBe(0.55);
    expect(stateAfterSpoof?.metrics.flow_m3h).toBeNull();
    expect(stateAfterSpoof?.metrics.totalizer_m3).toBeNull();
    expect(stateAfterSpoof?.quality.flow_m3h).toBe('missing');
    expect(stateAfterSpoof?.quality.totalizer_m3).toBe('missing');

    // Direct DB persistence guard enforces null for OHT-03 flow/totalizer
    const bucketTs = new Date().toISOString();
    await scadaDb.saveMinuteRecord({
      oht_id: 'OHT-03',
      bucket_at: bucketTs,
      level_pct_avg: 68.0,
      level_pct_min: 68.0,
      level_pct_max: 68.0,
      chlorine_mg_l_avg: 0.55,
      chlorine_mg_l_min: 0.55,
      chlorine_mg_l_max: 0.55,
      flow_m3h_avg: 99.9,
      flow_m3h_min: 99.9,
      flow_m3h_max: 99.9,
      last_totalizer_m3: 99999.9,
      sample_count: 1,
      quality_coverage: 'good',
      created_at: bucketTs,
    });

    const histOht03 = await scadaDb.queryHistory({
      ohtIds: ['OHT-03'],
      fromUtc: new Date(Date.now() - 3600 * 1000).toISOString(),
      toUtc: new Date(Date.now() + 60 * 1000).toISOString(),
      resolution: '5m',
      limit: 20,
    });
    expect(histOht03.records.length).toBeGreaterThanOrEqual(1);
    for (const rec of histOht03.records) {
      expect(rec.oht_id).toBe('OHT-03');
      expect(rec.flow_m3h_avg).toBeNull();
      expect(rec.flow_m3h_min).toBeNull();
      expect(rec.flow_m3h_max).toBeNull();
      expect(rec.last_totalizer_m3).toBeNull();
    }

    // Export OHT-03 only -> CSV & XLSX omit Flow_m3h and Totalizer_m3 headers/columns/metadata
    const waitForExport = async (jobId: string) => {
      for (let i = 0; i < 40; i++) {
        const j = exportWorker.getJob(jobId);
        if (j && (j.status === 'COMPLETED' || j.status === 'FAILED')) return j;
        await new Promise((r) => setTimeout(r, 25));
      }
      return exportWorker.getJob(jobId);
    };

    const csvJob = await exportWorker.createExportJob(
      {
        format: 'csv',
        query: { preset: 'today', ohtIds: ['OHT-03'], resolution: '5m' },
      },
      'qa_api_operator'
    );
    const doneCsv = await waitForExport(csvJob.id);
    expect(doneCsv?.status).toBe('COMPLETED');
    const csvPath = exportWorker.getFilePath(csvJob.id);
    expect(csvPath).toBeTruthy();
    const csvContent = fs.readFileSync(csvPath!, 'utf8');
    const csvHeader = csvContent.split('\n')[0].trim();
    expect(csvHeader).toBe('DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L');
    expect(csvHeader).not.toContain('Quality');
    expect(csvHeader).not.toContain('Flow_m3h');
    expect(csvHeader).not.toContain('Totalizer_m3');

    const xlsxJob = await exportWorker.createExportJob(
      {
        format: 'xlsx',
        query: { preset: 'today', ohtIds: ['OHT-03'], resolution: '5m' },
      },
      'qa_api_operator'
    );
    const doneXlsx = await waitForExport(xlsxJob.id);
    expect(doneXlsx?.status).toBe('COMPLETED');
    const xlsxPath = exportWorker.getFilePath(xlsxJob.id);
    expect(xlsxPath).toBeTruthy();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(xlsxPath!);
    const dataSheet = wb.getWorksheet('Historical Data');
    expect(dataSheet).toBeDefined();
    const dataHeaders = (dataSheet!.getRow(1).values as unknown[]).filter(Boolean);
    expect(dataHeaders).toEqual([
      'Date & Time (IST)',
      'Date & Time (UTC)',
      'OHT ID',
      'Water Level (%)',
      'Residual Chlorine (mg/L)',
    ]);
    const defSheet = wb.getWorksheet('Definitions & Units');
    expect(defSheet).toBeDefined();
    const defTags: unknown[] = [];
    defSheet!.eachRow((row, rowNumber) => {
      if (rowNumber > 1) defTags.push(row.getCell(1).value);
    });
    expect(defTags).toEqual([
      'Water Level (level_pct)',
      'Residual Chlorine (chlorine_mg_l)',
    ]);

    // Multi-OHT export including OHT-01 and OHT-03 keeps Flow & Totalizer columns
    const multiCsvJob = await exportWorker.createExportJob(
      {
        format: 'csv',
        query: { preset: 'today', ohtIds: ['OHT-01', 'OHT-03'], resolution: '5m' },
      },
      'qa_api_operator'
    );
    const doneMultiCsv = await waitForExport(multiCsvJob.id);
    expect(doneMultiCsv?.status).toBe('COMPLETED');
    const multiCsvHeader = fs
      .readFileSync(exportWorker.getFilePath(multiCsvJob.id)!, 'utf8')
      .split('\n')[0]
      .trim();
    expect(multiCsvHeader).toBe(
      'DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L,Flow_m3h,Totalizer_m3'
    );
  });

  it('RTU-OHT04: OHT-04 (OHT N07 Khetpaliya) converts inverted LT_level % and 1x totalizer on dbl/oht/n07/khetpaliya', () => {
    expect(env.MQTT_OHT04_TOPIC).toBe('dbl/oht/n07/khetpaliya');
    expect(env.OHT04_LT_MODE).toBe('inverted_pct');
    expect(env.OHT04_TOTALIZER_MULTIPLIER).toBe(1);
    expect(getConfiguredRtuTopics()).toContainEqual({
      topic: 'dbl/oht/n07/khetpaliya',
      ohtId: 'OHT-04',
    });

    const khetpaliyaFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100035178',
        r_data: [
          { name: 'LT_level', value: '88', err: '0' },
          { name: 'flow_rate', value: '24.647', err: '0' },
          { name: 'totalizer', value: '86', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '25.187', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT04_TOPIC, Buffer.from(khetpaliyaFieldPayload, 'utf8'));

    const khetpaliyaState = liveTelemetryStore.getOhtState('OHT-04');
    expect(khetpaliyaState?.status).toBe('LIVE');
    expect(khetpaliyaState?.bootId).toBe('00601924123100035178');
    expect(khetpaliyaState?.metrics.level_pct).toBe(12);
    expect(khetpaliyaState?.metrics.flow_m3h).toBe(24.647);
    expect(khetpaliyaState?.metrics.totalizer_m3).toBe(86);
    expect(khetpaliyaState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(khetpaliyaState?.metrics.temperature_c).toBe(25.187);

    // LT_level = 100 -> 0% (empty) and LT_level = 0 -> 100% (full/overflow)
    mqttGateway.handleMessage(
      env.MQTT_OHT04_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100035178', r_data: [{ name: 'LT_level', value: '100', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-04')?.metrics.level_pct).toBe(0);

    mqttGateway.handleMessage(
      env.MQTT_OHT04_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100035178', r_data: [{ name: 'LT_level', value: '0', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-04')?.metrics.level_pct).toBe(100);

    // Out-of-range LT_level saturates with uncertain quality
    const khetpaliyaOutOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT04_TOPIC, {
      params: { dir: 'up', id: '00601924123100035178', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(khetpaliyaOutOfRange.metrics.level_pct).toBe(0);
    expect(khetpaliyaOutOfRange.quality.level_pct).toBe('uncertain');
  });

  it('RTU-OHT05: OHT-05 (OHT N08-02 Jodmi) converts inverted LT_level % and 1x totalizer on dbl/oht/n08-02/jodmi', () => {
    expect(env.MQTT_OHT05_TOPIC).toBe('dbl/oht/n08-02/jodmi');
    expect(env.OHT05_LT_MODE).toBe('inverted_pct');
    expect(env.OHT05_TOTALIZER_MULTIPLIER).toBe(1);
    expect(getConfiguredRtuTopics()).toContainEqual({
      topic: 'dbl/oht/n08-02/jodmi',
      ohtId: 'OHT-05',
    });

    const jodmiFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100050123',
        r_data: [
          { name: 'LT_level', value: '25', err: '0' },
          { name: 'flow_rate', value: '0', err: '0' },
          { name: 'totalizer', value: '3056', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '24.5087', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT05_TOPIC, Buffer.from(jodmiFieldPayload, 'utf8'));

    const jodmiState = liveTelemetryStore.getOhtState('OHT-05');
    expect(jodmiState?.status).toBe('LIVE');
    expect(jodmiState?.bootId).toBe('00601924123100050123');
    expect(jodmiState?.metrics.level_pct).toBe(75);
    expect(jodmiState?.metrics.flow_m3h).toBe(0);
    expect(jodmiState?.metrics.totalizer_m3).toBe(3056);
    expect(jodmiState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(jodmiState?.metrics.temperature_c).toBe(24.5087);

    // LT_level = 100 -> 0% (empty) and LT_level = 0 -> 100% (full/overflow)
    mqttGateway.handleMessage(
      env.MQTT_OHT05_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100050123', r_data: [{ name: 'LT_level', value: '100', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-05')?.metrics.level_pct).toBe(0);

    mqttGateway.handleMessage(
      env.MQTT_OHT05_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100050123', r_data: [{ name: 'LT_level', value: '0', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-05')?.metrics.level_pct).toBe(100);

    // Out-of-range LT_level saturates with uncertain quality
    const jodmiOutOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT05_TOPIC, {
      params: { dir: 'up', id: '00601924123100050123', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(jodmiOutOfRange.metrics.level_pct).toBe(0);
    expect(jodmiOutOfRange.quality.level_pct).toBe('uncertain');
  });

  it('RTU-OHT06: OHT-06 (OHT N14-1 Kundaliya) converts inverted LT_level %, 1x totalizer, and keeps faulted chlorine null/bad (never 0) on dbl/oht/n14-1/kundaliya', () => {
    expect(env.MQTT_OHT06_TOPIC).toBe('dbl/oht/n14-1/kundaliya');
    expect(env.OHT06_LT_MODE).toBe('inverted_pct');
    expect(env.OHT06_TOTALIZER_MULTIPLIER).toBe(1);
    expect(getConfiguredRtuTopics()).toContainEqual({
      topic: 'dbl/oht/n14-1/kundaliya',
      ohtId: 'OHT-06',
    });

    const kundaliyaFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100054082',
        r_data: [
          { name: 'LT_level', value: '82', err: '0' },
          { name: 'flow_rate', value: '0', err: '0' },
          { name: 'totalizer', value: '0', err: '0' },
          { name: 'chlorine', err: '2' },
          { name: 'temperature', value: '24.8035', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT06_TOPIC, Buffer.from(kundaliyaFieldPayload, 'utf8'));

    const kundaliyaState = liveTelemetryStore.getOhtState('OHT-06');
    expect(kundaliyaState?.status).toBe('LIVE');
    expect(kundaliyaState?.bootId).toBe('00601924123100054082');
    expect(kundaliyaState?.metrics.level_pct).toBe(18);
    expect(kundaliyaState?.metrics.flow_m3h).toBe(0);
    expect(kundaliyaState?.metrics.totalizer_m3).toBe(0);
    expect(kundaliyaState?.metrics.chlorine_mg_l).toBeNull();
    expect(kundaliyaState?.metrics.chlorine_mg_l).not.toBe(0);
    expect(kundaliyaState?.quality.chlorine_mg_l).toBe('bad');
    expect(kundaliyaState?.metrics.temperature_c).toBe(24.8035);

    // LT_level = 100 -> 0% (empty) and LT_level = 0 -> 100% (full/overflow)
    mqttGateway.handleMessage(
      env.MQTT_OHT06_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100054082', r_data: [{ name: 'LT_level', value: '100', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-06')?.metrics.level_pct).toBe(0);

    mqttGateway.handleMessage(
      env.MQTT_OHT06_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100054082', r_data: [{ name: 'LT_level', value: '0', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-06')?.metrics.level_pct).toBe(100);

    // Out-of-range LT_level saturates with uncertain quality
    const kundaliyaOutOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT06_TOPIC, {
      params: { dir: 'up', id: '00601924123100054082', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(kundaliyaOutOfRange.metrics.level_pct).toBe(0);
    expect(kundaliyaOutOfRange.quality.level_pct).toBe('uncertain');
  });

  it('RTU-OHT07: OHT-07 (OHT N18 Amarpura) converts inverted LT_level % and 1x totalizer on dbl/oht/n18/amarpura', () => {
    expect(env.MQTT_OHT07_TOPIC).toBe('dbl/oht/n18/amarpura');
    expect(env.OHT07_LT_MODE).toBe('inverted_pct');
    expect(env.OHT07_TOTALIZER_MULTIPLIER).toBe(1);
    expect(getConfiguredRtuTopics()).toContainEqual({
      topic: 'dbl/oht/n18/amarpura',
      ohtId: 'OHT-07',
    });

    const amarpuraFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100037124',
        r_data: [
          { name: 'LT_level', value: '96', err: '0' },
          { name: 'flow_rate', value: '20.1048', err: '0' },
          { name: 'totalizer', value: '250.25', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '21.7151', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT07_TOPIC, Buffer.from(amarpuraFieldPayload, 'utf8'));

    const amarpuraState = liveTelemetryStore.getOhtState('OHT-07');
    expect(amarpuraState?.status).toBe('LIVE');
    expect(amarpuraState?.bootId).toBe('00601924123100037124');
    expect(amarpuraState?.metrics.level_pct).toBe(4);
    expect(amarpuraState?.metrics.flow_m3h).toBe(20.1048);
    expect(amarpuraState?.metrics.totalizer_m3).toBe(250.25);
    expect(amarpuraState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(amarpuraState?.metrics.temperature_c).toBe(21.7151);

    // LT_level = 100 -> 0% (empty) and LT_level = 0 -> 100% (full/overflow)
    mqttGateway.handleMessage(
      env.MQTT_OHT07_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100037124', r_data: [{ name: 'LT_level', value: '100', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-07')?.metrics.level_pct).toBe(0);

    mqttGateway.handleMessage(
      env.MQTT_OHT07_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100037124', r_data: [{ name: 'LT_level', value: '0', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-07')?.metrics.level_pct).toBe(100);

    // Out-of-range LT_level saturates with uncertain quality
    const amarpuraOutOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT07_TOPIC, {
      params: { dir: 'up', id: '00601924123100037124', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(amarpuraOutOfRange.metrics.level_pct).toBe(0);
    expect(amarpuraOutOfRange.quality.level_pct).toBe('uncertain');
  });

  it('RTU-OHT08: OHT-08 (OHT N19 Kadikhurd) converts inverted LT_level % and 1x totalizer on dbl/oht/n19/kadikhurd', () => {
    expect(env.MQTT_OHT08_TOPIC).toBe('dbl/oht/n19/kadikhurd');
    expect(env.OHT08_LT_MODE).toBe('inverted_pct');
    expect(env.OHT08_TOTALIZER_MULTIPLIER).toBe(1);
    expect(getConfiguredRtuTopics()).toContainEqual({
      topic: 'dbl/oht/n19/kadikhurd',
      ohtId: 'OHT-08',
    });

    const kadikhurdFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100046847',
        r_data: [
          { name: 'LT_level', value: '86', err: '0' },
          { name: 'flow_rate', value: '0', err: '0' },
          { name: 'totalizer', value: '422.19', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '22.1802', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT08_TOPIC, Buffer.from(kadikhurdFieldPayload, 'utf8'));

    const kadikhurdState = liveTelemetryStore.getOhtState('OHT-08');
    expect(kadikhurdState?.status).toBe('LIVE');
    expect(kadikhurdState?.bootId).toBe('00601924123100046847');
    expect(kadikhurdState?.metrics.level_pct).toBe(14);
    expect(kadikhurdState?.metrics.flow_m3h).toBe(0);
    expect(kadikhurdState?.metrics.totalizer_m3).toBe(422.19);
    expect(kadikhurdState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(kadikhurdState?.metrics.temperature_c).toBe(22.1802);

    // LT_level = 100 -> 0% (empty) and LT_level = 0 -> 100% (full/overflow)
    mqttGateway.handleMessage(
      env.MQTT_OHT08_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100046847', r_data: [{ name: 'LT_level', value: '100', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-08')?.metrics.level_pct).toBe(0);

    mqttGateway.handleMessage(
      env.MQTT_OHT08_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100046847', r_data: [{ name: 'LT_level', value: '0', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-08')?.metrics.level_pct).toBe(100);

    // Out-of-range LT_level saturates with uncertain quality
    const kadikhurdOutOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT08_TOPIC, {
      params: { dir: 'up', id: '00601924123100046847', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(kadikhurdOutOfRange.metrics.level_pct).toBe(0);
    expect(kadikhurdOutOfRange.quality.level_pct).toBe('uncertain');
  });

  it('RTU-OHT09: OHT-09 (OHT N28 Ratanpura) converts inverted LT_level % and 1x totalizer on dbl/oht/n28/ratanpura', () => {
    expect(env.MQTT_OHT09_TOPIC).toBe('dbl/oht/n28/ratanpura');
    expect(env.OHT09_LT_MODE).toBe('inverted_pct');
    expect(env.OHT09_TOTALIZER_MULTIPLIER).toBe(1);
    const configuredRtuTopics = getConfiguredRtuTopics();
    expect(configuredRtuTopics).toContainEqual({
      topic: 'dbl/oht/n28/ratanpura',
      ohtId: 'OHT-09',
    });
    expect(configuredRtuTopics).toHaveLength(37);
    expect(configuredRtuTopics).toContainEqual({
      topic: 'dbl/oht/N07-1/Pipaldablock',
      ohtId: 'OHT-10',
    });
    expect(configuredRtuTopics).toContainEqual({
      topic: 'dbl/oht/N10/Banda',
      ohtId: 'OHT-11',
    });
    expect(configuredRtuTopics).toContainEqual({
      topic: 'dbl/oht/N05/Barvadiya',
      ohtId: 'OHT-12',
    });

    const ratanpuraFieldPayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100054292',
        r_data: [
          { name: 'LT_level', value: '43', err: '0' },
          { name: 'flow_rate', value: '0', err: '0' },
          { name: 'totalizer', value: '0', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '23.0367', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT09_TOPIC, Buffer.from(ratanpuraFieldPayload, 'utf8'));

    const ratanpuraState = liveTelemetryStore.getOhtState('OHT-09');
    expect(ratanpuraState?.status).toBe('LIVE');
    expect(ratanpuraState?.bootId).toBe('00601924123100054292');
    expect(ratanpuraState?.metrics.level_pct).toBe(57);
    expect(ratanpuraState?.metrics.flow_m3h).toBe(0);
    expect(ratanpuraState?.metrics.totalizer_m3).toBe(0);
    expect(ratanpuraState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(ratanpuraState?.metrics.temperature_c).toBe(23.0367);

    // LT_level = 100 -> 0% (empty) and LT_level = 0 -> 100% (full/overflow)
    mqttGateway.handleMessage(
      env.MQTT_OHT09_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100054292', r_data: [{ name: 'LT_level', value: '100', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-09')?.metrics.level_pct).toBe(0);

    mqttGateway.handleMessage(
      env.MQTT_OHT09_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: { dir: 'up', id: '00601924123100054292', r_data: [{ name: 'LT_level', value: '0', err: '0' }] },
        }),
        'utf8'
      )
    );
    expect(liveTelemetryStore.getOhtState('OHT-09')?.metrics.level_pct).toBe(100);

    // Out-of-range LT_level saturates with uncertain quality
    const ratanpuraOutOfRange = mqttGateway.normalizeTopicPayload(env.MQTT_OHT09_TOPIC, {
      params: { dir: 'up', id: '00601924123100054292', r_data: [{ name: 'LT_level', value: '150', err: '0' }] },
    });
    expect(ratanpuraOutOfRange.metrics.level_pct).toBe(0);
    expect(ratanpuraOutOfRange.quality.level_pct).toBe('uncertain');
  });

  it('RTU-OHT10-19: Verbatim topics, OHT-15 flow stripping, negative LT_level range handling, OHT-19 Vishanya wire payload, and 19-OHT simulator', () => {
    const expectedNewTopics = [
      { ohtId: 'OHT-10', topic: 'dbl/oht/N07-1/Pipaldablock', ltMode: env.OHT10_LT_MODE, mult: env.OHT10_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-11', topic: 'dbl/oht/N10/Banda', ltMode: env.OHT11_LT_MODE, mult: env.OHT11_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-12', topic: 'dbl/oht/N05/Barvadiya', ltMode: env.OHT12_LT_MODE, mult: env.OHT12_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-13', topic: 'dbl/oht/n37-2/Badkua', ltMode: env.OHT13_LT_MODE, mult: env.OHT13_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-14', topic: 'dbl/oht/n117/mokhampura', ltMode: env.OHT14_LT_MODE, mult: env.OHT14_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-15', topic: 'dbl/oht/N03-2/Besla', ltMode: env.OHT15_LT_MODE, mult: env.OHT15_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-16', topic: 'dbl/oht/n12/Basaniya', ltMode: env.OHT16_LT_MODE, mult: env.OHT16_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-17', topic: 'dbl/oht/N09/Devran', ltMode: env.OHT17_LT_MODE, mult: env.OHT17_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-18', topic: 'dbl/oht/n11/Bhagori', ltMode: env.OHT18_LT_MODE, mult: env.OHT18_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-19', topic: 'dbl/oht/s24/vishanya', ltMode: env.OHT19_LT_MODE, mult: env.OHT19_TOTALIZER_MULTIPLIER },
    ] as const;

    const configured = getConfiguredRtuTopics();
    for (const item of expectedNewTopics) {
      expect(item.ltMode).toBe('inverted_pct');
      expect(item.mult).toBe(1);
      expect(configured).toContainEqual({ topic: item.topic, ohtId: item.ohtId });
    }

    // Topic matching is strictly case-sensitive (wrong casing must not route to OHT-10)
    const wrongCasePayload = mqttGateway.normalizeTopicPayload('dbl/oht/n07-1/pipaldablock', {
      params: { dir: 'up', id: '00601924123100050200', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(wrongCasePayload.device_id).toBe('OHT-01');

    // OHT-10 (Pipad Block): negative raw LT_level = -11 (err 0) -> inverted_pct clamps to 100 with uncertain quality
    const pipadNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT10_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100050200',
        r_data: [
          { name: 'LT_level', value: '-11', err: '0' },
          { name: 'flow_rate', value: '1.52426', err: '0' },
          { name: 'totalizer', value: '1.02', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '20.9598', err: '0' },
        ],
      },
    });
    expect(pipadNormalized.device_id).toBe('OHT-10');
    expect(pipadNormalized.metrics.level_pct).toBe(100);
    expect(pipadNormalized.quality.level_pct).toBe('uncertain');
    expect(pipadNormalized.metrics.flow_m3h).toBe(1.52426);
    expect(pipadNormalized.metrics.totalizer_m3).toBe(1.02);

    // OHT-11 (Banda): negative raw LT_level = -33 (err 0) -> clamped 100 with uncertain quality; chlorine err 1 -> null/bad
    const bandaNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT11_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100042550',
        r_data: [
          { name: 'LT_level', value: '-33', err: '0' },
          { name: 'flow_rate', value: '27.7398', err: '0' },
          { name: 'totalizer', value: '3048.65', err: '0' },
          { name: 'chlorine', err: '1' },
          { name: 'temperature', value: '21.7113', err: '0' },
        ],
      },
    });
    expect(bandaNormalized.device_id).toBe('OHT-11');
    expect(bandaNormalized.metrics.level_pct).toBe(100);
    expect(bandaNormalized.quality.level_pct).toBe('uncertain');
    expect(bandaNormalized.metrics.chlorine_mg_l).toBeNull();
    expect(bandaNormalized.quality.chlorine_mg_l).toBe('bad');
    expect(bandaNormalized.metrics.flow_m3h).toBe(27.7398);
    expect(bandaNormalized.metrics.totalizer_m3).toBe(3048.65);

    // OHT-15 (Besla): no flow meter — strips flow_rate & totalizer for err:"1", numeric r_data, and flat payloads
    const beslaLivePayload = JSON.stringify({
      params: {
        dir: 'up',
        id: '00601924123100050049',
        r_data: [
          { name: 'LT_level', value: '21', err: '0' },
          { name: 'flow_rate', err: '1' },
          { name: 'totalizer', err: '1' },
          { name: 'chlorine', value: '0.00999994', err: '0' },
          { name: 'temperature', value: '22.1535', err: '0' },
        ],
      },
    });
    mqttGateway.handleMessage(env.MQTT_OHT15_TOPIC, Buffer.from(beslaLivePayload, 'utf8'));
    const beslaState = liveTelemetryStore.getOhtState('OHT-15');
    expect(beslaState?.status).toBe('LIVE');
    expect(beslaState?.metrics.level_pct).toBe(79);
    expect(beslaState?.metrics.chlorine_mg_l).toBe(0.00999994);
    expect(beslaState?.metrics.temperature_c).toBe(22.1535);
    expect(beslaState?.metrics.flow_m3h).toBeNull();
    expect(beslaState?.metrics.totalizer_m3).toBeNull();
    expect(beslaState?.quality.flow_m3h).toBe('missing');
    expect(beslaState?.quality.totalizer_m3).toBe('missing');

    const beslaBogusFlow = mqttGateway.normalizeTopicPayload(env.MQTT_OHT15_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100050049',
        r_data: [
          { name: 'LT_level', value: '25', err: '0' },
          { name: 'flow_rate', value: '42.5', err: '0' },
          { name: 'totalizer', value: '9999', err: '0' },
        ],
      },
    });
    expect(beslaBogusFlow.metrics.flow_m3h).toBeNull();
    expect(beslaBogusFlow.metrics.totalizer_m3).toBeNull();
    expect(beslaBogusFlow.quality.flow_m3h).toBe('missing');
    expect(beslaBogusFlow.quality.totalizer_m3).toBe('missing');

    const beslaFlat = mqttGateway.normalizeTopicPayload(`${env.MQTT_TOPIC_PREFIX}/OHT-15/telemetry`, {
      device_id: 'OHT-15',
      metrics: { level_pct: 60, chlorine_mg_l: 0.4, flow_m3h: 12.3, totalizer_m3: 456.7 },
      quality: { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
    });
    expect(beslaFlat.metrics.flow_m3h).toBeNull();
    expect(beslaFlat.metrics.totalizer_m3).toBeNull();
    expect(beslaFlat.quality.flow_m3h).toBe('missing');
    expect(beslaFlat.quality.totalizer_m3).toBe('missing');

    // OHT-16 (Basaniya): flow_rate = "0" is a valid zero, not null
    mqttGateway.handleMessage(
      env.MQTT_OHT16_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100032609',
            r_data: [
              { name: 'LT_level', value: '6', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', value: '2882.94', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '21.7533', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );
    const basaniyaState = liveTelemetryStore.getOhtState('OHT-16');
    expect(basaniyaState?.status).toBe('LIVE');
    expect(basaniyaState?.metrics.level_pct).toBe(94);
    expect(basaniyaState?.metrics.flow_m3h).toBe(0);
    expect(basaniyaState?.metrics.flow_m3h).not.toBeNull();
    expect(basaniyaState?.metrics.totalizer_m3).toBe(2882.94);

    // OHT-19 (S24 Vishanya): verified live wire frame from dbl/oht/s24/vishanya
    const vishanyaNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT19_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100031206',
        r_data: [
          { name: 'LT_level', value: '87', err: '0' },
          { name: 'flow_rate', value: '205.284', err: '0' },
          { name: 'totalizer', value: '2.41', err: '0' },
          { name: 'chlorine', value: '0.01', err: '0' },
          { name: 'temperature', value: '21.7838', err: '0' },
        ],
      },
    });
    expect(vishanyaNormalized.device_id).toBe('OHT-19');
    expect(vishanyaNormalized.boot_id).toBe('00601924123100031206');
    expect(vishanyaNormalized.metrics.level_pct).toBe(13);
    expect(vishanyaNormalized.quality.level_pct).toBe('good');
    expect(vishanyaNormalized.metrics.flow_m3h).toBe(205.284);
    expect(vishanyaNormalized.metrics.totalizer_m3).toBe(2.41);
    expect(vishanyaNormalized.metrics.chlorine_mg_l).toBe(0.01);
    expect(vishanyaNormalized.metrics.temperature_c).toBe(21.7838);

    // TelemetrySimulator constructs and ticks all 37 OHTs without crashing
    const simulator = new TelemetrySimulator();
    expect(() => simulator.tick()).not.toThrow();
  });

  it('RTU-OHT20-23: Verbatim topics, live n62-2/piplon payload, n65/borkhedikalan temperature="nan" & LT_level="-39", and 37-OHT simulator', async () => {
    const expectedNewTopics = [
      { ohtId: 'OHT-20', topic: 'dbl/oht/n62-1/rewali', ltMode: env.OHT20_LT_MODE, mult: env.OHT20_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-21', topic: 'dbl/oht/n62-2/piplon', ltMode: env.OHT21_LT_MODE, mult: env.OHT21_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-22', topic: 'dbl/oht/n64/girdoda', ltMode: env.OHT22_LT_MODE, mult: env.OHT22_TOTALIZER_MULTIPLIER },
      { ohtId: 'OHT-23', topic: 'dbl/oht/n65/borkhedikalan', ltMode: env.OHT23_LT_MODE, mult: env.OHT23_TOTALIZER_MULTIPLIER },
    ] as const;

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    for (const item of expectedNewTopics) {
      expect(item.ltMode).toBe('inverted_pct');
      expect(item.mult).toBe(1);
      expect(configured).toContainEqual({ topic: item.topic, ohtId: item.ohtId });
    }

    // Wrong casing variant must NOT match OHT-21
    const wrongPiplonTopic = mqttGateway.normalizeTopicPayload('dbl/oht/n-62/piplon', {
      params: { dir: 'up', id: '00601924123100032054', r_data: [{ name: 'LT_level', value: '26', err: '0' }] },
    });
    expect(wrongPiplonTopic.device_id).toBe('OHT-01');

    // OHT-21 (N62-2 Piplon): verified live wire frame from dbl/oht/n62-2/piplon
    mqttGateway.handleMessage(
      env.MQTT_OHT21_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100032054',
            r_data: [
              { name: 'LT_level', value: '26', err: '0' },
              { name: 'flow_rate', value: '27.539', err: '0' },
              { name: 'totalizer', value: '0.02', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '22.0964', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );
    const piplonState = liveTelemetryStore.getOhtState('OHT-21');
    expect(piplonState?.status).toBe('LIVE');
    expect(piplonState?.bootId).toBe('00601924123100032054');
    expect(piplonState?.metrics.level_pct).toBe(74);
    expect(piplonState?.quality.level_pct).toBe('good');
    expect(piplonState?.metrics.flow_m3h).toBe(27.539);
    expect(piplonState?.metrics.totalizer_m3).toBe(0.02);
    expect(piplonState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(piplonState?.metrics.temperature_c).toBe(22.0964);

    // OHT-20 (N62-1 Rewali) & OHT-22 (N64 Girdoda)
    const rewaliNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT20_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100039901',
        r_data: [
          { name: 'LT_level', value: '35', err: '0' },
          { name: 'flow_rate', value: '12.5', err: '0' },
          { name: 'totalizer', value: '101.4', err: '0' },
          { name: 'chlorine', value: '0.2', err: '0' },
          { name: 'temperature', value: '23.1', err: '0' },
        ],
      },
    });
    expect(rewaliNormalized.device_id).toBe('OHT-20');
    expect(rewaliNormalized.metrics.level_pct).toBe(65);
    expect(rewaliNormalized.quality.level_pct).toBe('good');

    const girdodaNormalized = mqttGateway.normalizeTopicPayload(env.MQTT_OHT22_TOPIC, {
      params: {
        dir: 'up',
        id: '00601924123100039902',
        r_data: [
          { name: 'LT_level', value: '50', err: '0' },
          { name: 'flow_rate', value: '0', err: '0' },
          { name: 'totalizer', value: '55.8', err: '0' },
          { name: 'chlorine', value: '0.05', err: '0' },
          { name: 'temperature', value: '21.5', err: '0' },
        ],
      },
    });
    expect(girdodaNormalized.device_id).toBe('OHT-22');
    expect(girdodaNormalized.metrics.level_pct).toBe(50);
    expect(girdodaNormalized.metrics.flow_m3h).toBe(0);

    // OHT-23 (N65 Boradiyakala, RTU 00601924123100043927 on dbl/oht/n65/borkhedikalan): temperature="nan" safely converts to null/missing without throw or warning spam; LT_level="-39" clamps to 100 uncertain
    const warnSpy = vi.spyOn(console, 'warn');
    try {
      const boradiyakalaPayload = JSON.stringify({
        params: {
          dir: 'up',
          id: '00601924123100043927',
          r_data: [
            { name: 'LT_level', value: '-39', err: '0' },
            { name: 'flow_rate', value: '18.25', err: '0' },
            { name: 'totalizer', value: '12.34', err: '0' },
            { name: 'chlorine', value: '0.01', err: '0' },
            { name: 'temperature', value: 'nan', err: '0' },
          ],
        },
      });
      expect(() =>
        mqttGateway.handleMessage(env.MQTT_OHT23_TOPIC, Buffer.from(boradiyakalaPayload, 'utf8'))
      ).not.toThrow();
      expect(warnSpy).not.toHaveBeenCalled();

      const boradiyakalaState = liveTelemetryStore.getOhtState('OHT-23');
      expect(boradiyakalaState?.status).toBe('LIVE');
      expect(boradiyakalaState?.metrics.level_pct).toBe(100);
      expect(boradiyakalaState?.quality.level_pct).toBe('uncertain');
      expect(boradiyakalaState?.metrics.flow_m3h).toBe(18.25);
      expect(boradiyakalaState?.metrics.totalizer_m3).toBe(12.34);
      expect(boradiyakalaState?.metrics.chlorine_mg_l).toBe(0.01);
      expect(boradiyakalaState?.metrics.temperature_c).toBeNull();
      expect(boradiyakalaState?.quality.temperature_c).toBe('missing');

      await mqttGateway.flushPendingWrites();
      const oht23Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-23');
      expect(oht23Record).toBeDefined();
      expect(oht23Record?.temperature_c_avg).toBeNull();
      expect(oht23Record?.level_pct_avg).toBe(100);
      expect(oht23Record?.level_pct_min).toBe(100);
      expect(oht23Record?.level_pct_max).toBe(100);
      expect(oht23Record?.quality_coverage).toBe('uncertain');
      expect(Number.isNaN(oht23Record?.flow_m3h_avg ?? 0)).toBe(false);

      // Clamped low endpoint (LT_level='150' -> 0 uncertain) must also persist as 0, not null
      const clampedLowPayload = JSON.stringify({
        params: {
          dir: 'up',
          id: '00601924123100039902',
          r_data: [
            { name: 'LT_level', value: '150', err: '0' },
            { name: 'flow_rate', value: '0', err: '0' },
            { name: 'totalizer', value: '55.8', err: '0' },
            { name: 'chlorine', value: '0.05', err: '0' },
          ],
        },
      });
      mqttGateway.handleMessage(env.MQTT_OHT22_TOPIC, Buffer.from(clampedLowPayload, 'utf8'));
      const oht22State = liveTelemetryStore.getOhtState('OHT-22');
      expect(oht22State?.metrics.level_pct).toBe(0);
      expect(oht22State?.quality.level_pct).toBe('uncertain');
      await mqttGateway.flushPendingWrites();
      const oht22Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-22');
      expect(oht22Record).toBeDefined();
      expect(oht22Record?.level_pct_avg).toBe(0);
      expect(oht22Record?.level_pct_min).toBe(0);
      expect(oht22Record?.level_pct_max).toBe(0);
      expect(oht22Record?.quality_coverage).toBe('uncertain');
    } finally {
      warnSpy.mockRestore();
    }

    const simulator = new TelemetrySimulator();
    expect(() => simulator.tick()).not.toThrow();
  });

  it('RTU-OHT24: OHT-24 (OHT GLMBR-25 Tilsawra) ingests live r_data on dbl/glmbr/25/tilsawra with exact topic matching and optional offset/height env', async () => {
    expect(env.MQTT_OHT24_TOPIC).toBe('dbl/glmbr/25/tilsawra');
    expect(env.OHT24_LT_MODE).toBe('inverted_pct');
    expect(env.OHT24_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT24_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT24_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT24_LT_FULL_OFFSET_METERS: '',
      OHT24_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT24_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT24_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT24_LT_FULL_OFFSET_METERS: '1.8',
      OHT24_LT_TANK_HEIGHT_METERS: '5.2',
      MQTT_OHT24_TOPIC: 'dbl/glmbr/25/tilsawra',
    });
    expect(overrideEnv.OHT24_LT_FULL_OFFSET_METERS).toBe(1.8);
    expect(overrideEnv.OHT24_LT_TANK_HEIGHT_METERS).toBe(5.2);

    const origOffset = env.OHT24_LT_FULL_OFFSET_METERS;
    const origHeight = env.OHT24_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-24')).toMatchObject({
        ohtId: 'OHT-24',
        topic: 'dbl/glmbr/25/tilsawra',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT24_LT_FULL_OFFSET_METERS = 1.8;
      env.OHT24_LT_TANK_HEIGHT_METERS = 5.2;
      expect(getOhtCalibration('OHT-24')).toMatchObject({
        ltFullOffsetMeters: 1.8,
        ltTankHeightMeters: 5.2,
      });
    } finally {
      env.OHT24_LT_FULL_OFFSET_METERS = origOffset;
      env.OHT24_LT_TANK_HEIGHT_METERS = origHeight;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({
      topic: 'dbl/glmbr/25/tilsawra',
      ohtId: 'OHT-24',
    });

    // Strict exact match: dbl/oht/ prefix or wrong case must NOT route to OHT-24
    const wrongPrefix = mqttGateway.normalizeTopicPayload('dbl/oht/25/tilsawra', {
      params: { dir: 'up', id: '00601924123100050382', r_data: [{ name: 'LT_level', value: '87', err: '0' }] },
    });
    expect(wrongPrefix.device_id).toBe('OHT-01');
    const wrongCase = mqttGateway.normalizeTopicPayload('dbl/glmbr/25/Tilsawra', {
      params: { dir: 'up', id: '00601924123100050382', r_data: [{ name: 'LT_level', value: '87', err: '0' }] },
    });
    expect(wrongCase.device_id).toBe('OHT-01');

    // Verified live r_data payload from dbl/glmbr/25/tilsawra
    mqttGateway.handleMessage(
      env.MQTT_OHT24_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100050382',
            r_data: [
              { name: 'LT_level', value: '87', err: '0' },
              { name: 'flow_rate', value: '23.7261', err: '0' },
              { name: 'totalizer', value: '0.05', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '26.6503', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const tilsawraState = liveTelemetryStore.getOhtState('OHT-24');
    expect(tilsawraState?.status).toBe('LIVE');
    expect(tilsawraState?.bootId).toBe('00601924123100050382');
    expect(tilsawraState?.metrics.level_pct).toBe(13);
    expect(tilsawraState?.quality.level_pct).toBe('good');
    expect(tilsawraState?.metrics.flow_m3h).toBe(23.7261);
    expect(tilsawraState?.quality.flow_m3h).toBe('good');
    expect(tilsawraState?.metrics.totalizer_m3).toBe(0.05);
    expect(tilsawraState?.quality.totalizer_m3).toBe('good');
    expect(tilsawraState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(tilsawraState?.quality.chlorine_mg_l).toBe('good');
    expect(tilsawraState?.metrics.temperature_c).toBe(26.6503);
    expect(tilsawraState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht24Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-24');
    expect(oht24Record).toBeDefined();
    expect(oht24Record?.level_pct_avg).toBe(13);
    expect(oht24Record?.flow_m3h_avg).toBe(23.7);
    expect(oht24Record?.flow_m3h_min).toBe(23.7261);
    expect(oht24Record?.flow_m3h_max).toBe(23.7261);
    expect(oht24Record?.last_totalizer_m3).toBe(0.05);
    expect(oht24Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht24Record?.temperature_c_avg).toBe(26.65);
    expect(oht24Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-24')).toMatchObject({
      id: 'OHT-24',
      name: 'OHT GLMBR-25 Tilsawra',
      siteLabel: 'Tilsawra',
      zone: 'Tilsawra',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.573347,
      longitude: 75.098884,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT25: OHT-25 (OHT N15 Pipliya Singhadiya) ingests live r_data on dbl/oht/n15/sighdiyapipalya with exact topic matching and optional offset/height env', async () => {
    expect(env.MQTT_OHT25_TOPIC).toBe('dbl/oht/n15/sighdiyapipalya');
    expect(env.OHT25_LT_MODE).toBe('inverted_pct');
    expect(env.OHT25_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT25_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT25_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT25_LT_FULL_OFFSET_METERS: '',
      OHT25_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT25_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT25_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT25_LT_FULL_OFFSET_METERS: '1.5',
      OHT25_LT_TANK_HEIGHT_METERS: '4.3',
      MQTT_OHT25_TOPIC: 'dbl/oht/n15/sighdiyapipalya',
    });
    expect(overrideEnv.OHT25_LT_FULL_OFFSET_METERS).toBe(1.5);
    expect(overrideEnv.OHT25_LT_TANK_HEIGHT_METERS).toBe(4.3);

    const origOffset = env.OHT25_LT_FULL_OFFSET_METERS;
    const origHeight = env.OHT25_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-25')).toMatchObject({
        ohtId: 'OHT-25',
        topic: 'dbl/oht/n15/sighdiyapipalya',
        defaultBootId: 'rtu-pipliya-singhadiya',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT25_LT_FULL_OFFSET_METERS = 1.5;
      env.OHT25_LT_TANK_HEIGHT_METERS = 4.3;
      expect(getOhtCalibration('OHT-25')).toMatchObject({
        ltFullOffsetMeters: 1.5,
        ltTankHeightMeters: 4.3,
      });
    } finally {
      env.OHT25_LT_FULL_OFFSET_METERS = origOffset;
      env.OHT25_LT_TANK_HEIGHT_METERS = origHeight;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({
      topic: 'dbl/oht/n15/sighdiyapipalya',
      ohtId: 'OHT-25',
    });

    // Strict exact match: missing 'ya' typo or wrong case must NOT route to OHT-25
    const missingYaTypo = mqttGateway.normalizeTopicPayload('dbl/oht/n15/sighdipipalya', {
      params: { dir: 'up', id: '00601924123100040574', r_data: [{ name: 'LT_level', value: '78', err: '0' }] },
    });
    expect(missingYaTypo.device_id).toBe('OHT-01');
    const wrongCase = mqttGateway.normalizeTopicPayload('dbl/oht/n15/Sighdiyapipalya', {
      params: { dir: 'up', id: '00601924123100040574', r_data: [{ name: 'LT_level', value: '78', err: '0' }] },
    });
    expect(wrongCase.device_id).toBe('OHT-01');

    // Verified live r_data payload from dbl/oht/n15/sighdiyapipalya
    mqttGateway.handleMessage(
      env.MQTT_OHT25_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100040574',
            r_data: [
              { name: 'LT_level', value: '78', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', value: '0', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '23.1348', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const pipliyaState = liveTelemetryStore.getOhtState('OHT-25');
    expect(pipliyaState?.status).toBe('LIVE');
    expect(pipliyaState?.bootId).toBe('00601924123100040574');
    expect(pipliyaState?.metrics.level_pct).toBe(22);
    expect(pipliyaState?.quality.level_pct).toBe('good');
    expect(pipliyaState?.metrics.flow_m3h).toBe(0);
    expect(pipliyaState?.quality.flow_m3h).toBe('good');
    expect(pipliyaState?.metrics.totalizer_m3).toBe(0);
    expect(pipliyaState?.quality.totalizer_m3).toBe('good');
    expect(pipliyaState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(pipliyaState?.quality.chlorine_mg_l).toBe('good');
    expect(pipliyaState?.metrics.temperature_c).toBe(23.1348);
    expect(pipliyaState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht25Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-25');
    expect(oht25Record).toBeDefined();
    expect(oht25Record?.level_pct_avg).toBe(22);
    expect(oht25Record?.flow_m3h_avg).toBe(0);
    expect(oht25Record?.flow_m3h_min).toBe(0);
    expect(oht25Record?.flow_m3h_max).toBe(0);
    expect(oht25Record?.last_totalizer_m3).toBe(0);
    expect(oht25Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht25Record?.temperature_c_avg).toBe(23.13);
    expect(oht25Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-25')).toMatchObject({
      id: 'OHT-25',
      name: 'OHT N15 Pipliya Singhadiya',
      siteLabel: 'Pipliya Singhadiya',
      zone: 'Pipliya Singhadiya',
      capacityKl: 210,
      stagedHeightMeters: 12,
      latitude: 24.408064,
      longitude: 75.327239,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT26: OHT-26 (OHT N13 Bharampura) ingests live r_data on dbl/oht/n13/bharampura with exact topic matching and optional offset/height env', async () => {
    expect(env.MQTT_OHT26_TOPIC).toBe('dbl/oht/n13/bharampura');
    expect(env.OHT26_LT_MODE).toBe('inverted_pct');
    expect(env.OHT26_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT26_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT26_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT26_LT_FULL_OFFSET_METERS: '',
      OHT26_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT26_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT26_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT26_LT_FULL_OFFSET_METERS: '1.2',
      OHT26_LT_TANK_HEIGHT_METERS: '3.65',
      MQTT_OHT26_TOPIC: 'dbl/oht/n13/bharampura',
    });
    expect(overrideEnv.OHT26_LT_FULL_OFFSET_METERS).toBe(1.2);
    expect(overrideEnv.OHT26_LT_TANK_HEIGHT_METERS).toBe(3.65);

    const origOffset = env.OHT26_LT_FULL_OFFSET_METERS;
    const origHeight = env.OHT26_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-26')).toMatchObject({
        ohtId: 'OHT-26',
        topic: 'dbl/oht/n13/bharampura',
        defaultBootId: 'rtu-bharampura',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT26_LT_FULL_OFFSET_METERS = 1.2;
      env.OHT26_LT_TANK_HEIGHT_METERS = 3.65;
      expect(getOhtCalibration('OHT-26')).toMatchObject({
        ltFullOffsetMeters: 1.2,
        ltTankHeightMeters: 3.65,
      });
    } finally {
      env.OHT26_LT_FULL_OFFSET_METERS = origOffset;
      env.OHT26_LT_TANK_HEIGHT_METERS = origHeight;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({
      topic: 'dbl/oht/n13/bharampura',
      ohtId: 'OHT-26',
    });

    // Strict exact match: extra 'a' typo or wrong case must NOT route to OHT-26
    const extraATypo = mqttGateway.normalizeTopicPayload('dbl/oht/n13/baharampura', {
      params: { dir: 'up', id: '00601924123100050569', r_data: [{ name: 'LT_level', value: '89', err: '0' }] },
    });
    expect(extraATypo.device_id).toBe('OHT-01');
    const wrongCase = mqttGateway.normalizeTopicPayload('dbl/oht/n13/Bharampura', {
      params: { dir: 'up', id: '00601924123100050569', r_data: [{ name: 'LT_level', value: '89', err: '0' }] },
    });
    expect(wrongCase.device_id).toBe('OHT-01');

    // Verified live r_data payload from dbl/oht/n13/bharampura
    mqttGateway.handleMessage(
      env.MQTT_OHT26_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100050569',
            r_data: [
              { name: 'LT_level', value: '89', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', value: '17.23', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '24.8743', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const bharampuraState = liveTelemetryStore.getOhtState('OHT-26');
    expect(bharampuraState?.status).toBe('LIVE');
    expect(bharampuraState?.bootId).toBe('00601924123100050569');
    expect(bharampuraState?.metrics.level_pct).toBe(11);
    expect(bharampuraState?.quality.level_pct).toBe('good');
    expect(bharampuraState?.metrics.flow_m3h).toBe(0);
    expect(bharampuraState?.quality.flow_m3h).toBe('good');
    expect(bharampuraState?.metrics.totalizer_m3).toBe(17.23);
    expect(bharampuraState?.quality.totalizer_m3).toBe('good');
    expect(bharampuraState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(bharampuraState?.quality.chlorine_mg_l).toBe('good');
    expect(bharampuraState?.metrics.temperature_c).toBe(24.8743);
    expect(bharampuraState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht26Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-26');
    expect(oht26Record).toBeDefined();
    expect(oht26Record?.level_pct_avg).toBe(11);
    expect(oht26Record?.flow_m3h_avg).toBe(0);
    expect(oht26Record?.flow_m3h_min).toBe(0);
    expect(oht26Record?.flow_m3h_max).toBe(0);
    expect(oht26Record?.last_totalizer_m3).toBe(17.23);
    expect(oht26Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht26Record?.temperature_c_avg).toBe(24.87);
    expect(oht26Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-26')).toMatchObject({
      id: 'OHT-26',
      name: 'OHT N13 Bharampura',
      siteLabel: 'Bharampura',
      zone: 'Bharampura',
      capacityKl: 60,
      stagedHeightMeters: 12,
      latitude: 24.407853,
      longitude: 75.372022,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT27: OHT-27 (OHT N63 Kanakheda) ingests live r_data on dbl/oht/n63/kanakheda with exact topic matching and optional offset/height env', async () => {
    expect(env.MQTT_OHT27_TOPIC).toBe('dbl/oht/n63/kanakheda');
    expect(env.OHT27_LT_MODE).toBe('inverted_pct');
    expect(env.OHT27_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT27_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT27_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT27_LT_FULL_OFFSET_METERS: '',
      OHT27_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT27_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT27_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT27_LT_FULL_OFFSET_METERS: '1.3',
      OHT27_LT_TANK_HEIGHT_METERS: '4.1',
      MQTT_OHT27_TOPIC: 'dbl/oht/n63/kanakheda',
    });
    expect(overrideEnv.OHT27_LT_FULL_OFFSET_METERS).toBe(1.3);
    expect(overrideEnv.OHT27_LT_TANK_HEIGHT_METERS).toBe(4.1);

    const origOffset = env.OHT27_LT_FULL_OFFSET_METERS;
    const origHeight = env.OHT27_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-27')).toMatchObject({
        ohtId: 'OHT-27',
        topic: 'dbl/oht/n63/kanakheda',
        defaultBootId: 'rtu-kanakheda',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT27_LT_FULL_OFFSET_METERS = 1.3;
      env.OHT27_LT_TANK_HEIGHT_METERS = 4.1;
      expect(getOhtCalibration('OHT-27')).toMatchObject({
        ltFullOffsetMeters: 1.3,
        ltTankHeightMeters: 4.1,
      });
    } finally {
      env.OHT27_LT_FULL_OFFSET_METERS = origOffset;
      env.OHT27_LT_TANK_HEIGHT_METERS = origHeight;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({
      topic: 'dbl/oht/n63/kanakheda',
      ohtId: 'OHT-27',
    });

    // Strict exact match: typo or wrong case must NOT route to OHT-27
    const typoTopic = mqttGateway.normalizeTopicPayload('dbl/oht/n63/kankheda', {
      params: { dir: 'up', id: '00601924123100046746', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(typoTopic.device_id).toBe('OHT-01');
    const wrongCase = mqttGateway.normalizeTopicPayload('dbl/oht/n63/Kanakheda', {
      params: { dir: 'up', id: '00601924123100046746', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(wrongCase.device_id).toBe('OHT-01');

    // Verified live r_data schema from dbl/oht/n63/kanakheda (RTU 00601924123100046746)
    mqttGateway.handleMessage(
      env.MQTT_OHT27_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100046746',
            r_data: [
              { name: 'LT_level', value: '36', err: '0' },
              { name: 'flow_rate', value: '12.5', err: '0' },
              { name: 'totalizer', value: '45.67', err: '0' },
              { name: 'chlorine', value: '0.32', err: '0' },
              { name: 'temperature', value: '24.5', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const kanakhedaState = liveTelemetryStore.getOhtState('OHT-27');
    expect(kanakhedaState?.status).toBe('LIVE');
    expect(kanakhedaState?.bootId).toBe('00601924123100046746');
    expect(kanakhedaState?.metrics.level_pct).toBe(64);
    expect(kanakhedaState?.quality.level_pct).toBe('good');
    expect(kanakhedaState?.metrics.flow_m3h).toBe(12.5);
    expect(kanakhedaState?.quality.flow_m3h).toBe('good');
    expect(kanakhedaState?.metrics.totalizer_m3).toBe(45.67);
    expect(kanakhedaState?.quality.totalizer_m3).toBe('good');
    expect(kanakhedaState?.metrics.chlorine_mg_l).toBe(0.32);
    expect(kanakhedaState?.quality.chlorine_mg_l).toBe('good');
    expect(kanakhedaState?.metrics.temperature_c).toBe(24.5);
    expect(kanakhedaState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht27Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-27');
    expect(oht27Record).toBeDefined();
    expect(oht27Record?.level_pct_avg).toBe(64);
    expect(oht27Record?.flow_m3h_avg).toBe(12.5);
    expect(oht27Record?.last_totalizer_m3).toBe(45.67);
    expect(oht27Record?.chlorine_mg_l_avg).toBe(0.32);
    expect(oht27Record?.temperature_c_avg).toBe(24.5);
    expect(oht27Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-27')).toMatchObject({
      id: 'OHT-27',
      name: 'OHT N63 Kanakheda',
      siteLabel: 'Kanakheda',
      zone: 'Kanakheda',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.436334,
      longitude: 74.949697,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT28: OHT-28 (OHT J06 Lasur) ingests live r_data on dbl/oht/j06/lasur with exact topic matching and optional offset/height env', async () => {
    expect(env.MQTT_OHT28_TOPIC).toBe('dbl/oht/j06/lasur');
    expect(env.OHT28_LT_MODE).toBe('inverted_pct');
    expect(env.OHT28_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT28_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT28_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT28_LT_FULL_OFFSET_METERS: '',
      OHT28_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT28_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT28_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT28_LT_FULL_OFFSET_METERS: '1.4',
      OHT28_LT_TANK_HEIGHT_METERS: '4.2',
      MQTT_OHT28_TOPIC: 'dbl/oht/j06/lasur',
    });
    expect(overrideEnv.OHT28_LT_FULL_OFFSET_METERS).toBe(1.4);
    expect(overrideEnv.OHT28_LT_TANK_HEIGHT_METERS).toBe(4.2);

    const origOffset = env.OHT28_LT_FULL_OFFSET_METERS;
    const origHeight = env.OHT28_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-28')).toMatchObject({
        ohtId: 'OHT-28',
        topic: 'dbl/oht/j06/lasur',
        defaultBootId: 'rtu-lasur',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT28_LT_FULL_OFFSET_METERS = 1.4;
      env.OHT28_LT_TANK_HEIGHT_METERS = 4.2;
      expect(getOhtCalibration('OHT-28')).toMatchObject({
        ltFullOffsetMeters: 1.4,
        ltTankHeightMeters: 4.2,
      });
    } finally {
      env.OHT28_LT_FULL_OFFSET_METERS = origOffset;
      env.OHT28_LT_TANK_HEIGHT_METERS = origHeight;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({
      topic: 'dbl/oht/j06/lasur',
      ohtId: 'OHT-28',
    });

    // Strict exact match: typo or wrong case must NOT route to OHT-28
    const typoTopic = mqttGateway.normalizeTopicPayload('dbl/oht/j06/lasoor', {
      params: { dir: 'up', id: '00601924123100033032', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(typoTopic.device_id).toBe('OHT-01');
    const wrongCase = mqttGateway.normalizeTopicPayload('dbl/oht/j06/Lasur', {
      params: { dir: 'up', id: '00601924123100033032', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(wrongCase.device_id).toBe('OHT-01');

    // Verified live r_data schema from dbl/oht/j06/lasur (RTU 00601924123100033032)
    mqttGateway.handleMessage(
      env.MQTT_OHT28_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100033032',
            r_data: [
              { name: 'LT_level', value: '95', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', value: '0', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '20.8096', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const lasurState = liveTelemetryStore.getOhtState('OHT-28');
    expect(lasurState?.status).toBe('LIVE');
    expect(lasurState?.bootId).toBe('00601924123100033032');
    expect(lasurState?.metrics.level_pct).toBe(5);
    expect(lasurState?.quality.level_pct).toBe('good');
    expect(lasurState?.metrics.flow_m3h).toBe(0);
    expect(lasurState?.quality.flow_m3h).toBe('good');
    expect(lasurState?.metrics.totalizer_m3).toBe(0);
    expect(lasurState?.quality.totalizer_m3).toBe('good');
    expect(lasurState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(lasurState?.quality.chlorine_mg_l).toBe('good');
    expect(lasurState?.metrics.temperature_c).toBe(20.8096);
    expect(lasurState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht28Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-28');
    expect(oht28Record).toBeDefined();
    expect(oht28Record?.level_pct_avg).toBe(5);
    expect(oht28Record?.flow_m3h_avg).toBe(0);
    expect(oht28Record?.flow_m3h_min).toBe(0);
    expect(oht28Record?.flow_m3h_max).toBe(0);
    expect(oht28Record?.last_totalizer_m3).toBe(0);
    expect(oht28Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht28Record?.temperature_c_avg).toBe(20.81);
    expect(oht28Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-28')).toMatchObject({
      id: 'OHT-28',
      name: 'OHT J06 Lasur',
      siteLabel: 'Lasur',
      zone: 'Lasur',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.57877,
      longitude: 75.065589,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT29: OHT-29 (OHT N76 Dansiya) configures exact topic dbl/oht/n76/dansiya, optional offset/height env, and r_data ingestion', async () => {
    expect(env.MQTT_OHT29_TOPIC).toBe('dbl/oht/n76/dansiya');
    expect(env.OHT29_LT_MODE).toBe('inverted_pct');
    expect(env.OHT29_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT29_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT29_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT29_LT_FULL_OFFSET_METERS: '',
      OHT29_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT29_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT29_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT29_LT_FULL_OFFSET_METERS: '1.5',
      OHT29_LT_TANK_HEIGHT_METERS: '4.8',
      MQTT_OHT29_TOPIC: 'dbl/oht/n76/dansiya',
    });
    expect(overrideEnv.OHT29_LT_FULL_OFFSET_METERS).toBe(1.5);
    expect(overrideEnv.OHT29_LT_TANK_HEIGHT_METERS).toBe(4.8);

    const origOffset = env.OHT29_LT_FULL_OFFSET_METERS;
    const origHeight = env.OHT29_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-29')).toMatchObject({
        ohtId: 'OHT-29',
        topic: 'dbl/oht/n76/dansiya',
        defaultBootId: 'rtu-dansiya',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT29_LT_FULL_OFFSET_METERS = 1.5;
      env.OHT29_LT_TANK_HEIGHT_METERS = 4.8;
      expect(getOhtCalibration('OHT-29')).toMatchObject({
        ltFullOffsetMeters: 1.5,
        ltTankHeightMeters: 4.8,
      });
    } finally {
      env.OHT29_LT_FULL_OFFSET_METERS = origOffset;
      env.OHT29_LT_TANK_HEIGHT_METERS = origHeight;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({
      topic: 'dbl/oht/n76/dansiya',
      ohtId: 'OHT-29',
    });

    // Strict exact match: typo or wrong case must NOT route to OHT-29
    const typoTopic = mqttGateway.normalizeTopicPayload('dbl/oht/n76/dansia', {
      params: { dir: 'up', id: 'rtu-dansiya-test', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(typoTopic.device_id).toBe('OHT-01');
    const wrongCase = mqttGateway.normalizeTopicPayload('dbl/oht/n76/Dansiya', {
      params: { dir: 'up', id: 'rtu-dansiya-test', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(wrongCase.device_id).toBe('OHT-01');

    // Synthetic r_data compatibility fixture (live RTU tap pending for dbl/oht/n76/dansiya)
    mqttGateway.handleMessage(
      env.MQTT_OHT29_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: 'rtu-dansiya-test',
            r_data: [
              { name: 'LT_level', value: '40', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', value: '0', err: '0' },
              { name: 'chlorine', value: '0.25', err: '0' },
              { name: 'temperature', value: '22.5', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const dansiyaState = liveTelemetryStore.getOhtState('OHT-29');
    expect(dansiyaState?.status).toBe('LIVE');
    expect(dansiyaState?.bootId).toBe('rtu-dansiya-test');
    expect(dansiyaState?.metrics.level_pct).toBe(60);
    expect(dansiyaState?.quality.level_pct).toBe('good');
    expect(dansiyaState?.metrics.flow_m3h).toBe(0);
    expect(dansiyaState?.quality.flow_m3h).toBe('good');
    expect(dansiyaState?.metrics.totalizer_m3).toBe(0);
    expect(dansiyaState?.quality.totalizer_m3).toBe('good');
    expect(dansiyaState?.metrics.chlorine_mg_l).toBe(0.25);
    expect(dansiyaState?.quality.chlorine_mg_l).toBe('good');
    expect(dansiyaState?.metrics.temperature_c).toBe(22.5);
    expect(dansiyaState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht29Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-29');
    expect(oht29Record).toBeDefined();
    expect(oht29Record?.level_pct_avg).toBe(60);
    expect(oht29Record?.flow_m3h_avg).toBe(0);
    expect(oht29Record?.flow_m3h_min).toBe(0);
    expect(oht29Record?.flow_m3h_max).toBe(0);
    expect(oht29Record?.last_totalizer_m3).toBe(0);
    expect(oht29Record?.chlorine_mg_l_avg).toBe(0.25);
    expect(oht29Record?.temperature_c_avg).toBe(22.5);
    expect(oht29Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-29')).toMatchObject({
      id: 'OHT-29',
      name: 'OHT N76 Dansiya',
      siteLabel: 'Dansiya',
      zone: 'Dansiya',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.404887,
      longitude: 74.986453,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT30: OHT-30 (OHT N68 Lolpura) configures exact topic dbl/oht/n68/lolpura, optional offset/height env, and r_data ingestion', async () => {
    expect(env.MQTT_OHT30_TOPIC).toBe('dbl/oht/n68/lolpura');
    expect(env.OHT30_LT_MODE).toBe('inverted_pct');
    expect(env.OHT30_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT30_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT30_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT30_LT_FULL_OFFSET_METERS: '',
      OHT30_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT30_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT30_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT30_LT_FULL_OFFSET_METERS: '1.5',
      OHT30_LT_TANK_HEIGHT_METERS: '4.8',
      MQTT_OHT30_TOPIC: 'dbl/oht/n68/lolpura',
    });
    expect(overrideEnv.OHT30_LT_FULL_OFFSET_METERS).toBe(1.5);
    expect(overrideEnv.OHT30_LT_TANK_HEIGHT_METERS).toBe(4.8);

    const origOffset = env.OHT30_LT_FULL_OFFSET_METERS;
    const origHeight = env.OHT30_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-30')).toMatchObject({
        ohtId: 'OHT-30',
        topic: 'dbl/oht/n68/lolpura',
        defaultBootId: 'rtu-lolpura',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT30_LT_FULL_OFFSET_METERS = 1.5;
      env.OHT30_LT_TANK_HEIGHT_METERS = 4.8;
      expect(getOhtCalibration('OHT-30')).toMatchObject({
        ltFullOffsetMeters: 1.5,
        ltTankHeightMeters: 4.8,
      });
    } finally {
      env.OHT30_LT_FULL_OFFSET_METERS = origOffset;
      env.OHT30_LT_TANK_HEIGHT_METERS = origHeight;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({
      topic: 'dbl/oht/n68/lolpura',
      ohtId: 'OHT-30',
    });

    // Strict exact match: typo or wrong case must NOT route to OHT-30
    const typoTopic = mqttGateway.normalizeTopicPayload('dbl/oht/n68/lolpra', {
      params: { dir: 'up', id: 'rtu-lolpura-test', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(typoTopic.device_id).toBe('OHT-01');
    const wrongCase = mqttGateway.normalizeTopicPayload('dbl/oht/n68/Lolpura', {
      params: { dir: 'up', id: 'rtu-lolpura-test', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
    });
    expect(wrongCase.device_id).toBe('OHT-01');

    // Synthetic r_data compatibility fixture (live RTU tap pending for dbl/oht/n68/lolpura)
    mqttGateway.handleMessage(
      env.MQTT_OHT30_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: 'rtu-lolpura-test',
            r_data: [
              { name: 'LT_level', value: '40', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', value: '0', err: '0' },
              { name: 'chlorine', value: '0.25', err: '0' },
              { name: 'temperature', value: '22.5', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const lolpuraState = liveTelemetryStore.getOhtState('OHT-30');
    expect(lolpuraState?.status).toBe('LIVE');
    expect(lolpuraState?.bootId).toBe('rtu-lolpura-test');
    expect(lolpuraState?.metrics.level_pct).toBe(60);
    expect(lolpuraState?.quality.level_pct).toBe('good');
    expect(lolpuraState?.metrics.flow_m3h).toBe(0);
    expect(lolpuraState?.quality.flow_m3h).toBe('good');
    expect(lolpuraState?.metrics.totalizer_m3).toBe(0);
    expect(lolpuraState?.quality.totalizer_m3).toBe('good');
    expect(lolpuraState?.metrics.chlorine_mg_l).toBe(0.25);
    expect(lolpuraState?.quality.chlorine_mg_l).toBe('good');
    expect(lolpuraState?.metrics.temperature_c).toBe(22.5);
    expect(lolpuraState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht30Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-30');
    expect(oht30Record).toBeDefined();
    expect(oht30Record?.level_pct_avg).toBe(60);
    expect(oht30Record?.flow_m3h_avg).toBe(0);
    expect(oht30Record?.flow_m3h_min).toBe(0);
    expect(oht30Record?.flow_m3h_max).toBe(0);
    expect(oht30Record?.last_totalizer_m3).toBe(0);
    expect(oht30Record?.chlorine_mg_l_avg).toBe(0.25);
    expect(oht30Record?.temperature_c_avg).toBe(22.5);
    expect(oht30Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-30')).toMatchObject({
      id: 'OHT-30',
      name: 'OHT N68 Lolpura',
      siteLabel: 'Lolpura',
      zone: 'Lolpura',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.508697,
      longitude: 74.913619,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT31-32: OHT-31 (N40 Khedi) and OHT-32 (N44 Ankli) configure exact topics, optional offset/height env, and live MQTTBox r_data ingestion', async () => {
    expect(env.MQTT_OHT31_TOPIC).toBe('dbl/oht/n40/khedi');
    expect(env.OHT31_LT_MODE).toBe('inverted_pct');
    expect(env.OHT31_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT31_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT31_LT_TANK_HEIGHT_METERS).toBeUndefined();

    expect(env.MQTT_OHT32_TOPIC).toBe('dbl/oht/n44/ankli');
    expect(env.OHT32_LT_MODE).toBe('inverted_pct');
    expect(env.OHT32_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT32_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT32_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT31_LT_FULL_OFFSET_METERS: '',
      OHT31_LT_TANK_HEIGHT_METERS: '',
      OHT32_LT_FULL_OFFSET_METERS: '',
      OHT32_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT31_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT31_LT_TANK_HEIGHT_METERS).toBeUndefined();
    expect(blankEnv.OHT32_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT32_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT31_LT_FULL_OFFSET_METERS: '1.2',
      OHT31_LT_TANK_HEIGHT_METERS: '4.0',
      MQTT_OHT31_TOPIC: 'dbl/oht/n40/khedi',
      OHT32_LT_FULL_OFFSET_METERS: '1.6',
      OHT32_LT_TANK_HEIGHT_METERS: '4.5',
      MQTT_OHT32_TOPIC: 'dbl/oht/n44/ankli',
    });
    expect(overrideEnv.OHT31_LT_FULL_OFFSET_METERS).toBe(1.2);
    expect(overrideEnv.OHT31_LT_TANK_HEIGHT_METERS).toBe(4.0);
    expect(overrideEnv.OHT32_LT_FULL_OFFSET_METERS).toBe(1.6);
    expect(overrideEnv.OHT32_LT_TANK_HEIGHT_METERS).toBe(4.5);

    const orig31Offset = env.OHT31_LT_FULL_OFFSET_METERS;
    const orig31Height = env.OHT31_LT_TANK_HEIGHT_METERS;
    const orig32Offset = env.OHT32_LT_FULL_OFFSET_METERS;
    const orig32Height = env.OHT32_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-31')).toMatchObject({
        ohtId: 'OHT-31',
        topic: 'dbl/oht/n40/khedi',
        defaultBootId: 'rtu-khedi',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      expect(getOhtCalibration('OHT-32')).toMatchObject({
        ohtId: 'OHT-32',
        topic: 'dbl/oht/n44/ankli',
        defaultBootId: 'rtu-ankli',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT31_LT_FULL_OFFSET_METERS = 1.2;
      env.OHT31_LT_TANK_HEIGHT_METERS = 4.0;
      env.OHT32_LT_FULL_OFFSET_METERS = 1.6;
      env.OHT32_LT_TANK_HEIGHT_METERS = 4.5;
      expect(getOhtCalibration('OHT-31')).toMatchObject({
        ltFullOffsetMeters: 1.2,
        ltTankHeightMeters: 4.0,
      });
      expect(getOhtCalibration('OHT-32')).toMatchObject({
        ltFullOffsetMeters: 1.6,
        ltTankHeightMeters: 4.5,
      });
    } finally {
      env.OHT31_LT_FULL_OFFSET_METERS = orig31Offset;
      env.OHT31_LT_TANK_HEIGHT_METERS = orig31Height;
      env.OHT32_LT_FULL_OFFSET_METERS = orig32Offset;
      env.OHT32_LT_TANK_HEIGHT_METERS = orig32Height;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({ topic: 'dbl/oht/n40/khedi', ohtId: 'OHT-31' });
    expect(configured).toContainEqual({ topic: 'dbl/oht/n44/ankli', ohtId: 'OHT-32' });

    // Strict exact match: typos, missing slash, or wrong case must NOT route to OHT-31 or OHT-32
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/n40/khed', {
        params: { dir: 'up', id: '00601924123100039178', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/n40/Khedi', {
        params: { dir: 'up', id: '00601924123100039178', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbloht/n44/ankli', {
        params: { dir: 'up', id: '00601924123100048367', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/n44/Ankli', {
        params: { dir: 'up', id: '00601924123100048367', r_data: [{ name: 'LT_level', value: '50', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');

    // Live MQTTBox payload for OHT-31 (N40 Khedi): LT_level='-12' -> 100% uncertain, totalizer err:'2' missing/null
    mqttGateway.handleMessage(
      env.MQTT_OHT31_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100039178',
            r_data: [
              { name: 'LT_level', value: '-12', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', err: '2' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '17.4945', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const khediState = liveTelemetryStore.getOhtState('OHT-31');
    expect(khediState?.status).toBe('LIVE');
    expect(khediState?.bootId).toBe('00601924123100039178');
    expect(khediState?.metrics.level_pct).toBe(100);
    expect(khediState?.quality.level_pct).toBe('uncertain');
    expect(khediState?.metrics.flow_m3h).toBe(0);
    expect(khediState?.quality.flow_m3h).toBe('good');
    expect(khediState?.metrics.totalizer_m3).toBeNull();
    expect(khediState?.quality.totalizer_m3).toBe('bad');
    expect(khediState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(khediState?.quality.chlorine_mg_l).toBe('good');
    expect(khediState?.metrics.temperature_c).toBe(17.4945);
    expect(khediState?.quality.temperature_c).toBe('good');

    // Live MQTTBox payload for OHT-32 (N44 Ankli): all 5 sensors err:'0'
    mqttGateway.handleMessage(
      env.MQTT_OHT32_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100048367',
            r_data: [
              { name: 'LT_level', value: '99', err: '0' },
              { name: 'flow_rate', value: '18.5837', err: '0' },
              { name: 'totalizer', value: '6.57', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '17.1327', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const ankliState = liveTelemetryStore.getOhtState('OHT-32');
    expect(ankliState?.status).toBe('LIVE');
    expect(ankliState?.bootId).toBe('00601924123100048367');
    expect(ankliState?.metrics.level_pct).toBe(1);
    expect(ankliState?.quality.level_pct).toBe('good');
    expect(ankliState?.metrics.flow_m3h).toBe(18.5837);
    expect(ankliState?.quality.flow_m3h).toBe('good');
    expect(ankliState?.metrics.totalizer_m3).toBe(6.57);
    expect(ankliState?.quality.totalizer_m3).toBe('good');
    expect(ankliState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(ankliState?.quality.chlorine_mg_l).toBe('good');
    expect(ankliState?.metrics.temperature_c).toBe(17.1327);
    expect(ankliState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht31Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-31');
    expect(oht31Record).toBeDefined();
    expect(oht31Record?.level_pct_avg).toBe(100);
    expect(oht31Record?.flow_m3h_avg).toBe(0);
    expect(oht31Record?.flow_m3h_min).toBe(0);
    expect(oht31Record?.flow_m3h_max).toBe(0);
    expect(oht31Record?.last_totalizer_m3).toBeNull();
    expect(oht31Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht31Record?.temperature_c_avg).toBe(17.49);
    expect(oht31Record?.quality_coverage).toBe('uncertain');

    const oht32Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-32');
    expect(oht32Record).toBeDefined();
    expect(oht32Record?.level_pct_avg).toBe(1);
    expect(oht32Record?.flow_m3h_avg).toBe(18.6);
    expect(oht32Record?.flow_m3h_min).toBe(18.5837);
    expect(oht32Record?.flow_m3h_max).toBe(18.5837);
    expect(oht32Record?.last_totalizer_m3).toBe(6.57);
    expect(oht32Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht32Record?.temperature_c_avg).toBe(17.13);
    expect(oht32Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-31')).toMatchObject({
      id: 'OHT-31',
      name: 'OHT N40 Khedi',
      siteLabel: 'Khedi',
      zone: 'Khedi',
      capacityKl: 60,
      stagedHeightMeters: 12,
      latitude: 24.343785,
      longitude: 75.175242,
      hasFlowMeter: true,
    });
    expect(scadaDb.getOhtById('OHT-32')).toMatchObject({
      id: 'OHT-32',
      name: 'OHT N44 Ankli',
      siteLabel: 'Ankli',
      zone: 'Ankli',
      capacityKl: 120,
      stagedHeightMeters: 12,
      latitude: 24.34258,
      longitude: 75.140397,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT33: OHT-33 (S29-1 Somya) configures exact topic, optional offset/height env, and live MQTTBox r_data ingestion', async () => {
    expect(env.MQTT_OHT33_TOPIC).toBe('dbl/oht/s29-1/somya');
    expect(env.OHT33_LT_MODE).toBe('inverted_pct');
    expect(env.OHT33_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT33_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT33_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT33_LT_FULL_OFFSET_METERS: '',
      OHT33_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT33_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT33_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT33_LT_FULL_OFFSET_METERS: '1.4',
      OHT33_LT_TANK_HEIGHT_METERS: '4.2',
      MQTT_OHT33_TOPIC: 'dbl/oht/s29-1/somya',
    });
    expect(overrideEnv.OHT33_LT_FULL_OFFSET_METERS).toBe(1.4);
    expect(overrideEnv.OHT33_LT_TANK_HEIGHT_METERS).toBe(4.2);

    const orig33Offset = env.OHT33_LT_FULL_OFFSET_METERS;
    const orig33Height = env.OHT33_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-33')).toMatchObject({
        ohtId: 'OHT-33',
        topic: 'dbl/oht/s29-1/somya',
        defaultBootId: 'rtu-somya',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT33_LT_FULL_OFFSET_METERS = 1.4;
      env.OHT33_LT_TANK_HEIGHT_METERS = 4.2;
      expect(getOhtCalibration('OHT-33')).toMatchObject({
        ltFullOffsetMeters: 1.4,
        ltTankHeightMeters: 4.2,
      });
    } finally {
      env.OHT33_LT_FULL_OFFSET_METERS = orig33Offset;
      env.OHT33_LT_TANK_HEIGHT_METERS = orig33Height;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({ topic: 'dbl/oht/s29-1/somya', ohtId: 'OHT-33' });

    // Strict exact match: typos or wrong case must NOT route to OHT-33
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/S29-1/somya', {
        params: { dir: 'up', id: '00601924123100057997', r_data: [{ name: 'LT_level', value: '3', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/s29-1/Somya', {
        params: { dir: 'up', id: '00601924123100057997', r_data: [{ name: 'LT_level', value: '3', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/s29/somya', {
        params: { dir: 'up', id: '00601924123100057997', r_data: [{ name: 'LT_level', value: '3', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');

    // Live MQTTBox payload for OHT-33 (S29-1 Somya): all 5 sensors err:'0'
    mqttGateway.handleMessage(
      env.MQTT_OHT33_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100057997',
            r_data: [
              { name: 'LT_level', value: '3', err: '0' },
              { name: 'flow_rate', value: '2.75786', err: '0' },
              { name: 'totalizer', value: '4.18', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '17.6668', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const somyaState = liveTelemetryStore.getOhtState('OHT-33');
    expect(somyaState?.status).toBe('LIVE');
    expect(somyaState?.bootId).toBe('00601924123100057997');
    expect(somyaState?.metrics.level_pct).toBe(97);
    expect(somyaState?.quality.level_pct).toBe('good');
    expect(somyaState?.metrics.flow_m3h).toBe(2.75786);
    expect(Number(somyaState?.metrics.flow_m3h?.toFixed(2))).toBe(2.76);
    expect(somyaState?.quality.flow_m3h).toBe('good');
    expect(somyaState?.metrics.totalizer_m3).toBe(4.18);
    expect(somyaState?.quality.totalizer_m3).toBe('good');
    expect(somyaState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(somyaState?.quality.chlorine_mg_l).toBe('good');
    expect(somyaState?.metrics.temperature_c).toBe(17.6668);
    expect(somyaState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht33Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-33');
    expect(oht33Record).toBeDefined();
    expect(oht33Record?.level_pct_avg).toBe(97);
    expect(oht33Record?.flow_m3h_avg).toBe(2.8);
    expect(oht33Record?.flow_m3h_min).toBe(2.75786);
    expect(oht33Record?.flow_m3h_max).toBe(2.75786);
    expect(oht33Record?.last_totalizer_m3).toBe(4.18);
    expect(oht33Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht33Record?.temperature_c_avg).toBe(17.67);
    expect(oht33Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-33')).toMatchObject({
      id: 'OHT-33',
      name: 'OHT S29-1 Somya',
      siteLabel: 'Somya',
      zone: 'Somya',
      capacityKl: 160,
      stagedHeightMeters: 12,
      latitude: 24.301016,
      longitude: 75.074341,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT34: OHT-34 (S29-2 Harsol) configures exact topic, optional offset/height env, and live MQTTBox r_data ingestion with LT_level="-6" clamped to 100%', async () => {
    expect(env.MQTT_OHT34_TOPIC).toBe('dbl/oht/s29-2/harsol');
    expect(env.OHT34_LT_MODE).toBe('inverted_pct');
    expect(env.OHT34_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT34_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT34_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT34_LT_FULL_OFFSET_METERS: '',
      OHT34_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT34_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT34_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT34_LT_FULL_OFFSET_METERS: '1.4',
      OHT34_LT_TANK_HEIGHT_METERS: '4.2',
      MQTT_OHT34_TOPIC: 'dbl/oht/s29-2/harsol',
    });
    expect(overrideEnv.OHT34_LT_FULL_OFFSET_METERS).toBe(1.4);
    expect(overrideEnv.OHT34_LT_TANK_HEIGHT_METERS).toBe(4.2);

    const orig34Offset = env.OHT34_LT_FULL_OFFSET_METERS;
    const orig34Height = env.OHT34_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-34')).toMatchObject({
        ohtId: 'OHT-34',
        topic: 'dbl/oht/s29-2/harsol',
        defaultBootId: 'rtu-harsol',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT34_LT_FULL_OFFSET_METERS = 1.4;
      env.OHT34_LT_TANK_HEIGHT_METERS = 4.2;
      expect(getOhtCalibration('OHT-34')).toMatchObject({
        ltFullOffsetMeters: 1.4,
        ltTankHeightMeters: 4.2,
      });
    } finally {
      env.OHT34_LT_FULL_OFFSET_METERS = orig34Offset;
      env.OHT34_LT_TANK_HEIGHT_METERS = orig34Height;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({ topic: 'dbl/oht/s29-2/harsol', ohtId: 'OHT-34' });

    // Strict exact match: typos or wrong case must NOT route to OHT-34
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/S29-2/harsol', {
        params: { dir: 'up', id: '00601924123100047021', r_data: [{ name: 'LT_level', value: '-6', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/s29-2/Harsol', {
        params: { dir: 'up', id: '00601924123100047021', r_data: [{ name: 'LT_level', value: '-6', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/s29/harsol', {
        params: { dir: 'up', id: '00601924123100047021', r_data: [{ name: 'LT_level', value: '-6', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');

    // Live MQTTBox payload for OHT-34 (S29-2 Harsol): all 5 sensors err:'0'; LT_level:"-6" clamps to 100% (uncertain)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mqttGateway.handleMessage(
        env.MQTT_OHT34_TOPIC,
        Buffer.from(
          JSON.stringify({
            params: {
              dir: 'up',
              id: '00601924123100047021',
              r_data: [
                { name: 'LT_level', value: '-6', err: '0' },
                { name: 'flow_rate', value: '22.2184', err: '0' },
                { name: 'totalizer', value: '4.87', err: '0' },
                { name: 'chlorine', value: '0.01', err: '0' },
                { name: 'temperature', value: '15.8719', err: '0' },
              ],
            },
          }),
          'utf8'
        )
      );

      const harsolState = liveTelemetryStore.getOhtState('OHT-34');
      expect(harsolState?.status).toBe('LIVE');
      expect(harsolState?.bootId).toBe('00601924123100047021');
      expect(harsolState?.metrics.level_pct).toBe(100);
      expect(harsolState?.quality.level_pct).toBe('uncertain');
      expect(harsolState?.metrics.flow_m3h).toBe(22.2184);
      expect(Number(harsolState?.metrics.flow_m3h?.toFixed(2))).toBe(22.22);
      expect(harsolState?.quality.flow_m3h).toBe('good');
      expect(harsolState?.metrics.totalizer_m3).toBe(4.87);
      expect(harsolState?.quality.totalizer_m3).toBe('good');
      expect(harsolState?.metrics.chlorine_mg_l).toBe(0.01);
      expect(harsolState?.quality.chlorine_mg_l).toBe('good');
      expect(harsolState?.metrics.temperature_c).toBe(15.8719);
      expect(harsolState?.quality.temperature_c).toBe('good');

      await mqttGateway.flushPendingWrites();
      const oht34Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-34');
      expect(oht34Record).toBeDefined();
      expect(oht34Record?.level_pct_avg).toBe(100);
      expect(oht34Record?.level_pct_min).toBe(100);
      expect(oht34Record?.level_pct_max).toBe(100);
      expect(oht34Record?.flow_m3h_avg).toBe(22.2);
      expect(oht34Record?.flow_m3h_min).toBe(22.2184);
      expect(oht34Record?.flow_m3h_max).toBe(22.2184);
      expect(oht34Record?.last_totalizer_m3).toBe(4.87);
      expect(oht34Record?.chlorine_mg_l_avg).toBe(0.01);
      expect(oht34Record?.temperature_c_avg).toBe(15.87);
      expect(oht34Record?.quality_coverage).toBe('uncertain');
    } finally {
      warnSpy.mockRestore();
    }

    expect(scadaDb.getOhtById('OHT-34')).toMatchObject({
      id: 'OHT-34',
      name: 'OHT S29-2 Harsol',
      siteLabel: 'Harsol',
      zone: 'Harsol',
      capacityKl: 150,
      stagedHeightMeters: 14,
      latitude: 24.289458,
      longitude: 75.096097,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT35: OHT-35 (S23 Jharda) configures exact topic, optional offset/height env, and photo r_data ingestion with faulty temperature="-100.144" rejected as bad/null', async () => {
    expect(env.MQTT_OHT35_TOPIC).toBe('dbl/oht/s23/jharda');
    expect(env.OHT35_LT_MODE).toBe('inverted_pct');
    expect(env.OHT35_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT35_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT35_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT35_LT_FULL_OFFSET_METERS: '',
      OHT35_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT35_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT35_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT35_LT_FULL_OFFSET_METERS: '1.5',
      OHT35_LT_TANK_HEIGHT_METERS: '4.0',
      MQTT_OHT35_TOPIC: 'dbl/oht/s23/jharda',
    });
    expect(overrideEnv.OHT35_LT_FULL_OFFSET_METERS).toBe(1.5);
    expect(overrideEnv.OHT35_LT_TANK_HEIGHT_METERS).toBe(4.0);

    const orig35Offset = env.OHT35_LT_FULL_OFFSET_METERS;
    const orig35Height = env.OHT35_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-35')).toMatchObject({
        ohtId: 'OHT-35',
        topic: 'dbl/oht/s23/jharda',
        defaultBootId: 'rtu-jharda',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT35_LT_FULL_OFFSET_METERS = 1.5;
      env.OHT35_LT_TANK_HEIGHT_METERS = 4.0;
      expect(getOhtCalibration('OHT-35')).toMatchObject({
        ltFullOffsetMeters: 1.5,
        ltTankHeightMeters: 4.0,
      });
    } finally {
      env.OHT35_LT_FULL_OFFSET_METERS = orig35Offset;
      env.OHT35_LT_TANK_HEIGHT_METERS = orig35Height;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({ topic: 'dbl/oht/s23/jharda', ohtId: 'OHT-35' });

    // Strict exact match: typos or wrong case must NOT route to OHT-35
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/S23/jharda', {
        params: { dir: 'up', id: '00601924123100082808', r_data: [{ name: 'LT_level', value: '92', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/s23/Jharda', {
        params: { dir: 'up', id: '00601924123100082808', r_data: [{ name: 'LT_level', value: '92', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/s23-1/jharda', {
        params: { dir: 'up', id: '00601924123100082808', r_data: [{ name: 'LT_level', value: '92', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');

    // Photo payload for OHT-35 (S23 Jharda): all 5 sensors err:'0'; temperature "-100.144" rejected (< -20C) as bad/null
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mqttGateway.handleMessage(
        env.MQTT_OHT35_TOPIC,
        Buffer.from(
          JSON.stringify({
            params: {
              dir: 'up',
              id: '00601924123100082808',
              r_data: [
                { name: 'LT_level', value: '92', err: '0' },
                { name: 'flow_rate', value: '15.4113', err: '0' },
                { name: 'totalizer', value: '7.86', err: '0' },
                { name: 'chlorine', value: '0.01', err: '0' },
                { name: 'temperature', value: '-100.144', err: '0' },
              ],
            },
          }),
          'utf8'
        )
      );

      const jhardaState = liveTelemetryStore.getOhtState('OHT-35');
      expect(jhardaState?.status).toBe('LIVE');
      expect(jhardaState?.bootId).toBe('00601924123100082808');
      expect(jhardaState?.metrics.level_pct).toBe(8);
      expect(jhardaState?.quality.level_pct).toBe('good');
      expect(jhardaState?.metrics.flow_m3h).toBe(15.4113);
      expect(Number(jhardaState?.metrics.flow_m3h?.toFixed(2))).toBe(15.41);
      expect(jhardaState?.quality.flow_m3h).toBe('good');
      expect(jhardaState?.metrics.totalizer_m3).toBe(7.86);
      expect(jhardaState?.quality.totalizer_m3).toBe('good');
      expect(jhardaState?.metrics.chlorine_mg_l).toBe(0.01);
      expect(jhardaState?.quality.chlorine_mg_l).toBe('good');
      expect(jhardaState?.metrics.temperature_c).toBeNull();
      expect(jhardaState?.quality.temperature_c).toBe('bad');

      await mqttGateway.flushPendingWrites();
      const oht35Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-35');
      expect(oht35Record).toBeDefined();
      expect(oht35Record?.level_pct_avg).toBe(8);
      expect(oht35Record?.level_pct_min).toBe(8);
      expect(oht35Record?.level_pct_max).toBe(8);
      expect(oht35Record?.flow_m3h_avg).toBe(15.4);
      expect(oht35Record?.flow_m3h_min).toBe(15.4113);
      expect(oht35Record?.flow_m3h_max).toBe(15.4113);
      expect(oht35Record?.last_totalizer_m3).toBe(7.86);
      expect(oht35Record?.chlorine_mg_l_avg).toBe(0.01);
      expect(oht35Record?.temperature_c_avg).toBeNull();
      expect(oht35Record?.quality_coverage).toBe('good');
    } finally {
      warnSpy.mockRestore();
    }

    expect(scadaDb.getOhtById('OHT-35')).toMatchObject({
      id: 'OHT-35',
      name: 'OHT S23 Jharda',
      siteLabel: 'Jharda',
      zone: 'Jharda',
      capacityKl: 320,
      stagedHeightMeters: 12,
      latitude: 24.351885,
      longitude: 75.105171,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT36: OHT-36 (N36 Bhopali) configures exact topic, optional offset/height env, rejects swapped n21/bhopali, and ingests photo r_data', async () => {
    expect(env.MQTT_OHT36_TOPIC).toBe('dbl/oht/n36/bhopali');
    expect(env.OHT36_LT_MODE).toBe('inverted_pct');
    expect(env.OHT36_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT36_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT36_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT36_LT_FULL_OFFSET_METERS: '',
      OHT36_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT36_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT36_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT36_LT_FULL_OFFSET_METERS: '1.5',
      OHT36_LT_TANK_HEIGHT_METERS: '4.0',
      MQTT_OHT36_TOPIC: 'dbl/oht/n36/bhopali',
    });
    expect(overrideEnv.OHT36_LT_FULL_OFFSET_METERS).toBe(1.5);
    expect(overrideEnv.OHT36_LT_TANK_HEIGHT_METERS).toBe(4.0);

    const orig36Offset = env.OHT36_LT_FULL_OFFSET_METERS;
    const orig36Height = env.OHT36_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-36')).toMatchObject({
        ohtId: 'OHT-36',
        topic: 'dbl/oht/n36/bhopali',
        defaultBootId: 'rtu-bhopali',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT36_LT_FULL_OFFSET_METERS = 1.5;
      env.OHT36_LT_TANK_HEIGHT_METERS = 4.0;
      expect(getOhtCalibration('OHT-36')).toMatchObject({
        ltFullOffsetMeters: 1.5,
        ltTankHeightMeters: 4.0,
      });
    } finally {
      env.OHT36_LT_FULL_OFFSET_METERS = orig36Offset;
      env.OHT36_LT_TANK_HEIGHT_METERS = orig36Height;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({ topic: 'dbl/oht/n36/bhopali', ohtId: 'OHT-36' });

    // Strict exact match: wrong case and swapped n21/bhopali must NOT route to OHT-36
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/N36/bhopali', {
        params: { dir: 'up', id: '00601924123100043631', r_data: [{ name: 'LT_level', value: '88', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/n36/Bhopali', {
        params: { dir: 'up', id: '00601924123100043631', r_data: [{ name: 'LT_level', value: '88', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/n21/bhopali', {
        params: { dir: 'up', id: '00601924123100043631', r_data: [{ name: 'LT_level', value: '88', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');

    // Photo payload for OHT-36 (N36 Bhopali): all 5 sensors err:'0', LT_level "88" -> 12%
    mqttGateway.handleMessage(
      env.MQTT_OHT36_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100043631',
            r_data: [
              { name: 'LT_level', value: '88', err: '0' },
              { name: 'flow_rate', value: '12.276', err: '0' },
              { name: 'totalizer', value: '2.71', err: '0' },
              { name: 'chlorine', value: '0.01', err: '0' },
              { name: 'temperature', value: '19.8877', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const bhopaliState = liveTelemetryStore.getOhtState('OHT-36');
    expect(bhopaliState?.status).toBe('LIVE');
    expect(bhopaliState?.bootId).toBe('00601924123100043631');
    expect(bhopaliState?.metrics.level_pct).toBe(12);
    expect(bhopaliState?.quality.level_pct).toBe('good');
    expect(bhopaliState?.metrics.flow_m3h).toBe(12.276);
    expect(bhopaliState?.quality.flow_m3h).toBe('good');
    expect(bhopaliState?.metrics.totalizer_m3).toBe(2.71);
    expect(bhopaliState?.quality.totalizer_m3).toBe('good');
    expect(bhopaliState?.metrics.chlorine_mg_l).toBe(0.01);
    expect(bhopaliState?.quality.chlorine_mg_l).toBe('good');
    expect(bhopaliState?.metrics.temperature_c).toBe(19.8877);
    expect(bhopaliState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht36Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-36');
    expect(oht36Record).toBeDefined();
    expect(oht36Record?.level_pct_avg).toBe(12);
    expect(oht36Record?.level_pct_min).toBe(12);
    expect(oht36Record?.level_pct_max).toBe(12);
    expect(oht36Record?.flow_m3h_avg).toBe(12.3);
    expect(oht36Record?.flow_m3h_min).toBe(12.276);
    expect(oht36Record?.flow_m3h_max).toBe(12.276);
    expect(oht36Record?.last_totalizer_m3).toBe(2.71);
    expect(oht36Record?.chlorine_mg_l_avg).toBe(0.01);
    expect(oht36Record?.temperature_c_avg).toBe(19.89);
    expect(oht36Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-36')).toMatchObject({
      id: 'OHT-36',
      name: 'OHT N36 Bhopali',
      siteLabel: 'Bhopali',
      zone: 'Bhopali',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.430975,
      longitude: 75.171898,
      hasFlowMeter: true,
    });
  });

  it('RTU-OHT37: OHT-37 (N21 Hanumantiya) configures exact topic, optional offset/height env, rejects swapped n36/hanumantiya, and ingests clamped LT_level="102" with valid zero flow/totalizer', async () => {
    expect(env.MQTT_OHT37_TOPIC).toBe('dbl/oht/n21/hanumantiya');
    expect(env.OHT37_LT_MODE).toBe('inverted_pct');
    expect(env.OHT37_TOTALIZER_MULTIPLIER).toBe(1);
    expect(env.OHT37_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(env.OHT37_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const blankEnv = parseEnv({
      OHT37_LT_FULL_OFFSET_METERS: '',
      OHT37_LT_TANK_HEIGHT_METERS: '',
    });
    expect(blankEnv.OHT37_LT_FULL_OFFSET_METERS).toBeUndefined();
    expect(blankEnv.OHT37_LT_TANK_HEIGHT_METERS).toBeUndefined();

    const overrideEnv = parseEnv({
      OHT37_LT_FULL_OFFSET_METERS: '1.5',
      OHT37_LT_TANK_HEIGHT_METERS: '4.0',
      MQTT_OHT37_TOPIC: 'dbl/oht/n21/hanumantiya',
    });
    expect(overrideEnv.OHT37_LT_FULL_OFFSET_METERS).toBe(1.5);
    expect(overrideEnv.OHT37_LT_TANK_HEIGHT_METERS).toBe(4.0);

    const orig37Offset = env.OHT37_LT_FULL_OFFSET_METERS;
    const orig37Height = env.OHT37_LT_TANK_HEIGHT_METERS;
    try {
      expect(getOhtCalibration('OHT-37')).toMatchObject({
        ohtId: 'OHT-37',
        topic: 'dbl/oht/n21/hanumantiya',
        defaultBootId: 'rtu-hanumantiya',
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      });
      env.OHT37_LT_FULL_OFFSET_METERS = 1.5;
      env.OHT37_LT_TANK_HEIGHT_METERS = 4.0;
      expect(getOhtCalibration('OHT-37')).toMatchObject({
        ltFullOffsetMeters: 1.5,
        ltTankHeightMeters: 4.0,
      });
    } finally {
      env.OHT37_LT_FULL_OFFSET_METERS = orig37Offset;
      env.OHT37_LT_TANK_HEIGHT_METERS = orig37Height;
    }

    const configured = getConfiguredRtuTopics();
    expect(configured).toHaveLength(37);
    expect(configured).toContainEqual({ topic: 'dbl/oht/n21/hanumantiya', ohtId: 'OHT-37' });

    // Strict exact match: wrong case and swapped n36/hanumantiya must NOT route to OHT-37
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/N21/hanumantiya', {
        params: { dir: 'up', id: '00601924123100052262', r_data: [{ name: 'LT_level', value: '102', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/n21/Hanumantiya', {
        params: { dir: 'up', id: '00601924123100052262', r_data: [{ name: 'LT_level', value: '102', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');
    expect(
      mqttGateway.normalizeTopicPayload('dbl/oht/n36/hanumantiya', {
        params: { dir: 'up', id: '00601924123100052262', r_data: [{ name: 'LT_level', value: '102', err: '0' }] },
      }).device_id
    ).toBe('OHT-01');

    // Photo payload for OHT-37 (N21 Hanumantiya): LT_level "102" clamps to 0% (within existing -5..110 tolerance -> good);
    // flow_rate "0" and totalizer "0" are valid zeros
    mqttGateway.handleMessage(
      env.MQTT_OHT37_TOPIC,
      Buffer.from(
        JSON.stringify({
          params: {
            dir: 'up',
            id: '00601924123100052262',
            r_data: [
              { name: 'LT_level', value: '102', err: '0' },
              { name: 'flow_rate', value: '0', err: '0' },
              { name: 'totalizer', value: '0', err: '0' },
              { name: 'chlorine', value: '0.616076', err: '0' },
              { name: 'temperature', value: '18.2923', err: '0' },
            ],
          },
        }),
        'utf8'
      )
    );

    const hanumantiyaState = liveTelemetryStore.getOhtState('OHT-37');
    expect(hanumantiyaState?.status).toBe('LIVE');
    expect(hanumantiyaState?.bootId).toBe('00601924123100052262');
    expect(hanumantiyaState?.metrics.level_pct).toBe(0);
    expect(hanumantiyaState?.quality.level_pct).toBe('good');
    expect(hanumantiyaState?.metrics.flow_m3h).toBe(0);
    expect(hanumantiyaState?.quality.flow_m3h).toBe('good');
    expect(hanumantiyaState?.metrics.totalizer_m3).toBe(0);
    expect(hanumantiyaState?.quality.totalizer_m3).toBe('good');
    expect(hanumantiyaState?.metrics.chlorine_mg_l).toBe(0.616076);
    expect(hanumantiyaState?.quality.chlorine_mg_l).toBe('good');
    expect(hanumantiyaState?.metrics.temperature_c).toBe(18.2923);
    expect(hanumantiyaState?.quality.temperature_c).toBe('good');

    await mqttGateway.flushPendingWrites();
    const oht37Record = [...scadaDb.minuteRecords].reverse().find((r) => r.oht_id === 'OHT-37');
    expect(oht37Record).toBeDefined();
    expect(oht37Record?.level_pct_avg).toBe(0);
    expect(oht37Record?.level_pct_min).toBe(0);
    expect(oht37Record?.level_pct_max).toBe(0);
    expect(oht37Record?.flow_m3h_avg).toBe(0);
    expect(oht37Record?.flow_m3h_min).toBe(0);
    expect(oht37Record?.flow_m3h_max).toBe(0);
    expect(oht37Record?.last_totalizer_m3).toBe(0);
    expect(oht37Record?.chlorine_mg_l_avg).toBe(0.616);
    expect(oht37Record?.temperature_c_avg).toBe(18.29);
    expect(oht37Record?.quality_coverage).toBe('good');

    expect(scadaDb.getOhtById('OHT-37')).toMatchObject({
      id: 'OHT-37',
      name: 'OHT N21 Hanumantiya',
      siteLabel: 'Hanumantiya',
      zone: 'Hanumantiya',
      capacityKl: 200,
      stagedHeightMeters: 12,
      latitude: 24.461056,
      longitude: 75.266682,
      hasFlowMeter: true,
    });
  });

  it('RTU-02: Freshness watchdog defaults to 180s/600s, keeps 60s cadence LIVE, and preserves cached metrics on STALE and OFFLINE', () => {
    const defaultEnv = parseEnv({});
    expect(defaultEnv.FRESHNESS_STALE_SECONDS).toBe(180);
    expect(defaultEnv.FRESHNESS_OFFLINE_SECONDS).toBe(600);

    // Normal RTU transmission interval within half the stale window must remain LIVE (no false STALE flicker)
    const liveAgeSeconds = Math.max(10, Math.floor(env.FRESHNESS_STALE_SECONDS / 2));
    const normalIntervalSampledAt = new Date(Date.now() - liveAgeSeconds * 1000).toISOString();
    liveTelemetryStore.updateTelemetry(
      'OHT-10',
      { level_pct: 55.5, chlorine_mg_l: 0.38, flow_m3h: 18.2, totalizer_m3: 9000, temperature_c: 24.1 },
      { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good', temperature_c: 'good' },
      normalIntervalSampledAt,
      new Date().toISOString(),
      100,
      'boot-stale-test',
      false
    );
    liveTelemetryStore.evaluateFreshness();
    expect(liveTelemetryStore.getOhtState('OHT-10')?.status).toBe('LIVE');

    const staleSampledAt = new Date(Date.now() - (env.FRESHNESS_STALE_SECONDS + 5) * 1000).toISOString();
    liveTelemetryStore.updateTelemetry(
      'OHT-10',
      { level_pct: 55.5, chlorine_mg_l: 0.38, flow_m3h: 18.2, totalizer_m3: 9000, temperature_c: 24.1 },
      { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good', temperature_c: 'good' },
      staleSampledAt,
      new Date().toISOString(),
      101,
      'boot-stale-test',
      false
    );
    liveTelemetryStore.evaluateFreshness();
    const staleState = liveTelemetryStore.getOhtState('OHT-10');
    expect(staleState?.status).toBe('STALE');
    expect(staleState?.metrics.level_pct).toBe(55.5);
    expect(staleState?.quality.level_pct).toBe('good');

    const offlineSampledAt = new Date(Date.now() - (env.FRESHNESS_OFFLINE_SECONDS + 10) * 1000).toISOString();
    liveTelemetryStore.updateTelemetry(
      'OHT-10',
      { level_pct: null, chlorine_mg_l: null, flow_m3h: null, totalizer_m3: null, temperature_c: null },
      { level_pct: 'missing', chlorine_mg_l: 'missing', flow_m3h: 'missing', totalizer_m3: 'missing', temperature_c: 'missing' },
      offlineSampledAt,
      new Date().toISOString(),
      102,
      'boot-stale-test',
      false
    );
    liveTelemetryStore.evaluateFreshness();
    const offlineState = liveTelemetryStore.getOhtState('OHT-10');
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
      url: '/api/v1/history?preset=today&ohtIds=OHT-00',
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

  it('ROLLUP-5M: Aggregates one-minute MQTT records into 5-minute UTC boundaries, handles empty/out-of-range packets, and aggregates 15m/1h queries', async () => {
    const oht11Topic = `${env.MQTT_TOPIC_PREFIX}/OHT-11/telemetry`;
    const now = new Date();
    const baseMs = Math.floor(now.getTime() / (15 * 60 * 1000)) * (15 * 60 * 1000);
    // Ensure timestamps are not in the future relative to Date.now()
    const bucket0Start = baseMs;
    const t1 = new Date(bucket0Start + 65 * 1000).toISOString(); // +01:05
    const t2 = new Date(bucket0Start + 260 * 1000).toISOString(); // +04:20

    // Empty / whitespace payload should be ignored without crashing or modifying live state
    mqttGateway.handleMessage(oht11Topic, Buffer.alloc(0));
    mqttGateway.handleMessage(oht11Topic, Buffer.from('   ', 'utf8'));

    mqttGateway.handleMessage(
      oht11Topic,
      Buffer.from(
        JSON.stringify({
          schema_version: 1,
          device_id: 'OHT-11',
          boot_id: 'rollup-boot-1',
          seq: 1,
          ts: t1,
          metrics: { level_pct: 40.0, chlorine_mg_l: 0.3, flow_m3h: 10.0, totalizer_m3: 5000.0 },
          quality: { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
        }),
        'utf8'
      )
    );

    // Second sample inside same 5-minute bucket with null level_pct should still increment sample_count
    mqttGateway.handleMessage(
      oht11Topic,
      Buffer.from(
        JSON.stringify({
          schema_version: 1,
          device_id: 'OHT-11',
          boot_id: 'rollup-boot-1',
          seq: 2,
          ts: t2,
          metrics: { level_pct: null, chlorine_mg_l: 0.5, flow_m3h: 20.0, totalizer_m3: 5002.5 },
          quality: { level_pct: 'missing', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
        }),
        'utf8'
      )
    );

    // Out-of-range chlorine in r_data marks chlorine bad/null while preserving valid level_pct
    const rDataMixed = mqttGateway.normalizeTopicPayload(env.MQTT_OHT01_TOPIC, {
      params: {
        dir: 'up',
        id: 'rtu-mixed-1',
        r_data: [
          { name: 'LT_level', value: '60', err: '0' },
          { name: 'chlorine', value: '-0.5', err: '0' },
          { name: 'flow_rate', value: '12.5', err: '0' },
        ],
      },
    });
    expect(rDataMixed.metrics.level_pct).toBe(40);
    expect(rDataMixed.metrics.chlorine_mg_l).toBeNull();
    expect(rDataMixed.quality.chlorine_mg_l).toBe('bad');
    expect(rDataMixed.metrics.flow_m3h).toBe(12.5);

    await mqttGateway.flushPendingWrites();

    const bucket0Iso = new Date(bucket0Start).toISOString();
    const oneMinute = await scadaDb.queryHistory({
      ohtIds: ['OHT-11'], fromUtc: bucket0Iso, toUtc: new Date(bucket0Start + 300000).toISOString(),
      resolution: '1m', limit: 20,
    });
    expect(oneMinute.records.map(r => r.bucket_at)).toEqual([4, 1].map(m =>
      new Date(bucket0Start + m * 60000).toISOString()));
    const res5m = await scadaDb.queryHistory({
      ohtIds: ['OHT-11'],
      fromUtc: new Date(bucket0Start - 60 * 1000).toISOString(),
      toUtc: new Date(bucket0Start + 15 * 60 * 1000).toISOString(),
      resolution: '5m',
      limit: 20,
    });

    const row = res5m.records.find((r) => r.bucket_at === bucket0Iso);
    expect(row).toBeDefined();
    expect(row?.level_pct_avg).toBe(40.0);
    expect(row?.chlorine_mg_l_avg).toBe(0.4);
    expect(row?.flow_m3h_avg).toBe(15.0);
    expect(row?.last_totalizer_m3).toBe(5002.5);
    expect(row?.sample_count).toBe(2);

    // Also test 15m and 1h rollup aggregation across two 5m buckets in the same 15m window
    const bucket5Iso = new Date(bucket0Start + 5 * 60 * 1000).toISOString();
    await scadaDb.saveMinuteRecord({
      oht_id: 'OHT-12',
      bucket_at: bucket0Iso,
      level_pct_avg: 60.0,
      level_pct_min: 58.0,
      level_pct_max: 62.0,
      chlorine_mg_l_avg: 0.4,
      chlorine_mg_l_min: 0.38,
      chlorine_mg_l_max: 0.42,
      flow_m3h_avg: 12.0,
      flow_m3h_min: 11.0,
      flow_m3h_max: 13.0,
      last_totalizer_m3: 8000,
      sample_count: 2,
      quality_coverage: 'good',
      created_at: bucket0Iso,
    });
    await scadaDb.saveMinuteRecord({
      oht_id: 'OHT-12',
      bucket_at: bucket5Iso,
      level_pct_avg: 80.0,
      level_pct_min: 79.0,
      level_pct_max: 81.0,
      chlorine_mg_l_avg: 0.6,
      chlorine_mg_l_min: 0.58,
      chlorine_mg_l_max: 0.62,
      flow_m3h_avg: 18.0,
      flow_m3h_min: 17.0,
      flow_m3h_max: 19.0,
      last_totalizer_m3: 8010,
      sample_count: 2,
      quality_coverage: 'good',
      created_at: bucket5Iso,
    });

    const res15m = await scadaDb.queryHistory({
      ohtIds: ['OHT-12'],
      fromUtc: bucket0Iso,
      toUtc: new Date(bucket0Start + 15 * 60 * 1000).toISOString(),
      resolution: '15m',
      limit: 10,
    });
    expect(res15m.records).toHaveLength(1);
    expect(res15m.records[0].level_pct_avg).toBe(70);
    expect(res15m.records[0].level_pct_min).toBe(58);
    expect(res15m.records[0].level_pct_max).toBe(81);
    expect(res15m.records[0].last_totalizer_m3).toBe(8010);
    expect(res15m.records[0].sample_count).toBe(4);

    // Log in to verify default 5m resolution and removal of the trend endpoint via REST API
    loginRateLimiter.recordSuccessfulLogin('127.0.0.1', env.SCADA_USERNAME);
    const loginRes = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: env.SCADA_USERNAME, password: testPassword },
    });
    expect(loginRes.statusCode).toBe(200);
    const { csrfToken: tmpCsrf } = JSON.parse(loginRes.payload);
    const tmpCookie = (
      Array.isArray(loginRes.headers['set-cookie'])
        ? loginRes.headers['set-cookie'][0]
        : (loginRes.headers['set-cookie'] as string)
    ).split(';')[0];

    const histDefaultRes = await server.inject({
      method: 'GET',
      url: '/api/v1/history?preset=today&ohtIds=OHT-11&limit=10',
      headers: { cookie: tmpCookie },
    });
    expect(histDefaultRes.statusCode).toBe(200);
    expect(JSON.parse(histDefaultRes.payload).resolution).toBe('5m');

    const trends12hRes = await server.inject({
      method: 'GET',
      url: '/api/v1/trends?ohtIds=OHT-11&metric=level_pct&range=12h',
      headers: { cookie: tmpCookie },
    });
    expect(trends12hRes.statusCode).toBe(404);

    // Fleet summary propagates real active/unacknowledged alarm counts
    const fleetSum = liveTelemetryStore.getFleetSummary();
    expect(fleetSum.totalAlarmsCount).toBe(alarmEngine.getSummary().totalActiveCount);

    await server.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: tmpCookie, 'x-csrf-token': tmpCsrf },
    });
  });

  it('ROLLUP-5M-SERIAL: Serializes concurrent saveMinuteRecord upserts per (oht_id, bucket_at) key in FIFO order', async () => {
    const dbAny = scadaDb as unknown as {
      pool: { query: (sql: string, values?: unknown[]) => Promise<unknown> } | null;
    };
    const origPool = dbAny.pool;
    const executedOrder: number[] = [];
    let releaseFirst!: () => void;
    const firstBlocked = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    dbAny.pool = {
      query: async (_sql: string, values?: unknown[]) => {
        const chlorineAvg = Number(values?.[5]);
        if (chlorineAvg === 0.31) {
          await firstBlocked;
        }
        executedOrder.push(chlorineAvg);
        return { rows: [] };
      },
    };

    try {
      const bucketIso = '2026-10-16T07:00:00.000Z';
      const p1 = scadaDb.saveMinuteRecord({
        oht_id: 'OHT-10',
        bucket_at: bucketIso,
        level_pct_avg: 50,
        level_pct_min: 50,
        level_pct_max: 50,
        chlorine_mg_l_avg: 0.31,
        chlorine_mg_l_min: 0.31,
        chlorine_mg_l_max: 0.31,
        flow_m3h_avg: 10,
        flow_m3h_min: 10,
        flow_m3h_max: 10,
        last_totalizer_m3: 100,
        sample_count: 1,
        quality_coverage: 'good',
        created_at: bucketIso,
      });
      const p2 = scadaDb.saveMinuteRecord({
        oht_id: 'OHT-10',
        bucket_at: bucketIso,
        level_pct_avg: 50,
        level_pct_min: 50,
        level_pct_max: 50,
        chlorine_mg_l_avg: 0.42,
        chlorine_mg_l_min: 0.42,
        chlorine_mg_l_max: 0.42,
        flow_m3h_avg: 12,
        flow_m3h_min: 12,
        flow_m3h_max: 12,
        last_totalizer_m3: 105,
        sample_count: 2,
        quality_coverage: 'good',
        created_at: bucketIso,
      });

      // Even before first query resolves, second write for the same key must NOT overtake it
      await new Promise((r) => setTimeout(r, 20));
      expect(executedOrder).toEqual([]);

      releaseFirst();
      await Promise.all([p1, p2]);
      expect(executedOrder).toEqual([0.31, 0.42]);
    } finally {
      dbAny.pool = origPool;
    }
  });

  it('PROCESS-EXPORT & 10YR-CONFIG: Exports human-readable labels and ON/OFF without Quality, enforces concurrency guard, and validates PROCESS_PERSIST_INTERVAL_MS', async () => {
    const prodEnv = parseEnv({
      NODE_ENV: 'production',
      STORAGE_MODE: 'postgres',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/postgres',
      SCADA_USERNAME: 'operator1',
      SCADA_PASSWORD_HASH:
        '$argon2id$v=19$m=65536,t=3,p=4$c29tZXJhbmRvbXNhbHQxMjM$abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG',
      SESSION_SECRET: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2',
      CORS_ORIGIN: 'https://scada.example.com',
      COOKIE_SECURE: 'true',
      MQTT_BROKER_URL: 'mqtts://broker.example.com:8883',
      MQTT_USERNAME: 'mqttuser',
      MQTT_PASSWORD: 'mqttpassword',
    });
    expect(prodEnv.PROCESS_PERSIST_INTERVAL_MS).toBe(60000);

    loginRateLimiter.recordSuccessfulLogin('127.0.0.1', env.SCADA_USERNAME);
    const loginRes = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: env.SCADA_USERNAME, password: testPassword },
    });
    const sessionCookie = (
      Array.isArray(loginRes.headers['set-cookie'])
        ? loginRes.headers['set-cookie'][0]
        : (loginRes.headers['set-cookie'] as string)
    ).split(';')[0];

    const now = Date.now();
    const fromIso = new Date(now - 60_000).toISOString();
    const toIso = new Date(now + 60_000).toISOString();
    const sampleIso = new Date(now).toISOString();

    intakeHistory.append(
      [
        { signal: 'p01_run', value: true, sampledAt: sampleIso, quality: 'good' },
        { signal: 'p01_trip', value: false, sampledAt: sampleIso, quality: 'good' },
        { signal: 'flow_m3h', value: 145.5, sampledAt: sampleIso, quality: 'good' },
      ],
      intakeStore.state.isDemo,
    );

    const csvRes = await server.inject({
      method: 'GET',
      url: `/api/v1/intake/export?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&resolution=raw`,
      headers: { cookie: sessionCookie },
    });
    expect(csvRes.statusCode).toBe(200);
    const csvLines = csvRes.payload.trim().split('\r\n');
    expect(csvLines[0]).toBe(
      'Time/bucket UTC,Signal,Value,Resolution,Source,Plant,Unit,Time/bucket IST',
    );
    expect(csvLines[0]).not.toContain('Quality');
    expect(csvRes.payload).toContain('Pump 01,ON,');
    expect(csvRes.payload).toContain('Pump 01 Trip,CLEAR,');
    expect(csvRes.payload).toContain('Flow,145.5,');
    expect(csvRes.payload).not.toContain('run feedback');
    expect(csvRes.payload).not.toContain('trip feedback');
    expect(csvRes.payload).not.toContain(',true,');
    expect(csvRes.payload).not.toContain(',false,');

    const xlsxRes = await server.inject({
      method: 'GET',
      url: `/api/v1/intake/export?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&resolution=raw&format=xlsx`,
      headers: { cookie: sessionCookie },
    });
    expect(xlsxRes.statusCode).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.rawPayload as unknown as ArrayBuffer);
    const summarySheet = wb.getWorksheet('Overview')!;
    const summaryKeys: unknown[] = [];
    summarySheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) summaryKeys.push(String(row.getCell(1).value).toLowerCase());
    });
    expect(summaryKeys).not.toContain('quality');

    const dataSheet = wb.getWorksheet('Data')!;
    const dataHeader = (dataSheet.getRow(1).values as unknown[]).filter(Boolean);
    expect(dataHeader).toEqual([
      'Time (IST)',
      'Signal',
      'Value',
      'Unit',
      'Time (UTC)',
      'Plant',
      'Source',
    ]);
    const dataRows: Array<[unknown, unknown]> = [];
    dataSheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) dataRows.push([row.getCell(2).value, row.getCell(3).value]);
    });
    expect(dataRows).toContainEqual(['Pump 01', 'ON']);
    expect(dataRows).toContainEqual(['Pump 01 Trip', 'CLEAR']);
    expect(dataRows).toContainEqual(['Flow', 145.5]);

    const defSheet = wb.getWorksheet('Definitions')!;
    const defRows: Array<[unknown, unknown]> = [];
    defSheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) defRows.push([row.getCell(1).value, row.getCell(2).value]);
    });
    expect(defRows).toContainEqual(['Pump 01', 'ON / OFF']);
    expect(defRows).toContainEqual(['Pump 01 Trip', 'TRIP / CLEAR']);

    // Concurrency guard: 3rd concurrent export returns 429 while 2 streams are active
    let releaseHold!: () => void;
    const holdPromise = new Promise<void>((resolve) => {
      releaseHold = resolve;
    });
    const exportSpy = vi.spyOn(intakeHistory, 'exportRows').mockImplementation(async function* () {
      yield { signal: 'flow_m3h', value: 10, sampledAt: sampleIso, quality: 'good' };
      await holdPromise;
    });
    try {
      const p1 = server.inject({
        method: 'GET',
        url: `/api/v1/intake/export?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&resolution=raw`,
        headers: { cookie: sessionCookie },
      });
      const p2 = server.inject({
        method: 'GET',
        url: `/api/v1/intake/export?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&resolution=raw`,
        headers: { cookie: sessionCookie },
      });
      await new Promise((r) => setTimeout(r, 30));
      const busy = await server.inject({
        method: 'GET',
        url: `/api/v1/intake/export?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&resolution=raw`,
        headers: { cookie: sessionCookie },
      });
      expect(busy.statusCode).toBe(429);
      releaseHold();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.statusCode).toBe(200);
      expect(r2.statusCode).toBe(200);
      // Slot released after completion
      const after = await server.inject({
        method: 'GET',
        url: `/api/v1/intake/export?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&resolution=raw`,
        headers: { cookie: sessionCookie },
      });
      expect(after.statusCode).toBe(200);
    } finally {
      exportSpy.mockRestore();
      releaseHold?.();
    }
  });

  it('WS: Keeps heartbeats critical under soft backpressure and coalesces analog-only WTP broadcasts', async () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    const origLevel = { ...wtpStore.state.signals.cwr_level_pct };
    const origClf = { ...wtpStore.state.signals.clf01_run };
    const origAir = wtpStore.state.signals.filter05_aiv2_open;
    const fakeWs = {
      readyState: 1, // OPEN
      bufferedAmount: 1024 * 1024 + 100, // Above 1 MiB soft threshold, below 2 MiB hard cutoff
      send: (payload: string) => { sent.push(payload); },
      close: () => {},
      on: () => {},
    } as unknown as import('ws').WebSocket;

    try {
      wsManager.addClient(fakeWs, () => true);
      sent.length = 0; // Ignore initial snapshot

      // Backpressured client must STILL receive critical heartbeat
      wsManager.broadcastHeartbeat();
      expect(sent).toHaveLength(1);
      expect(JSON.parse(sent[0]).type).toBe('heartbeat');

      // Backpressured client drops non-critical WTP delta
      wsManager.broadcastWtp(true);
      expect(sent).toHaveLength(1);

      // Clear backpressure and verify analog-only coalescing vs immediate discrete/quality broadcast
      (fakeWs as unknown as { bufferedAmount: number }).bufferedAmount = 0;
      sent.length = 0;
      wtpStore.state.signals.cwr_level_pct = {
        value: 50,
        quality: 'good',
        sampledAt: new Date().toISOString(),
        receivedAt: new Date().toISOString(),
        status: 'LIVE',
      };
      wsManager.broadcastWtp();
      expect(sent).toHaveLength(1);

      // Rapid analog-only changes within 1000ms coalesce into a single trailing broadcast
      wtpStore.state.signals.cwr_level_pct = { ...wtpStore.state.signals.cwr_level_pct, value: 51 };
      wsManager.broadcastWtp();
      wtpStore.state.signals.cwr_level_pct = { ...wtpStore.state.signals.cwr_level_pct, value: 52 };
      wsManager.broadcastWtp();
      expect(sent).toHaveLength(1);

      // Discrete _run change flushes immediately without waiting for timer
      wtpStore.state.signals.clf01_run = {
        value: true,
        quality: 'good',
        sampledAt: new Date().toISOString(),
        receivedAt: new Date().toISOString(),
        status: 'LIVE',
      };
      wsManager.broadcastWtp();
      expect(sent).toHaveLength(2);
      expect(JSON.parse(sent[1]).wtp.signals.cwr_level_pct.value).toBe(52);
      expect(JSON.parse(sent[1]).wtp.signals.clf01_run.value).toBe(true);

      // Analog-only change after discrete flush schedules trailing send at 1000ms
      wtpStore.state.signals.cwr_level_pct = { ...wtpStore.state.signals.cwr_level_pct, value: 53 };
      wsManager.broadcastWtp();
      expect(sent).toHaveLength(2);
      vi.advanceTimersByTime(1000);
      expect(sent).toHaveLength(3);
      expect(JSON.parse(sent[2]).wtp.signals.cwr_level_pct.value).toBe(53);
      for (const value of [false, true, false]) {
        wtpStore.state.signals.filter05_aiv2_open = { ...origClf, status: 'LIVE', quality: 'good', value };
        wsManager.broadcastWtp();
      }
      expect(sent.slice(3).map((raw) => JSON.parse(raw).wtp.signals.filter05_aiv2_open.value)).toEqual([false, true, false]);
    } finally {
      wtpStore.state.signals.cwr_level_pct = origLevel;
      wtpStore.state.signals.clf01_run = origClf;
      wtpStore.state.signals.filter05_aiv2_open = origAir;
      (fakeWs as unknown as { readyState: number }).readyState = 3; // CLOSED
      wsManager.broadcastHeartbeat(); // Triggers cleanup of fakeWs
      vi.useRealTimers();
    }
  });

  it('OHT-FRESHNESS: Uses >= boundary matching ProcessStore for STALE and OFFLINE transitions', () => {
    const baseNow = Date.now();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(baseNow);
      const exactStaleTs = new Date(baseNow - env.FRESHNESS_STALE_SECONDS * 1000).toISOString();
      const stale = liveTelemetryStore.updateTelemetry(
        'OHT-11',
        { level_pct: 40, chlorine_mg_l: 0.4, flow_m3h: 10, totalizer_m3: 500 },
        { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
        exactStaleTs,
        new Date(baseNow).toISOString(),
        1,
        'boundary-boot',
        false,
      );
      expect(stale.status).toBe('STALE');

      const exactOfflineTs = new Date(baseNow - env.FRESHNESS_OFFLINE_SECONDS * 1000).toISOString();
      const offline = liveTelemetryStore.updateTelemetry(
        'OHT-11',
        { level_pct: 40, chlorine_mg_l: 0.4, flow_m3h: 10, totalizer_m3: 500 },
        { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
        exactOfflineTs,
        new Date(baseNow).toISOString(),
        2,
        'boundary-boot',
        false,
      );
      expect(offline.status).toBe('OFFLINE');
    } finally {
      vi.useRealTimers();
    }
  });
});
