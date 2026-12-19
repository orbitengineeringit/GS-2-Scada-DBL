import { IntakeStore } from '../telemetry/intakeStore.js';
import { WtpStore } from '../telemetry/wtpStore.js';
import { it, expect } from 'vitest';
import { IpsStore } from '../telemetry/ipsStore.js';
import { siteTags } from '../config/siteTags.js';
import { ingestStation } from './stationPacket.js';
import {
  DEFAULT_MAX_FUTURE_SKEW_MS,
  IPS_STATION_IDS,
  ipsStationSignals,
  INTAKE_SIGNAL_IDS,
  WTP_SIGNAL_IDS,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
const now = Math.floor(Date.now() / 1000) * 1000;
function packet(offset = 0) {
  return {
    station_id: 'IPS-03',
    station_type: 'ips',
    source: 'passive_npcap',
    status: 'live',
    last_rx_age_sec: 1.5,
    tags_live: 2,
    tags_total: 10,
    ts_unix: (now + offset) / 1000,
    ts_ist: new Date(now + offset).toISOString(),
    data: { IPS_3_Level: 0, IPS_3_P1_PT: null, IPS3_P_1_RUN_FB: false },
  };
}
function setup() {
  const s = new IpsStore('IPS-03', siteTags['IPS-03']);
  s.setConnected(true);
  return s;
}
it('uses distinct configured tags for installed channels only', () => {
  for (const id of ['INTAKE-01', 'WTP-01', ...IPS_STATION_IDS] as const) {
    const tags = siteTags[id];
    const ids: readonly string[] =
      id === 'INTAKE-01'
        ? INTAKE_SIGNAL_IDS
        : id === 'WTP-01'
          ? WTP_SIGNAL_IDS
          : ipsStationSignals(id);
    expect(Object.keys(tags).every((key) => ids.includes(key))).toBe(true);
    expect(new Set(Object.values(tags)).size).toBe(Object.keys(tags).length);
  }
});
it('preserves source age, measured zero, false and unknown separately', () => {
  const s = setup();
  expect(
    ingestStation(s, 'IPS-03', packet(), false, undefined, now),
  ).toHaveLength(3);
  expect(s.state.signals.level_m).toMatchObject({
    value: 0,
    status: 'LIVE',
    sampledAt: new Date(now - 1500).toISOString(),
  });
  expect(s.state.signals.p01_run.value).toBe(false);
  expect(s.state.signals.pt01_bar.status).toBe('UNKNOWN');
  expect(s.state.signals.level_pct.status).toBe('UNMAPPED');
  expect(ingestStation(s, 'IPS-03', packet(), false, undefined, now)).toEqual([]);
});
it('rejects retained, wrong station, timestamp or source and clears staleSince on fresh live packet', () => {
  const s = setup();
  expect(ingestStation(s, 'IPS-03', packet(), true)).toEqual([]);
  for (const diff of [
    { station_id: 'IPS-04' },
    { ts_unix: 0 },
    { source: 'opcua_direct' },
    { station_type: 'wtp' },
    {
      ts_unix: Math.floor((now + DEFAULT_MAX_FUTURE_SKEW_MS + 5000) / 1000),
      ts_ist: new Date(
        Math.floor((now + DEFAULT_MAX_FUTURE_SKEW_MS + 5000) / 1000) * 1000,
      ).toISOString(),
    },
  ])
    expect(ingestStation(s, 'IPS-03', { ...packet(), ...diff }, false, undefined, now)).toEqual(
      [],
    );
  // Moderate NTP drift (+5s) within DEFAULT_MAX_FUTURE_SKEW_MS is accepted
  expect(
    ingestStation(s, 'IPS-03', packet(5000), false, undefined, now).length,
  ).toBeGreaterThan(0);

  const s2 = setup();
  ingestStation(s2, 'IPS-03', packet(), false, undefined, now);
  ingestStation(
    s2,
    'IPS-03',
    { ...packet(5000), status: 'stale' },
    false,
    undefined,
    now + 5000,
  );
  s2.refresh(now + 6000);
  expect(s2.state.signals.level_m.status).toBe('STALE');
  // Recovery packet published after staleSince (6000 > 5000) whose reconstructed
  // sampledAt (6000 - 3000 = 3000) is <= staleSince (5000) MUST still clear staleSince!
  ingestStation(
    s2,
    'IPS-03',
    { ...packet(6000), last_rx_age_sec: 3.0 },
    false,
    undefined,
    now + 6000,
  );
  expect(s2.state.signals.level_m.status).toBe('LIVE');
  expect(s2.state.signals.p01_run.status).toBe('LIVE');
});

it('handles same-second updates, last_rx_age_sec jitter, and exact-ms collisions without losing updates', () => {
  const s = setup();
  // First packet at t=0, age=1.0 -> sampledAt = now - 1000
  const r1 = ingestStation(
    s,
    'IPS-03',
    {
      ...packet(0),
      last_rx_age_sec: 1.0,
      data: { IPS_3_Level: 1.2, IPS3_P_1_RUN_FB: false },
    },
    false,
    undefined,
    now,
  );
  expect(r1).toHaveLength(2);
  // Same ts_unix second with changed value -> MUST NOT be dropped
  const r2 = ingestStation(
    s,
    'IPS-03',
    {
      ...packet(0),
      last_rx_age_sec: 1.0,
      data: { IPS_3_Level: 1.5, IPS3_P_1_RUN_FB: true },
    },
    false,
    undefined,
    now,
  );
  expect(r2).toHaveLength(2);
  expect(s.state.signals.level_m.value).toBe(1.5);
  expect(s.state.signals.p01_run.value).toBe(true);
  // Exact duplicate in same second -> skipped
  expect(
    ingestStation(
      s,
      'IPS-03',
      {
        ...packet(0),
        last_rx_age_sec: 1.0,
        data: { IPS_3_Level: 1.5, IPS3_P_1_RUN_FB: true },
      },
      false,
      undefined,
      now,
    ),
  ).toEqual([]);
  // Later published second with higher last_rx_age_sec (jitter moves sampledMs backwards)
  const r3 = ingestStation(
    s,
    'IPS-03',
    {
      ...packet(1000),
      last_rx_age_sec: 3.5,
      data: { IPS_3_Level: 1.5, IPS_3_P1_PT: 4.2 },
    },
    false,
    undefined,
    now + 1000,
  );
  expect(r3.map((r) => r.signal)).toEqual(['pt01_bar']);
  expect(s.state.signals.pt01_bar.value).toBe(4.2);
  // Unchanged level_m kept its fresher timestamp instead of regressing
  expect(s.state.signals.level_m.sampledAt).toBe(new Date(now - 1000).toISOString());
});

it('keeps the PLC header, line, winding and meter register order', () => {
  const w = siteTags['WTP-01'];
  expect(siteTags['IPS-04'].header_pressure_bar).toBe('IPS4_BL_Hader');
  expect(siteTags['IPS-04'].header2_pressure_bar).toBe('IPS4_SL_Hader');
  expect(w.cwr_pressure_bar).toMatch(/PT_5$/);
  expect(w.booster_pressure_bar).toMatch(/PT_8$/);
  expect(w.cwr_totalizer_m3).toMatch(/FLOW_3$/);
  expect(w.booster_flow_m3h).toMatch(/FLOW_2$/);
  expect(w.cwr_temp_275kw_p2_de_c).toMatch(/TEMP1$/);
  expect(w.cwr_temp_275kw_p1_winding_c).toMatch(/TEMP11$/);
  expect(w.cwr_mfm_incom1_voltage_yn_v).toMatch(/EM_1_R14$/);
  expect(w.cwr_mfm_pump4_reactive_kvar).toMatch(/EM_5_R16$/);
  expect(w.filter16_flow_m3h).toMatch(/IO_FB16_ROF$/);
});

it('binds recovered motor feedback and keeps the two sludge pump pairs separate', () => {
  const w = siteTags['WTP-01'];
  expect(w.flash_mixer_run).toMatch(/IO_MAPIING_FLASH_MIXER_RUN_FB$/);
  expect(w.lime02_mixer_run).toMatch(/LIME_DT_AGITATOR2_OFB_DIM$/);
  expect(w.sludge_p02_run).toMatch(/SLUDGE_P2_ON_FB$/);
  expect(w.drying_p01_trip).toMatch(/SLUDGE_P3_TRIP_FB$/);
  expect(w.drying_p02_run).toMatch(/SLUDGE_P4_ON_FB$/);
});
it('retains numeric and boolean samples across partial packets without synthetic missing history', () => {
  const s = setup();
  const send = (offset: number, data: Record<string, unknown>) =>
    ingestStation(
      s,
      'IPS-03',
      { ...packet(offset), data },
      false,
      undefined,
      now + offset,
    );
  send(0, { IPS_3_Level: 0, IPS3_P_1_RUN_FB: true });
  const originalLevel = { ...s.state.signals.level_m };
  const originalRun = { ...s.state.signals.p01_run };
  s.refresh(now + 7000);
  expect(s.state.signals.level_m).toEqual(originalLevel);
  expect(s.state.signals.p01_run).toEqual(originalRun);
  const rows = send(8000, { IPS_3_P1_PT: 1 });
  expect(rows.map((r) => r.signal)).toEqual(['pt01_bar']);
  expect(s.state.signals.level_m).toEqual(originalLevel);
  expect(s.state.signals.p01_run).toEqual(originalRun);
  send(10000, { IPS_3_Level: 2.3 });
  expect(s.state.signals.level_m.value).toBe(2.3);
  send(15000, { IPS_3_P1_PT: 1 });
  send(20000, { IPS_3_P1_PT: 2 });
  expect(s.state.signals.level_m.value).toBe(2.3);
  // Past the old 15s grace deadline: MUST still be LIVE until FRESHNESS_STALE_SECONDS
  s.refresh(now + 23500);
  expect(s.state.signals.level_m.status).toBe('LIVE');
  expect(s.state.signals.p01_run.status).toBe('LIVE');
  // Age naturally to STALE and OFFLINE relative to each signal's own sampledAt
  // (p01_run sampled at now - 1500; level_m refreshed at now + 8500)
  s.refresh(now - 1500 + env.FRESHNESS_STALE_SECONDS * 1000);
  expect(s.state.signals.p01_run.status).toBe('STALE');
  expect(s.state.signals.level_m.status).toBe('LIVE');
  s.refresh(now + 8500 + env.FRESHNESS_STALE_SECONDS * 1000);
  expect(s.state.signals.level_m.status).toBe('STALE');
  s.refresh(now + 8500 + env.FRESHNESS_OFFLINE_SECONDS * 1000);
  expect(s.state.signals.level_m.status).toBe('OFFLINE');
  // Explicit null in p.data IS honestly marked missing/UNKNOWN
  send(24000, { IPS_3_Level: 3 });
  send(25000, { IPS_3_Level: null });
  expect(s.state.signals.level_m).toMatchObject({
    value: null,
    quality: 'missing',
    status: 'UNKNOWN',
  });
});

it('clamps tiny negative zero-drift while rejecting genuine out-of-range faults', () => {
  const wtp = new WtpStore({
    filter11_inlet_level_m: 'lvl_m',
    cwr_level_pct: 'lvl_pct',
    cwr_chlorine_mgl: 'cl',
    filter09_inlet_level_m: 'bad_m',
  });
  wtp.setConnected(true);
  const frame = {
    ...packet(0),
    station_id: 'WTP-01',
    station_type: 'wtp',
    source: 'opcua_direct',
    data: { lvl_m: -0.004, lvl_pct: -0.3, cl: -0.02, bad_m: -0.5 },
  };
  ingestStation(wtp, 'WTP-01', frame, false, undefined, now);
  expect(wtp.state.signals.filter11_inlet_level_m).toMatchObject({
    value: 0,
    quality: 'good',
    status: 'LIVE',
  });
  expect(wtp.state.signals.cwr_level_pct).toMatchObject({
    value: 0,
    quality: 'good',
    status: 'LIVE',
  });
  expect(wtp.state.signals.cwr_chlorine_mgl).toMatchObject({
    value: 0,
    quality: 'good',
    status: 'LIVE',
  });
  expect(wtp.state.signals.filter09_inlet_level_m).toMatchObject({
    value: null,
    quality: 'bad',
    status: 'FAULT',
  });
});

it('holds only absent readings on Intake and WTP and never hides explicit source failure', () => {
  const intake = new IntakeStore({ flow_m3h: 'flow' }, 'toward_wtp');
  const wtp = new WtpStore({ inlet_flow_m3h: 'flow' });
  for (const store of [intake, wtp]) {
    const isWtp = store === wtp;
    const station_id = isWtp ? 'WTP-01' : 'INTAKE-01';
    const get = () =>
      isWtp ? wtp.state.signals.inlet_flow_m3h : intake.state.signals.flow_m3h;
    store.setConnected(true);
    function send(
      offset: number,
      data: Record<string, number>,
      status = 'live',
    ) {
      const frame = {
        ...packet(offset),
        station_id,
        station_type: isWtp ? 'wtp' : 'intake',
        source: isWtp ? 'opcua_direct' : 'passive_npcap',
        data,
        status,
      };
      if (store instanceof WtpStore)
        ingestStation(store, station_id, frame, false, undefined, now + offset);
      else
        ingestStation(store, station_id, frame, false, undefined, now + offset);
    }
    send(0, { flow: 3 });
    const ts = get().sampledAt;
    send(5000, { other: 4 });
    expect(get()).toMatchObject({ status: 'LIVE', value: 3, sampledAt: ts });
    send(9000, { flow: 0 });
    expect(get()).toMatchObject({ status: 'LIVE', value: 0 });
    send(10000, { other: 4 });
    send(11000, {}, 'offline');
    expect(get().status).toBe('STALE');
    store.refresh(now + 26000);
    expect(get().status).toBe('STALE');
  }
});
