import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import type { WtpRecord } from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { scadaDb } from '../storage/db.js';
import { processTable } from '../exports/processTable.js';
import { sanitizeSpreadsheetText } from '../exports/exportWorker.js';
import { wtpRoutes } from '../routes/intakeRoutes.js';
import { historyRoutes } from '../routes/historyRoutes.js';
import { wtpStore } from '../telemetry/wtpStore.js';
import {
  ProcessHistory,
  resolveIntakeBounds,
  wtpQuerySchema,
} from './intakeHistory.js';
import { WtpRecordSchema } from '@dbl-scada/contracts';

const BASE_MS = Date.parse('2026-12-23T18:30:00.000Z'); // 2026-12-24 00:00:00 IST
const atMin = (m: number) => new Date(BASE_MS + m * 60_000).toISOString();
const atSec = (s: number) => new Date(BASE_MS + s * 1000).toISOString();

type MockQueryFn = (
  sql: string,
  values?: unknown[],
) => Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number }>;

function createMockReadPool(queryFn: MockQueryFn) {
  const clientQuery = vi.fn(queryFn);
  const release = vi.fn();
  const poolQuery = vi.fn(queryFn);
  return {
    pool: {
      query: poolQuery,
      connect: vi.fn(async () => ({ query: clientQuery, release })),
    },
    poolQuery,
    clientQuery,
    release,
  };
}

describe('compact process snapshots, null/gap guards, and export parity', () => {
  const dbAny = scadaDb as unknown as {
    pool: unknown;
    readPool: unknown;
    telemetryHourBoundsCache: unknown;
  };
  const origStorageMode = env.STORAGE_MODE;
  const origDualWrite = env.PROCESS_DUAL_WRITE_COMPACT;
  const origPool = dbAny.pool;
  const origReadPool = dbAny.readPool;
  const origHourCache = dbAny.telemetryHourBoundsCache;
  const origWtpDemo = wtpStore.state.isDemo;

  beforeEach(() => {
    (env as { STORAGE_MODE: string }).STORAGE_MODE = 'postgres';
    (env as { PROCESS_DUAL_WRITE_COMPACT: boolean }).PROCESS_DUAL_WRITE_COMPACT = true;
    scadaDb.setCompactTablesAvailableForTests(true);
    dbAny.telemetryHourBoundsCache = null;
    wtpStore.state.isDemo = false;
  });

  afterEach(() => {
    (env as { STORAGE_MODE: string }).STORAGE_MODE = origStorageMode;
    (env as { PROCESS_DUAL_WRITE_COMPACT: boolean }).PROCESS_DUAL_WRITE_COMPACT = origDualWrite;
    scadaDb.setCompactTablesAvailableForTests(null);
    dbAny.pool = origPool;
    dbAny.readPool = origReadPool;
    dbAny.telemetryHourBoundsCache = origHourCache;
    wtpStore.state.isDemo = origWtpDemo;
    vi.restoreAllMocks();
  });

  it('uses single-round-trip compact snapshot query for 1m reads and normalizes booleans/zero/null', async () => {
    const history = new ProcessHistory<WtpRecord>('wtp', WtpRecordSchema, 0);
    const mock = createMockReadPool(async (sql) => {
      if (sql.includes('process_minute_snapshots')) {
        return {
          rows: [
            {
              bucket_at: atMin(2),
              payload: { cwr_flow_m3h: 0, cwr_p01_run: true, cwr_p01_trip: null },
              quality_map: {
                cwr_flow_m3h: 'good',
                cwr_p01_run: 'good',
                cwr_p01_trip: 'missing',
              },
              has_quality_map: true,
            },
            {
              bucket_at: atMin(1),
              payload: { cwr_flow_m3h: 15.5, cwr_p01_run: false, cwr_p01_trip: false },
              quality_map: {
                cwr_flow_m3h: 'good',
                cwr_p01_run: 'good',
                cwr_p01_trip: 'good',
              },
              has_quality_map: true,
            },
          ],
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    dbAny.readPool = mock.pool;

    const q = resolveIntakeBounds(
      wtpQuerySchema.parse({
        from: atMin(0),
        to: atMin(10),
        resolution: '1m',
        signals: 'cwr_flow_m3h,cwr_p01_run,cwr_p01_trip',
        layout: 'wide',
        limit: 1,
        order: 'desc',
      }),
    );

    const page = await history.read(q, false);
    expect(mock.poolQuery).toHaveBeenCalledTimes(1);
    expect(mock.pool.connect).not.toHaveBeenCalled();
    expect(mock.poolQuery.mock.calls[0]?.[0]).toContain('public.process_minute_snapshots');
    expect(mock.poolQuery.mock.calls[0]?.[0]).toContain('LIMIT $');
    expect((mock.poolQuery.mock.calls[0]?.[1] as unknown[] | undefined)?.[0]).toBe('wtp');
    expect(page.records).toEqual([
      { sampledAt: atMin(2), signal: 'cwr_flow_m3h', value: 0, quality: 'good' },
      { sampledAt: atMin(2), signal: 'cwr_p01_run', value: 'ON', quality: 'good' },
      { sampledAt: atMin(2), signal: 'cwr_p01_trip', value: null, quality: 'missing' },
    ]);
    expect(page.nextCursor).toBe(`${atMin(2)}|cwr_p01_trip`);
  });

  it('merges sparse minutes within 5m buckets and computes single-pass summary accurately', async () => {
    const history = new ProcessHistory<WtpRecord>('wtp', WtpRecordSchema, 0);
    const snapshots = [
      {
        bucket_at: atMin(1),
        payload: { cwr_flow_m3h: 10, cwr_p01_run: true },
        quality_map: { cwr_flow_m3h: 'good', cwr_p01_run: 'good' },
        has_quality_map: true,
      },
      {
        bucket_at: atMin(3),
        payload: { cwr_flow_m3h: 20 },
        quality_map: { cwr_flow_m3h: 'good' },
        has_quality_map: true,
      },
      {
        bucket_at: atMin(6),
        payload: { cwr_flow_m3h: 30, cwr_p01_run: false },
        quality_map: { cwr_flow_m3h: 'bad', cwr_p01_run: 'good' },
        has_quality_map: true,
      },
    ];

    const mock = createMockReadPool(async (sql) => {
      if (sql.startsWith('FETCH FORWARD')) {
        return { rows: [...snapshots].reverse() };
      }
      return { rows: [] };
    });
    dbAny.readPool = mock.pool;

    const q = resolveIntakeBounds(
      wtpQuerySchema.parse({
        from: atMin(0),
        to: atMin(10),
        resolution: '5m',
        signals: 'cwr_flow_m3h,cwr_p01_run',
        summary: '1',
        order: 'desc',
      }),
    );

    const res = await history.read(q, false);
    expect(res.records).toEqual([
      { sampledAt: atMin(5), signal: 'cwr_flow_m3h', value: 30, quality: 'bad' },
      { sampledAt: atMin(5), signal: 'cwr_p01_run', value: 'OFF', quality: 'good' },
      { sampledAt: atMin(0), signal: 'cwr_flow_m3h', value: 20, quality: 'good' },
      { sampledAt: atMin(0), signal: 'cwr_p01_run', value: 'ON', quality: 'good' },
    ]);
    const flowSummary = res.summary?.find((s) => s.signal === 'cwr_flow_m3h');
    expect(flowSummary).toEqual({
      signal: 'cwr_flow_m3h',
      count: 2,
      valid: 1,
      minimum: 20,
      maximum: 20,
      latest: null,
      average: 20,
    });
    const runSummary = res.summary?.find((s) => s.signal === 'cwr_p01_run');
    expect(runSummary).toEqual({
      signal: 'cwr_p01_run',
      count: 2,
      valid: 2,
      minimum: 0,
      maximum: 1,
      latest: 'OFF',
      average: 0.5,
    });
  });

  it('falls back to EAV when compact table is absent, raw, tripsOnly, empty, null quality_map, or errors', async () => {
    const history = new ProcessHistory<WtpRecord>('wtp', WtpRecordSchema, 0);
    const eavRow = {
      bucket: atMin(1),
      signal: 'cwr_flow_m3h',
      value: 42,
      quality: 'good',
    };

    const runCase = async (opts: {
      compactAvailable?: boolean;
      resolution?: 'raw' | '1m';
      tripsOnly?: boolean;
      from?: string;
      to?: string;
      compactResponse: MockQueryFn;
      expectCompactCalled: boolean;
      expectEavCalled: boolean;
    }) => {
      scadaDb.setCompactTablesAvailableForTests(opts.compactAvailable ?? true);
      const queries: string[] = [];
      const mock = createMockReadPool(async (sql, values) => {
        queries.push(sql);
        if (sql.includes('process_minute_snapshots')) {
          return opts.compactResponse(sql, values);
        }
        if (sql.includes('wtp_observations')) {
          return { rows: [eavRow] };
        }
        return { rows: [] };
      });
      dbAny.readPool = mock.pool;
      const q = resolveIntakeBounds(
        wtpQuerySchema.parse({
          from: opts.from ?? atMin(0),
          to: opts.to ?? atMin(10),
          resolution: opts.resolution ?? '1m',
          signal: opts.tripsOnly ? 'cwr_p01_trip' : 'cwr_flow_m3h',
        }),
      );
      const res = await history.read(q, false, opts.tripsOnly ?? false);
      expect(queries.some((s) => s.includes('process_minute_snapshots'))).toBe(
        opts.expectCompactCalled,
      );
      expect(queries.some((s) => s.includes('wtp_observations'))).toBe(
        opts.expectEavCalled,
      );
      expect(res.records).toHaveLength(1);
    };

    // 1. Compact table absent
    await runCase({
      compactAvailable: false,
      compactResponse: async () => ({ rows: [] }),
      expectCompactCalled: false,
      expectEavCalled: true,
    });
    // 2. Raw resolution always uses EAV
    await runCase({
      resolution: 'raw',
      compactResponse: async () => ({ rows: [] }),
      expectCompactCalled: false,
      expectEavCalled: true,
    });
    // 3. Trips-only always uses EAV (never misses intra-minute trips)
    await runCase({
      tripsOnly: true,
      compactResponse: async () => ({ rows: [] }),
      expectCompactCalled: false,
      expectEavCalled: true,
    });
    // 4. Empty compact result falls back to EAV
    await runCase({
      compactResponse: async () => ({ rows: [] }),
      expectCompactCalled: true,
      expectEavCalled: true,
    });
    // 5. NULL quality_map falls back to EAV
    await runCase({
      compactResponse: async () => ({
        rows: [
          {
            bucket_at: atMin(1),
            payload: { cwr_flow_m3h: 99 },
            quality_map: null,
            has_quality_map: false,
          },
        ],
      }),
      expectCompactCalled: true,
      expectEavCalled: true,
    });
    // 6. Compact query error falls back cleanly to EAV
    await runCase({
      compactResponse: async () => {
        throw new Error('simulated 42P01');
      },
      expectCompactCalled: true,
      expectEavCalled: true,
    });
    // 7. Non-minute-aligned `from` falls back to exact EAV
    await runCase({
      from: atSec(15),
      to: atMin(10),
      compactResponse: async () => ({ rows: [] }),
      expectCompactCalled: false,
      expectEavCalled: true,
    });
  });

  it('does not fall back to EAV when a paginated cursor reaches the end of compact results', async () => {
    const history = new ProcessHistory<WtpRecord>('wtp', WtpRecordSchema, 0);
    const queries: string[] = [];
    const mock = createMockReadPool(async (sql) => {
      queries.push(sql);
      return { rows: [] };
    });
    dbAny.readPool = mock.pool;
    const q = resolveIntakeBounds(
      wtpQuerySchema.parse({
        from: atMin(0),
        to: atMin(10),
        resolution: '1m',
        signal: 'cwr_flow_m3h',
        cursor: `${atMin(1)}|cwr_flow_m3h`,
      }),
    );
    const res = await history.read(q, false);
    expect(res.records).toEqual([]);
    expect(res.nextCursor).toBeNull();
    expect(queries.some((s) => s.includes('wtp_observations'))).toBe(false);
  });

  it('maintains 100% export row parity between compact and EAV wide tables', async () => {
    const history = new ProcessHistory<WtpRecord>('wtp', WtpRecordSchema, 0);
    const signals = ['cwr_p01_run', 'cwr_flow_m3h', 'cwr_p01_trip'] as const;
    const eavRows = [
      { bucket: atMin(1), signal: 'cwr_flow_m3h', value: 0, quality: 'good' },
      { bucket: atMin(1), signal: 'cwr_p01_run', value: true, quality: 'good' },
      { bucket: atMin(1), signal: 'cwr_p01_trip', value: false, quality: 'good' },
      { bucket: atMin(0), signal: 'cwr_flow_m3h', value: 12, quality: 'bad' },
      { bucket: atMin(0), signal: 'cwr_p01_run', value: false, quality: 'good' },
      { bucket: atMin(0), signal: 'cwr_p01_trip', value: null, quality: 'missing' },
    ];
    const compactRows = [
      {
        bucket_at: atMin(1),
        payload: { cwr_flow_m3h: 0, cwr_p01_run: true, cwr_p01_trip: false },
        quality_map: { cwr_flow_m3h: 'good', cwr_p01_run: 'good', cwr_p01_trip: 'good' },
        has_quality_map: true,
      },
      {
        bucket_at: atMin(0),
        payload: { cwr_flow_m3h: 12, cwr_p01_run: false, cwr_p01_trip: null },
        quality_map: { cwr_flow_m3h: 'bad', cwr_p01_run: 'good', cwr_p01_trip: 'missing' },
        has_quality_map: true,
      },
    ];
    const q = resolveIntakeBounds(
      wtpQuerySchema.parse({
        from: atMin(0),
        to: atMin(5),
        resolution: '1m',
        signals: signals.join(','),
        layout: 'wide',
        order: 'desc',
      }),
    );

    const collectTable = async (compactAvailable: boolean) => {
      scadaDb.setCompactTablesAvailableForTests(compactAvailable);
      const mock = createMockReadPool(async (sql) => {
        if (sql.startsWith('FETCH FORWARD')) {
          return { rows: compactAvailable ? compactRows : eavRows };
        }
        return { rows: [] };
      });
      dbAny.readPool = mock.pool;
      const tbl = processTable(history.exportRows(q, false, false), signals, {
        plant: 'WTP',
        resolution: '1m',
        source: 'RTU',
      });
      const out: unknown[][] = [];
      for await (const row of tbl.rows) out.push(row);
      return { headers: tbl.headers, rows: out };
    };

    const fromCompact = await collectTable(true);
    const fromEav = await collectTable(false);
    expect(fromCompact).toEqual(fromEav);
    expect(fromCompact.headers.join(',')).not.toContain('Quality');
    expect(fromCompact.headers.join(',')).not.toContain('Sample');
    expect(fromCompact.rows[0].slice(0, 4)).toEqual([
      '2026-12-24 00:01:00.000',
      'ON',
      0,
      'CLEAR',
    ]);
    expect(fromCompact.rows[1].slice(0, 4)).toEqual([
      '2026-12-24 00:00:00.000',
      'OFF',
      '—',
      '—',
    ]);
  });

  it('dualWriteCompact preserves null state values with COALESCE and records intra-batch false->true->false transitions', async () => {
    const history = new ProcessHistory<WtpRecord>('wtp', WtpRecordSchema, 0);
    const executed: Array<{ sql: string; values?: unknown[] }> = [];
    dbAny.pool = {
      query: vi.fn(async (sql: string, values?: unknown[]) => {
        executed.push({ sql, values });
        return { rows: [], rowCount: 1 };
      }),
    };

    // Prime lastPersisted with cwr_p01_run = 'OFF'
    history.append(
      [
        {
          sampledAt: atSec(0),
          signal: 'cwr_p01_run',
          value: false,
          quality: 'good',
        },
      ],
      false,
    );
    await history.drain();
    executed.length = 0;

    // Intra-batch [false -> true -> false -> null -> true] across 2 minute buckets
    history.append(
      [
        { sampledAt: atSec(10), signal: 'cwr_p01_run', value: false, quality: 'good' },
        { sampledAt: atSec(20), signal: 'cwr_p01_run', value: true, quality: 'good' },
        { sampledAt: atSec(30), signal: 'cwr_p01_run', value: false, quality: 'good' },
        { sampledAt: atSec(70), signal: 'cwr_p01_trip', value: null, quality: 'missing' },
        { sampledAt: atSec(80), signal: 'cwr_p01_run', value: true, quality: 'good' },
      ],
      false,
    );
    expect(history.hasPendingWrites()).toBe(true);
    await history.drain();
    expect(history.hasPendingWrites()).toBe(false);

    // Calling drain() when idle is an immediate no-op
    const countBeforeIdleDrain = executed.length;
    await history.drain();
    expect(executed.length).toBe(countBeforeIdleDrain);

    const stateEventInsert = executed.find((e) =>
      e.sql.includes('INSERT INTO public.process_state_events'),
    );
    expect(stateEventInsert).toBeDefined();
    expect(stateEventInsert?.sql).toContain("COALESCE(r.value, 'null'::jsonb)");

    const events = JSON.parse(String(stateEventInsert?.values?.[0] ?? '[]')) as Array<{
      sampledAt: string;
      signal: string;
      value: unknown;
      quality: string;
    }>;
    expect(events).toEqual([
      { stationId: 'wtp', sampledAt: atSec(20), signal: 'cwr_p01_run', value: 'ON', quality: 'good' },
      { stationId: 'wtp', sampledAt: atSec(30), signal: 'cwr_p01_run', value: 'OFF', quality: 'good' },
      { stationId: 'wtp', sampledAt: atSec(70), signal: 'cwr_p01_trip', value: null, quality: 'missing' },
      { stationId: 'wtp', sampledAt: atSec(80), signal: 'cwr_p01_run', value: 'ON', quality: 'good' },
    ]);

    const snapshotUpserts = executed.filter((e) =>
      e.sql.includes('INSERT INTO public.process_minute_snapshots'),
    );
    expect(snapshotUpserts).toHaveLength(2);
  });

  it('guards telemetry_hour against non-contiguous gaps and skips redundant COUNT on includeTotal:false', async () => {
    const queries: string[] = [];
    const mock = createMockReadPool(async (sql) => {
      queries.push(sql);
      if (sql.includes('MIN(bucket_at) AS min_b')) {
        // Global range [00:00Z, 09:00Z] expects 10 hours, only 8 exist (2-hour gap!)
        return {
          rows: [
            {
              min_b: '2026-12-27T00:00:00.000Z',
              max_b: '2026-12-27T09:00:00.000Z',
              distinct_hours: 8,
            },
          ],
        };
      }
      if (sql.includes('COUNT(DISTINCT bucket_at)::int AS distinct_hours')) {
        // Requested range [02:00Z, 06:00Z) expects 4 hours, only 2 exist -> fallback!
        return { rows: [{ distinct_hours: 2 }] };
      }
      return { rows: [] };
    });
    dbAny.readPool = mock.pool;

    await scadaDb.queryHistory({
      fromUtc: '2026-12-27T02:00:00.000Z',
      toUtc: '2026-12-27T06:00:00.000Z',
      resolution: '1h',
      limit: 50,
    });
    expect(queries.some((q) => q.includes('FROM telemetry_minute'))).toBe(true);
    expect(queries.some((q) => q.includes('COUNT(*) OVER()::int AS __total_count'))).toBe(true);

    // Same gap check for 1d resolution falls back to telemetry_minute
    queries.length = 0;
    await scadaDb.queryHistory({
      fromUtc: '2026-12-26T18:30:00.000Z',
      toUtc: '2026-12-27T18:30:00.000Z',
      resolution: '1d',
      limit: 50,
    });
    expect(
      queries.some((q) => q.includes('UNION ALL') && q.includes('FROM telemetry_hour')),
    ).toBe(false);
    expect(queries.some((q) => q.includes('FROM telemetry_minute'))).toBe(true);

    // includeTotal: false with cursor skips COUNT(*) query
    queries.length = 0;
    dbAny.telemetryHourBoundsCache = null;
    const mockContiguous = createMockReadPool(async (sql) => {
      queries.push(sql);
      if (sql.includes('MIN(bucket_at) AS min_b')) {
        return {
          rows: [
            {
              min_b: '2026-12-27T00:00:00.000Z',
              max_b: '2026-12-27T09:00:00.000Z',
              distinct_hours: 10,
            },
          ],
        };
      }
      return { rows: [] };
    });
    dbAny.readPool = mockContiguous.pool;
    await scadaDb.queryHistory({
      fromUtc: '2026-12-27T02:00:00.000Z',
      toUtc: '2026-12-27T06:00:00.000Z',
      resolution: '1h',
      limit: 50,
      cursor: '2026-12-27T05:00:00.000Z|OHT-01',
      includeTotal: false,
    });
    expect(queries.some((q) => q.includes('SELECT COUNT(*)::int'))).toBe(false);
    expect(queries.some((q) => q.includes('FROM telemetry_hour'))).toBe(true);
  });

  it('sets Cache-Control: no-store on process history and preserves CWE-1236 fast-path sanitization', async () => {
    expect(sanitizeSpreadsheetText('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(sanitizeSpreadsheetText('+cmd')).toBe("'+cmd");
    expect(sanitizeSpreadsheetText('-12')).toBe("'-12");
    expect(sanitizeSpreadsheetText('@risk')).toBe("'@risk");
    expect(sanitizeSpreadsheetText(' =bad')).toBe("' =bad");
    expect(sanitizeSpreadsheetText('\t=bad')).toBe("'\t=bad");
    expect(sanitizeSpreadsheetText('2026-12-24 00:01:00')).toBe('2026-12-24 00:01:00');
    expect(sanitizeSpreadsheetText('WTP')).toBe('WTP');
    expect(sanitizeSpreadsheetText('—')).toBe('—');
    expect(sanitizeSpreadsheetText('')).toBe('');

    const server = Fastify();
    try {
      wtpStore.state.isDemo = true;
      await server.register(wtpRoutes);
      await server.register(historyRoutes, { prefix: '/oht-history' });
      const res = await server.inject(
        `/history?from=${encodeURIComponent(atMin(0))}&to=${encodeURIComponent(atMin(10))}&resolution=1m&signal=cwr_flow_m3h`,
      );
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
    } finally {
      await server.close();
    }
  });
});
