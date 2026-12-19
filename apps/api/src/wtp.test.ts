import { describe, expect, it } from 'vitest';
import { WtpStore, createWtpDemoPacket } from './telemetry/wtpStore.js';

describe('WTP field adapter', () => {
  const now = Date.now();
  const data = (seq: number, values: Record<string, unknown>, seconds = 0) => ({
    device_id: 'WTP-01',
    ts: new Date(now + seconds * 1000).toISOString(),
    boot_id: 'test',
    seq,
    signals: Object.fromEntries(
      Object.entries(values).map(([tag, value]) => [
        tag,
        { value, quality: 'good' },
      ]),
    ),
  });
  it('ages each tank and drive independently and requires new observations after reconnect', () => {
    const store = new WtpStore(
      { clf01_run: 'motor', cwr_level_pct: 'level' },
      false,
      3,
      10,
    );
    store.setConnected(true);
    store.ingest(data(1, { motor: true, level: 0 }), false, now);
    store.ingest(data(2, { motor: true }, 4), false, now + 4000);
    expect(store.state.signals.cwr_level_pct).toMatchObject({
      value: 0,
      status: 'STALE',
    });
    expect(store.state.signals.clf01_run.status).toBe('LIVE');
    store.setConnected(false);
    store.setConnected(true);
    store.refresh(now + 5000);
    // Brief reconnect blip does not slam fresh signals to sticky OFFLINE
    expect(store.state.signals.clf01_run.status).toBe('LIVE');
    store.ingest(data(3, { level: 80 }, 6), false, now + 6000);
    expect(store.state.signals.cwr_level_pct).toMatchObject({
      value: 80,
      status: 'LIVE',
    });
    expect(store.state.signals.clf01_run.status).toBe('LIVE');
    // Ages naturally to STALE at >= 3s and OFFLINE at >= 10s
    store.refresh(now + 7500);
    expect(store.state.signals.clf01_run.status).toBe('STALE');
    store.refresh(now + 14000);
    expect(store.state.signals.clf01_run.status).toBe('OFFLINE');
    // Recovery via refresh if a fresh signal was previously OFFLINE
    store.state.signals.clf01_run.sampledAt = new Date(
      now + 13500,
    ).toISOString();
    store.refresh(now + 14000);
    expect(store.state.signals.clf01_run.status).toBe('LIVE');
  });
  it('validates calibrated ranges, real boolean feedback and packet identity', () => {
    const store = new WtpStore({
      aeration_ph: 'ph',
      cwr_level_pct: 'level',
      clf01_run: 'motor',
    });
    const packet = data(1, { ph: 15, level: -1, motor: 1 });
    store.setConnected(true);
    expect(
      store.ingest({ ...packet, device_id: 'INTAKE-01' }, false, now),
    ).toEqual([]);
    expect(store.ingest(packet, true, now)).toEqual([]);
    expect(
      store
        .ingest(packet, false, now)
        .every((row) => row.quality === 'bad' && row.value === null),
    ).toBe(true);
    expect(store.state.signals.aeration_ph.status).toBe('FAULT');
    expect(store.ingest(packet, false, now)).toEqual([]);
  });
  it('keeps independent electrical and bearing samples including signed power and zero', () => {
    const store = new WtpStore(
      {
        cwr_mfm_incom1_active_kw: 'k',
        cwr_mfm_pump4_current_r_a: 'a',
        cwr_mfm_pump1_pf: 'f',
        cwr_temp_275kw_p1_de_c: 'd',
        cwr_temp_500kw_p1_de_c: 'e',
      },
      false,
      3,
      10,
    );
    store.setConnected(true);
    store.ingest(
      data(1, { k: -5, a: 0, f: 1.4, d: 42, e: '-1.#J' }),
      false,
      now,
    );
    const s = store.state.signals;
    expect(s.cwr_mfm_incom1_active_kw.value).toBe(-5);
    expect(s.cwr_mfm_pump4_current_r_a.value).toBe(0);
    expect(s.cwr_mfm_pump1_pf.status).toBe('FAULT');
    expect(s.cwr_temp_500kw_p1_de_c.value).toBeNull();
    expect(s.cwr_temp_275kw_p1_de_c.value).toBe(42);
    store.ingest(data(2, { a: 2 }, 4), false, now + 4000);
    expect(store.state.signals.cwr_temp_275kw_p1_de_c.status).toBe('STALE');
    expect(store.state.signals.cwr_mfm_pump4_current_r_a.status).toBe('LIVE');
  });
  it('labels generated samples as demo on the simulation store', () => {
    const store = new WtpStore({ cwr_level_pct: 'cwr_level_pct' }, true);
    store.ingest(createWtpDemoPacket(1, now), false, now);
    expect(store.state.signals.cwr_level_pct.status).toBe('DEMO');
  });
  it('uses the same 3.5 m depth for each simulated filter meter and fill', () => {
    const { signals } = createWtpDemoPacket(15, now);
    for (let i = 1; i <= 16; i++) {
      const bed = 'filter' + String(i).padStart(2, '0') + '_inlet_level_';
      const metres = Number(signals[bed + 'm'].value);
      expect(metres).toBeGreaterThan(0);
      expect(metres).toBeLessThan(3.5);
      expect(signals[bed + 'pct'].value).toBeCloseTo((metres * 100) / 3.5, 2);
    }
  });
});
it('isolates the new WTP points from the legacy filter outlets', () => {
  const store = new WtpStore({
    filter16_flow_m3h: 'f',
    filter08_outlet_level_m: 'o',
    clf03_agitator04_run: 'a',
    lime02_mixer_run: 'm',
    cwr_ph: 'p',
  });
  store.setConnected(true);
  store.ingest({
    device_id: 'WTP-01',
    seq: 1,
    boot_id: 'section',
    ts: new Date().toISOString(),
    signals: Object.fromEntries(
      Object.entries({ f: 0, o: 2, a: true, m: false, p: 15 }).map(
        ([key, value]) => [key, { value, quality: 'good' }],
      ),
    ),
  });
  const s = store.state.signals;
  expect(s.filter16_flow_m3h.value).toBe(0);
  expect(s.filter16_inlet_level_m.status).toBe('UNMAPPED');
  expect(s.filter08_outlet_level_m.value).toBe(2);
  expect(s.clf03_agitator04_run.value).toBe(true);
  expect(s.lime02_mixer_run.value).toBe(false);
  expect(s.cwr_ph.status).toBe('FAULT');
});
