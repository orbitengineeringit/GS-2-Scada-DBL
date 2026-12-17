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
  },
] as const;
export type PumpSlot = (typeof pumpSlots)[number];
export type Reading = IntakeLiveState['signals'][IntakeSignalId] | undefined;

export function available(reading: Reading) {
  return (
    !!reading &&
    reading.quality === 'good' &&
    (reading.status === 'LIVE' || reading.status === 'DEMO') &&
    reading.value !== null
  );
}

export function pressureValue(reading: Reading, unit: string) {
  if (!available(reading) || typeof reading?.value !== 'number') return '—';
  const digits = unit === 'm³/h' ? 2 : unit === 'm³' ? 2 : 1;
  return (
    reading.value.toLocaleString('en-IN', {
      minimumFractionDigits: unit === 'bar' ? 1 : 0,
      maximumFractionDigits: digits,
    }) +
    ' ' +
    unit
  );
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
  if (
    available(run) &&
    isRunOn(run?.value) &&
    trip &&
    trip.status !== 'UNMAPPED' &&
    !available(trip)
  )
    return trip.status;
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
  }
  return {
    flow_m3h: 'Flow',
    totalizer_m3: 'Totalized flow',
    header_pressure_bar: 'Header pressure',
    well_level_pct: 'Well level',
  }[signal as 'flow_m3h'];
}
export function signalUnit(signal: IntakeSignalId) {
  if (signal.endsWith('_bar')) return 'bar';
  if (signal.endsWith('_pct')) return '%';
  if (signal.endsWith('flow_m3h')) return 'm³/h';
  if (signal === 'totalizer_m3') return 'm³';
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
