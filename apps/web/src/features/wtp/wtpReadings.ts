import { displayStatus, formatOnOff } from '../process/displayStatus.js';
import type {
  IntakeSignal,
  WtpLiveState,
  WtpSignalId,
} from '@dbl-scada/contracts';
import { available, driveState } from '../intake/readings.js';

export type WtpZone =
  | 'inlet'
  | 'clf'
  | 'chemical'
  | 'filter'
  | 'blower'
  | 'cwr'
  | 'sludge';

export function signalZone(id: WtpSignalId): WtpZone {
  if (/^(clf|cl3_|clarified|flash)/.test(id)) return 'clf';
  if (/^(chlorine|alum|lime|prechlorine|postchlorine)/.test(id))
    return 'chemical';
  if (/^filter/.test(id)) return 'filter';
  if (/^(blower|wash|backwash)/.test(id)) return 'blower';
  if (/^(cwr|booster)/.test(id)) return 'cwr';
  if (/^(sludge|recirc|drying)/.test(id)) return 'sludge';
  return 'inlet';
}
export { signalUnit };
import {
  formatProcessSignalLabel,
  processSignalUnit as signalUnit,
} from '@dbl-scada/contracts';
export const meterLabels: Record<string, string> = {
  current_r_a: 'Current R',
  current_y_a: 'Current Y',
  current_b_a: 'Current B',
  current_avg_a: 'Average current',
  voltage_ry_v: 'Voltage R-Y',
  voltage_yb_v: 'Voltage Y-B',
  voltage_br_v: 'Voltage B-R',
  voltage_avg_v: 'Average voltage',
  voltage_rn_v: 'Voltage R-N',
  voltage_yn_v: 'Voltage Y-N',
  voltage_bn_v: 'Voltage B-N',
  active_kw: 'Active power',
  reactive_kvar: 'Reactive power',
  apparent_kva: 'Apparent power',
  pf: 'Power factor',
  frequency_hz: 'Frequency',
};
export function feederLabel(f: string) {
  return f.replace('incom', 'Incomer ').replace('pump', 'Pump ');
}
export function motorLabel(m: string) {
  return m.replace(/^(\d+)kw_p(\d)$/, 'Pump $2 / $1 kW');
}
export const probeLabels: Record<string, string> = {
  de: 'Drive end',
  winding: 'Winding',
  nde: 'Non-drive end',
};
export function signalLabel(id: WtpSignalId) {
  if (id === 'aeration_ph' || id === 'aeration_turbidity_ntu')
    return formatProcessSignalLabel('wtp', id);
  if (id.startsWith('cwr_mfm_')) {
    const [, , feed, ...rest] = id.split('_');
    return 'CWR ' + feederLabel(feed) + ' / ' + meterLabels[rest.join('_')];
  }
  if (id.startsWith('cwr_temp_')) {
    const [, , rating, pump, probe] = id.split('_');
    return (
      'CWR ' + motorLabel(rating + '_' + pump) + ' / ' + probeLabels[probe]
    );
  }
  const name = id
    .replace(/_(bar|pct|m|m3|m3h|m3min|mgl|ntu)$/, '')
    .replace(/^(alum|lime)(\d+)/, '$1 $2')
    .replace(/agitator(\d+)/, 'agitator $1')
    .replace(/^cl3_/, 'CL3 ')
    .replace(/^clf(\d+)/, 'Clarifier $1')
    .replace(/^filter(\d+)/, 'Filter $1')
    .replace(/^blower(\d+)/, 'Blower $1')
    .replace(/^cwr/, 'CWR')
    .replace(/^recirc/, 'Recirculation')
    .replace(/^drying/, 'Drying bed')
    .replace(/^prechlorine/, 'Pre-chlorine')
    .replace(/^postchlorine/, 'Post-chlorine')
    .replace(/_p(\d+)/, ' pump $1')
    .replace(/_ph$/, ' pH')
    .replace(/_run$/, '')
    .replace(/_trip$/, ' trip')
    .replaceAll('_', ' ');
  const label = name[0].toUpperCase() + name.slice(1);
  return /_level_pct$/.test(id) ? label + ' (%)' : label;
}
const readingFormat = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});
export function readingText(id: WtpSignalId, sample: IntakeSignal | undefined) {
  if (!sample || !available(sample)) return '—';
  const v: unknown = sample.value;
  if (
    (id.endsWith('_backwash_path') || /^filter.+_open$/.test(id)) &&
    typeof v === 'boolean'
  )
    return v ? 'OPEN' : 'CLOSED';
  if (
    typeof v === 'boolean' ||
    v === 'ON' ||
    v === 'OFF' ||
    v === 'TRIP' ||
    v === 'CLEAR'
  ) {
    return formatOnOff(v, id.endsWith('_trip'));
  }
  const unit = signalUnit(id);
  return (
    (typeof sample.value === 'number'
      ? readingFormat.format(sample.value)
      : sample.value?.toString()) + (unit ? ' ' + unit : '')
  );
}
const groups: Record<string, string[]> = {
  alum: ['alum01_pump', 'alum02_pump', 'alum01_mixer', 'alum02_mixer'],
  lime: ['lime01_pump', 'lime02_pump', 'lime01_mixer', 'lime02_mixer'],
  // A shared chlorine pump does not identify the pre/post destination.
};
export function groupMembers(id: string) {
  return groups[id.replace(/_(run|trip)$/, '')];
}
export function notInPlc(id: string) {
  return /^clf0[123](_agitator0[1-4])?_(run|trip)$|^filter[0-9]+_outlet_level_|^inlet_(level_|p[0-9]+_trip)/.test(
    id,
  );
}
export function groupReading(id: string, state: WtpLiveState | null) {
  const samples = groupMembers(id).map(
    (key) =>
      state?.signals[
        (key + (id.endsWith('_trip') ? '_trip' : '_run')) as WtpSignalId
      ],
  );
  if (
    samples.some(
      (s) =>
        available(s) &&
        ((s?.value as unknown) === true ||
          (s?.value as unknown) === 'ON' ||
          (s?.value as unknown) === 'TRIP'),
    )
  )
    return true;
  return samples.every(
    (s) =>
      available(s) &&
      ((s?.value as unknown) === false ||
        (s?.value as unknown) === 'OFF' ||
        (s?.value as unknown) === 'CLEAR'),
  )
    ? false
    : null;
}
export function equipmentReading(id: WtpSignalId, state: WtpLiveState | null) {
  const sample = state?.signals[id];
  if (notInPlc(id) && sample?.status === 'UNMAPPED') return '—';
  if (groupMembers(id) && sample?.status === 'UNMAPPED') {
    const trip = groupReading(id.replace(/_run$/, '_trip'), state);
    if (trip) return 'TRIP';
    const run = groupReading(id, state);
    return run === null || trip === null ? '—' : run ? 'RUN' : 'OFF';
  }
  if (!id.endsWith('_run')) return readingText(id, sample);
  const trip = id.replace(/_run$/, '_trip') as WtpSignalId;
  return displayStatus(driveState(sample, state?.signals[trip]));
}
export interface StationStatusSummary {
  mappedCount: number;
  liveCount: number;
  staleCount: number;
  offlineCount: number;
  faultCount: number;
  unavailableCount: number;
}

const OPTIONAL_POLL_SIGNAL_RE = /^(incom[12]_|pump[1-4]_pf$)/;

function isOptionalAwaitingPoll(id: string, signal: IntakeSignal) {
  return (
    OPTIONAL_POLL_SIGNAL_RE.test(id) &&
    signal.status === 'UNKNOWN' &&
    signal.quality === 'missing'
  );
}

export function getStationStatusSummary(
  state: {
    signals: Record<string, IntakeSignal>;
  } | null,
): StationStatusSummary {
  const mapped = Object.entries(state?.signals ?? {})
    .filter(
      ([id, s]) => s.status !== 'UNMAPPED' && !isOptionalAwaitingPoll(id, s),
    )
    .map(([, s]) => s);
  let liveCount = 0;
  let staleCount = 0;
  let offlineCount = 0;
  let faultCount = 0;
  let unavailableCount = 0;
  for (const s of mapped) {
    if (available(s)) liveCount += 1;
    else if (s.status === 'STALE') staleCount += 1;
    else if (s.status === 'OFFLINE') offlineCount += 1;
    else if (s.status === 'FAULT') faultCount += 1;
    else unavailableCount += 1;
  }
  return {
    mappedCount: mapped.length,
    liveCount,
    staleCount,
    offlineCount,
    faultCount,
    unavailableCount,
  };
}

export function formatStationStatusNote(
  summary: StationStatusSummary,
): string | null {
  if (
    !summary.mappedCount ||
    summary.liveCount === 0 ||
    summary.liveCount === summary.mappedCount
  ) {
    return null;
  }
  const parts = [`${summary.liveCount}/${summary.mappedCount} live`];
  if (summary.faultCount > 0) parts.push(`${summary.faultCount} fault`);
  if (summary.staleCount > 0) parts.push(`${summary.staleCount} stale`);
  if (summary.offlineCount > 0) parts.push(`${summary.offlineCount} offline`);
  if (summary.unavailableCount > 0)
    parts.push(`${summary.unavailableCount} unavailable`);
  return parts.join(' · ');
}

export function formatStationStatusLabel(
  status: ReturnType<typeof plantStatus>,
  summary: StationStatusSummary,
  onlineLabel = 'Online (Live)',
) {
  if (status === 'LIVE') return onlineLabel;
  if (status === 'PARTIAL' && summary.mappedCount > 0) {
    return `${summary.liveCount}/${summary.mappedCount} Live`;
  }
  return displayStatus(status);
}

export function plantStatus(
  state:
    | (Pick<WtpLiveState, 'isDemo'> & {
        signals: Record<string, WtpLiveState['signals'][WtpSignalId]>;
      })
    | null,
  connected: boolean,
) {
  if (!state) return connected ? 'WAITING' : 'OFFLINE';
  if (state.isDemo) return 'DEMO / SIMULATION';
  const summary = getStationStatusSummary(state);
  if (!summary.mappedCount) return 'UNMAPPED';
  if (!connected) {
    return summary.offlineCount === summary.mappedCount ? 'OFFLINE' : 'STALE';
  }
  if (summary.liveCount === summary.mappedCount) return 'LIVE';
  if (summary.liveCount > 0) return 'PARTIAL';
  if (summary.offlineCount === summary.mappedCount) return 'OFFLINE';
  if (summary.staleCount === summary.mappedCount) return 'STALE';
  if (summary.faultCount === summary.mappedCount) return 'FAULT';
  if (
    summary.offlineCount >= summary.staleCount &&
    summary.offlineCount >= summary.faultCount &&
    summary.offlineCount > 0
  ) {
    return 'OFFLINE';
  }
  if (summary.staleCount >= summary.faultCount && summary.staleCount > 0) {
    return 'STALE';
  }
  if (summary.faultCount > 0) return 'FAULT';
  return 'UNKNOWN';
}

// Count stations with any fresh feed while retaining PARTIAL on the detail view.
export function hasLiveData(status: ReturnType<typeof plantStatus>) {
  return status === 'LIVE' || status === 'PARTIAL';
}

// Limit and travel bits must agree within the same PLC sample.
export function valvePosition(state: WtpLiveState | null, unit: string) {
  const read = (name: string) =>
    state?.signals[(unit + '_actuator_' + name) as WtpSignalId];
  const open = read('open'),
    closed = read('closed'),
    trip = read('trip'),
    opening = read('opening'),
    closing = read('closing');
  if (available(trip) && trip?.value === true) return 'TRIP';
  if (
    !open ||
    !closed ||
    !trip ||
    ![open, closed, trip].every(
      (s) => available(s) && s.sampledAt === open.sampledAt,
    ) ||
    trip.value !== false ||
    typeof open.value !== 'boolean' ||
    typeof closed.value !== 'boolean' ||
    (open.value && closed.value)
  )
    return '\u2014';
  if (opening?.status !== 'UNMAPPED' || closing?.status !== 'UNMAPPED') {
    if (
      !opening ||
      !closing ||
      ![opening, closing].every(
        (s) =>
          available(s) &&
          s.sampledAt === open.sampledAt &&
          typeof s.value === 'boolean',
      ) ||
      (opening.value && closing.value)
    )
      return '\u2014';
    if (opening.value) return open.value ? '\u2014' : 'OPENING';
    if (closing.value) return closed.value ? '\u2014' : 'CLOSING';
  }
  return open.value ? 'OPEN' : closed.value ? 'SHUT' : '\u2014';
}
