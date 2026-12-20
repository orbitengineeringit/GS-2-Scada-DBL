import { describe, expect, it, vi } from 'vitest';
import {
  IntakeStore,
  createIntakeDemoPacket,
} from './telemetry/intakeStore.js';
import {
  IntakeHistory,
  ProcessHistory,
  intakeQuerySchema,
  resolveIntakeBounds,
} from './history/intakeHistory.js';
import {
  IntakeLiveStateSchema,
  IntakeRecordSchema,
  IpsLiveStateSchema,
  WtpLiveStateSchema,
  WtpRecordSchema,
  INTAKE_SIGNAL_IDS,
  createEmptyIntakeState,
  createEmptyWtpState,
} from '@dbl-scada/contracts';
import { env } from './config/env.js';
import { siteTags } from './config/siteTags.js';
import { ingestStation } from './ingest/stationPacket.js';
import { scadaDb } from './storage/db.js';

const start = Date.parse('2026-12-08T18:30:00Z');
function packet(
  seq: number,
  offset: number,
  signals: Record<string, unknown>,
  boot = 'A',
) {
  return {
    device_id: 'INTAKE-01',
    boot_id: boot,
    seq,
    ts: new Date(start + offset).toISOString(),
    signals,
  };
}
const good = (value: unknown) => ({ value, quality: 'good' });
const setup = () => {
  const store = new IntakeStore(
    { p03_run: 'run', pt02_bar: 'pt', totalizer_m3: 'total' },
    'unconfirmed',
    false,
    3,
    6,
  );
  store.setConnected(true);
  return store;
};

describe('Intake signal isolation and recovery', () => {
  it('ages each tag independently and never refreshes retained feedback after reconnect', () => {
    const store = setup();
    expect(store.state.signals.pt01_bar.status).toBe('UNMAPPED');
    store.ingest(packet(1, 0, { run: good(false), pt: good(0) }), false, start);
    store.ingest(packet(2, 3100, { run: good(true) }), false, start + 3100);
    expect(store.state.signals.pt02_bar).toMatchObject({
      value: 0,
      status: 'STALE',
    });
    expect(store.state.signals.p03_run).toMatchObject({
      value: true,
      status: 'LIVE',
    });
    store.setConnected(false);
    store.setConnected(true);
    store.ingest(packet(3, 3200, { run: good(true) }), true, start + 3200);
    // Brief broker reconnect blip does NOT slam fresh signals to sticky OFFLINE;
    // retained packet is still rejected and cannot refresh p03_run.
    expect(store.state.signals.p03_run.status).toBe('LIVE');
    expect(store.state.signals.p03_run.sampledAt).toBe(new Date(start + 3100).toISOString());
    store.ingest(packet(4, 3300, { pt: good(1.2) }), false, start + 3300);
    expect(store.state.signals.pt02_bar.status).toBe('LIVE');
    expect(store.state.signals.p03_run.status).toBe('LIVE');
    // Prolonged silence ages naturally to STALE and OFFLINE
    store.refresh(start + 6100);
    expect(store.state.signals.p03_run.status).toBe('STALE');
    store.refresh(start + 9100);
    expect(store.state.signals.p03_run.status).toBe('OFFLINE');
  });
  it('rejects replay and clock errors and accepts a reported totalizer reset to zero', () => {
    const store = setup();
    store.ingest(packet(5, 0, { total: good(100) }), false, start);
    for (const invalid of [
      packet(5, 20, { total: good(2) }),
      packet(4, 30, { total: good(3) }),
      packet(6, -1, { total: good(4) }),
      packet(7, 305_000, { total: good(5) }),
    ]) {
      expect(store.ingest(invalid, false, start + 100)).toHaveLength(0);
    }
    store.ingest(packet(0, 500, { total: good(0) }, 'B'), false, start + 500);
    expect(store.state.signals.totalizer_m3.value).toBe(0);
    expect(
      store.ingest(packet(6, 510, { total: good(101) }), false, start + 510),
    ).toHaveLength(0);
  });
  it('surfaces malformed, missing and bad quality independently', () => {
    const store = setup();
    store.ingest(
      packet(1, 0, {
        run: good(1),
        pt: good(null),
        total: { value: 8, quality: 'bad' },
      }),
      false,
      start,
    );
    expect(store.state.signals.p03_run).toMatchObject({
      status: 'FAULT',
      value: null,
    });
    expect(store.state.signals.pt02_bar).toMatchObject({
      status: 'UNKNOWN',
      value: null,
    });
    expect(store.state.signals.totalizer_m3).toMatchObject({
      status: 'FAULT',
      value: null,
    });
    expect(
      store.ingest({ ...packet(2, 0, {}), device_id: 'OHT-01' }, false, start),
    ).toEqual([]);
  });
  it('validates Incomer-1 & Incomer-2 electrical ranges, populates demo mode, and keeps unmapped prod tags UNMAPPED', () => {
    const incomerIds = [
      'incom1_voltage_v',
      'incom1_current_a',
      'incom1_pf',
      'incom2_voltage_v',
      'incom2_current_a',
      'incom2_pf',
    ] as const;

    // Default unmapped production state stays UNMAPPED
    const prodUnmapped = new IntakeStore({}, 'unconfirmed', false, 3, 6);
    prodUnmapped.setConnected(true);
    for (const id of incomerIds) {
      expect(prodUnmapped.state.signals[id]).toMatchObject({
        value: null,
        quality: 'missing',
        status: 'UNMAPPED',
      });
    }

    // Explicit INTAKE_TAG_MAP-style override maps incomers live cleanly
    const mapped = new IntakeStore(
      {
        incom1_voltage_v: 'INC1_V',
        incom1_current_a: 'INC1_A',
        incom1_pf: 'INC1_PF',
        incom2_voltage_v: 'INC2_V',
        incom2_current_a: 'INC2_A',
        incom2_pf: 'INC2_PF',
      },
      'unconfirmed',
      false,
      3,
      6,
    );
    mapped.setConnected(true);

    // Valid readings including 0, 6433.6, 50000, 1, -0.95
    mapped.ingest(
      packet(1, 0, {
        INC1_V: good(6433.6),
        INC1_A: good(25.4),
        INC1_PF: good(-0.95),
        INC2_V: good(0),
        INC2_A: good(0),
        INC2_PF: good(0),
      }),
      false,
      start,
    );
    expect(mapped.state.signals.incom1_voltage_v).toMatchObject({ value: 6433.6, quality: 'good', status: 'LIVE' });
    expect(mapped.state.signals.incom1_current_a).toMatchObject({ value: 25.4, quality: 'good', status: 'LIVE' });
    expect(mapped.state.signals.incom1_pf).toMatchObject({ value: -0.95, quality: 'good', status: 'LIVE' });
    expect(mapped.state.signals.incom2_voltage_v).toMatchObject({ value: 0, quality: 'good', status: 'LIVE' });
    expect(mapped.state.signals.incom2_current_a).toMatchObject({ value: 0, quality: 'good', status: 'LIVE' });
    expect(mapped.state.signals.incom2_pf).toMatchObject({ value: 0, quality: 'good', status: 'LIVE' });

    // Boundary valid PF = 1 and voltage = 50000
    mapped.ingest(
      packet(2, 100, { INC1_V: good(50000), INC1_PF: good(1) }),
      false,
      start + 100,
    );
    expect(mapped.state.signals.incom1_voltage_v).toMatchObject({ value: 50000, status: 'LIVE' });
    expect(mapped.state.signals.incom1_pf).toMatchObject({ value: 1, status: 'LIVE' });

    // Out-of-range rejections become FAULT / null / bad
    mapped.ingest(
      packet(3, 200, {
        INC1_V: good(-1),
        INC1_A: good(-0.1),
        INC1_PF: good(1.2),
        INC2_V: good(60000),
        INC2_PF: good(-1.1),
      }),
      false,
      start + 200,
    );
    expect(mapped.state.signals.incom1_voltage_v).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
    expect(mapped.state.signals.incom1_current_a).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
    expect(mapped.state.signals.incom1_pf).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
    expect(mapped.state.signals.incom2_voltage_v).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
    expect(mapped.state.signals.incom2_pf).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });

    // Demo packet populates both incomers and all 4 pumps' electrical telemetry cleanly inside DEMO mode
    const demoMap = Object.fromEntries(INTAKE_SIGNAL_IDS.map((id) => [id, id]));
    const demo = new IntakeStore(demoMap, 'toward_wtp', true);
    demo.ingest(createIntakeDemoPacket(1, start), false, start);
    expect(demo.state.signals.incom1_voltage_v.status).toBe('DEMO');
    expect(demo.state.signals.incom1_voltage_v.value).toBeGreaterThan(6000);
    expect(demo.state.signals.incom1_current_a.value).toBeGreaterThan(0);
    expect(demo.state.signals.incom1_pf.value).toBeGreaterThan(0.8);
    expect(demo.state.signals.incom1_pf.value).toBeLessThanOrEqual(1);
    expect(demo.state.signals.incom2_voltage_v).toMatchObject({ value: 0, status: 'DEMO' });
    expect(demo.state.signals.incom2_current_a).toMatchObject({ value: 0, status: 'DEMO' });
    expect(demo.state.signals.incom2_pf).toMatchObject({ value: 0, status: 'DEMO' });
    // seq=1 -> cycle=0 -> Pump 1 ON, Pumps 2-4 OFF
    expect(demo.state.signals.pump1_voltage_v.value).toBeGreaterThan(6300);
    expect(demo.state.signals.pump1_voltage_v.value).toBeLessThan(6500);
    expect(demo.state.signals.pump1_voltage_v.status).toBe('DEMO');
    expect(demo.state.signals.pump1_current_a.value).toBeGreaterThan(0);
    expect(demo.state.signals.pump1_current_a.status).toBe('DEMO');
    expect(demo.state.signals.pump1_pf.value).toBeGreaterThanOrEqual(0.89);
    expect(demo.state.signals.pump1_pf.value).toBeLessThanOrEqual(0.94);
    expect(demo.state.signals.pump1_pf.status).toBe('DEMO');
    for (const i of [2, 3, 4] as const) {
      expect(demo.state.signals[`pump${i}_voltage_v`].value).toBeGreaterThan(6300);
      expect(demo.state.signals[`pump${i}_voltage_v`].value).toBeLessThan(6500);
      expect(demo.state.signals[`pump${i}_voltage_v`].status).toBe('DEMO');
      expect(demo.state.signals[`pump${i}_current_a`]).toMatchObject({
        value: 0,
        quality: 'good',
        status: 'DEMO',
      });
      expect(demo.state.signals[`pump${i}_pf`]).toMatchObject({
        value: null,
        quality: 'missing',
        status: 'UNKNOWN',
      });
    }
  });

  it('maps all 29 verbatim live INTAKE-01 tags, handles null <-> number cleanly without warnings, validates pump electrical bounds, and coalesces nulls for 15m', async () => {
    const intakeTags = siteTags['INTAKE-01'];
    expect(Object.keys(intakeTags)).toHaveLength(29);
    expect(intakeTags).toMatchObject({
      incom1_voltage_v: 'Incomer_1_voltage',
      incom1_current_a: 'Income_1_Current',
      incom1_pf: 'Incomer_1_PF',
      incom2_voltage_v: 'Incomer_2_voltage',
      incom2_current_a: 'Income_2_Current',
      incom2_pf: 'Incomer_2_PF',
      pump1_voltage_v: 'Pump_1_voltage',
      pump1_current_a: 'Pump_1_Current',
      pump1_pf: 'Pump_1_PF',
      pump2_voltage_v: 'Pump_2_voltage',
      pump2_current_a: 'Pump_2_Current',
      pump2_pf: 'Pump_2_PF',
      pump3_voltage_v: 'Pump_3_voltage',
      pump3_current_a: 'Pump_3_Current',
      pump3_pf: 'Pump_3_PF',
      pump4_voltage_v: 'Pump_4_voltage',
      pump4_current_a: 'Pump_4_Current',
      pump4_pf: 'Pump_4_PF',
    });

    const store = new IntakeStore(intakeTags, 'unconfirmed', false, 15, 30);
    store.setConnected(true);
    const wireBase = (offsetSec: number, data: Record<string, unknown>) => ({
      station_id: 'INTAKE-01',
      station_type: 'intake',
      source: 'passive_npcap',
      status: 'live',
      last_rx_age_sec: 1.2,
      tags_live: Object.values(data).filter((v) => v !== null).length,
      tags_total: 29,
      ts_unix: Math.floor((start + offsetSec * 1000) / 1000),
      ts_ist: new Date(start + offsetSec * 1000).toISOString(),
      data,
    });

    const live29Data: Record<string, unknown> = {
      INTAKE_PUMP_1_PT: 0,
      INTAKE_PUMP_2_PT: 0,
      INTAKE_PUMP_3_PT: null,
      INTAKE_PUMP_4_PT: 36,
      INTAKE_HADER_PT: 36,
      INTAKE_FLOW: 177.589,
      INTAKE_TOTALIZER: 6406174,
      INTAKE_P3_RUN_FB: null,
      INTAKE_P1_RUN_FB: null,
      INTAKE_P2_RUN_FB: null,
      INTAKE_P4_RUN_FB: null,
      Income_2_Current: null,
      Incomer_2_voltage: null,
      Incomer_2_PF: null,
      Income_1_Current: null,
      Incomer_1_voltage: null,
      Incomer_1_PF: null,
      Pump_1_Current: 0,
      Pump_1_voltage: 6399.7173,
      Pump_1_PF: null,
      Pump_2_Current: 0,
      Pump_2_voltage: 6400.75,
      Pump_2_PF: null,
      Pump_3_Current: 0,
      Pump_3_voltage: 6405.3223,
      Pump_3_PF: null,
      Pump_4_Current: 0,
      Pump_4_voltage: 6400.6016,
      Pump_4_PF: null,
    };

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const history = new ProcessHistory('intake', IntakeRecordSchema, 60_000);
    const origMode = env.STORAGE_MODE;
    env.STORAGE_MODE = 'postgres';
    const saved: Array<Array<{ signal: string; value: unknown; quality: string }>> = [];
    const saveSpy = vi.spyOn(scadaDb, 'saveProcessBatch').mockImplementation(async (_proc, recs) => {
      saved.push(recs.map((r) => ({ signal: r.signal, value: r.value, quality: r.quality })));
      return true;
    });
    try {
      // t=0s: live 29-key frame (all Incomers null, Pump 1-4 HT V ~6400, I=0, PF=null)
      const r0 = ingestStation(store, 'INTAKE-01', wireBase(0, live29Data), false, undefined, start);
      expect(r0).toHaveLength(29);
      history.append(r0, false);
      expect(store.state.signals.incom1_voltage_v).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });
      expect(store.state.signals.incom1_current_a).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });
      expect(store.state.signals.incom2_current_a).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });
      expect(store.state.signals.pump1_voltage_v).toMatchObject({ value: 6399.7173, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump1_current_a).toMatchObject({ value: 0, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump1_pf).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });
      expect(store.state.signals.pump4_voltage_v).toMatchObject({ value: 6400.6016, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump4_pf).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });

      // t=10s: popup opens -> Incomer_1_voltage transitions null -> 6433.6; still null incomers stay missing & coalesced
      const r1 = ingestStation(
        store,
        'INTAKE-01',
        wireBase(10, { ...live29Data, Incomer_1_voltage: 6433.6, Income_1_Current: 18.2, Incomer_1_PF: 0.92 }),
        false,
        undefined,
        start + 10_000,
      );
      history.append(r1, false);
      expect(store.state.signals.incom1_voltage_v).toMatchObject({ value: 6433.6, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.incom1_current_a).toMatchObject({ value: 18.2, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.incom1_pf).toMatchObject({ value: 0.92, quality: 'good', status: 'LIVE' });

      // t=15s: popup closes -> Incomer_1_voltage transitions 6433.6 -> null (UNKNOWN / missing, not FAULT/0)
      const r2 = ingestStation(
        store,
        'INTAKE-01',
        wireBase(15, live29Data),
        false,
        undefined,
        start + 15_000,
      );
      history.append(r2, false);
      expect(store.state.signals.incom1_voltage_v).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });
      expect(store.state.signals.incom1_current_a).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });
      expect(store.state.signals.incom1_pf).toMatchObject({ value: null, quality: 'missing', status: 'UNKNOWN' });

      // t=600s: steady null at 10m is coalesced (< 15m heartbeat)
      const r3 = ingestStation(
        store,
        'INTAKE-01',
        wireBase(600, { Incomer_2_voltage: null, Pump_1_PF: null }),
        false,
        undefined,
        start + 600_000,
      );
      history.append(r3, false);

      // t=900s: steady null at 15m persists heartbeat
      const r4 = ingestStation(
        store,
        'INTAKE-01',
        wireBase(900, { Incomer_2_voltage: null, Pump_1_PF: null }),
        false,
        undefined,
        start + 900_000,
      );
      history.append(r4, false);
      await history.drain();

      expect(warnSpy).not.toHaveBeenCalled();
      expect(saved).toHaveLength(4);
      expect(saved[1]).toEqual([
        { signal: 'incom1_voltage_v', value: 6433.6, quality: 'good' },
        { signal: 'incom1_current_a', value: 18.2, quality: 'good' },
        { signal: 'incom1_pf', value: 0.92, quality: 'good' },
      ]);
      expect(saved[2]).toEqual([
        { signal: 'incom1_voltage_v', value: null, quality: 'missing' },
        { signal: 'incom1_current_a', value: null, quality: 'missing' },
        { signal: 'incom1_pf', value: null, quality: 'missing' },
      ]);
      expect(saved[3]).toEqual([
        { signal: 'incom2_voltage_v', value: null, quality: 'missing' },
        { signal: 'pump1_pf', value: null, quality: 'missing' },
      ]);

      // Bounds validation on Pump 1-4 electrical tags (0..50000 V, >= 0 A, |PF| <= 1)
      ingestStation(
        store,
        'INTAKE-01',
        wireBase(905, {
          Pump_1_voltage: 50000,
          Pump_1_Current: 42.5,
          Pump_1_PF: -0.95,
          Pump_2_voltage: 0,
          Pump_2_Current: 0,
          Pump_2_PF: 1,
          Pump_3_voltage: 50001,
          Pump_3_Current: -0.1,
          Pump_3_PF: 1.2,
          Pump_4_voltage: -1,
          Pump_4_PF: -1.1,
        }),
        false,
        undefined,
        start + 905_000,
      );
      expect(store.state.signals.pump1_voltage_v).toMatchObject({ value: 50000, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump1_current_a).toMatchObject({ value: 42.5, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump1_pf).toMatchObject({ value: -0.95, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump2_voltage_v).toMatchObject({ value: 0, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump2_current_a).toMatchObject({ value: 0, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump2_pf).toMatchObject({ value: 1, quality: 'good', status: 'LIVE' });
      expect(store.state.signals.pump3_voltage_v).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
      expect(store.state.signals.pump3_current_a).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
      expect(store.state.signals.pump3_pf).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
      expect(store.state.signals.pump4_voltage_v).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
      expect(store.state.signals.pump4_pf).toMatchObject({ value: null, quality: 'bad', status: 'FAULT' });
    } finally {
      warnSpy.mockRestore();
      saveSpy.mockRestore();
      env.STORAGE_MODE = origMode;
    }
  });

  it('keeps demo observations out of the real history', async () => {
    const history = new IntakeHistory();
    const demo = new IntakeStore({ p03_run: 'p03_run' }, 'toward_wtp', true);
    history.append(
      demo.ingest(createIntakeDemoPacket(1, start), false, start),
      true,
    );
    const query = resolveIntakeBounds(
      { resolution: 'raw', limit: 50 },
      start + 10,
    );
    expect((await history.read(query, true)).records).toHaveLength(1);
    expect((await history.read(query, false)).records).toEqual([]);
  });
});

it('uses IST clock hours, latest within bucket, and complete summaries before paging', async () => {
  const history = new IntakeHistory();
  const at = (h: string) =>
    new Date('2026-01-03T' + h + ':00+05:30').toISOString();
  const flow = (h: string, value: number | null) => ({
    signal: 'flow_m3h' as const,
    value,
    sampledAt: at(h),
    quality: value === null ? ('missing' as const) : ('good' as const),
  });
  history.append(
    [
      flow('01:03', 0),
      flow('01:01', 7),
      flow('12:00', 55),
      flow('23:00', 8),
      flow('23:06', null),
      { ...flow('23:03', 90), signal: 'well_level_pct' },
    ],
    true,
  );
  const q = resolveIntakeBounds(
    intakeQuerySchema.parse({
      from: at('00:00'),
      to: at('23:59'),
      resolution: '5m',
      timeOfDayStart: '22:00',
      timeOfDayEnd: '01:03',
      signals: 'flow_m3h,pt01_bar',
      limit: 1,
      summary: '1',
      order: 'asc',
    }),
  );
  const first = await history.read(q, true);
  expect(first.summary).toEqual([
    {
      signal: 'flow_m3h',
      count: 3,
      valid: 2,
      average: 4,
      minimum: 0,
      maximum: 8,
      latest: null,
    },
  ]);
  expect(first.records[0]).toMatchObject({ sampledAt: at('01:00'), value: 0 });
  const next = await history.read({ ...q, cursor: first.nextCursor! }, true);
  expect(next.records[0].value).toBe(8);
  const hourly = await history.read(
    { ...q, quality: 'good', resolution: '1h', order: 'desc' },
    true,
  );
  expect(hourly.records[0].sampledAt).toBe(at('01:00'));
  expect(hourly.summary?.[0].count).toBe(1);
  expect(
    intakeQuerySchema.safeParse({ signals: 'p01_run,cwr_ph' }).success,
  ).toBe(false);
  expect(intakeQuerySchema.safeParse({ timeOfDayStart: '24:03' }).success).toBe(
    false,
  );
});

it('normalizes _run values to ON/OFF in history and computes ON/OFF summary stats', async () => {
  const history = new IntakeHistory();
  const at = (s: number) => new Date(start + s * 1000).toISOString();
  history.append(
    [
      { signal: 'p01_run', value: true, sampledAt: at(10), quality: 'good' },
      { signal: 'p01_run', value: false, sampledAt: at(70), quality: 'good' },
    ],
    true,
  );
  const q = resolveIntakeBounds(
    intakeQuerySchema.parse({
      from: at(0),
      to: at(120),
      resolution: 'raw',
      signal: 'p01_run',
      summary: '1',
      order: 'asc',
    }),
  );
  const res = await history.read(q, true);
  expect(res.records.map((r) => r.value)).toEqual(['ON', 'OFF']);
  expect(res.summary).toEqual([
    {
      signal: 'p01_run',
      count: 2,
      valid: 2,
      average: 0.5,
      minimum: 0,
      maximum: 1,
      latest: 'OFF',
    },
  ]);
});

it('coalesces steady analog and null signals while immediately persisting state and quality transitions in postgres mode', async () => {
  const history = new ProcessHistory('intake', IntakeRecordSchema, 60_000);
  const origMode = env.STORAGE_MODE;
  env.STORAGE_MODE = 'postgres';
  const saved: Array<Array<{ signal: string; value: unknown; sampledAt: string; quality: string }>> = [];
  const saveSpy = vi.spyOn(scadaDb, 'saveProcessBatch').mockImplementation(async (_proc, recs) => {
    saved.push(recs.map((r) => ({ ...r })));
    return true;
  });
  const tripsSpy = vi.spyOn(history.trips, 'append');
  try {
    const t = (sec: number) => new Date(start + sec * 1000).toISOString();
    // t=0s: initial packet -> all signals persist immediately; _run normalized to ON/OFF
    history.append(
      [
        { signal: 'p01_run', value: true, sampledAt: t(0), quality: 'good' },
        { signal: 'p01_trip', value: false, sampledAt: t(0), quality: 'good' },
        { signal: 'flow_m3h', value: 120, sampledAt: t(0), quality: 'good' },
        { signal: 'pt01_bar', value: null, sampledAt: t(0), quality: 'missing' },
      ],
      false,
    );
    // t=5s: steady analog & steady null skipped, but _run transition & quality change persist immediately
    history.append(
      [
        { signal: 'p01_run', value: false, sampledAt: t(5), quality: 'good' },
        { signal: 'p01_trip', value: false, sampledAt: t(5), quality: 'good' },
        { signal: 'flow_m3h', value: 121, sampledAt: t(5), quality: 'good' },
        { signal: 'pt01_bar', value: null, sampledAt: t(5), quality: 'missing' },
      ],
      false,
    );
    // t=60s: valid analog >= 60s persists; unchanged null still skipped until 900s; quality change persists immediately
    history.append(
      [
        { signal: 'p01_run', value: false, sampledAt: t(60), quality: 'good' },
        { signal: 'p01_trip', value: true, sampledAt: t(60), quality: 'good' },
        { signal: 'flow_m3h', value: 122, sampledAt: t(60), quality: 'good' },
        { signal: 'pt01_bar', value: null, sampledAt: t(60), quality: 'missing' },
      ],
      false,
    );
    // t=900s: null heartbeat >= 900s persists
    history.append(
      [{ signal: 'pt01_bar', value: null, sampledAt: t(900), quality: 'missing' }],
      false,
    );
    await history.drain();

    expect(tripsSpy).toHaveBeenCalledTimes(4);
    expect(saved[0].map((r) => [r.signal, r.value])).toEqual([
      ['p01_run', 'ON'],
      ['p01_trip', false],
      ['flow_m3h', 120],
      ['pt01_bar', null],
    ]);
    expect(saved[1].map((r) => [r.signal, r.value])).toEqual([['p01_run', 'OFF']]);
    expect(saved[2].map((r) => [r.signal, r.value])).toEqual([
      ['p01_trip', true],
      ['flow_m3h', 122],
    ]);
    expect(saved[3].map((r) => [r.signal, r.value])).toEqual([['pt01_bar', null]]);
  } finally {
    saveSpy.mockRestore();
    tripsSpy.mockRestore();
    env.STORAGE_MODE = origMode;
  }
});

it('clears sticky stale and sourceStatus on fresh unchanged ProcessStore packet and validates sourceStatus contracts', () => {
  const store = setup();
  const onStateChange = vi.fn();
  expect(
    store.ingest(packet(1, 0, { pt: good(2.5) }), false, start, undefined, {
      publishedMs: start,
      allowSameSecond: true,
      onStateChange,
    }),
  ).toHaveLength(1);
  expect(store.state.sourceStatus).toBe('live');

  expect(store.markSourceStale(start + 1000, 'visu_off')).toBe(true);
  expect(store.state.sourceStatus).toBe('stale');
  expect(store.state.signals.pt02_bar.status).toBe('STALE');

  // Same exact sampledAt & value as packet 1 -> records.length === 0, MUST recover!
  expect(
    store.ingest(packet(2, 0, { pt: good(2.5) }), false, start + 1500, undefined, {
      publishedMs: start + 1500,
      allowSameSecond: true,
      onStateChange,
    }),
  ).toEqual([]);
  expect(store.state.sourceStatus).toBe('live');
  expect(store.state.signals.pt02_bar.status).toBe('LIVE');
  expect(onStateChange).toHaveBeenCalledTimes(1);

  for (const status of ['live', 'stale', 'offline', 'visu_off', null, undefined] as const) {
    expect(
      IntakeLiveStateSchema.safeParse({ ...createEmptyIntakeState(), sourceStatus: status })
        .success,
    ).toBe(true);
    expect(
      WtpLiveStateSchema.safeParse({ ...createEmptyWtpState(), sourceStatus: status }).success,
    ).toBe(true);
  }
  const emptyIps = {
    stationId: 'IPS-01' as const,
    signals: Object.fromEntries(
      [
        'flow_m3h', 'totalizer_m3', 'header_pressure_bar', 'level_m', 'level_pct',
        'p01_run', 'p01_trip', 'p01_flow_m3h', 'pt01_bar',
        'p02_run', 'p02_trip', 'p02_flow_m3h', 'pt02_bar',
        'p03_run', 'p03_trip', 'p03_flow_m3h', 'pt03_bar',
        'p04_run', 'p04_trip', 'p04_flow_m3h', 'pt04_bar',
        'p05_run', 'p05_trip', 'p05_flow_m3h', 'pt05_bar',
        'header2_pressure_bar',
      ].map((id) => [
        id,
        { value: null, quality: 'missing', sampledAt: null, receivedAt: null, status: 'UNMAPPED' },
      ]),
    ),
    sampledAt: null,
    isDemo: false,
    prototypeBroker: false,
    sourceStatus: 'visu_off' as const,
  };
  expect(IpsLiveStateSchema.safeParse(emptyIps).success).toBe(true);
});

it('persists short WTP valve transitions between analog history samples', async () => {
  const history = new ProcessHistory('wtp', WtpRecordSchema, 60_000);
  const mode = env.STORAGE_MODE;
  const save = vi.spyOn(scadaDb, 'saveProcessBatch').mockResolvedValue(true);
  env.STORAGE_MODE = 'postgres';
  try {
    [false, true, true, false].forEach((value, index) => {
      history.append([{
        signal: 'filter05_aiv2_open', quality: 'good', value,
        sampledAt: new Date(start + index * 5000).toISOString(),
      }], false);
    });
    await history.drain();
    expect(save.mock.calls.map(([, batch]) => batch[0].value)).toEqual([false, true, false]);
  } finally {
    save.mockRestore();
    env.STORAGE_MODE = mode;
  }
});

it('retains failed ProcessHistory batches without advancing lastPersisted, serializes flushes beyond 32 batches, and recovers isHealthy on success', async () => {
  const history = new ProcessHistory('intake', IntakeRecordSchema, 60_000);
  const origMode = env.STORAGE_MODE;
  const origHealthy = scadaDb.isHealthy;
  const dbAny = scadaDb as unknown as {
    pool: { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }> } | null;
  };
  const origPool = dbAny.pool;
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  env.STORAGE_MODE = 'postgres';
  scadaDb.configureSpool(null);

  let failPg = true;
  let activeQueries = 0;
  let maxConcurrent = 0;
  const committedPayloads: Array<Array<{ signal: string; value: unknown }>> = [];

  dbAny.pool = {
    query: async (_sql: string, values?: unknown[]) => {
      activeQueries++;
      maxConcurrent = Math.max(maxConcurrent, activeQueries);
      try {
        await new Promise((r) => setTimeout(r, 2));
        if (failPg) {
          throw Object.assign(new Error('simulated outage'), { code: '08006' });
        }
        const parsed = JSON.parse(String(values?.[0] ?? '[]')) as Array<{
          signal: string;
          value: unknown;
        }>;
        committedPayloads.push(parsed);
        return { rows: [] };
      } finally {
        activeQueries--;
      }
    },
  };

  try {
    // Initial state/trip batch fails both PG and spool (spool disabled)
    history.append(
      [
        { signal: 'p01_run', value: true, sampledAt: new Date(start).toISOString(), quality: 'good' },
        { signal: 'p01_trip', value: true, sampledAt: new Date(start).toISOString(), quality: 'good' },
        { signal: 'flow_m3h', value: 110, sampledAt: new Date(start).toISOString(), quality: 'good' },
      ],
      false,
    );
    await history.drain();

    expect(scadaDb.isHealthy).toBe(false);
    expect(history.getLastPersisted('p01_run')).toBeUndefined();
    expect(history.getLastPersisted('p01_trip')).toBeUndefined();
    expect(history.getLastPersisted('flow_m3h')).toBeUndefined();
    expect(history.getRetryQueueSize()).toBe(3);
    expect(
      warnSpy.mock.calls.some(([msg]) => String(msg).includes('08006: simulated outage')),
    ).toBe(true);

    // Queue 40 additional batches (>32 old drop threshold) including transitions
    for (let i = 1; i <= 40; i++) {
      history.append(
        [
          {
            signal: 'p01_run',
            value: i % 2 === 0,
            sampledAt: new Date(start + i * 1000).toISOString(),
            quality: 'good',
          },
        ],
        false,
      );
    }

    // Recover PG and drain -> all 41 batches commit serially and restore isHealthy
    failPg = false;
    await history.drain();

    expect(scadaDb.isHealthy).toBe(true);
    expect(maxConcurrent).toBe(1);
    expect(history.getRetryQueueSize()).toBe(0);
    expect(committedPayloads).toHaveLength(41);
    expect(history.getLastPersisted('p01_run')?.value).toBe('ON');
    expect(history.getLastPersisted('p01_trip')?.value).toBe(true);
    expect(history.getLastPersisted('flow_m3h')?.value).toBe(110);
  } finally {
    warnSpy.mockRestore();
    errSpy.mockRestore();
    dbAny.pool = origPool;
    scadaDb.isHealthy = origHealthy;
    env.STORAGE_MODE = origMode;
  }
});
