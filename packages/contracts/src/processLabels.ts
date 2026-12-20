export type ProcessValueInput =
  | number
  | boolean
  | 'ON'
  | 'OFF'
  | null
  | undefined;
export type ProcessStoredValue = number | boolean | 'ON' | 'OFF' | null;

const METER_LABELS: Record<string, string> = {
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

const PROBE_LABELS: Record<string, string> = {
  de: 'Drive end',
  winding: 'Winding',
  nde: 'Non-drive end',
};

const INTAKE_EXACT_LABELS: Record<string, string> = {
  flow_m3h: 'Flow',
  totalizer_m3: 'Totalized Flow',
  header_pressure_bar: 'Header Pressure',
  well_level_pct: 'Well Level',
  incom1_voltage_v: 'Incomer 1 Voltage',
  incom1_current_a: 'Incomer 1 Current',
  incom1_pf: 'Incomer 1 Power Factor',
  incom2_voltage_v: 'Incomer 2 Voltage',
  incom2_current_a: 'Incomer 2 Current',
  incom2_pf: 'Incomer 2 Power Factor',
};

const IPS_EXACT_LABELS: Record<string, string> = {
  flow_m3h: 'Flow',
  totalizer_m3: 'Totalized',
  level_m: 'Level',
  level_pct: 'Tank Level',
  header_pressure_bar: 'Pressure (Header)',
  header2_pressure_bar: 'Pressure (Header 2)',
};

const WTP_EXACT_LABELS: Record<string, string> = {
  inlet_flow_m3h: 'Inlet Flow',
  inlet_totalizer_m3: 'Inlet Totalizer',
  inlet_pressure_bar: 'Inlet Pressure',
  aeration_flow_m3h: 'Aeration Flow',
  aeration_totalizer_m3: 'Aeration Totalizer',
  aeration_ph: 'Raw Water pH',
  aeration_turbidity_ntu: 'Raw Water Turbidity',
  clarified_flow_m3h: 'Clarified Flow',
  cwr_flow_m3h: 'CWR Flow',
  cwr_totalizer_m3: 'CWR Totalizer',
  cwr_pressure_bar: 'CWR Pressure',
  cwr_chlorine_mgl: 'CWR Chlorine',
  cwr_turbidity_ntu: 'CWR Turbidity',
  cwr_ph: 'CWR pH',
  booster_flow_m3h: 'Booster Flow',
  booster_totalizer_m3: 'Booster Totalizer',
  booster_pressure_bar: 'Booster Pressure',
  flash_level_pct: 'Flash Level (%)',
  flash_mixer_run: 'Flash Mixer',
  flash_mixer_trip: 'Flash Mixer Trip',
  alum_run: 'Alum',
  alum_trip: 'Alum Trip',
  lime_run: 'Lime',
  lime_trip: 'Lime Trip',
  prechlorine_run: 'Pre-chlorine Pump',
  prechlorine_trip: 'Pre-chlorine Pump Trip',
  postchlorine_run: 'Post-chlorine Pump',
  postchlorine_trip: 'Post-chlorine Pump Trip',
};

const WTP_TANK_PREFIXES: Record<string, string> = {
  inlet: 'Inlet',
  aeration: 'Aeration',
  cwr: 'CWR',
  backwash: 'Backwash',
  wash: 'Wash',
  sludge: 'Sludge',
  recirc: 'Recirculation',
  drying: 'Drying Bed',
  alum01: 'Alum 01',
  alum02: 'Alum 02',
  lime01: 'Lime 01',
  lime02: 'Lime 02',
};

function stripLeadingZero(digits: string): string {
  return String(Number(digits));
}

function formatWtpSignalLabel(signal: string): string {
  if (WTP_EXACT_LABELS[signal]) {
    return WTP_EXACT_LABELS[signal];
  }

  if (signal.startsWith('cwr_mfm_')) {
    const [, , feed, ...rest] = signal.split('_');
    const feederLabel = feed
      .replace(/^incom(\d+)$/, 'Incomer $1')
      .replace(/^pump(\d+)$/, 'Pump $1');
    const meterKey = rest.join('_');
    return `CWR ${feederLabel} / ${METER_LABELS[meterKey] ?? meterKey.replaceAll('_', ' ')}`;
  }

  if (signal.startsWith('cwr_temp_')) {
    const [, , rating, pump, probe] = signal.split('_');
    const ratingLabel = rating.replace(/^(\d+)kw$/i, '$1 kW');
    const pumpLabel = pump.replace(/^p(\d+)$/i, 'Pump $1');
    const probeLabel = PROBE_LABELS[probe] ?? probe;
    return `CWR ${pumpLabel} / ${ratingLabel} / ${probeLabel}`;
  }

  const chemMatch = /^(alum|lime)(\d{2})_(pump|mixer)_(run|trip)$/.exec(signal);
  if (chemMatch) {
    const [, chem, num, kind, state] = chemMatch;
    const chemName = chem === 'alum' ? 'Alum' : 'Lime';
    const role = kind === 'mixer' ? 'Agitator' : 'Pump';
    return `${chemName} ${num} ${role}${state === 'trip' ? ' Trip' : ''}`;
  }

  const clfAgitatorMatch = /^clf(\d{2})_agitator(\d{2})_(run|trip)$/.exec(
    signal,
  );
  if (clfAgitatorMatch) {
    const [, clfNum, agNum, state] = clfAgitatorMatch;
    return `Clarifier ${stripLeadingZero(clfNum)} Agitator ${stripLeadingZero(agNum)}${state === 'trip' ? ' Trip' : ''}`;
  }

  const clfDriveMatch = /^clf(\d{2})_(run|trip)$/.exec(signal);
  if (clfDriveMatch) {
    const [, clfNum, state] = clfDriveMatch;
    return `Clarifier ${stripLeadingZero(clfNum)}${state === 'trip' ? ' Trip' : ''}`;
  }

  const clfLevelMatch = /^clf(\d{2})_level_pct$/.exec(signal);
  if (clfLevelMatch) {
    return `Clarifier ${stripLeadingZero(clfLevelMatch[1])} Level (%)`;
  }

  const blowerMatch = /^blower(\d{2})_(run|trip)$/.exec(signal);
  if (blowerMatch) {
    const [, num, state] = blowerMatch;
    return `Blower ${stripLeadingZero(num)}${state === 'trip' ? ' Trip' : ''}`;
  }

  const pumpMatch =
    /^(inlet|wash|chlorine|cwr|booster|sludge|recirc|drying)_p(\d{2})_(run|trip|pressure_bar)$/.exec(
      signal,
    );
  if (pumpMatch) {
    const [, prefix, num, suffix] = pumpMatch;
    const prefixMap: Record<string, string> = {
      inlet: 'Inlet',
      wash: 'Backwash',
      chlorine: 'Chlorine',
      cwr: 'CWR',
      booster: 'Booster',
      sludge: 'Sludge',
      recirc: 'Recirculation',
      drying: 'Drying Bed',
    };
    const base = `${prefixMap[prefix]} Pump ${stripLeadingZero(num)}`;
    if (suffix === 'trip') return `${base} Trip`;
    if (suffix === 'pressure_bar') return `${base} Pressure`;
    return base;
  }

  const filterMatch =
    /^filter(\d{2})_(inlet_level_m|outlet_level_m|inlet_level_pct|outlet_level_pct|flow_m3h|backwash_path)$/.exec(
      signal,
    );
  if (filterMatch) {
    const [, num, kind] = filterMatch;
    const n = stripLeadingZero(num);
    switch (kind) {
      case 'backwash_path':
        return `Filter ${n} Backwash Valve Path`;
      case 'inlet_level_m':
        return `Filter ${n} Inlet Level`;
      case 'outlet_level_m':
        return `Filter ${n} Outlet Level`;
      case 'inlet_level_pct':
        return `Filter ${n} Inlet Level (%)`;
      case 'outlet_level_pct':
        return `Filter ${n} Outlet Level (%)`;
      case 'flow_m3h':
        return `Filter ${n} Flow`;
    }
  }

  const tankLevelMatch = /^([a-z0-9]+)_level_(m|pct)$/.exec(signal);
  if (tankLevelMatch && WTP_TANK_PREFIXES[tankLevelMatch[1]]) {
    const [, tank, unit] = tankLevelMatch;
    return `${WTP_TANK_PREFIXES[tank]} Level${unit === 'pct' ? ' (%)' : ''}`;
  }

  return formatFallbackLabel(signal);
}

function formatFallbackLabel(signal: string): string {
  const isTrip = signal.endsWith('_trip');
  const cleaned = signal
    .replace(/_(run|trip)$/, '')
    .replace(/_(bar|pct|m|m3|m3h|m3min|mgl|ntu|kw|kvar|kva|hz|a|v|c)$/, '')
    .split('_')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
  return isTrip ? `${cleaned} Trip` : cleaned || signal;
}

/**
 * Format a process signal ID into a concise, human-readable SCADA label without
 * internal suffixes such as "run feedback" or "trip feedback".
 */
export function formatProcessSignalLabel(
  plant: 'intake' | 'wtp' | string,
  signal: string,
): string {
  if (/^intake$/i.test(plant)) {
    if (INTAKE_EXACT_LABELS[signal]) return INTAKE_EXACT_LABELS[signal];
    const run = /^p(\d{2})_run$/.exec(signal);
    if (run) return `Pump ${run[1]}`;
    const trip = /^p(\d{2})_trip$/.exec(signal);
    if (trip) return `Pump ${trip[1]} Trip`;
    const flow = /^p(\d{2})_flow_m3h$/.exec(signal);
    if (flow) return `Pump ${flow[1]} Flow`;
    const pt = /^pt(\d{2})_bar$/.exec(signal);
    if (pt) return `PT-${pt[1]} Pressure`;
    const pumpElec = /^pump([1-4])_(voltage_v|current_a|pf)$/.exec(signal);
    if (pumpElec) {
      const kind =
        pumpElec[2] === 'voltage_v'
          ? 'Voltage'
          : pumpElec[2] === 'current_a'
            ? 'Current'
            : 'Power Factor';
      return `Pump 0${pumpElec[1]} ${kind}`;
    }
    return formatFallbackLabel(signal);
  }

  if (/^ips/i.test(plant)) {
    if (IPS_EXACT_LABELS[signal]) return IPS_EXACT_LABELS[signal];
    const run = /^p(\d{2})_run$/.exec(signal);
    if (run) return `Pump ${run[1]}`;
    const trip = /^p(\d{2})_trip$/.exec(signal);
    if (trip) return `Pump ${trip[1]} Trip`;
    const flow = /^p(\d{2})_flow_m3h$/.exec(signal);
    if (flow) return `Pump ${flow[1]} Flow`;
    const pt = /^pt(\d{2})_bar$/.exec(signal);
    if (pt) return `PT-${pt[1]}`;
    return formatFallbackLabel(signal);
  }

  if (/^wtp$/i.test(plant)) {
    return formatWtpSignalLabel(signal);
  }

  return formatFallbackLabel(signal);
}

/**
 * Normalize stored values for pump/equipment `_run` signals to `'ON'` / `'OFF'`
 * so historical storage and exports never persist raw `true` / `false`.
 */
export function normalizeProcessStoredValue(
  signal: string,
  value: number | boolean | 'ON' | 'OFF' | null,
): ProcessStoredValue {
  if (signal.endsWith('_run')) {
    if (value === true || value === 'ON') return 'ON';
    if (value === false || value === 'OFF') return 'OFF';
  }
  return value;
}

/**
 * Format a process telemetry value for operator display or export cells.
 * Never returns `'true'` or `'false'`.
 */
export function formatProcessDisplayValue(
  value: ProcessValueInput,
  unit: string,
  signal: string,
): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean' || value === 'ON' || value === 'OFF') {
    const active = value === true || value === 'ON';
    if (signal.endsWith('_trip')) {
      return active ? 'TRIP' : 'CLEAR';
    }
    return active ? 'ON' : 'OFF';
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const formatted = value.toLocaleString('en-IN', {
      maximumFractionDigits: 2,
    });
    return unit ? `${formatted} ${unit}` : formatted;
  }
  return '—';
}

/**
 * Convert a process signal value to a numeric scalar for summary stats.
 */
export function toProcessNumericValue(value: ProcessValueInput): number | null {
  if (value === true || value === 'ON') return 1;
  if (value === false || value === 'OFF') return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}
