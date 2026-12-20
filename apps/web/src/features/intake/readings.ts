import type { IntakeLiveState, IntakeSignalId } from '@dbl-scada/contracts';

export const pumpSlots = [
  {
    name: 'P-01',
    pt: 'PT-01',
    x: 413,
    strainerXOffset: -3,
    labelOffset: -3,
    riserX: 340,
    pressureX: 374,
    pressureLabelOffset: 69,
    flow: 'p01_flow_m3h',
    run: 'p01_run',
    trip: 'p01_trip',
    pressure: 'pt01_bar',
    voltage: 'pump1_voltage_v',
    current: 'pump1_current_a',
    pf: 'pump1_pf',
  },
  {
    name: 'P-02',
    pt: 'PT-02',
    x: 696,
    strainerXOffset: -1,
    labelOffset: 2,
    riserX: 589,
    pressureX: 656,
    pressureLabelOffset: 71,
    flow: 'p02_flow_m3h',
    run: 'p02_run',
    trip: 'p02_trip',
    pressure: 'pt02_bar',
    voltage: 'pump2_voltage_v',
    current: 'pump2_current_a',
    pf: 'pump2_pf',
  },
  {
    name: 'P-03',
    pt: 'PT-03',
    x: 950,
    strainerXOffset: 0,
    labelOffset: 4,
    riserX: 854,
    pressureX: 906,
    pressureLabelOffset: 74,
    flow: 'p03_flow_m3h',
    run: 'p03_run',
    trip: 'p03_trip',
    pressure: 'pt03_bar',
    voltage: 'pump3_voltage_v',
    current: 'pump3_current_a',
    pf: 'pump3_pf',
  },
  {
    name: 'P-04',
    pt: 'PT-04',
    x: 1207,
    strainerXOffset: 3,
    labelOffset: 7,
    riserX: 1116,
    pressureX: 1162,
    pressureLabelOffset: 73,
    flow: 'p04_flow_m3h',
    run: 'p04_run',
    trip: 'p04_trip',
    pressure: 'pt04_bar',
    voltage: 'pump4_voltage_v',
    current: 'pump4_current_a',
    pf: 'pump4_pf',
  },
] as const;
export type PumpSlot = (typeof pumpSlots)[number];
export const incomerSlots = [
  {
    id: 'incom1',
    shortName: 'INC-1',
    name: 'Incomer 1',
    doorX: 4,
    feederX: 152,
    voltage: 'incom1_voltage_v',
    current: 'incom1_current_a',
    pf: 'incom1_pf',
  },
  {
    id: 'incom2',
    shortName: 'INC-2',
    name: 'Incomer 2',
    doorX: 52,
    feederX: 200,
    voltage: 'incom2_voltage_v',
    current: 'incom2_current_a',
    pf: 'incom2_pf',
  },
] as const;
export type IncomerSlot = (typeof incomerSlots)[number];
export const incomerDisplayOrder = incomerSlots.map((slot) => slot.id);

export type IncomerVisualMode =
  | 'LOAD'
  | 'NO_LOAD'
  | 'DEENERGIZED'
  | 'STALE'
  | 'OFFLINE'
  | 'FAULT'
  | 'AWAITING_POLL'
  | 'PENDING';

export interface IncomerVisualState {
  mode: IncomerVisualMode;
  label: string;
  energized: boolean;
  loaded: boolean;
}

export type Reading = IntakeLiveState['signals'][IntakeSignalId] | undefined;

export function available(reading: Reading) {
  return (
    !!reading &&
    reading.quality === 'good' &&
    (reading.status === 'LIVE' || reading.status === 'DEMO') &&
    reading.value !== null
  );
}

export function isAwaitingPoll(reading: Reading): boolean {
  return (
    !!reading &&
    reading.status === 'UNKNOWN' &&
    reading.quality === 'missing'
  );
}

export function formatVoltageKv(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1000) {
    return null;
  }
  return (
    (value / 1000).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' kV'
  );
}

export function pressureValue(reading: Reading, unit: string) {
  if (!available(reading) || typeof reading?.value !== 'number') return '—';
  const isUnitless = unit === '';
  const digits =
    unit === 'm³/h' || unit === 'm³' || isUnitless ? 2 : 1;
  const minDigits =
    unit === 'bar' || unit === 'V' || unit === 'A' ? 1 : isUnitless ? 2 : 0;
  const formatted = reading.value.toLocaleString('en-IN', {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: digits,
  });
  return unit ? formatted + ' ' + unit : formatted;
}

export function formatIntakeValue(reading: Reading, signal: IntakeSignalId) {
  if (!available(reading) || typeof reading?.value !== 'number') return '—';
  if (signal.endsWith('_pf')) {
    return reading.value.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (signal.endsWith('_v')) {
    return (
      reading.value.toLocaleString('en-IN', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }) + ' V'
    );
  }
  if (signal.endsWith('_a')) {
    return (
      reading.value.toLocaleString('en-IN', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }) + ' A'
    );
  }
  return pressureValue(reading, signalUnit(signal));
}

export function incomerVisualState(
  state: IntakeLiveState | null,
  slot: IncomerSlot,
): IncomerVisualState {
  if (!state) {
    return {
      mode: 'OFFLINE',
      label: 'OFFLINE',
      energized: false,
      loaded: false,
    };
  }
  const voltage = state.signals[slot.voltage];
  const current = state.signals[slot.current];
  if (available(voltage) && typeof voltage?.value === 'number') {
    if (voltage.value > 0) {
      if (
        available(current) &&
        typeof current?.value === 'number' &&
        current.value > 0
      ) {
        return {
          mode: 'LOAD',
          label: 'Energized · Load',
          energized: true,
          loaded: true,
        };
      }
      return {
        mode: 'NO_LOAD',
        label: 'Energized · No Load',
        energized: true,
        loaded: false,
      };
    }
    if (voltage.value === 0) {
      return {
        mode: 'DEENERGIZED',
        label: 'No Supply',
        energized: false,
        loaded: false,
      };
    }
  }
  if (
    voltage?.quality === 'bad' ||
    voltage?.quality === 'uncertain' ||
    voltage?.status === 'FAULT'
  ) {
    return { mode: 'FAULT', label: 'FAULT', energized: false, loaded: false };
  }
  if (voltage?.status === 'OFFLINE') {
    return {
      mode: 'OFFLINE',
      label: 'OFFLINE',
      energized: false,
      loaded: false,
    };
  }
  if (voltage?.status === 'STALE') {
    return { mode: 'STALE', label: 'STALE', energized: false, loaded: false };
  }
  if (isAwaitingPoll(voltage)) {
    return {
      mode: 'AWAITING_POLL',
      label: 'Awaiting poll',
      energized: false,
      loaded: false,
    };
  }
  if (!voltage || voltage.status === 'UNMAPPED') {
    return {
      mode: 'PENDING',
      label: 'Pending mapping',
      energized: false,
      loaded: false,
    };
  }
  return { mode: 'PENDING', label: 'PENDING', energized: false, loaded: false };
}

export function incomerMetricStatus(reading: Reading): string {
  if (!reading || reading.status === 'UNMAPPED') return 'PENDING';
  if (
    reading.quality === 'bad' ||
    reading.quality === 'uncertain' ||
    reading.status === 'FAULT'
  ) {
    return 'FAULT';
  }
  if (reading.status === 'OFFLINE') return 'OFFLINE';
  if (reading.status === 'STALE') return 'STALE';
  if (isAwaitingPoll(reading)) return 'Awaiting poll';
  if (reading.status === 'DEMO' && available(reading)) return 'DEMO';
  if (reading.status === 'LIVE' && available(reading)) return 'LIVE';
  return 'PENDING';
}

export function incomerSummaryText(
  state: IntakeLiveState | null,
  slot: IncomerSlot,
): string {
  const visual = incomerVisualState(state, slot);
  if (visual.mode === 'DEENERGIZED') return 'No supply';
  if (visual.mode === 'PENDING') return 'Pending';
  if (visual.mode === 'AWAITING_POLL') return 'Awaiting poll';
  if (
    visual.mode === 'STALE' ||
    visual.mode === 'OFFLINE' ||
    visual.mode === 'FAULT'
  ) {
    return visual.label;
  }
  const voltage = state?.signals[slot.voltage];
  const current = state?.signals[slot.current];
  const vText =
    formatVoltageKv(voltage?.value) ?? formatIntakeValue(voltage, slot.voltage);
  const aText = available(current)
    ? formatIntakeValue(current, slot.current)
    : '—';
  return vText + ' · ' + aText;
}

export function formatSampleAge(
  sampledAt: string | null | undefined,
  now: number,
): string | null {
  if (!sampledAt) return null;
  const parsed = Date.parse(sampledAt);
  if (!Number.isFinite(parsed)) return null;
  const seconds = Math.max(0, Math.floor((now - parsed) / 1000));
  if (seconds < 60) return seconds + 's ago';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + 'm ago';
  return Math.floor(minutes / 60) + 'h ago';
}
export function pumpState(state: IntakeLiveState | null, slot: PumpSlot) {
  return driveState(state?.signals[slot.run], state?.signals[slot.trip]);
}
export function driveState(run: Reading, trip: Reading) {
  const isTripOn = (v: unknown) => v === true || v === 'TRIP';
  const isRunOn = (v: unknown) => v === true || v === 'ON';
  const isDiscrete = (v: unknown) =>
    typeof v === 'boolean' || v === 'ON' || v === 'OFF';
  if (available(trip) && isTripOn(trip?.value))
    return available(run) && isRunOn(run?.value) ? 'CONFLICT' : 'TRIP';
  if (available(run) && isDiscrete(run?.value))
    return isRunOn(run?.value) ? 'RUN' : 'OFF';
  return run?.status ?? 'UNKNOWN';
}
export function signalLabel(signal: IntakeSignalId) {
  for (const slot of pumpSlots) {
    const pumpLabel = slot.name.replace(/^P-/, 'Pump ');
    if (slot.flow === signal) return pumpLabel + ' Flow';
    if (slot.run === signal) return pumpLabel;
    if (slot.trip === signal) return pumpLabel + ' Trip';
    if (slot.pressure === signal) return slot.pt + ' Pressure';
    if (slot.voltage === signal) return pumpLabel + ' Voltage';
    if (slot.current === signal) return pumpLabel + ' Current';
    if (slot.pf === signal) return pumpLabel + ' Power Factor';
  }
  return {
    flow_m3h: 'Flow',
    totalizer_m3: 'Totalized flow',
    header_pressure_bar: 'Header pressure',
    well_level_pct: 'Well level',
    incom1_voltage_v: 'Incomer 1 Voltage',
    incom1_current_a: 'Incomer 1 Current',
    incom1_pf: 'Incomer 1 Power Factor',
    incom2_voltage_v: 'Incomer 2 Voltage',
    incom2_current_a: 'Incomer 2 Current',
    incom2_pf: 'Incomer 2 Power Factor',
  }[signal as 'flow_m3h'];
}
export function signalUnit(signal: IntakeSignalId) {
  if (signal.endsWith('_bar')) return 'bar';
  if (signal.endsWith('_pct')) return '%';
  if (signal.endsWith('flow_m3h')) return 'm³/h';
  if (signal === 'totalizer_m3') return 'm³';
  if (signal.endsWith('_v')) return 'V';
  if (signal.endsWith('_a')) return 'A';
  if (signal.endsWith('_pf')) return '';
  return '';
}
export function formatIst(sampledAt: string | null | undefined) {
  if (!sampledAt) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(sampledAt));
}
