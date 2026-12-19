import { describe, expect, it } from 'vitest';
import { IpsStore, createIpsDemoPacket } from './telemetry/ipsStore.js';
import { env } from './config/env.js';
import { IpsLiveStateSchema, IpsRecordSchema } from '@dbl-scada/contracts';
import {
  ProcessHistory,
  resolveIntakeBounds,
} from './history/intakeHistory.js';

describe('IPS telemetry', () => {
  const now = Date.now();
  const sample = {
    device_id: 'IPS-01',
    boot_id: 'test',
    seq: 2,
    ts: new Date(now).toISOString(),
    signals: {
      lt: { value: 0, quality: 'good' },
      flow: { value: -12, quality: 'good' },
      m: { value: true, quality: 'good' },
    },
  };
  const tags = { level_pct: 'lt', flow_m3h: 'flow', p01_run: 'm' };
  it('limits telemetry to installed pumps and headers', () => {
    const packet = createIpsDemoPacket('IPS-04', 1, now);
    const five = new IpsStore('IPS-04', {}, true);
    five.ingest(packet, false, now);
    expect(five.state.signals.p05_run.status).toBe('DEMO');
    expect(five.state.signals.header2_pressure_bar.status).toBe('DEMO');
    for (const id of [
      'IPS-07.1',
      'IPS-12',
      'IPS-17',
      'IPS-18',
      'IPS-20',
    ] as const) {
      const twin = new IpsStore(id, {}, true);
      twin.ingest({ ...packet, device_id: id }, false, now);
      expect(twin.state.signals.p02_run.status).toBe('DEMO');
      expect(twin.state.signals.p03_run.status).toBe('UNMAPPED');
      expect(twin.state.signals.header2_pressure_bar.status).toBe('UNMAPPED');
    }
  });
  it('isolates stations, retained packets, sequence and clock skew', () => {
    const store = new IpsStore('IPS-01', tags);
    store.setConnected(true);
    for (const device_id of ['IPS-02', 'IPS-03'])
      expect(store.ingest({ ...sample, device_id }, false, now)).toEqual([]);
    expect(store.ingest(sample, true, now)).toEqual([]);
    expect(
      store.ingest(
        { ...sample, ts: new Date(now + 305_000).toISOString() },
        false,
        now,
      ),
    ).toEqual([]);
    expect(store.ingest(sample, false, now)).toHaveLength(3);
    expect(store.ingest(sample, false, now)).toEqual([]);
    expect(
      store.ingest(
        { ...sample, seq: 1, ts: new Date(now + 100).toISOString() },
        false,
        now + 100,
      ),
    ).toEqual([]);
    expect(store.state.signals.level_pct).toMatchObject({
      value: 0,
      status: 'LIVE',
    });
    expect(store.state.signals.flow_m3h.value).toBe(-12);
    expect(IpsLiveStateSchema.safeParse(store.state).success).toBe(true);
  });
  it('keeps quality and freshness independent and requires fresh observations on reconnect', () => {
    const store = new IpsStore('IPS-01', tags);
    store.setConnected(true);
    store.ingest(sample, false, now);
    const next = now + env.FRESHNESS_STALE_SECONDS * 1000;
    store.ingest(
      {
        ...sample,
        ts: new Date(next).toISOString(),
        seq: 3,
        signals: {
          lt: { value: null, quality: 'good' },
          m: { value: 1, quality: 'good' },
        },
      },
      false,
      next,
    );
    expect(store.state.signals.flow_m3h.status).toBe('STALE');
    expect(store.state.signals.level_pct).toMatchObject({
      value: null,
      status: 'UNKNOWN',
    });
    expect(store.state.signals.p01_run.status).toBe('FAULT');
    store.setConnected(false);
    store.setConnected(true);
    store.refresh(next + 1);
    // Brief reconnect blip does not slam signals to sticky OFFLINE; status reflects true age
    expect(store.state.signals.flow_m3h.status).toBe('STALE');
    store.refresh(now + env.FRESHNESS_OFFLINE_SECONDS * 1000);
    expect(store.state.signals.flow_m3h.status).toBe('OFFLINE');
  });
  it('keeps demo station history isolated even at equal timestamps', async () => {
    const query = resolveIntakeBounds(
      {
        resolution: 'raw',
        signal: 'level_pct',
        limit: 10,
        from: new Date(now - 5000).toISOString(),
      },
      now,
    );
    const history = new ProcessHistory('ips03', IpsRecordSchema);
    const store = new IpsStore('IPS-03', {}, true);
    history.append(
      store.ingest(createIpsDemoPacket('IPS-03', 1, now), false, now),
      true,
    );
    expect(store.state.signals.level_pct.status).toBe('DEMO');
    expect((await history.read(query, true)).records).toHaveLength(1);
    expect(
      (await new ProcessHistory('ips01', IpsRecordSchema).read(query, true))
        .records,
    ).toEqual([]);

    const runQuery = resolveIntakeBounds(
      {
        resolution: 'raw',
        signal: 'p01_run',
        limit: 10,
        from: new Date(now - 5000).toISOString(),
      },
      now,
    );
    const runRows = (await history.read(runQuery, true)).records;
    expect(runRows).toHaveLength(1);
    expect(['ON', 'OFF']).toContain(runRows[0].value);
    expect(typeof store.state.signals.p01_run.value).toBe('boolean');
  });
});
