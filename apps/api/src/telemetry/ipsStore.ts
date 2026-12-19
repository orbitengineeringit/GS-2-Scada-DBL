import {
  IPS_SIGNAL_IDS,
  ipsPumps,
  ipsStationSignals,
  IpsPacketSchema,
  type IpsLiveState,
  type IpsSignalId,
  type IpsStationId,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { ProcessStore, type ProcessIngestOptions } from './processStore.js';

function validValue(id: IpsSignalId, value: number | boolean) {
  if (id.endsWith('_run') || id.endsWith('_trip'))
    return typeof value === 'boolean';
  if (typeof value !== 'number') return false;
  if (id === 'level_pct') return value >= 0 && value <= 100;
  if (id === 'level_m' || id === 'totalizer_m3') return value >= 0;
  return true;
}
export class IpsStore extends ProcessStore<IpsSignalId, IpsLiveState> {
  constructor(
    stationId: IpsStationId,
    mapping: Partial<Record<IpsSignalId, string>>,
    demo = false,
  ) {
    const signals = {} as IpsLiveState['signals'];
    for (const id of IPS_SIGNAL_IDS)
      signals[id] = {
        value: null,
        quality: 'missing',
        sampledAt: null,
        receivedAt: null,
        status: 'UNMAPPED',
      };
    super(
      {
        stationId,
        signals,
        sampledAt: null,
        isDemo: demo,
        prototypeBroker: true,
      },
      demo
        ? Object.fromEntries(ipsStationSignals(stationId).map((id) => [id, id]))
        : mapping,
      ipsStationSignals(stationId),
      IpsPacketSchema,
      validValue,
      demo,
      env.FRESHNESS_STALE_SECONDS,
      env.FRESHNESS_OFFLINE_SECONDS,
      stationId,
    );
  }
  override ingest(
    raw: unknown,
    retained = false,
    now = Date.now(),
    omitted?: ReadonlySet<string>,
    opts?: ProcessIngestOptions,
  ) {
    if (
      !raw ||
      typeof raw !== 'object' ||
      !('device_id' in raw) ||
      raw.device_id !== this.state.stationId
    )
      return [];
    return super.ingest(raw, retained, now, omitted, opts);
  }
}
const demo = env.ENABLE_DEMO_SIMULATOR && env.NODE_ENV !== 'production';
export const ipsStations = {
  'IPS-01': {
    topic: env.MQTT_IPS01_TOPIC,
    store: new IpsStore('IPS-01', env.IPS01_TAG_MAP, demo),
  },
  'IPS-03': {
    topic: env.MQTT_IPS03_TOPIC,
    store: new IpsStore('IPS-03', env.IPS03_TAG_MAP, demo),
  },
  'IPS-06': {
    topic: env.MQTT_IPS06_TOPIC,
    store: new IpsStore('IPS-06', env.IPS06_TAG_MAP, demo),
  },
  'IPS-08': {
    topic: env.MQTT_IPS08_TOPIC,
    store: new IpsStore('IPS-08', env.IPS08_TAG_MAP, demo),
  },
  'IPS-04': {
    topic: env.MQTT_IPS04_TOPIC,
    store: new IpsStore('IPS-04', env.IPS04_TAG_MAP, demo),
  },
  'IPS-07.1': {
    topic: env.MQTT_IPS071_TOPIC,
    store: new IpsStore('IPS-07.1', env.IPS071_TAG_MAP, demo),
  },
  'IPS-12': {
    topic: env.MQTT_IPS12_TOPIC,
    store: new IpsStore('IPS-12', env.IPS12_TAG_MAP, demo),
  },
  'IPS-17': {
    topic: env.MQTT_IPS17_TOPIC,
    store: new IpsStore('IPS-17', env.IPS17_TAG_MAP, demo),
  },
  'IPS-18': {
    topic: env.MQTT_IPS18_TOPIC,
    store: new IpsStore('IPS-18', env.IPS18_TAG_MAP, demo),
  },
  'IPS-20': {
    topic: env.MQTT_IPS20_TOPIC,
    store: new IpsStore('IPS-20', env.IPS20_TAG_MAP, demo),
  },
};

export function createIpsDemoPacket(
  device_id: IpsStationId,
  seq: number,
  now: number,
) {
  const phase = seq + Number(device_id.slice(4)) * 7;
  const level = 55 + 20 * Math.sin(phase / 12);
  const values: Partial<Record<IpsSignalId, number | boolean>> = {
    flow_m3h: 240 + 45 * Math.sin(phase / 9),
    totalizer_m3: 12450 + phase * 0.2,
    level_pct: level,
    level_m: level * 0.04,
    header_pressure_bar: 4.5 + Math.sin(phase / 8),
  };
  if (device_id === 'IPS-04')
    values.header2_pressure_bar = 3 + Math.sin(phase / 7);
  const pumps = ipsPumps(device_id);
  // Start with both headers in service, then exercise each branch separately.
  const cycle = (seq - 1) % 36;
  const active =
    device_id === 'IPS-04'
      ? cycle < 8
        ? ['01', '04']
        : cycle < 16
          ? ['01', '02', '04']
          : [pumps[Math.floor((cycle - 16) / 4)]]
      : [pumps[Math.floor((seq - 1) / 4) % pumps.length]];
  for (const n of pumps) {
    const run = active.includes(n);
    values[`p${n}_run`] = run;
    values[`p${n}_trip`] = false;
    values[`p${n}_flow_m3h`] = run ? 120 : 0;
    values[`pt${n}_bar`] = run ? 5 : 0;
  }
  const signals = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      { value, quality: 'good' },
    ]),
  );
  return {
    device_id,
    seq,
    ts: new Date(now).toISOString(),
    boot_id: 'ips-demo',
    signals,
  };
}
