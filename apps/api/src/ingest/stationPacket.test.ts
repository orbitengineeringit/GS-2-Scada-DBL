import { IntakeStore } from '../telemetry/intakeStore.js';
import { WtpStore } from '../telemetry/wtpStore.js';
import { describe, it, expect, vi } from 'vitest';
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
it('derives wash paths from matching, healthy valve positions in a single WTP packet', () => {
  const store = new WtpStore(siteTags['WTP-01']);
  store.setConnected(true);
  let offset = 0;
  const send = (data: Record<string, unknown>, status = 'live') => {
    offset += 1000;
    ingestStation(
      store,
      'WTP-01',
      {
        ...packet(offset),
        station_id: 'WTP-01',
        station_type: 'wtp',
        source: 'opcua_direct',
        status,
        data,
      },
      false,
      undefined,
      now + offset,
    );
    return store.state.signals;
  };
  const valve = (i: number, v: string, open: boolean) => {
    const key = `PLCnext_Arp_Plc_Eclr_MAPPING1_FB${i}_${v}_`;
    return {
      [key + 'OPEN_FB_DI']: open,
      [key + 'CLOSE_FB_DI']: !open,
      [key + 'TRIP_FB_DI']: false,
    };
  };
  for (let i = 1; i <= 16; i++) {
    const bedStore = new WtpStore(siteTags['WTP-01']);
    bedStore.setConnected(true);
    offset += 1000;
    const rows = ingestStation(
      bedStore,
      'WTP-01',
      {
        ...packet(offset),
        station_id: 'WTP-01',
        station_type: 'wtp',
        source: 'opcua_direct',
        status: 'live',
        data: {
          ...valve(i, 'BOV', true),
          ...valve(i, i % 2 ? 'BIV1' : 'BIV2', true),
        },
      },
      false,
      undefined,
      now + offset,
    );
    expect(rows.map((r) => r.signal)).toEqual([
      'filter' + String(i).padStart(2, '0') + '_backwash_path',
    ]);
    expect(
      Object.entries(bedStore.state.signals)
        .filter(([k, v]) => k.endsWith('_backwash_path') && v.value === true)
        .map(([k]) => k),
    ).toEqual(['filter' + String(i).padStart(2, '0') + '_backwash_path']);
  }
  const positions = send({
    ...valve(7, 'AIV1', true),
    ...valve(7, 'FIV', false),
    ...valve(16, 'FOV2', true),
    PLCnext_Arp_Plc_Eclr_NewProgram1_KW500P1_ACT_OP_FB: true,
    PLCnext_Arp_Plc_Eclr_CWR_VLV_KW22_2_ACT_CLOSING: false,
  });
  expect(positions.filter07_aiv1_open.value).toBe(true);
  expect(positions.filter07_fiv_open.value).toBe(false);
  expect(positions.filter16_fov2_open.value).toBe(true);
  expect(positions.cwr_p02_actuator_open.value).toBe(true);
  expect(positions.booster_p02_actuator_closing.value).toBe(false);
  for (const bad of [
    {
      ...valve(7, 'AIV1', true),
      PLCnext_Arp_Plc_Eclr_MAPPING1_FB7_AIV1_TRIP_FB_DI: true,
    },
    {
      ...valve(7, 'AIV1', true),
      PLCnext_Arp_Plc_Eclr_MAPPING1_FB7_AIV1_CLOSE_FB_DI: true,
    },
    { 'derived:filter07:aiv1': true },
    { ...valve(8, 'AIV1', true) },
  ])
    expect(send(bad).filter07_aiv1_open.value).toBeNull();
  const wash = { ...valve(5, 'BOV', true), ...valve(5, 'BIV2', true) };
  expect(
    send({ ...wash, ...valve(5, 'BOV', false) }).filter05_backwash_path.value,
  ).toBe(false);
  for (const bad of [
    { ...valve(5, 'BOV', true), ...valve(6, 'BIV1', true) },
    { 'derived:filter05:wash-path': true },
    { ...wash, PLCnext_Arp_Plc_Eclr_MAPPING1_FB5_BIV2_OPEN_FB_DI: 1 },
    { ...wash, PLCnext_Arp_Plc_Eclr_MAPPING1_FB5_BOV_CLOSE_FB_DI: true },
    { ...wash, PLCnext_Arp_Plc_Eclr_MAPPING1_FB5_BOV_TRIP_FB_DI: true },
    { ...wash, PLCnext_Arp_Plc_Eclr_MAPPING1_FB5_BIV2_TRIP_FB_DI: null },
  ])
    expect(send(bad).filter05_backwash_path.value).toBeNull();
  // Derived WTP filter tags follow the same data + freshness rule as ordinary tags:
  // upstream status flags (offline, visu_off, stale, omitted) do not suppress fresh data.
  for (const upstreamStatus of ['offline', 'visu_off', 'stale', undefined] as const) {
    offset += 1000;
    const frame: Record<string, unknown> = {
      ...packet(offset),
      station_id: 'WTP-01',
      station_type: 'wtp',
      source: 'opcua_direct',
      data: wash,
    };
    if (upstreamStatus === undefined) delete frame.status;
    else frame.status = upstreamStatus;
    ingestStation(store, 'WTP-01', frame, false, undefined, now + offset);
    expect(store.state.signals.filter05_backwash_path).toMatchObject({
      value: true,
      status: 'LIVE',
    });
  }
  // Partial packets omitting raw FB*_OPEN/CLOSE/TRIP_FB_DI bits must NOT synthesize
  // 96 spurious missing rows or overwrite previously known derived filter states.
  offset += 1000;
  const partialRows = ingestStation(
    store,
    'WTP-01',
    {
      ...packet(offset),
      station_id: 'WTP-01',
      station_type: 'wtp',
      source: 'opcua_direct',
      status: 'visu_off',
      data: { ...valve(8, 'AIV1', true), unrelated_tag: 123 },
    },
    false,
    undefined,
    now + offset,
  );
  expect(partialRows.map((r) => r.signal)).toEqual(['filter08_aiv1_open']);
  expect(store.state.signals.filter05_backwash_path).toMatchObject({
    value: true,
    status: 'LIVE',
  });
  expect(store.state.signals.filter08_aiv1_open).toMatchObject({
    value: true,
    status: 'LIVE',
  });
  // Genuinely age-stale packet marks derived filter signal STALE
  offset += 1000;
  ingestStation(
    store,
    'WTP-01',
    {
      ...packet(offset),
      station_id: 'WTP-01',
      station_type: 'wtp',
      source: 'opcua_direct',
      status: 'visu_off',
      last_rx_age_sec: env.FRESHNESS_STALE_SECONDS + 5,
      data: wash,
    },
    false,
    undefined,
    now + offset,
  );
  expect(store.state.signals.filter05_backwash_path.status).toBe('STALE');
  // Recover with fresh packet, then verify refresh() ages it out naturally
  expect(send(wash).filter05_backwash_path.status).toBe('LIVE');
  store.refresh(now + offset + env.FRESHNESS_STALE_SECONDS * 1000);
  expect(store.state.signals.filter05_backwash_path.status).not.toBe('LIVE');
});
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
  expect(ingestStation(s, 'IPS-03', packet(), false, undefined, now)).toEqual(
    [],
  );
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
    expect(
      ingestStation(
        s,
        'IPS-03',
        { ...packet(), ...diff },
        false,
        undefined,
        now,
      ),
    ).toEqual([]);
  // Moderate NTP drift (+5s) within DEFAULT_MAX_FUTURE_SKEW_MS is accepted
  expect(
    ingestStation(s, 'IPS-03', packet(5000), false, undefined, now).length,
  ).toBeGreaterThan(0);

  const s2 = setup();
  ingestStation(s2, 'IPS-03', packet(), false, undefined, now);
  ingestStation(
    s2,
    'IPS-03',
    { ...packet(5000), last_rx_age_sec: env.FRESHNESS_STALE_SECONDS + 10 },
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
  expect(s.state.signals.level_m.sampledAt).toBe(
    new Date(now - 1000).toISOString(),
  );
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

it('holds only absent readings on Intake and WTP and ignores upstream status flags when samples are fresh', () => {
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
      last_rx_age_sec = 1.5,
    ) {
      const frame = {
        ...packet(offset),
        station_id,
        station_type: isWtp ? 'wtp' : 'intake',
        source: isWtp ? 'opcua_direct' : 'passive_npcap',
        data,
        status,
        last_rx_age_sec,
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
    // Upstream status: 'offline' with fresh last_rx_age_sec MUST NOT mark STALE
    send(11000, {}, 'offline');
    expect(get().status).toBe('LIVE');
    // Genuine age >= FRESHNESS_STALE_SECONDS MUST mark STALE
    send(12000, {}, 'offline', env.FRESHNESS_STALE_SECONDS);
    expect(get().status).toBe('STALE');
    store.refresh(now + 26000);
    expect(get().status).toBe('STALE');
  }
});

describe('data-and-freshness liveness, ignored upstream status flags, fractional ms ts_ist, and sticky-stale recovery', () => {
  it('ingests fresh packets regardless of upstream status (visu_off, stale, offline, custom, or omitted) as LIVE without warnings', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const s = setup();
      const onStale = vi.fn();
      const onRecover = vi.fn();

      // status: 'visu_off' with fresh 12s age and non-null data -> ingested & LIVE
      const r1 = ingestStation(
        s,
        'IPS-03',
        { ...packet(0), status: 'visu_off', last_rx_age_sec: 12 },
        false,
        onStale,
        now,
        onRecover,
      );
      expect(r1).toHaveLength(3);
      expect(s.state.sourceStatus).toBe('live');
      expect(s.state.signals.level_m).toMatchObject({
        value: 0,
        status: 'LIVE',
      });
      expect(s.state.signals.p01_run).toMatchObject({
        value: false,
        status: 'LIVE',
      });
      expect(s.state.signals.pt01_bar).toMatchObject({
        value: null,
        quality: 'missing',
        status: 'UNKNOWN',
      });
      expect(onStale).not.toHaveBeenCalled();

      // status: 'stale' with fresh 53.6s age (like INTAKE-01 in prod!) -> ingested & LIVE
      const r2 = ingestStation(
        s,
        'IPS-03',
        {
          ...packet(5000),
          status: 'stale',
          last_rx_age_sec: 53.6,
          data: { IPS_3_Level: 2.1, IPS3_P_1_RUN_FB: true },
        },
        false,
        onStale,
        now + 5000,
        onRecover,
      );
      expect(r2).toHaveLength(2);
      expect(s.state.sourceStatus).toBe('live');
      expect(s.state.signals.level_m).toMatchObject({
        value: 2.1,
        status: 'LIVE',
      });
      expect(s.state.signals.p01_run).toMatchObject({
        value: true,
        status: 'LIVE',
      });
      expect(onStale).not.toHaveBeenCalled();

      // status: 'offline', arbitrary 'custom_script_flag', or omitted status -> ingested & LIVE
      for (const [step, status] of [
        [10000, 'offline'],
        [15000, 'custom_script_flag'],
        [20000, undefined],
      ] as const) {
        const frame: Record<string, unknown> = {
          ...packet(step),
          last_rx_age_sec: 2,
          data: { IPS_3_Level: 2 + step / 100000 },
        };
        if (status === undefined) delete frame.status;
        else frame.status = status;
        const rows = ingestStation(
          s,
          'IPS-03',
          frame,
          false,
          onStale,
          now + step,
          onRecover,
        );
        expect(rows).toHaveLength(1);
        expect(s.state.sourceStatus).toBe('live');
        expect(s.state.signals.level_m.status).toBe('LIVE');
      }
      expect(onStale).not.toHaveBeenCalled();

      const invalidSchemaWarnings = warnSpy.mock.calls.filter(([msg]) =>
        String(msg).includes('invalid_schema'),
      );
      expect(invalidSchemaWarnings).toEqual([]);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('routes genuinely age-stale captures (e.g. IPS-06 at 2468s) to markSourceStale as stale without fake fresh rows or downgrading OFFLINE', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const s = setup();
      const onStale = vi.fn();
      const onRecover = vi.fn();
      const first = ingestStation(
        s,
        'IPS-03',
        packet(0),
        false,
        onStale,
        now,
        onRecover,
      );
      expect(first).toHaveLength(3);
      expect(s.state.sourceStatus).toBe('live');

      const oldPacket = {
        ...packet(5000),
        status: 'visu_off',
        last_rx_age_sec: 2468.1,
      };
      const r1 = ingestStation(
        s,
        'IPS-03',
        oldPacket,
        false,
        onStale,
        now + 5000,
        onRecover,
      );
      expect(r1).toEqual([]);
      expect(s.state.sourceStatus).toBe('stale');
      expect(s.state.signals.level_m).toMatchObject({
        value: 0,
        status: 'STALE',
      });
      expect(s.state.signals.p01_run).toMatchObject({
        value: false,
        status: 'STALE',
      });
      expect(onStale).toHaveBeenCalledTimes(1);
      expect(onRecover).not.toHaveBeenCalled();

      // Repeated age-stale heartbeats must not spam broadcasts or invalid_schema logs
      const r2 = ingestStation(
        s,
        'IPS-03',
        { ...packet(10000), status: 'visu_off', last_rx_age_sec: 2473.1 },
        false,
        onStale,
        now + 10000,
        onRecover,
      );
      expect(r2).toEqual([]);
      expect(onStale).toHaveBeenCalledTimes(1);

      // Signals that age to OFFLINE stay OFFLINE when further age-stale packets arrive
      s.refresh(now + env.FRESHNESS_OFFLINE_SECONDS * 1000);
      expect(s.state.signals.level_m.status).toBe('OFFLINE');
      ingestStation(
        s,
        'IPS-03',
        {
          ...packet(env.FRESHNESS_OFFLINE_SECONDS * 1000),
          status: 'visu_off',
          last_rx_age_sec: env.FRESHNESS_OFFLINE_SECONDS + 300,
        },
        false,
        onStale,
        now + env.FRESHNESS_OFFLINE_SECONDS * 1000,
        onRecover,
      );
      expect(s.state.signals.level_m.status).toBe('OFFLINE');
      expect(s.state.sourceStatus).toBe('stale');

      const invalidSchemaWarnings = warnSpy.mock.calls.filter(([msg]) =>
        String(msg).includes('invalid_schema'),
      );
      expect(invalidSchemaWarnings).toEqual([]);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('handles IPS-20-style all-null data with last_rx_age_sec: null honestly as missing/UNKNOWN and never LIVE or 0', () => {
    const s = new IpsStore('IPS-20', siteTags['IPS-20']);
    s.setConnected(true);
    const onStale = vi.fn();
    ingestStation(
      s,
      'IPS-20',
      {
        station_id: 'IPS-20',
        station_type: 'ips',
        source: 'passive_npcap',
        status: 'visu_off',
        last_rx_age_sec: null,
        tags_live: 0,
        tags_total: 8,
        ts_unix: now / 1000,
        ts_ist: new Date(now).toISOString(),
        data: Object.fromEntries(
          Object.values(siteTags['IPS-20']).map((tag) => [tag, null]),
        ),
      },
      false,
      onStale,
      now,
    );
    expect(onStale).not.toHaveBeenCalled();
    const mappedSignals = Object.entries(s.state.signals).filter(
      ([id]) => id in siteTags['IPS-20'],
    );
    expect(mappedSignals).toHaveLength(Object.keys(siteTags['IPS-20']).length);
    for (const [, sig] of mappedSignals) {
      expect(sig).toMatchObject({
        value: null,
        quality: 'missing',
        status: 'UNKNOWN',
      });
    }
    expect(
      Object.values(s.state.signals).every((sig) => sig.status !== 'LIVE'),
    ).toBe(true);
  });

  it('recovers from age-stale when a fresh packet (even with status: visu_off) carries all unchanged deduped tags', () => {
    const s = setup();
    const onStale = vi.fn();
    const onRecover = vi.fn();
    // Sample at now - 1500
    expect(
      ingestStation(s, 'IPS-03', packet(0), false, onStale, now, onRecover),
    ).toHaveLength(3);
    // Genuinely old sample at now + 5000
    expect(
      ingestStation(
        s,
        'IPS-03',
        { ...packet(5000), status: 'visu_off', last_rx_age_sec: 300 },
        false,
        onStale,
        now + 5000,
        onRecover,
      ),
    ).toEqual([]);
    expect(s.state.sourceStatus).toBe('stale');
    expect(s.state.signals.level_m.status).toBe('STALE');
    expect(onStale).toHaveBeenCalledTimes(1);

    // Fresh packet at now + 6000 (even flagged visu_off!) with last_rx_age_sec = 7.5 ->
    // reconstructed sampledAt = now - 1500 (exact same ms & values -> records.length === 0!).
    const recovered = ingestStation(
      s,
      'IPS-03',
      { ...packet(6000), status: 'visu_off', last_rx_age_sec: 7.5 },
      false,
      onStale,
      now + 6000,
      onRecover,
    );
    expect(recovered).toEqual([]);
    expect(s.state.sourceStatus).toBe('live');
    expect(s.state.signals.level_m).toMatchObject({ value: 0, status: 'LIVE' });
    expect(s.state.signals.p01_run).toMatchObject({
      value: false,
      status: 'LIVE',
    });
    expect(onRecover).toHaveBeenCalledTimes(1);
    expect(onStale).toHaveBeenCalledTimes(1);

    // Subsequent identical live replay must not re-fire onRecover
    ingestStation(
      s,
      'IPS-03',
      { ...packet(6000), status: 'live', last_rx_age_sec: 7.5 },
      false,
      onStale,
      now + 6000,
      onRecover,
    );
    expect(onRecover).toHaveBeenCalledTimes(1);
  });

  it('accepts fractional milliseconds in ts_ist and tolerates data keys exceeding tags_total', () => {
    const s = setup();
    const istWithMs = new Date(now + 456).toISOString();
    expect(
      ingestStation(
        s,
        'IPS-03',
        {
          ...packet(0),
          ts_ist: istWithMs,
          ts_unix: now / 1000,
        },
        false,
        undefined,
        now + 456,
      ),
    ).toHaveLength(3);

    const wtp = new WtpStore({ inlet_flow_m3h: 'flow' });
    wtp.setConnected(true);
    expect(
      ingestStation(
        wtp,
        'WTP-01',
        {
          ...packet(1000),
          station_id: 'WTP-01',
          station_type: 'wtp',
          source: 'opcua_direct',
          tags_live: 1,
          tags_total: 1,
          data: { flow: 1200, extra_uncounted_tag: 42 },
        },
        false,
        undefined,
        now + 1000,
      ),
    ).toHaveLength(1);
  });
});
