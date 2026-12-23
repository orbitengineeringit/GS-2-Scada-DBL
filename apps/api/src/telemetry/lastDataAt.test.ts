import { afterEach, describe, expect, it, vi } from 'vitest';
import { OhtLiveStateSchema, WsSnapshotMessageSchema } from '@dbl-scada/contracts';
import { LiveTelemetryStore, liveTelemetryStore } from './liveStore.js';
import { scadaDb } from '../storage/db.js';
import { wsManager } from '../live/wsServer.js';

describe('OHT lastDataAt hydration & contracts', () => {
  afterEach(() => {
    const dbAny = scadaDb as unknown as { pool: unknown; readPool: unknown };
    dbAny.pool = null;
    dbAny.readPool = null;
    scadaDb.setMaintenancePause(false);
    scadaDb.isHealthy = true;
    vi.restoreAllMocks();
  });

  it('OhtLiveStateSchema accepts lastDataAt as ISO string, null, or omitted', () => {
    const baseState = {
      ohtId: 'OHT-01' as const,
      status: 'OFFLINE' as const,
      metrics: {
        level_pct: null,
        chlorine_mg_l: null,
        flow_m3h: null,
        totalizer_m3: null,
        temperature_c: null,
      },
      quality: {
        level_pct: 'missing' as const,
        chlorine_mg_l: 'missing' as const,
        flow_m3h: 'missing' as const,
        totalizer_m3: 'missing' as const,
        temperature_c: 'missing' as const,
      },
      sampledAt: null,
      receivedAt: null,
      ageSeconds: null,
      seq: null,
      bootId: null,
      isDemo: false,
      activeAlarmsCount: 0,
    };

    const withIso = OhtLiveStateSchema.safeParse({
      ...baseState,
      lastDataAt: '2026-12-20T10:15:00.000Z',
    });
    expect(withIso.success).toBe(true);
    if (withIso.success) {
      expect(withIso.data.lastDataAt).toBe('2026-12-20T10:15:00.000Z');
    }

    const withNull = OhtLiveStateSchema.safeParse({
      ...baseState,
      lastDataAt: null,
    });
    expect(withNull.success).toBe(true);
    if (withNull.success) {
      expect(withNull.data.lastDataAt).toBeNull();
    }

    const omitted = OhtLiveStateSchema.safeParse(baseState);
    expect(omitted.success).toBe(true);
    if (omitted.success) {
      expect(omitted.data.lastDataAt).toBeUndefined();
    }
  });

  it('hydrateLastDataTimes sets lastDataAt only while keeping OFFLINE, sampledAt=null, and all metrics null', () => {
    const store = new LiveTelemetryStore();
    const initial = store.getOhtState('OHT-01');
    expect(initial?.lastDataAt).toBeNull();

    const ts = '2026-12-20T10:15:00.000Z';
    const olderTs = '2026-12-19T08:00:00.000Z';
    store.hydrateLastDataTimes(
      new Map([
        ['OHT-01', ts],
        ['OHT-99', '2026-12-20T11:00:00.000Z'],
      ])
    );
    // Attempting to hydrate an older timestamp or invalid timestamp must not regress lastDataAt
    store.hydrateLastDataTimes({
      'OHT-01': olderTs,
      'OHT-02': 'not-a-timestamp',
      'OHT-03': '2026-12-21T05:30:00+05:30',
    });

    const oht1 = store.getOhtState('OHT-01');
    expect(oht1).toMatchObject({
      ohtId: 'OHT-01',
      status: 'OFFLINE',
      sampledAt: null,
      receivedAt: null,
      ageSeconds: null,
      seq: null,
      bootId: null,
      lastDataAt: ts,
      metrics: {
        level_pct: null,
        chlorine_mg_l: null,
        flow_m3h: null,
        totalizer_m3: null,
        temperature_c: null,
      },
      quality: {
        level_pct: 'missing',
        chlorine_mg_l: 'missing',
        flow_m3h: 'missing',
        totalizer_m3: 'missing',
        temperature_c: 'missing',
      },
    });

    // Timezone offset normalized to UTC ISO
    expect(store.getOhtState('OHT-03')?.lastDataAt).toBe('2026-12-21T00:00:00.000Z');
    expect(store.getOhtState('OHT-02')?.lastDataAt).toBeNull();
    // Freshness watchdog must leave hydrated offline tanks untouched with null ageSeconds
    expect(store.evaluateFreshness()).toEqual([]);
    expect(store.getOhtState('OHT-01')?.status).toBe('OFFLINE');
    expect(store.getOhtState('OHT-01')?.ageSeconds).toBeNull();
    // Snapshot exposes lastDataAt cleanly
    expect(store.getSnapshot()['OHT-01'].lastDataAt).toBe(ts);
  });

  it('updateTelemetry advances lastDataAt and never regresses it with an older or invalid timestamp', () => {
    const store = new LiveTelemetryStore();
    const hydratedTs = '2026-12-22T10:00:00.000Z';
    store.hydrateLastDataTimes(new Map([['OHT-04', hydratedTs]]));

    // Older out-of-order sample must not regress lastDataAt
    const olderSampleTs = '2026-12-22T09:00:00.000Z';
    const afterOlder = store.updateTelemetry(
      'OHT-04',
      { level_pct: 40, chlorine_mg_l: 0.4, flow_m3h: 12, totalizer_m3: 100 },
      { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
      olderSampleTs,
      new Date().toISOString(),
      1,
      'boot-1',
      false
    );
    expect(afterOlder.lastDataAt).toBe(hydratedTs);

    // Newer live sample advances lastDataAt
    const newerTs = new Date(Date.now() - 2000).toISOString();
    const afterNewer = store.updateTelemetry(
      'OHT-04',
      { level_pct: 45, chlorine_mg_l: 0.5, flow_m3h: 15, totalizer_m3: 105 },
      { level_pct: 'good', chlorine_mg_l: 'good', flow_m3h: 'good', totalizer_m3: 'good' },
      newerTs,
      new Date().toISOString(),
      2,
      'boot-1',
      false
    );
    expect(afterNewer.status).toBe('LIVE');
    expect(afterNewer.lastDataAt).toBe(newerTs);
    expect(store.getOhtState('OHT-04')?.lastDataAt).toBe(newerTs);

    // Invalid timestamp must not clear or regress lastDataAt
    const afterInvalid = store.updateTelemetry(
      'OHT-04',
      { level_pct: 46 },
      { level_pct: 'good' },
      'invalid-date',
      new Date().toISOString(),
      3,
      'boot-1',
      false
    );
    expect(afterInvalid.lastDataAt).toBe(newerTs);
  });

  it('wsManager.buildSnapshotMessage includes lastDataAt and validates against WsSnapshotMessageSchema', () => {
    const hydrateTs = '2026-12-23T06:00:00.000Z';
    const prev = liveTelemetryStore.getOhtState('OHT-22')?.lastDataAt ?? null;
    liveTelemetryStore.hydrateLastDataTimes(new Map([['OHT-22', hydrateTs]]));
    const snapshot = wsManager.buildSnapshotMessage();
    expect(WsSnapshotMessageSchema.safeParse(snapshot).success).toBe(true);
    expect(snapshot.ohts['OHT-22']?.lastDataAt).toBe(
      prev && Date.parse(prev) > Date.parse(hydrateTs) ? prev : hydrateTs
    );
  });

  it('scadaDb.getLatestOhtBucketTimes returns empty map in memory mode and during maintenance pause', async () => {
    const memMap = await scadaDb.getLatestOhtBucketTimes(['OHT-01', 'OHT-02']);
    expect(memMap.size).toBe(0);

    const dbAny = scadaDb as unknown as { readPool: { query: ReturnType<typeof vi.fn> } | null };
    const queryMock = vi.fn().mockResolvedValue({
      rows: [
        { oht_id: 'OHT-01', bucket_at: new Date('2026-12-20T12:34:00.000Z') },
        { oht_id: 'OHT-06', bucket_at: '2026-12-23T19:00:00+05:30' },
        { oht_id: 'OHT-99', bucket_at: new Date('2026-12-23T19:00:00.000Z') },
        { oht_id: 'OHT-02', bucket_at: null },
      ],
    });
    dbAny.readPool = { query: queryMock };

    // Maintenance pause skips DB query safely
    scadaDb.setMaintenancePause(true);
    const pausedMap = await scadaDb.getLatestOhtBucketTimes(['OHT-01']);
    expect(pausedMap.size).toBe(0);
    expect(queryMock).not.toHaveBeenCalled();

    scadaDb.setMaintenancePause(false);
    const result = await scadaDb.getLatestOhtBucketTimes(['OHT-01', 'OHT-02', 'OHT-06', 'OHT-01', 'BAD']);
    expect(queryMock).toHaveBeenCalledTimes(1);
    const firstCall = queryMock.mock.calls[0];
    expect(firstCall).toBeDefined();
    const [sql, params] = firstCall!;
    expect(String(sql)).toMatch(/LEFT JOIN LATERAL/i);
    expect(String(sql)).toMatch(/ORDER BY bucket_at DESC/i);
    expect(String(sql)).toMatch(/LIMIT 1/i);
    expect(params).toEqual([['OHT-01', 'OHT-02', 'OHT-06']]);
    expect(result.get('OHT-01')).toBe('2026-12-20T12:34:00.000Z');
    expect(result.get('OHT-06')).toBe('2026-12-23T13:30:00.000Z');
    expect(result.has('OHT-02')).toBe(false);
    expect(result.has('OHT-99')).toBe(false);
    expect(result.size).toBe(2);

    // Query failure returns empty map gracefully
    queryMock.mockRejectedValueOnce(new Error('connection lost'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failed = await scadaDb.getLatestOhtBucketTimes(['OHT-01']);
    expect(failed.size).toBe(0);
    expect(scadaDb.isHealthy).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
  });
});
