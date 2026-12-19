import {
  createEmptyWtpState,
  filterBedFillPercent,
  WTP_FILTER_DEPTH_M,
  WTP_SIGNAL_IDS,
  WtpPacketSchema,
  type WtpLiveState,
  type WtpSignalId,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { ProcessStore } from './processStore.js';

function validValue(id: WtpSignalId, value: number | boolean) {
  if (
    id.endsWith('_run') ||
    id.endsWith('_trip') ||
    id.endsWith('_backwash_path') ||
    id.endsWith('_open') ||
    id.includes('_actuator_')
  )
    return typeof value === 'boolean';
  if (typeof value !== 'number') return false;
  if (id.endsWith('_pf')) return Math.abs(value) <= 1;
  if (id.startsWith('cwr_mfm_') && /_(a|v|hz|kva)$/.test(id)) return value >= 0;
  if (id.endsWith('_pct')) return value >= 0 && value <= 100;
  if (id.endsWith('_ph')) return value >= 0 && value <= 14;
  if (
    id.includes('totalizer') ||
    id.includes('_level_') ||
    id.endsWith('_ntu') ||
    id.endsWith('_mgl')
  )
    return value >= 0;
  return true;
}
export class WtpStore extends ProcessStore<WtpSignalId, WtpLiveState> {
  constructor(
    mapping: Partial<Record<WtpSignalId, string>>,
    demo = false,
    staleSeconds = env.FRESHNESS_STALE_SECONDS,
    offlineSeconds = env.FRESHNESS_OFFLINE_SECONDS,
  ) {
    super(
      createEmptyWtpState(),
      mapping,
      WTP_SIGNAL_IDS,
      WtpPacketSchema,
      validValue,
      demo,
      staleSeconds,
      offlineSeconds,
      'WTP-01',
    );
  }
}
const demo = env.ENABLE_DEMO_SIMULATOR && env.NODE_ENV !== 'production';
export const wtpStore = new WtpStore(
  demo
    ? Object.fromEntries(WTP_SIGNAL_IDS.map((id) => [id, id]))
    : env.WTP_TAG_MAP,
  demo,
);

function demoMeter(id: string, seq: number) {
  const [, , feed, ...parts] = id.split('_');
  const field = parts.join('_');
  const position = Number(feed.slice(-1)) + (feed.startsWith('incom') ? 4 : 0);
  const wave = Math.sin(seq / 13 + position);
  const amps =
    feed === 'pump4'
      ? 65 + 3 * wave
      : (feed.startsWith('incom') ? 143 : 52) + wave * 6;
  const volts = 3300 + 18 * wave + (feed === 'pump2' ? 210 : 0);
  const kva = (Math.sqrt(3) * volts * amps) / 1000;
  const pf = 0.89 + 0.03 * wave;
  const values: Record<string, number> = {
    current_r_a: amps + 1,
    current_y_a: amps - 1,
    current_b_a: amps,
    current_avg_a: amps,
    voltage_ry_v: volts - (feed === 'pump1' ? 65 : 5),
    voltage_yb_v: volts + (feed === 'pump1' ? 65 : 5),
    voltage_br_v: volts,
    voltage_avg_v: volts,
    voltage_rn_v: volts / Math.sqrt(3),
    voltage_yn_v: volts / Math.sqrt(3) - 3,
    voltage_bn_v: volts / Math.sqrt(3) + 3,
    active_kw: kva * pf,
    reactive_kvar: kva * Math.sqrt(1 - pf * pf),
    apparent_kva: kva,
    pf,
    frequency_hz: 50 + 0.05 * wave,
  };
  return values[field];
}
export function createWtpDemoPacket(seq: number, now: number) {
  const signals = Object.fromEntries(
    WTP_SIGNAL_IDS.map((id, index) => {
      const wave = Math.sin(seq / 14 + index / 8);
      let value: number | boolean;
      if (id.startsWith('cwr_mfm_')) value = demoMeter(id, seq);
      else if (id.startsWith('cwr_temp_'))
        value =
          (id === 'cwr_temp_275kw_p1_de_c'
            ? 111
            : id === 'cwr_temp_500kw_p1_winding_c'
              ? 146
              : 38) +
          (id.includes('winding') ? 11 : id.endsWith('_nde_c') ? 4 : 0) +
          7 * wave;
      else if (id.endsWith('_trip')) value = false;
      else if (id.endsWith('_run'))
        value = (Math.floor(seq / 7) + index) % 5 !== 0;
      else if (id.startsWith('filter') && /_inlet_level_(m|pct)$/.test(id)) {
        const depthIndex = WTP_SIGNAL_IDS.indexOf(
          id.replace(/_pct$/, '_m') as WtpSignalId,
        );
        const fraction = 0.58 + 0.22 * Math.sin(seq / 14 + depthIndex / 8);
        const depth = Number((fraction * WTP_FILTER_DEPTH_M).toFixed(2));
        value = id.endsWith('_m') ? depth : filterBedFillPercent(depth)!;
      } else if (id.endsWith('_pct')) value = 58 + 22 * wave;
      else if (id.endsWith('_level_m')) {
        const pctIndex = WTP_SIGNAL_IDS.indexOf(
          id.replace('_level_m', '_level_pct') as WtpSignalId,
        );
        value = (58 + 22 * Math.sin(seq / 14 + pctIndex / 8)) * 0.042;
      } else if (id.includes('totalizer'))
        value = 6200 + index * 90 + seq * 0.4;
      else if (id.endsWith('_ph')) value = 7.1 + 0.15 * wave;
      else if (id.endsWith('_ntu') || id.endsWith('_mgl'))
        value = 1 + 0.25 * wave;
      else if (id.endsWith('_bar')) value = 2.4 + 0.6 * wave;
      else if (id.endsWith('_backwash_path'))
        value = id === 'filter11_backwash_path' && seq % 30 < 23;
      else if (id.includes('_actuator_')) value = id.endsWith('_closed');
      else if (id.endsWith('_open')) value = false;
      else if (id === 'filter11_flow_m3h' && seq % 30 < 23) value = 0;
      else if (id.startsWith('filter') && id.endsWith('_flow_m3h'))
        value = 138 + 33 * wave;
      else value = 540 + 110 * wave;
      return [
        id,
        {
          value: typeof value === 'number' ? Number(value.toFixed(2)) : value,
          quality: 'good',
        },
      ];
    }),
  );
  return {
    device_id: 'WTP-01',
    boot_id: 'wtp-demo',
    seq,
    ts: new Date(now).toISOString(),
    signals,
  };
}
