import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import ExcelJS from 'exceljs';
import { buildServer } from './server.js';
import { env, parseEnv } from './config/env.js';
import { hashPassword } from './auth/password.js';
import { sessionStore } from './auth/session.js';
import { auditService } from './auth/audit.js';
import { scadaDb } from './storage/db.js';
import { intakeHistory, wtpHistory, ipsHistory } from './history/intakeHistory.js';
import {
  buildEmailReport,
  computeNextRunAt,
  computeReportWindow,
} from './email/reportEmailBuilder.js';
import {
  redactSmtpSecrets,
  sanitizeAttachmentFilename,
  sanitizeHeaderValue,
  sendSmtpMail,
  type SmtpMessage,
} from './email/smtpClient.js';
import { reportEmailService } from './email/reportEmailService.js';
import { reportEmailStore } from './email/reportEmailStore.js';

interface MockSmtpExchange {
  commands: string[];
  rawData: string;
  rcptTo: string[];
  authBeforeStartTls: boolean;
  startTlsCount: number;
}

async function startMockSmtpServer(options: {
  advertiseStartTls?: boolean;
  authMode?: 'plain' | 'login-only' | 'reject-auth';
  stallAfterGreeting?: boolean;
  multiLineEhlo?: boolean;
}): Promise<{
  port: number;
  exchanges: MockSmtpExchange[];
  close: () => Promise<void>;
}> {
  const exchanges: MockSmtpExchange[] = [];
  const sockets = new Set<net.Socket>();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));

    const exchange: MockSmtpExchange = {
      commands: [],
      rawData: '',
      rcptTo: [],
      authBeforeStartTls: false,
      startTlsCount: 0,
    };
    exchanges.push(exchange);

    let buffer = '';
    let inData = false;
    let tlsUpgraded = false;
    let authLoginStep: 0 | 1 | 2 = 0;

    socket.write('220 mock.orbit.local ESMTP ready\r\n');
    if (options.stallAfterGreeting) return;

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (inData) {
        const endMarker = '\r\n.\r\n';
        const markerIdx = buffer.indexOf(endMarker);
        if (markerIdx !== -1) {
          exchange.rawData += buffer.slice(0, markerIdx + 2);
          buffer = buffer.slice(markerIdx + endMarker.length);
          inData = false;
          socket.write('250 2.0.0 OK queued id=mock-123\r\n');
        }
        return;
      }

      let nl: number;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).replace(/\r$/, '');
        buffer = buffer.slice(nl + 1);
        exchange.commands.push(line);

        if (authLoginStep === 1) {
          authLoginStep = 2;
          socket.write('334 UGFzc3dvcmQ6\r\n');
          continue;
        }
        if (authLoginStep === 2) {
          authLoginStep = 0;
          if (options.authMode === 'reject-auth') {
            socket.write('535 5.7.8 Authentication failed\r\n');
          } else {
            socket.write('235 2.7.0 Authentication successful\r\n');
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO ')) {
          if (options.multiLineEhlo !== false) {
            const caps = ['250-mock.orbit.local'];
            if (options.advertiseStartTls && !tlsUpgraded) {
              caps.push('250-STARTTLS');
            }
            if (options.authMode === 'login-only') {
              caps.push('250-AUTH LOGIN');
            } else {
              caps.push('250-AUTH PLAIN LOGIN');
            }
            caps.push('250 SIZE 26214400');
            socket.write(`${caps.join('\r\n')}\r\n`);
          } else {
            socket.write('250 mock.orbit.local\r\n');
          }
        } else if (upper === 'STARTTLS') {
          exchange.startTlsCount++;
          tlsUpgraded = true;
          socket.write('220 2.0.0 Ready to start TLS\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          if (options.advertiseStartTls && !tlsUpgraded) {
            exchange.authBeforeStartTls = true;
          }
          if (options.authMode === 'login-only') {
            socket.write('504 5.5.4 Unrecognized authentication type\r\n');
          } else if (options.authMode === 'reject-auth') {
            socket.write(`535 5.7.8 Bad credentials echo=${line.split(' ')[2] ?? ''}\r\n`);
          } else {
            socket.write('235 2.7.0 Authentication successful\r\n');
          }
        } else if (upper === 'AUTH LOGIN') {
          if (options.advertiseStartTls && !tlsUpgraded) {
            exchange.authBeforeStartTls = true;
          }
          authLoginStep = 1;
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          socket.write('250 2.1.0 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          const addr = line.slice(line.indexOf('<') + 1, line.indexOf('>'));
          exchange.rcptTo.push(addr);
          socket.write('250 2.1.5 OK\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else {
          socket.write('500 Unknown command\r\n');
        }
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as net.AddressInfo;
  return {
    port: address.port,
    exchanges,
    close: async () => {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function unDotStuff(data: string): string {
  return data
    .split('\r\n')
    .map((line) => (line.startsWith('..') ? line.slice(1) : line))
    .join('\r\n');
}

function extractBase64Attachment(rawMime: string, filename: string): Buffer {
  const marker = `filename="${filename}"\r\n\r\n`;
  const start = rawMime.indexOf(marker);
  if (start === -1) throw new Error(`Attachment ${filename} not found in MIME payload`);
  const bodyStart = start + marker.length;
  const end = rawMime.indexOf('\r\n--', bodyStart);
  const b64 = rawMime.slice(bodyStart, end).replace(/\r\n/g, '');
  return Buffer.from(b64, 'base64');
}

function extractPlainTextPart(rawMime: string): string {
  const marker = 'Content-Type: text/plain; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n';
  const start = rawMime.indexOf(marker);
  if (start === -1) return '';
  const bodyStart = start + marker.length;
  const end = rawMime.indexOf('\r\n--', bodyStart);
  const b64 = (end === -1 ? rawMime.slice(bodyStart) : rawMime.slice(bodyStart, end)).replace(
    /\r\n/g,
    '',
  );
  return Buffer.from(b64, 'base64').toString('utf8');
}

describe('Report Email Backend — Window Math, SMTP Client, Builder, Lock/RBAC & Scheduler', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dbl-email-test-'));
  });

  afterAll(async () => {
    reportEmailService.resetForTests();
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  describe('IST Window & Schedule Math', () => {
    it('computes 24h, 7d, 30d, and peak_hours windows (including overnight wrap and 23->0)', () => {
      // 2026-12-23 06:30:45 UTC = 2026-12-23 12:00:45 IST
      const now = new Date('2026-12-23T06:30:45.000Z');

      const w24 = computeReportWindow('24h', now);
      expect(w24.resolution).toBe('5m');
      expect(w24.wtpResolution).toBe('15m');
      expect(w24.startIst).toBe('2026-12-22 12:00:00');
      expect(w24.endIst).toBe('2026-12-23 12:00:00');

      const w7 = computeReportWindow('7d', now);
      expect(w7.resolution).toBe('1h');
      expect(w7.startIst).toBe('2026-12-16 12:00:00');

      const w30 = computeReportWindow('30d', now);
      expect(w30.resolution).toBe('1d');
      expect(w30.startIst).toBe('2026-11-23 12:00:00');

      const peakNormal = computeReportWindow('peak_hours', now, 6, 10);
      expect(peakNormal.timeOfDayStart).toBe('06:00');
      expect(peakNormal.timeOfDayEnd).toBe('09:59');
      expect(peakNormal.labelIst).toBe('Peak Hours 06:00–10:00 IST');
      expect(peakNormal.wtpResolution).toBe('15m');

      const peakWrap = computeReportWindow('peak_hours', now, 22, 4);
      expect(peakWrap.timeOfDayStart).toBe('22:00');
      expect(peakWrap.timeOfDayEnd).toBe('03:59');
      expect(peakWrap.labelIst).toBe('Peak Hours 22:00–04:00 IST');

      const peakMidnight = computeReportWindow('peak_hours', now, 23, 0);
      expect(peakMidnight.timeOfDayStart).toBe('23:00');
      expect(peakMidnight.timeOfDayEnd).toBe('23:59');
      expect(peakMidnight.labelIst).toBe('Peak Hours 23:00–00:00 IST');
    });

    it('computes nextRunAt accurately in IST for daily, weekly, and monthly (incl. Feb rollover)', () => {
      // 2026-12-23 02:00 UTC = 07:30 IST (Wednesday, day 3)
      const before08 = new Date('2026-12-23T02:00:00.000Z');
      expect(
        computeNextRunAt(
          { cadence: 'daily', sendTimeIst: '08:00', sendDayOfWeek: 1, sendDayOfMonth: 1 },
          before08,
        ).toISOString(),
      ).toBe('2026-12-23T02:30:00.000Z');

      // 2026-12-23 03:00 UTC = 08:30 IST -> advances to Dec 24 08:00 IST (02:30 UTC)
      const after08 = new Date('2026-12-23T03:00:00.000Z');
      expect(
        computeNextRunAt(
          { cadence: 'daily', sendTimeIst: '08:00', sendDayOfWeek: 1, sendDayOfMonth: 1 },
          after08,
        ).toISOString(),
      ).toBe('2026-12-24T02:30:00.000Z');

      // Weekly on same weekday (Wednesday=3) after time -> +7 days (Dec 30 08:00 IST)
      expect(
        computeNextRunAt(
          { cadence: 'weekly', sendTimeIst: '08:00', sendDayOfWeek: 3, sendDayOfMonth: 1 },
          after08,
        ).toISOString(),
      ).toBe('2026-12-30T02:30:00.000Z');

      // Monthly rollover: Jan 31 09:00 IST, day 28 -> Feb 28 08:00 IST (02:30 UTC)
      expect(
        computeNextRunAt(
          { cadence: 'monthly', sendTimeIst: '08:00', sendDayOfWeek: 1, sendDayOfMonth: 28 },
          new Date('2027-01-31T03:30:00.000Z'),
        ).toISOString(),
      ).toBe('2027-02-28T02:30:00.000Z');

      // Feb 28 09:00 IST -> Mar 28 08:00 IST (leap-year safe!)
      expect(
        computeNextRunAt(
          { cadence: 'monthly', sendTimeIst: '08:00', sendDayOfWeek: 1, sendDayOfMonth: 28 },
          new Date('2028-02-28T03:30:00.000Z'),
        ).toISOString(),
      ).toBe('2028-03-28T02:30:00.000Z');
    });
  });

  describe('Env Config Validation', () => {
    it('allows production startup without SMTP_* or REPORT_EMAIL_LOCK_HASH and rejects invalid hash', () => {
      const strongPassHash = '$argon2id$v=19$m=65536,t=3,p=4$c29tZVJhbmRvbVNhbHQxMjM$YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY';
      const prodEnv = parseEnv({
        NODE_ENV: 'production',
        STORAGE_MODE: 'postgres',
        DATABASE_URL: 'postgresql://scada:StrongRandomPass99@db:5432/scada',
        SESSION_SECRET: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4',
        SCADA_USERNAME: 'orbit_ops',
        SCADA_PASSWORD_HASH: strongPassHash,
        CORS_ORIGIN: 'https://scada.orbitengineerings.com',
        COOKIE_SECURE: 'true',
        MQTT_BROKER_URL: 'mqtts://broker.orbitengineerings.com:8883',
        MQTT_USERNAME: 'scada_user',
        MQTT_PASSWORD: 'scada_mqtt_password_value',
      });
      expect(prodEnv.SMTP_PASS).toBe('');
      expect(prodEnv.REPORT_EMAIL_LOCK_HASH).toBe('');
      expect(prodEnv.SMTP_SECURE).toBe(true);
      expect(prodEnv.REPORT_EMAIL_MAX_ATTACHMENT_BYTES).toBe(18874368);

      // Gmail 16-char App Password pasted with spaces is stripped automatically
      const spacedPassEnv = parseEnv({
        NODE_ENV: 'test',
        SMTP_PASS: '  abcd efgh\tijkl\nmnop  ',
      });
      expect(spacedPassEnv.SMTP_PASS).toBe('abcdefghijklmnop');
      expect(parseEnv({ NODE_ENV: 'test', SMTP_PASS: '   ' }).SMTP_PASS).toBe('');

      expect(() =>
        parseEnv({
          NODE_ENV: 'test',
          REPORT_EMAIL_LOCK_HASH: 'not-a-valid-hash',
        }),
      ).toThrow(/REPORT_EMAIL_LOCK_HASH/);
    });
  });

  describe('Zero-Dependency SMTP Client', () => {
    it('handles multi-line EHLO, STARTTLS before AUTH, privacy BCC, dot-stuffing, header sanitization & 140KB streaming attachment', async () => {
      const mock = await startMockSmtpServer({ advertiseStartTls: true, authMode: 'plain' });
      const binaryPath = path.join(tmpDir, 'large-attachment.bin');
      const expectedBytes = crypto.randomBytes(140 * 1024); // > 2 x 57KB chunks
      await fs.promises.writeFile(binaryPath, expectedBytes);

      const secretPass = `AppPass-${crypto.randomBytes(6).toString('hex')}`;
      try {
        const res = await sendSmtpMail(
          {
            host: '127.0.0.1',
            port: mock.port,
            secure: false,
            user: 'noreply.orbitengineeringso@gmail.com',
            pass: secretPass,
            upgradeTls: async (sock) => sock as unknown as tls.TLSSocket,
          },
          {
            from: 'noreply.orbitengineeringso@gmail.com',
            fromName: 'Orbit\r\nBcc:evil@example.com WebSCADA',
            to: ['noreply.orbitengineeringso@gmail.com'],
            bcc: ['client1@example.com', 'client2@example.com'],
            envelopeTo: ['client1@example.com', 'client2@example.com'],
            subject: 'Daily Report\r\nInjected: bad',
            text: 'Line 1\n.DotLine\nLine 3',
            html: '<p>Orbit Report</p>',
            attachments: [
              {
                filename: '../evil"name;report.bin',
                contentType: 'application/octet-stream',
                filePath: binaryPath,
                sizeBytes: expectedBytes.length,
              },
            ],
          },
        );

        expect(res.accepted).toEqual(['client1@example.com', 'client2@example.com']);
        expect(mock.exchanges).toHaveLength(1);
        const ex = mock.exchanges[0];

        expect(ex.startTlsCount).toBe(1);
        expect(ex.authBeforeStartTls).toBe(false);
        expect(ex.rcptTo).toEqual(['client1@example.com', 'client2@example.com']);

        const raw = unDotStuff(ex.rawData);
        // Header sanitization & BCC privacy (no client emails leaked in headers!)
        expect(raw).toContain('To: <noreply.orbitengineeringso@gmail.com>');
        expect(raw).not.toMatch(/^Bcc:/im);
        expect(raw).not.toContain('client1@example.com');
        expect(raw).not.toContain('client2@example.com');
        expect(raw).not.toContain('Subject: Daily Report\r\nInjected:');

        // Plain text dot-line intact
        expect(extractPlainTextPart(raw)).toBe('Line 1\n.DotLine\nLine 3');

        // Streaming attachment decoded byte-for-byte
        const safeName = sanitizeAttachmentFilename('../evil"name;report.bin');
        const decoded = extractBase64Attachment(raw, safeName);
        expect(decoded.equals(expectedBytes)).toBe(true);
      } finally {
        await mock.close();
      }
    });

    it('falls back to AUTH LOGIN, refuses plaintext creds without STARTTLS, redacts passwords & enforces timeouts', async () => {
      const secretPass = 'SuperSecretAppPass!42';

      // 1) Refuses creds over plaintext when STARTTLS is not advertised
      const noTls = await startMockSmtpServer({ advertiseStartTls: false, authMode: 'plain' });
      try {
        await expect(
          sendSmtpMail(
            {
              host: '127.0.0.1',
              port: noTls.port,
              secure: false,
              user: 'sender@example.com',
              pass: secretPass,
            },
            {
              from: 'sender@example.com',
              to: ['dest@example.com'],
              subject: 'Test',
              text: 'Hello',
            },
          ),
        ).rejects.toThrow(/STARTTLS/);
        expect(noTls.exchanges[0].commands.some((c) => c.toUpperCase().startsWith('AUTH'))).toBe(
          false,
        );
      } finally {
        await noTls.close();
      }

      // 2) AUTH LOGIN fallback
      const loginOnly = await startMockSmtpServer({
        advertiseStartTls: true,
        authMode: 'login-only',
      });
      try {
        const res = await sendSmtpMail(
          {
            host: '127.0.0.1',
            port: loginOnly.port,
            secure: false,
            user: 'sender@example.com',
            pass: secretPass,
            upgradeTls: async (sock) => sock as unknown as tls.TLSSocket,
          },
          {
            from: 'sender@example.com',
            to: ['single@example.com'],
            subject: 'Single',
            text: 'Direct To header',
          },
        );
        expect(res.accepted).toEqual(['single@example.com']);
        expect(loginOnly.exchanges[0].rawData).toContain('To: <single@example.com>');
        expect(loginOnly.exchanges[0].commands).toContain('AUTH LOGIN');
      } finally {
        await loginOnly.close();
      }

      // 3) Password & base64 tokens redacted on auth failure
      const badAuth = await startMockSmtpServer({
        advertiseStartTls: true,
        authMode: 'reject-auth',
      });
      try {
        let errMsg = '';
        try {
          await sendSmtpMail(
            {
              host: '127.0.0.1',
              port: badAuth.port,
              secure: false,
              user: 'sender@example.com',
              pass: secretPass,
              upgradeTls: async (sock) => sock as unknown as tls.TLSSocket,
            },
            {
              from: 'sender@example.com',
              to: ['dest@example.com'],
              subject: 'Auth Fail',
              text: 'Test',
            },
          );
        } catch (err) {
          errMsg = err instanceof Error ? err.message : String(err);
        }
        const b64Plain = Buffer.from(`\0sender@example.com\0${secretPass}`, 'utf8').toString(
          'base64',
        );
        expect(errMsg).toContain('535');
        expect(errMsg).not.toContain(secretPass);
        expect(errMsg).not.toContain(b64Plain);
      } finally {
        await badAuth.close();
      }

      // 4) Timeout handling
      const stall = await startMockSmtpServer({ stallAfterGreeting: true });
      try {
        await expect(
          sendSmtpMail(
            {
              host: '127.0.0.1',
              port: stall.port,
              secure: true,
              timeoutMs: 1000,
              socketFactory: async ({ host, port }) =>
                new Promise<net.Socket>((resolve, reject) => {
                  const s = net.createConnection({ host, port });
                  s.once('connect', () => resolve(s));
                  s.once('error', reject);
                }),
            },
            {
              from: 'sender@example.com',
              to: ['dest@example.com'],
              subject: 'Timeout',
              text: 'Test',
            },
          ),
        ).rejects.toThrow(/timed out/i);
      } finally {
        await stall.close();
      }

      // Helpers sanity
      expect(sanitizeHeaderValue('Hello\r\nWorld\x00!')).toBe('Hello  World !');
      expect(redactSmtpSecrets(`err ${secretPass}`, [secretPass])).toBe('err [REDACTED]');
    });

    it('buffers leftover bytes on short non-multiple-of-3 attachment reads without mid-stream base64 padding', async () => {
      const mock = await startMockSmtpServer({ advertiseStartTls: true, authMode: 'plain' });
      const shortChunkSizes = [1, 2, 4, 5, 7, 13, 17, 19, 23, 29, 31, 37, 50];
      const expectedBytes = crypto.randomBytes(shortChunkSizes.reduce((a, b) => a + b, 0));
      const virtualPath = path.join(tmpDir, 'short-read.xlsx');
      const realOpen = fs.promises.open.bind(fs.promises);
      let cursor = 0;
      let chunkIdx = 0;

      const openSpy = vi.spyOn(fs.promises, 'open').mockImplementation(async (...args) => {
        if (args[0] !== virtualPath) {
          return realOpen(...args);
        }
        return {
          read: async (target: Buffer, offset: number, length: number) => {
            if (cursor >= expectedBytes.length) {
              return { bytesRead: 0, buffer: target };
            }
            const maxChunk = shortChunkSizes[chunkIdx++] ?? length;
            const take = Math.min(maxChunk, length, expectedBytes.length - cursor);
            expectedBytes.copy(target, offset, cursor, cursor + take);
            cursor += take;
            return { bytesRead: take, buffer: target };
          },
          close: async () => {},
        } as unknown as fs.promises.FileHandle;
      });

      try {
        await sendSmtpMail(
          {
            host: '127.0.0.1',
            port: mock.port,
            secure: false,
            user: 'sender@example.com',
            pass: 'ShortReadPass123',
            upgradeTls: async (sock) => sock as unknown as tls.TLSSocket,
          },
          {
            from: 'sender@example.com',
            to: ['dest@example.com'],
            subject: 'Short Read Test',
            text: 'Attachment follows',
            attachments: [
              {
                filename: 'short-read.xlsx',
                contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                filePath: virtualPath,
                sizeBytes: expectedBytes.length,
              },
            ],
          },
        );

        const raw = unDotStuff(mock.exchanges[0].rawData);
        const marker = 'filename="short-read.xlsx"\r\n\r\n';
        const bodyStart = raw.indexOf(marker) + marker.length;
        const bodyEnd = raw.indexOf('\r\n--', bodyStart);
        const rawLines = raw.slice(bodyStart, bodyEnd).split('\r\n');
        expect(rawLines.every((line) => line.length <= 76)).toBe(true);

        const b64 = rawLines.join('');
        expect(b64.replace(/=+$/, '')).not.toContain('=');
        expect(b64.endsWith('==')).toBe(true);
        expect(Buffer.from(b64, 'base64').equals(expectedBytes)).toBe(true);
      } finally {
        openSpy.mockRestore();
        await mock.close();
      }
    });
  });

  describe('Report Builder (Multi-Module Excel/CSV, Sanitization & Limits)', () => {
    const fixedNow = new Date('2026-12-23T06:00:00.000Z');
    const sampleTs = '2026-12-23T05:00:00.000Z';

    beforeAll(() => {
      scadaDb.minuteRecords = [
        {
          bucket_at: sampleTs,
          oht_id: 'OHT-01',
          level_pct_avg: 0, // 0 must remain numeric 0, not missing!
          level_pct_min: 0,
          level_pct_max: 0,
          chlorine_mg_l_avg: null, // null must display as '—' in Excel and '' in CSV
          chlorine_mg_l_min: null,
          chlorine_mg_l_max: null,
          flow_m3h_avg: 12.5,
          flow_m3h_min: 12,
          flow_m3h_max: 13,
          last_totalizer_m3: 450.2,
          temperature_c_avg: null,
          sample_count: 5,
          quality_coverage: 'good',
          created_at: sampleTs,
        },
        {
          bucket_at: sampleTs,
          oht_id: 'OHT-15', // No flow meter!
          level_pct_avg: 68.4,
          level_pct_min: 68,
          level_pct_max: 69,
          chlorine_mg_l_avg: 1.25,
          chlorine_mg_l_min: 1.2,
          chlorine_mg_l_max: 1.3,
          flow_m3h_avg: 99,
          flow_m3h_min: 99,
          flow_m3h_max: 99,
          last_totalizer_m3: 999,
          temperature_c_avg: null,
          sample_count: 5,
          quality_coverage: 'good',
          created_at: sampleTs,
        },
      ];

      intakeHistory.append(
        [
          { sampledAt: sampleTs, signal: 'flow_m3h', value: 120.5, quality: 'good' },
          { sampledAt: sampleTs, signal: 'p01_run', value: true, quality: 'good' },
          { sampledAt: sampleTs, signal: 'p01_trip', value: false, quality: 'good' },
        ],
        false,
      );

      wtpHistory.append(
        [
          { sampledAt: sampleTs, signal: 'cwr_chlorine_mgl', value: 1.4, quality: 'good' },
          { sampledAt: sampleTs, signal: 'flash_mixer_run', value: false, quality: 'good' },
        ],
        false,
      );

      ipsHistory['IPS-01'].append(
        [
          { sampledAt: sampleTs, signal: 'level_pct', value: 55.2, quality: 'good' },
          { sampledAt: sampleTs, signal: 'p01_run', value: true, quality: 'good' },
        ],
        false,
      );
    });

    it('builds 4-module Excel + CSV bundle with zero Quality columns, ON/OFF & TRIP/CLEAR, formula safety, and OHT-15 no-flow', async () => {
      const result = await buildEmailReport({
        reportName: '=CMD|calc!A0 Daily Report',
        modules: ['intake', 'wtp', 'ips', 'oht'],
        ohtIds: ['OHT-01', 'OHT-15'],
        ipsIds: ['IPS-01'],
        windowPreset: '24h',
        format: 'both',
        nowUtc: fixedNow,
        maxAttachmentBytes: 18 * 1024 * 1024,
        exportDir: tmpDir,
      });

      try {
        expect(result.status).toBe('ready');
        expect(result.totalRows).toBe(9);
        expect(result.attachments).toHaveLength(5); // 1 xlsx + 4 csvs
        expect(result.html.toLowerCase()).not.toContain('>quality<');
        expect(result.text.toLowerCase()).not.toContain('quality');

        const xlsxAtt = result.attachments.find((a) => a.filename.endsWith('.xlsx'))!;
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(xlsxAtt.filePath);

        expect(wb.worksheets.map((ws) => ws.name)).toEqual([
          'Summary',
          'Intake',
          'WTP',
          'IPS',
          'OHT',
        ]);

        // CWE-1236 formula neutralized in Summary
        const summaryReportRow = wb.getWorksheet('Summary')!.getRow(4);
        expect(String(summaryReportRow.getCell(2).value)).toMatch(/^'=CMD/);

        // No Quality column in ANY worksheet
        for (const ws of wb.worksheets) {
          const headers = (ws.getRow(1).values as unknown[]).map((v) => String(v ?? '').toLowerCase());
          expect(headers.some((h) => h.includes('quality'))).toBe(false);
        }

        // Intake shows simplified labels and ON/OFF + TRIP/CLEAR (never true/false)
        const intakeText = JSON.stringify(wb.getWorksheet('Intake')!.getSheetValues());
        expect(intakeText).toContain('"Pump 01"');
        expect(intakeText).toContain('"ON"');
        expect(intakeText).toContain('"Pump 01 Trip"');
        expect(intakeText).toContain('"CLEAR"');
        expect(intakeText.toLowerCase()).not.toContain('true');
        expect(intakeText.toLowerCase()).not.toContain('false');

        // OHT preserves 0 and renders null chlorine as '—'
        const ohtSheet = wb.getWorksheet('OHT')!;
        const ohtHeaders = ohtSheet.getRow(1).values as string[];
        expect(ohtHeaders.some((h) => String(h).includes('Flow'))).toBe(true);
        const ohtRows = [ohtSheet.getRow(2).values as unknown[], ohtSheet.getRow(3).values as unknown[]];
        const oht01Row = ohtRows.find((r) => r[3] === 'OHT-01')!;
        expect(oht01Row[4]).toBe(0);
        expect(oht01Row[5]).toBe('—');

        // CSV sanity: zero Quality column, zero true/false
        for (const csvAtt of result.attachments.filter((a) => a.filename.endsWith('.csv'))) {
          const csvBody = await fs.promises.readFile(csvAtt.filePath, 'utf8');
          expect(csvBody.split('\r\n')[0].toLowerCase()).not.toContain('quality');
          expect(csvBody.toLowerCase()).not.toMatch(/,(true|false),/);
        }
      } finally {
        await result.cleanup();
      }

      // Temp files cleaned up!
      for (const att of result.attachments) {
        expect(fs.existsSync(att.filePath)).toBe(false);
      }
    });

    it('omits Flow/Totalizer columns for OHT-15-only report and enforces too_large cap', async () => {
      const origSimFlag = env.ENABLE_DEMO_SIMULATOR;
      env.ENABLE_DEMO_SIMULATOR = true;
      try {
        const demoOht = await buildEmailReport({
          reportName: 'Demo OHT Check',
          modules: ['oht'],
          ohtIds: ['OHT-15'],
          ipsIds: null,
          windowPreset: '24h',
          peakHourStart: null,
          peakHourEnd: null,
          format: 'xlsx',
          nowUtc: new Date('2026-12-23T06:00:00.000Z'),
          maxAttachmentBytes: 18874368,
          exportDir: tmpDir,
        });
        try {
          expect(demoOht.isDemo).toBe(true);
          expect(demoOht.subject).toContain('[DEMO]');
          expect(demoOht.text).toContain('DEMO / SIMULATION');
        } finally {
          await demoOht.cleanup();
        }
      } finally {
        env.ENABLE_DEMO_SIMULATOR = origSimFlag;
      }

      const oht15Only = await buildEmailReport({
        reportName: 'Besla Only',
        modules: ['oht'],
        ohtIds: ['OHT-15'],
        ipsIds: null,
        windowPreset: '24h',
        format: 'both',
        nowUtc: fixedNow,
        maxAttachmentBytes: 18 * 1024 * 1024,
        exportDir: tmpDir,
      });
      try {
        expect(oht15Only.attachments).toHaveLength(2);
        const csvAtt = oht15Only.attachments.find((a) => a.filename.endsWith('.csv'))!;
        const csvHeader = (await fs.promises.readFile(csvAtt.filePath, 'utf8')).split('\r\n')[0];
        expect(csvHeader).toBe('DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L,Samples');
      } finally {
        await oht15Only.cleanup();
      }

      // Enforces maxAttachmentBytes and deletes temp files immediately
      const tooLarge = await buildEmailReport({
        reportName: 'Oversized',
        modules: ['oht'],
        ohtIds: ['OHT-01'],
        ipsIds: null,
        windowPreset: '24h',
        format: 'xlsx',
        nowUtc: fixedNow,
        maxAttachmentBytes: 512,
        exportDir: tmpDir,
      });
      expect(tooLarge.status).toBe('too_large');
      expect(tooLarge.attachments).toHaveLength(0);
      expect(tooLarge.totalBytes).toBeGreaterThan(512);

      // Empty window returns status 'empty'
      const empty = await buildEmailReport({
        reportName: 'Empty',
        modules: ['oht'],
        ohtIds: ['OHT-02'],
        ipsIds: null,
        windowPreset: '24h',
        format: 'csv',
        nowUtc: new Date('2025-01-01T00:00:00.000Z'),
        maxAttachmentBytes: 18 * 1024 * 1024,
        exportDir: tmpDir,
      });
      expect(empty.status).toBe('empty');
      expect(empty.attachments).toHaveLength(0);
    });
  });

  describe('API Routes — Fail-Closed Lock, RBAC, Masking, CRUD & Scheduler', () => {
    let server: FastifyInstance;
    let adminCookie = '';
    let adminCsrf = '';
    let viewerCookie = '';
    let viewerCsrf = '';
    let lockPasscode = '';
    let lockHash = '';
    const sentMessages: SmtpMessage[] = [];

    const origLockHash = env.REPORT_EMAIL_LOCK_HASH;
    const origSmtpUser = env.SMTP_USER;
    const origSmtpPass = env.SMTP_PASS;
    const origSmtpFrom = env.SMTP_FROM;

    beforeAll(async () => {
      lockPasscode = `Lock-${crypto.randomBytes(6).toString('hex')}!`;
      lockHash = await hashPassword(lockPasscode);

      server = await buildServer();
      await server.ready();

      const adminSess = sessionStore.createSession(
        'test_admin',
        'admin',
        'Test Admin',
        '127.0.0.1',
        'vitest',
      );
      adminCsrf = adminSess.csrfToken;
      adminCookie = `dbl_scada_session=${server.signCookie(adminSess.sessionId)}`;

      const viewerSess = sessionStore.createSession(
        'test_viewer',
        'viewer',
        'Test Viewer',
        '127.0.0.1',
        'vitest',
      );
      viewerCsrf = viewerSess.csrfToken;
      viewerCookie = `dbl_scada_session=${server.signCookie(viewerSess.sessionId)}`;
    });

    beforeEach(() => {
      reportEmailService.resetForTests();
      sentMessages.length = 0;
      env.REPORT_EMAIL_LOCK_HASH = '';
      env.SMTP_USER = '';
      env.SMTP_PASS = '';
      env.SMTP_FROM = '';
    });

    afterAll(async () => {
      env.REPORT_EMAIL_LOCK_HASH = origLockHash;
      env.SMTP_USER = origSmtpUser;
      env.SMTP_PASS = origSmtpPass;
      env.SMTP_FROM = origSmtpFrom;
      await server.close();
    });

    it('fails closed (503) when lock hash or SMTP is unset, and rejects viewer (403)', async () => {
      const statusRes = await server.inject({
        method: 'GET',
        url: '/api/v1/report-email/status',
        headers: { cookie: adminCookie, 'user-agent': 'vitest' },
      });
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.json().lockConfigured).toBe(false);
      expect(statusRes.json().smtpConfigured).toBe(false);

      // Lock hash missing -> 503
      const unlockUnconfigured = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/unlock',
        headers: {
          cookie: adminCookie,
          'x-csrf-token': adminCsrf,
          'user-agent': 'vitest',
        },
        payload: { passcode: lockPasscode },
      });
      expect(unlockUnconfigured.statusCode).toBe(503);

      // Configure lock hash only (SMTP still unset)
      env.REPORT_EMAIL_LOCK_HASH = lockHash;

      // Viewer rejected with 403
      const viewerUnlock = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/unlock',
        headers: {
          cookie: viewerCookie,
          'x-csrf-token': viewerCsrf,
          'user-agent': 'vitest',
        },
        payload: { passcode: lockPasscode },
      });
      expect(viewerUnlock.statusCode).toBe(403);

      // Admin unlocks, send-now still 503 because SMTP is unset
      const unlockOk = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/unlock',
        headers: {
          cookie: adminCookie,
          'x-csrf-token': adminCsrf,
          'user-agent': 'vitest',
        },
        payload: { passcode: lockPasscode },
      });
      expect(unlockOk.statusCode).toBe(200);

      const sendNoSmtp = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/send-now',
        headers: {
          cookie: adminCookie,
          'x-csrf-token': adminCsrf,
          'user-agent': 'vitest',
        },
        payload: {
          recipients: ['ops@example.com'],
          modules: ['oht'],
          windowPreset: '24h',
          format: 'xlsx',
        },
      });
      expect(sendNoSmtp.statusCode).toBe(503);
    });

    it('enforces wrong passcode 401 -> 429 rate-limit, 423 while locked, masking, full CRUD, lock revoke & 202 manual send', async () => {
      env.REPORT_EMAIL_LOCK_HASH = lockHash;
      env.SMTP_USER = 'noreply.orbitengineeringso@gmail.com';
      env.SMTP_PASS = 'DummyAppPass1234';
      env.SMTP_FROM = 'noreply.orbitengineeringso@gmail.com';

      reportEmailService.setAdaptersForTests({
        sendMail: async (_cfg, msg) => {
          sentMessages.push(msg);
          return { accepted: msg.envelopeTo ?? msg.to, messageId: '<test-msg-1@orbit.in>', response: 'OK' };
        },
        buildReport: async (spec) => ({
          status: 'ready',
          window: computeReportWindow(spec.windowPreset, spec.nowUtc, spec.peakHourStart, spec.peakHourEnd),
          rowCounts: { oht: 2 },
          totalRows: 2,
          totalBytes: 1234,
          attachments: [],
          subject: 'Mock Report',
          text: 'Mock',
          html: '<p>Mock</p>',
          isDemo: false,
          cleanup: async () => {},
        }),
      });

      // Locked mutations return 423
      const lockedPatch = await server.inject({
        method: 'PATCH',
        url: '/api/v1/report-email/global',
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
        payload: { autoEnabled: true },
      });
      expect(lockedPatch.statusCode).toBe(423);

      // Wrong passcode 401 (4 times) then 429 on 5th failure
      for (let i = 0; i < 4; i++) {
        const bad = await server.inject({
          method: 'POST',
          url: '/api/v1/report-email/unlock',
          headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
          payload: { passcode: 'wrong-passcode' },
        });
        expect(bad.statusCode).toBe(401);
      }
      const fifth = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/unlock',
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
        payload: { passcode: 'wrong-passcode' },
      });
      expect(fifth.statusCode).toBe(429);

      // Reset limiter for happy-path CRUD test
      reportEmailService.resetForTests();
      reportEmailService.setAdaptersForTests({
        sendMail: async (_cfg, msg) => {
          sentMessages.push(msg);
          return { accepted: msg.envelopeTo ?? msg.to, messageId: '<test-msg-2@orbit.in>', response: 'OK' };
        },
        buildReport: async (spec) => ({
          status: 'ready',
          window: computeReportWindow(spec.windowPreset, spec.nowUtc, spec.peakHourStart, spec.peakHourEnd),
          rowCounts: { oht: 2 },
          totalRows: 2,
          totalBytes: 1234,
          attachments: [],
          subject: 'Mock Report',
          text: 'Mock',
          html: '<p>Mock</p>',
          isDemo: false,
          cleanup: async () => {},
        }),
      });

      const unlockOk = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/unlock',
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
        payload: { passcode: lockPasscode },
      });
      expect(unlockOk.statusCode).toBe(200);
      expect(unlockOk.json().unlocked).toBe(true);

      // Global toggle
      const globalRes = await server.inject({
        method: 'PATCH',
        url: '/api/v1/report-email/global',
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
        payload: { autoEnabled: true },
      });
      expect(globalRes.statusCode).toBe(200);
      expect(globalRes.json().autoEnabled).toBe(true);

      // Create schedule
      const createRes = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/schedules',
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
        payload: {
          name: 'Morning Bundle',
          enabled: true,
          recipients: ['rahul@orbit.in', 'engineer@orbit.in'],
          modules: ['oht', 'intake'],
          windowPreset: '24h',
          cadence: 'daily',
          sendTimeIst: '08:00',
          format: 'xlsx',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const scheduleId = createRes.json().id;

      // Unlocked status reveals full emails
      const unlockedStatus = await server.inject({
        method: 'GET',
        url: '/api/v1/report-email/status',
        headers: { cookie: adminCookie, 'user-agent': 'vitest' },
      });
      expect(unlockedStatus.json().schedules[0].recipients).toEqual([
        'rahul@orbit.in',
        'engineer@orbit.in',
      ]);

      // Update schedule
      const patchRes = await server.inject({
        method: 'PATCH',
        url: `/api/v1/report-email/schedules/${scheduleId}`,
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
        payload: { name: 'Morning Bundle v2', format: 'both' },
      });
      expect(patchRes.statusCode).toBe(200);
      expect(patchRes.json().name).toBe('Morning Bundle v2');

      // Manual send-now returns 202 and sends privately via BCC
      const sendNowRes = await server.inject({
        method: 'POST',
        url: `/api/v1/report-email/schedules/${scheduleId}/send-now`,
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
      });
      expect(sendNowRes.statusCode).toBe(202);
      await reportEmailService.waitForIdle();
      expect(sentMessages).toHaveLength(1);
      expect(sentMessages[0].to).toEqual(['noreply.orbitengineeringso@gmail.com']);
      expect(sentMessages[0].bcc).toEqual(['rahul@orbit.in', 'engineer@orbit.in']);

      const deliveryRes = await server.inject({
        method: 'GET',
        url: `/api/v1/report-email/deliveries/${sendNowRes.json().id}`,
        headers: { cookie: adminCookie, 'user-agent': 'vitest' },
      });
      expect(deliveryRes.statusCode).toBe(200);
      expect(deliveryRes.json().status).toBe('sent');
      expect(deliveryRes.json().recipientsMasked).toEqual(['r***@orbit.in', 'e***@orbit.in']);

      // Lock immediately revokes access and masks emails again
      const lockRes = await server.inject({
        method: 'POST',
        url: '/api/v1/report-email/lock',
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
      });
      expect(lockRes.statusCode).toBe(200);

      const relockedStatus = await server.inject({
        method: 'GET',
        url: '/api/v1/report-email/status',
        headers: { cookie: adminCookie, 'user-agent': 'vitest' },
      });
      expect(relockedStatus.json().unlocked).toBe(false);
      expect(relockedStatus.json().schedules[0].recipients).toEqual([
        'r***@orbit.in',
        'e***@orbit.in',
      ]);

      const lockedDelete = await server.inject({
        method: 'DELETE',
        url: `/api/v1/report-email/schedules/${scheduleId}`,
        headers: { cookie: adminCookie, 'x-csrf-token': adminCsrf, 'user-agent': 'vitest' },
      });
      expect(lockedDelete.statusCode).toBe(423);

      // Audit logs never contain passcode or SMTP password
      const auditJson = JSON.stringify(auditService.getRecentLogs(100));
      expect(auditJson).not.toContain(lockPasscode);
      expect(auditJson).not.toContain('DummyAppPass1234');
    });

    it('scheduler respects autoEnabled=false, rule enabled=false, atomic single-send, and 6h missed-window skip', async () => {
      env.SMTP_USER = 'noreply.orbitengineeringso@gmail.com';
      env.SMTP_PASS = 'DummyAppPass5678';
      env.SMTP_FROM = 'noreply.orbitengineeringso@gmail.com';

      reportEmailService.setAdaptersForTests({
        sendMail: async (_cfg, msg) => {
          sentMessages.push(msg);
          return { accepted: msg.envelopeTo ?? msg.to, messageId: '<sched-1@orbit.in>', response: 'OK' };
        },
        buildReport: async (spec) => ({
          status: 'ready',
          window: computeReportWindow(spec.windowPreset, spec.nowUtc, spec.peakHourStart, spec.peakHourEnd),
          rowCounts: { oht: 1 },
          totalRows: 1,
          totalBytes: 500,
          attachments: [],
          subject: 'Scheduled',
          text: 'Scheduled',
          html: '<p>Scheduled</p>',
          isDemo: false,
          cleanup: async () => {},
        }),
      });

      const dueTime = new Date('2026-12-23T02:30:00.000Z'); // 08:00 IST
      const created = await reportEmailStore.createSchedule(
        {
          name: 'Due Rule',
          enabled: true,
          recipients: ['ops@orbit.in'],
          modules: ['oht'],
          ohtIds: null,
          ipsIds: null,
          windowPreset: '24h',
          peakHourStart: null,
          peakHourEnd: null,
          cadence: 'daily',
          sendTimeIst: '08:00',
          sendDayOfWeek: 1,
          sendDayOfMonth: 1,
          format: 'xlsx',
        },
        dueTime,
      );

      await reportEmailStore.createSchedule(
        {
          name: 'Disabled Rule',
          enabled: false,
          recipients: ['off@orbit.in'],
          modules: ['oht'],
          ohtIds: null,
          ipsIds: null,
          windowPreset: '24h',
          peakHourStart: null,
          peakHourEnd: null,
          cadence: 'daily',
          sendTimeIst: '08:00',
          sendDayOfWeek: 1,
          sendDayOfMonth: 1,
          format: 'xlsx',
        },
        dueTime,
      );

      // 1) Global autoEnabled=false -> sends 0
      await reportEmailService.runSchedulerTick(new Date('2026-12-23T02:31:00.000Z'));
      await reportEmailService.waitForIdle();
      expect(sentMessages).toHaveLength(0);

      // 2) Enable global -> due enabled rule sends ONCE; disabled sends 0; second tick sends 0
      await reportEmailStore.setGlobalAutoEnabled(true);
      await reportEmailService.runSchedulerTick(new Date('2026-12-23T02:31:00.000Z'));
      await reportEmailService.waitForIdle();
      expect(sentMessages).toHaveLength(1);
      expect(sentMessages[0].to).toEqual(['ops@orbit.in']);

      await reportEmailService.runSchedulerTick(new Date('2026-12-23T02:32:00.000Z'));
      await reportEmailService.waitForIdle();
      expect(sentMessages).toHaveLength(1);

      // Verify next_run_at advanced to next day
      const refreshed = await reportEmailStore.getSchedule(created.id);
      expect(refreshed?.nextRunAt).toBe('2026-12-24T02:30:00.000Z');

      // 3) Missed window > 6h skips backlog storm and fast-forwards nextRunAt
      const staleDue = new Date('2026-12-22T02:30:00.000Z');
      const stale = await reportEmailStore.createSchedule(
        {
          name: 'Stale Rule',
          enabled: true,
          recipients: ['late@orbit.in'],
          modules: ['oht'],
          ohtIds: null,
          ipsIds: null,
          windowPreset: '24h',
          peakHourStart: null,
          peakHourEnd: null,
          cadence: 'daily',
          sendTimeIst: '08:00',
          sendDayOfWeek: 1,
          sendDayOfMonth: 1,
          format: 'xlsx',
        },
        staleDue,
      );
      await reportEmailService.runSchedulerTick(new Date('2026-12-23T02:31:00.000Z'));
      await reportEmailService.waitForIdle();
      expect(sentMessages).toHaveLength(1); // NO email sent for missed >6h rule!
      const staleAfter = await reportEmailStore.getSchedule(stale.id);
      expect(staleAfter?.nextRunAt).toBe('2026-12-24T02:30:00.000Z');
      expect(staleAfter?.lastStatus).toBe('skipped_disabled');
    });
  });
});
