import { z } from 'zod';
import {
  IntakePacketSchema,
  IntakeHistoryResponseSchema,
  IntakeRecordSchema,
  IntakeSignalSchema,
  ProcessSourceStatusSchema,
  type IntakeSignal,
} from './intake.js';

// Site-confirmed full scale for all 16 filter inlets. This is a display
// conversion only. Keep the original metres for records and alarms.
export const WTP_FILTER_DEPTH_M = 3.5;

export function filterBedFillPercent(metres: number | null) {
  if (metres === null || !Number.isFinite(metres)) return null;
  return Math.min(100, Math.max(0, (metres * 100) / WTP_FILTER_DEPTH_M));
}

// Logical display slots. Only a configured RTU tag makes a slot an installed signal.
const four = ['01', '02', '03', '04'] as const;
const three = ['01', '02', '03'] as const;
const two = ['01', '02'] as const;
const eight = [...four, '05', '06', '07', '08'] as const;
const equipment = [
  ...four.map((n) => `inlet_p${n}` as const),
  ...three.map((n) => `clf${n}` as const),
  ...two.map((n) => `blower${n}` as const),
  ...two.map((n) => `wash_p${n}` as const),
  ...three.map((n) => `chlorine_p${n}` as const),
  ...four.map((n) => `cwr_p${n}` as const),
  ...two.map((n) => `booster_p${n}` as const),
  ...two.map((n) => `sludge_p${n}` as const),
  'flash_mixer',
  ...two.map((n) => `recirc_p${n}` as const),
  ...two.map((n) => `drying_p${n}` as const),
  'alum',
  'lime',
  'prechlorine',
  'postchlorine',
] as const;
const tanks = [
  'inlet',
  'aeration',
  'cwr',
  'backwash',
  'wash',
  'sludge',
  'recirc',
  'drying',
] as const;
const pumpPressures = [
  ...four.map((n) => `inlet_p${n}` as const),
  ...four.map((n) => `cwr_p${n}` as const),
  ...two.map((n) => `booster_p${n}` as const),
] as const;
const originalSignals = [
  'inlet_flow_m3h',
  'inlet_totalizer_m3',
  'inlet_pressure_bar',
  'aeration_flow_m3h',
  'aeration_totalizer_m3',
  'aeration_ph',
  'aeration_turbidity_ntu',
  'clarified_flow_m3h',
  'cwr_flow_m3h',
  'cwr_totalizer_m3',
  'cwr_pressure_bar',
  'cwr_chlorine_mgl',
  'cwr_turbidity_ntu',
  'booster_flow_m3h',
  'booster_totalizer_m3',
  'booster_pressure_bar',
  'flash_level_pct',
  ...equipment.flatMap((e) => [`${e}_run`, `${e}_trip`] as const),
  ...pumpPressures.map((e) => `${e}_pressure_bar` as const),
  ...tanks.flatMap((e) => [`${e}_level_m`, `${e}_level_pct`] as const),
  ...three.map((n) => `clf${n}_level_pct` as const),
  ...eight.flatMap(
    (n) =>
      [
        `filter${n}_inlet_level_m`,
        `filter${n}_outlet_level_m`,
        `filter${n}_inlet_level_pct`,
        `filter${n}_outlet_level_pct`,
        `filter${n}_flow_m3h`,
      ] as const,
  ),
] as const;
// Independent logical points for the detailed screens. Never alias outlet levels to other beds.
const chemicalTanks = ['alum01', 'alum02', 'lime01', 'lime02'] as const;
const extraFilters = ['09', '10', '11', '12', '13', '14', '15', '16'] as const;
export const WTP_FILTERS = [...eight, ...extraFilters] as const;
const extraDrives = [
  ...chemicalTanks.flatMap((n) => [`${n}_mixer`, `${n}_pump`] as const),
  ...three.flatMap((n) => four.map((a) => `clf${n}_agitator${a}` as const)),
];

export const CWR_FEEDERS = [
  'incom1',
  'pump1',
  'pump2',
  'pump3',
  'pump4',
  'incom2',
] as const;
export const CWR_METER_FIELDS = [
  'current_r_a',
  'current_y_a',
  'current_b_a',
  'current_avg_a',
  'voltage_ry_v',
  'voltage_yb_v',
  'voltage_br_v',
  'voltage_avg_v',
  'voltage_rn_v',
  'voltage_yn_v',
  'voltage_bn_v',
  'active_kw',
  'reactive_kvar',
  'apparent_kva',
  'pf',
  'frequency_hz',
] as const;
export const CWR_MOTORS = [
  '275kw_p1',
  '275kw_p2',
  '500kw_p1',
  '500kw_p2',
] as const;
export const CWR_PROBES = ['de', 'winding', 'nde'] as const;
export const WTP_FILTER_VALVES = [
  'aiv1',
  'aiv2',
  'fiv',
  'fov1',
  'fov2',
] as const;
export const WTP_ACTUATORS = [
  'clf01',
  'clf02',
  'cl3',
  'cwr_p01',
  'cwr_p02',
  'cwr_p03',
  'cwr_p04',
  'booster_p01',
  'booster_p02',
] as const;
export const WTP_SIGNAL_IDS = [
  ...originalSignals,
  'cwr_ph',
  ...chemicalTanks.flatMap((n) => [`${n}_level_m`, `${n}_level_pct`] as const),
  ...extraDrives.flatMap((n) => [`${n}_run`, `${n}_trip`] as const),
  ...extraFilters.flatMap(
    (n) =>
      [
        `filter${n}_inlet_level_m`,
        `filter${n}_inlet_level_pct`,
        `filter${n}_flow_m3h`,
      ] as const,
  ),

  ...CWR_FEEDERS.flatMap((f) =>
    CWR_METER_FIELDS.map((k) => `cwr_mfm_${f}_${k}` as const),
  ),
  ...CWR_MOTORS.flatMap((m) =>
    CWR_PROBES.map((p) => `cwr_temp_${m}_${p}_c` as const),
  ),
  ...WTP_FILTERS.map((n) => `filter${n}_backwash_path` as const),
  ...WTP_FILTERS.flatMap((n) =>
    WTP_FILTER_VALVES.map((v) => `filter${n}_${v}_open` as const),
  ),
  ...WTP_ACTUATORS.flatMap((unit) =>
    (['open', 'closed', 'trip', 'opening', 'closing'] as const).map(
      (key) => `${unit}_actuator_${key}` as const,
    ),
  ),
] as const;
export type WtpSignalId = (typeof WTP_SIGNAL_IDS)[number];
export const WtpSignalIdSchema = z.enum(WTP_SIGNAL_IDS);
export const WtpLiveStateSchema = z.object({
  signals: z
    .record(WtpSignalIdSchema, IntakeSignalSchema)
    .refine((s) =>
      originalSignals.every(
        (id) =>
          s[id] !== undefined || /^(recirc|drying)_p02_(run|trip)$/.test(id),
      ),
    )
    .transform((s) =>
      WTP_SIGNAL_IDS.every((id) => s[id] !== undefined)
        ? (s as Record<WtpSignalId, IntakeSignal>)
        : ({ ...createEmptyWtpSignals(), ...s } as Record<
            WtpSignalId,
            IntakeSignal
          >),
    ),
  sampledAt: z.string().datetime().nullable(),
  sourceStatus: ProcessSourceStatusSchema.nullable().optional(),
  isDemo: z.boolean(),
  prototypeBroker: z.boolean(),
});
export type WtpLiveState = z.infer<typeof WtpLiveStateSchema>;
function createEmptyWtpSignals(): Record<WtpSignalId, IntakeSignal> {
  const signals = {} as Record<WtpSignalId, IntakeSignal>;
  for (const id of WTP_SIGNAL_IDS) {
    signals[id] = {
      value: null,
      quality: 'missing',
      sampledAt: null,
      receivedAt: null,
      status: 'UNMAPPED',
    };
  }
  return signals;
}
export function createEmptyWtpState(): WtpLiveState {
  return {
    signals: createEmptyWtpSignals(),
    sampledAt: null,
    isDemo: false,
    prototypeBroker: true,
  };
}
export const WtpPacketSchema = IntakePacketSchema.extend({
  device_id: z.literal('WTP-01'),
});
export const WtpRecordSchema = IntakeRecordSchema.extend({
  signal: WtpSignalIdSchema,
});
export type WtpRecord = z.infer<typeof WtpRecordSchema>;
export const WtpHistoryResponseSchema = IntakeHistoryResponseSchema.extend({
  records: z.array(WtpRecordSchema),
});
