import { INTAKE_SIGNAL_IDS, createEmptyIntakeState, IntakePacketSchema, type IntakeLiveState, type IntakeSignalId } from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { ProcessStore } from './processStore.js';

function validIntakeValue(
  id: IntakeSignalId,
  value: number | boolean,
): boolean {
  if (id.endsWith('_run') || id.endsWith('_trip')) {
    return typeof value === 'boolean';
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (id === 'well_level_pct') return value >= 0 && value <= 100;
  if (id === 'totalizer_m3') return value >= 0;
  if (/^(incom[12]|pump[1-4])_voltage_v$/.test(id)) return value >= 0 && value <= 50000;
  if (/^(incom[12]|pump[1-4])_current_a$/.test(id)) return value >= 0;
  if (/^(incom[12]|pump[1-4])_pf$/.test(id)) return Math.abs(value) <= 1;
  return true;
}

type Mapping = Partial<Record<IntakeSignalId,string>>;
export class IntakeStore extends ProcessStore<IntakeSignalId, IntakeLiveState> {
  constructor(mapping: Mapping, direction: IntakeLiveState['flowDirection'], demo = false,
    staleSeconds = env.FRESHNESS_STALE_SECONDS, offlineSeconds = env.FRESHNESS_OFFLINE_SECONDS) {
    const state = createEmptyIntakeState();
    state.flowDirection = direction;
    state.manifoldConfirmed = demo || env.INTAKE_MANIFOLD_CONFIRMED === true;
    super(state, mapping, INTAKE_SIGNAL_IDS, IntakePacketSchema, validIntakeValue, demo, staleSeconds, offlineSeconds, 'INTAKE-01');
  }
}
const demoEnabled = env.NODE_ENV !== 'production' && env.ENABLE_DEMO_SIMULATOR;
const demoMap = Object.fromEntries(INTAKE_SIGNAL_IDS.map((id) => [id, id]));
export const intakeStore = new IntakeStore(
  demoEnabled ? demoMap : env.INTAKE_TAG_MAP,
  demoEnabled ? 'toward_wtp' : env.INTAKE_FLOW_DIRECTION,
  demoEnabled,
);

export function createIntakeDemoPacket(seq: number, now: number) {
  const cycle = Math.floor(seq / 6) % 4;
  const values: Partial<Record<IntakeSignalId, number | boolean | null>> = {
    flow_m3h: 180 + 15 * Math.sin(seq / 3),
    totalizer_m3: 12000 + seq / 10,
    header_pressure_bar: 2 + Math.sin(seq / 4) / 5,
    well_level_pct: 48 + 12 * Math.sin(seq / 9),
  };
  let anyPumpRunning = false;
  for (let i = 1; i <= 4; i++) {
    const suffix = String(i).padStart(2, '0');
    const running = cycle === i - 1;
    if (running) anyPumpRunning = true;
    values[`p${suffix}_flow_m3h` as IntakeSignalId] = running
      ? values.flow_m3h
      : 0;
    values[`p${suffix}_run` as IntakeSignalId] = running;
    values[`pt${suffix}_bar` as IntakeSignalId] = running ? 2.1 : 0;
    values[`p${suffix}_trip` as IntakeSignalId] = false;
    values[`pump${i}_voltage_v` as IntakeSignalId] = Number(
      (6400 + 8 * Math.sin((seq + i) / 7)).toFixed(2),
    );
    values[`pump${i}_current_a` as IntakeSignalId] = running
      ? Number((18.4 + 1.2 * Math.sin((seq + i) / 3)).toFixed(2))
      : 0;
    values[`pump${i}_pf` as IntakeSignalId] = running
      ? Number((0.915 + 0.025 * Math.sin((seq + i) / 5)).toFixed(2))
      : null;
  }
  values.incom1_voltage_v = Number((6433.6 + 12 * Math.sin(seq / 7)).toFixed(2));
  values.incom1_current_a = anyPumpRunning
    ? Number((18.4 + 1.2 * Math.sin(seq / 3)).toFixed(2))
    : 0;
  values.incom1_pf = anyPumpRunning
    ? Number((0.92 + 0.02 * Math.sin(seq / 5)).toFixed(2))
    : 1;
  values.incom2_voltage_v = 0;
  values.incom2_current_a = 0;
  values.incom2_pf = 0;
  return {
    device_id: 'INTAKE-01',
    boot_id: 'intake-demo',
    seq,
    ts: new Date(now).toISOString(),
    signals: Object.fromEntries(
      Object.entries(values).map(([id, value]) => [
        id,
        { value, quality: value === null ? 'missing' : 'good' },
      ]),
    ),
  };
}
