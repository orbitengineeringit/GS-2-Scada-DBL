import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import cookie from '@fastify/cookie';
import WebSocket from 'ws';
import { buildServer } from './server.js';
import { env, parseEnv } from './config/env.js';
import { hashPassword, verifyPassword, isValidArgon2idHash } from './auth/password.js';
import { sessionStore } from './auth/session.js';
import { scadaDb } from './storage/db.js';
import { loginRateLimiter } from './auth/rateLimiter.js';
import { exportWorker } from './exports/exportWorker.js';

describe('Security & Access Control Verification', () => {
  let server: FastifyInstance;
  let validAuthCookie = '';
  let validCsrfToken = '';
  let testPassword = '';
  let testHash = '';

  const origUsername = env.SCADA_USERNAME;
  const origHash = env.SCADA_PASSWORD_HASH;
  const origCorsOrigin = env.CORS_ORIGIN;

  beforeAll(async () => {
    testPassword = `TestOp-${crypto.randomBytes(8).toString('hex')}!1`;
    testHash = await hashPassword(testPassword);

    env.SCADA_USERNAME = 'qa_test_admin';
    env.SCADA_PASSWORD_HASH = testHash;
    env.CORS_ORIGIN = 'http://localhost:5173';

    server = await buildServer();
    await server.ready();

    const loginRes = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: env.SCADA_USERNAME,
        password: testPassword,
      },
    });

    expect(loginRes.statusCode).toBe(200);
    const body = JSON.parse(loginRes.payload);
    validCsrfToken = body.csrfToken;

    const setCookies = loginRes.headers['set-cookie'];
    const rawCookie = Array.isArray(setCookies) ? setCookies[0] : (setCookies as string);
    validAuthCookie = rawCookie.split(';')[0];
  });

  afterAll(async () => {
    env.SCADA_USERNAME = origUsername;
    env.SCADA_PASSWORD_HASH = origHash;
    env.CORS_ORIGIN = origCorsOrigin;
    await server.close();
  });

  describe('1. Argon2id Verification & Backdoor Removal', () => {
    it('verifies generated Argon2id hash and rejects wrong passwords', async () => {
      expect(isValidArgon2idHash(testHash)).toBe(true);
      expect(await verifyPassword(testPassword, testHash)).toBe(true);
      expect(await verifyPassword('WrongPassword123!', testHash)).toBe(false);
    });

    it('fails closed on placeholder .env.example hash', async () => {
      const placeholderHash =
        '$argon2id$v=19$m=65536,t=3,p=4$dGVzdHNhbHR2YWx1ZQ$o7T8q6N08E4J4c5O6n7M8s9D0e1F2a3B4c5D6e7F8g';
      expect(isValidArgon2idHash(placeholderHash)).toBe(false);
      expect(await verifyPassword('Gandhisagar@2026', placeholderHash)).toBe(false);
    });

    it('rejects legacy hardcoded backdoor accounts and weak passwords without leaking attemptsLeft', async () => {
      const legacyAttempts = [
        ['Admin_gandhisagar', 'gandhisagar@1122'],
        ['AdminGS2', 'GS2@dbl'],
        ['AdminGS2', 'GS2'],
        ['dbl_operator', 'Gandhisagar@2026'],
      ] as const;

      for (const [u, p] of legacyAttempts) {
        const res = await server.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { username: u, password: p },
        });
        expect(res.statusCode).toBe(401);
        const body = JSON.parse(res.payload);
        expect(body.code).toBe('INVALID_CREDENTIALS');
        expect(body.attemptsLeft).toBeUndefined();
      }
      loginRateLimiter.recordSuccessfulLogin('127.0.0.1');
    });

    it('rejects whitespace-padded passwords (no .trim() password coercion)', async () => {
      const res = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          username: env.SCADA_USERNAME,
          password: ` ${testPassword} `,
        },
      });
      expect(res.statusCode).toBe(401);
      loginRateLimiter.recordSuccessfulLogin('127.0.0.1', env.SCADA_USERNAME);
    });
  });

  describe('2. Signed Session Cookies & User-Agent Binding', () => {
    it('issues HMAC-signed HttpOnly cookie and authenticates /api/v1/auth/session', async () => {
      const cookieVal = validAuthCookie.replace('dbl_scada_session=', '');
      expect(cookieVal).toContain('.');

      const res = await server.inject({
        method: 'GET',
        url: '/api/v1/auth/session',
        headers: { cookie: validAuthCookie },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.authenticated).toBe(true);
      expect(body.user.username).toBe(env.SCADA_USERNAME);
      expect(body.csrfToken).toBe(validCsrfToken);
    });

    it('rejects tampered and unsigned session cookies fail-closed', async () => {
      const tamperedRes = await server.inject({
        method: 'GET',
        url: '/api/v1/auth/session',
        headers: { cookie: validAuthCookie + 'tampered' },
      });
      expect(JSON.parse(tamperedRes.payload).authenticated).toBe(false);

      const unsignedRes = await server.inject({
        method: 'GET',
        url: '/api/v1/ohts',
        headers: { cookie: `dbl_scada_session=${'a'.repeat(64)}` },
      });
      expect(unsignedRes.statusCode).toBe(401);

      // Direct sessionStore.getSession must also reject raw unsigned IDs
      const created = sessionStore.createSession('u', 'operator', 'Op', '127.0.0.1', 'lightMyRequest');
      expect(sessionStore.getSession(created.sessionId)).toBeNull();
      sessionStore.destroySessionById(created.sessionId);
    });

    it('rejects session replay from a different User-Agent', async () => {
      const res = await server.inject({
        method: 'GET',
        url: '/api/v1/ohts',
        headers: {
          cookie: validAuthCookie,
          'user-agent': 'DifferentAttackerBrowser/9.0',
        },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('3. CSRF Protection, RBAC & Export IDOR Prevention', () => {
    it('rejects POST /exports, POST /alarms/:id/ack, and POST /auth/logout without CSRF', async () => {
      const exportNoCsrf = await server.inject({
        method: 'POST',
        url: '/api/v1/exports',
        headers: { cookie: validAuthCookie },
        payload: { format: 'csv', query: { preset: 'today', resolution: '1m' } },
      });
      expect(exportNoCsrf.statusCode).toBe(403);

      const exportBadCsrf = await server.inject({
        method: 'POST',
        url: '/api/v1/exports',
        headers: { cookie: validAuthCookie, 'x-csrf-token': 'forged-csrf-token' },
        payload: { format: 'csv', query: { preset: 'today', resolution: '1m' } },
      });
      expect(exportBadCsrf.statusCode).toBe(403);

      const ackNoCsrf = await server.inject({
        method: 'POST',
        url: `/api/v1/alarms/${crypto.randomUUID()}/ack`,
        headers: { cookie: validAuthCookie },
        payload: { note: 'Ack attempt' },
      });
      expect(ackNoCsrf.statusCode).toBe(403);

      const logoutNoCsrf = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { cookie: validAuthCookie },
      });
      expect(logoutNoCsrf.statusCode).toBe(403);
    });

    it('enforces RBAC: rejects viewer role on alarm ack and export creation/download (403)', async () => {
      const viewerSession = sessionStore.createSession(
        'readonly_viewer',
        'viewer',
        'Viewer',
        '127.0.0.1',
        'lightMyRequest'
      );
      const viewerCookie = `dbl_scada_session=${cookie.sign(viewerSession.sessionId, env.SESSION_SECRET)}`;

      const viewerExport = await server.inject({
        method: 'POST',
        url: '/api/v1/exports',
        headers: {
          cookie: viewerCookie,
          'x-csrf-token': viewerSession.csrfToken,
        },
        payload: { format: 'csv', query: { preset: 'today', resolution: '1m' } },
      });
      expect(viewerExport.statusCode).toBe(403);

      const viewerAck = await server.inject({
        method: 'POST',
        url: `/api/v1/alarms/${crypto.randomUUID()}/ack`,
        headers: {
          cookie: viewerCookie,
          'x-csrf-token': viewerSession.csrfToken,
        },
        payload: { note: 'viewer ack' },
      });
      expect(viewerAck.statusCode).toBe(403);

      const viewerBulkAck = await server.inject({
        method: 'POST',
        url: '/api/v1/alarms/ack-bulk',
        headers: {
          cookie: viewerCookie,
          'x-csrf-token': viewerSession.csrfToken,
        },
        payload: { note: 'viewer bulk ack' },
      });
      expect(viewerBulkAck.statusCode).toBe(403);

      sessionStore.destroySessionById(viewerSession.sessionId);
    });

    it('enforces Export IDOR protection across sessions and validates UUID params (400)', async () => {
      const createRes = await server.inject({
        method: 'POST',
        url: '/api/v1/exports',
        headers: {
          cookie: validAuthCookie,
          'x-csrf-token': validCsrfToken,
        },
        payload: { format: 'csv', query: { preset: 'today', resolution: '1m' } },
      });
      expect(createRes.statusCode).toBe(202);
      const job = JSON.parse(createRes.payload);

      // Invalid UUID param -> 400
      const badIdRes = await server.inject({
        method: 'GET',
        url: '/api/v1/exports/not-a-uuid',
        headers: { cookie: validAuthCookie },
      });
      expect(badIdRes.statusCode).toBe(400);

      // Second session with SAME username cannot access first session's export -> 403 IDOR guard
      const secondSession = sessionStore.createSession(
        env.SCADA_USERNAME,
        'admin',
        'Second Session',
        '127.0.0.1',
        'lightMyRequest'
      );
      const secondCookie = `dbl_scada_session=${cookie.sign(secondSession.sessionId, env.SESSION_SECRET)}`;

      const idorStatus = await server.inject({
        method: 'GET',
        url: `/api/v1/exports/${job.id}`,
        headers: { cookie: secondCookie },
      });
      expect(idorStatus.statusCode).toBe(403);

      const idorDownload = await server.inject({
        method: 'GET',
        url: `/api/v1/exports/${job.id}/file`,
        headers: { cookie: secondCookie },
      });
      expect(idorDownload.statusCode).toBe(403);

      sessionStore.destroySessionById(secondSession.sessionId);
    });

    it('sanitizes malicious filename preventing directory traversal in getFilePath', () => {
      const maliciousId = 'malicious-job-id';
      exportWorker.jobs.set(maliciousId, {
        id: maliciousId,
        status: 'COMPLETED',
        format: 'csv',
        filename: '../../../../etc/passwd',
        totalRows: 1,
        processedRows: 1,
        progressPercent: 100,
        downloadUrl: `/api/v1/exports/${maliciousId}/file`,
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        errorMessage: null,
      });

      expect(exportWorker.getFilePath(maliciousId)).toBeNull();
      exportWorker.jobs.delete(maliciousId);
    });
  });

  describe('4. CORS Allowlist, Security Headers, Body Limits & Production Env Gates', () => {
    it('sets security headers and rejects disallowed Origin headers', async () => {
      const okRes = await server.inject({
        method: 'GET',
        url: '/api/v1/project',
      });
      expect(okRes.statusCode).toBe(200);
      expect(okRes.headers['x-content-type-options']).toBe('nosniff');
      expect(okRes.headers['x-frame-options']).toBe('DENY');
      expect(okRes.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(String(okRes.headers['content-security-policy'])).toContain("frame-ancestors 'none'");

      const evilRes = await server.inject({
        method: 'GET',
        url: '/api/v1/project',
        headers: { origin: 'https://evil-attacker.example.com' },
      });
      expect(evilRes.statusCode).toBe(403);
      expect(evilRes.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('enforces 1 MiB body limit (413) and sanitized error responses', async () => {
      const oversizedPayload = JSON.stringify({ pad: 'x'.repeat(1_100_000) });
      const res = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'content-type': 'application/json' },
        payload: oversizedPayload,
      });
      expect(res.statusCode).toBe(413);
      expect(res.payload).not.toContain('Error:');
      expect(res.payload).not.toContain('node_modules');
    });

    it('fails closed in production parseEnv for weak secrets, public HiveMQ, or COOKIE_SECURE=false', () => {
      const validProdBase = {
        NODE_ENV: 'production',
        SESSION_SECRET: 'a9f4c2e8b71d60349e8a2f5b1c7d4e6a9f4c2e8b71d60349e8a2f5b1c7d4e6a1',
        SCADA_USERNAME: 'prod_scada_op',
        SCADA_PASSWORD_HASH: testHash,
        CORS_ORIGIN: 'https://scada.dbl-gandhisagar.in',
        COOKIE_SECURE: 'true',
        MQTT_BROKER_URL: 'mqtts://broker.dbl-gandhisagar.in:8883',
        MQTT_ALLOW_INSECURE_PROTOTYPE: 'false',
        MQTT_USERNAME: 'reader', MQTT_PASSWORD: 'unit-test-only',
        STORAGE_MODE: 'postgres', DATABASE_URL: 'postgres://localhost/db',
      };

      for (const overrides of [
        { STORAGE_MODE: 'memory' }, { MQTT_PASSWORD: '' }, { MQTT_USERNAME: '' },
        { DATABASE_SSL_REJECT_UNAUTHORIZED: 'false' },
        { DATABASE_URL: 'postgres://db.internal/db?sslmode=disable' },
        { CORS_ORIGIN: 'http://scada.dbl-gandhisagar.in' },
      ]) expect(() => parseEnv({ ...validProdBase, ...overrides })).toThrow();
      const parsed = parseEnv(validProdBase);
      expect(parsed.COOKIE_SECURE).toBe(true);
      expect(parsed.MQTT_ALLOW_INSECURE_PROTOTYPE).toBe(false);
      expect(parsed.TRUST_PROXY_LOOPBACK).toBe(false);
      expect(parsed.MQTT_OHT09_TOPIC).toBe('dbl/oht/n28/ratanpura');
      expect(parsed.OHT09_LT_MODE).toBe('inverted_pct');
      expect(parsed.OHT09_TOTALIZER_MULTIPLIER).toBe(1);

      const proxyParsed = parseEnv({
        ...validProdBase,
        TRUST_PROXY_LOOPBACK: 'true',
        MQTT_CA_FILE: '/etc/mosquitto/ca/ca.crt',
      });
      expect(proxyParsed.TRUST_PROXY_LOOPBACK).toBe(true);
      expect(proxyParsed.MQTT_CA_FILE).toBe('/etc/mosquitto/ca/ca.crt');

      // Boolean "false" string must parse to false, not true
      const devFalse = parseEnv({
        NODE_ENV: 'development',
        COOKIE_SECURE: 'false',
        ENABLE_DEMO_SIMULATOR: 'false',
      });
      expect(devFalse.COOKIE_SECURE).toBe(false);
      expect(devFalse.ENABLE_DEMO_SIMULATOR).toBe(false);

      expect(() => parseEnv({ ...validProdBase, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
      expect(() =>
        parseEnv({ ...validProdBase, MQTT_BROKER_URL: 'mqtt://broker.hivemq.com:1883' })
      ).toThrow(/MQTT_BROKER_URL/);
      expect(() =>
        parseEnv({
          ...validProdBase,
          SCADA_PASSWORD_HASH:
            '$argon2id$v=19$m=65536,t=3,p=4$dGVzdHNhbHR2YWx1ZQ$o7T8q6N08E4J4c5O6n7M8s9D0e1F2a3B4c5D6e7F8g',
        })
      ).toThrow(/SCADA_PASSWORD_HASH/);
      expect(() => parseEnv({ ...validProdBase, CORS_ORIGIN: '*' })).toThrow(/CORS_ORIGIN/);
    });
  });

  describe('5. Rate Limiting Lockout', () => {
    it('locks out IP after exceeding configured failed attempts', async () => {
      const testIp = '198.51.100.77';
      loginRateLimiter.recordSuccessfulLogin(testIp);
      for (let i = 0; i < env.RATE_LIMIT_MAX_ATTEMPTS; i += 1) {
        loginRateLimiter.recordFailedAttempt(testIp);
      }
      const lockStatus = loginRateLimiter.isLocked(testIp);
      expect(lockStatus.locked).toBe(true);
      expect(lockStatus.remainingSeconds).toBeGreaterThan(0);
      loginRateLimiter.recordSuccessfulLogin(testIp);
    });
  });

  describe('6. WebSocket 4401 Auth Close Code', () => {
    it('stops authorizing a socket after logout or idle expiry despite recurring gateway checks', () => {
      vi.useFakeTimers();
      try {
        const issue = () => sessionStore.createSession('qa', 'viewer', 'QA', '127.0.0.1', 'test');
        const a = issue();
        const active = sessionStore.monitorSession(a.sessionId);
        expect(active()).toBe(true);
        sessionStore.destroySessionById(a.sessionId);
        expect(active()).toBe(false);
        const b = issue();
        const idle = sessionStore.monitorSession(b.sessionId);
        vi.setSystemTime(Date.now() + 60 * 60_000);
        expect(idle()).toBe(true);
        vi.setSystemTime(Date.now() + 60 * 60_000 + 1);
        expect(idle()).toBe(false);
        sessionStore.destroySessionById(b.sessionId);
      } finally {
        vi.useRealTimers();
      }
    });
    it('closes unauthenticated /api/v1/live WS upgrade with 4401 while keeping plain HTTP GET as 401', async () => {
      const httpRes = await server.inject({
        method: 'GET',
        url: '/api/v1/live',
      });
      expect(httpRes.statusCode).toBe(401);

      const address = await server.listen({ port: 0, host: '127.0.0.1' });
      const wsUrl = address.replace(/^http/, 'ws') + '/api/v1/live';

      const closeCode = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('WS close timeout')), 3000);
        const ws = new WebSocket(wsUrl, {
          headers: { origin: 'http://localhost:5173' },
        });
        ws.on('close', (code) => {
          clearTimeout(timer);
          resolve(code);
        });
        ws.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      expect(closeCode).toBe(4401);
    });

    it('ensureSessionTable recovers from concurrent 23505 race when table exists', async () => {
      const dbAny = scadaDb as unknown as {
        pool: { query: (sql: string) => Promise<{ rows: Array<Record<string, unknown>> }> } | null;
        sessionTableReady: Promise<boolean> | null;
      };
      const origPool = dbAny.pool;
      const origReady = dbAny.sessionTableReady;

      try {
        dbAny.sessionTableReady = null;
        dbAny.pool = {
          query: async (sql: string) => {
            if (sql.includes('CREATE TABLE IF NOT EXISTS scada_sessions')) {
              const err = Object.assign(
                new Error('duplicate key value violates unique constraint "pg_type_typname_nsp_index"'),
                { code: '23505' }
              );
              throw err;
            }
            if (sql.includes("to_regclass('public.scada_sessions')")) {
              return { rows: [{ tbl: 'scada_sessions' }] };
            }
            return { rows: [] };
          },
        };

        const ready = await scadaDb.ensureSessionTable();
        expect(ready).toBe(true);
      } finally {
        dbAny.pool = origPool;
        dbAny.sessionTableReady = origReady;
      }
    });
  });
});
