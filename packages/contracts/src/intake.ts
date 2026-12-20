import { z } from 'zod';
import { SensorQualitySchema } from './telemetry.js';

export const INTAKE_SIGNAL_IDS = [
  'flow_m3h',
  'totalizer_m3',
  'header_pressure_bar',
  'well_level_pct',
  'p01_run',
  'p02_run',
  'p03_run',
  'p04_run',
  'pt01_bar',
  'pt02_bar',
  'pt03_bar',
  'pt04_bar',
  'p01_flow_m3h',
  'p02_flow_m3h',
  'p03_flow_m3h',
  'p04_flow_m3h',
  'p01_trip',
  'p02_trip',
  'p03_trip',
  'p04_trip',
  'incom1_voltage_v',
  'incom1_current_a',
  'incom1_pf',
  'incom2_voltage_v',
  'incom2_current_a',
  'incom2_pf',
  'pump1_voltage_v',
  'pump1_current_a',
  'pump1_pf',
  'pump2_voltage_v',
  'pump2_current_a',
  'pump2_pf',
  'pump3_voltage_v',
  'pump3_current_a',
  'pump3_pf',
  'pump4_voltage_v',
  'pump4_current_a',
  'pump4_pf',
] as const;
export const IntakeSignalIdSchema = z.enum(INTAKE_SIGNAL_IDS);
export type IntakeSignalId = z.infer<typeof IntakeSignalIdSchema>;
export const IntakeDirectionSchema = z.enum([
  'toward_wtp',
  'away_from_wtp',
  'unconfirmed',
]);
export const IntakeValueSchema = z.union([
  z.number().finite(),
  z.boolean(),
  z.enum(['ON', 'OFF']),
  z.null(),
]);
export const ProcessSourceStatusSchema = z.enum([
  'live',
  'stale',
  'offline',
  'visu_off',
]);
export type ProcessSourceStatus = z.infer<typeof ProcessSourceStatusSchema>;

export const IntakeSignalSchema = z.object({
  value: IntakeValueSchema,
  quality: SensorQualitySchema,
  sampledAt: z.string().datetime().nullable(),
  receivedAt: z.string().datetime().nullable(),
  status: z.enum([
    'LIVE',
    'DEMO',
    'STALE',
    'OFFLINE',
    'FAULT',
    'UNKNOWN',
    'UNMAPPED',
  ]),
});
export type IntakeSignal = z.infer<typeof IntakeSignalSchema>;
export const IntakeLiveStateSchema = z.object({
  signals: z
    .record(IntakeSignalIdSchema, IntakeSignalSchema)
    .transform((s) => ({
      ...Object.fromEntries(
        INTAKE_SIGNAL_IDS.filter(
          (id) =>
            id.endsWith('_flow_m3h') ||
            /^incom[12]_/.test(id) ||
            /^pump[1-4]_/.test(id),
        ).map((id) => [
          id,
          {
            value: null,
            quality: 'missing' as const,
            sampledAt: null,
            receivedAt: null,
            status: 'UNMAPPED' as const,
          },
        ]),
      ),
      ...s,
    }))
    .refine((s) => INTAKE_SIGNAL_IDS.every((id) => s[id] !== undefined))
    .transform((s) => s as Record<IntakeSignalId, IntakeSignal>),
  flowDirection: IntakeDirectionSchema,
  manifoldConfirmed: z.boolean().default(false),
  sampledAt: z.string().datetime().nullable(),
  sourceStatus: ProcessSourceStatusSchema.nullable().optional(),
  isDemo: z.boolean(),
  prototypeBroker: z.boolean().default(true),
});
export type IntakeLiveState = z.infer<typeof IntakeLiveStateSchema>;

export function createEmptyIntakeState(): IntakeLiveState {
  const signals = {} as IntakeLiveState['signals'];
  for (const id of INTAKE_SIGNAL_IDS) {
    signals[id] = {
      value: null,
      quality: 'missing',
      sampledAt: null,
      receivedAt: null,
      status: 'UNMAPPED',
    };
  }
  return {
    signals,
    flowDirection: 'unconfirmed',
    manifoldConfirmed: false,
    sampledAt: null,
    isDemo: false,
    prototypeBroker: true,
  };
}

/** Adapter envelope. Tag names and the subscribed topic are configured at the server. */
export const IntakePacketSchema = z
  .object({
    device_id: z.literal('INTAKE-01'),
    ts: z.string().datetime({ offset: true }),
    seq: z.number().int().nonnegative().safe(),
    boot_id: z.string().min(1).max(128),
    signals: z.record(z.string().min(1).max(128), z.unknown()),
  })
  .strict();
export const IntakeObservationSchema = z
  .object({ value: IntakeValueSchema, quality: SensorQualitySchema })
  .strict();
export const IntakeRecordSchema = z.object({
  sampledAt: z.string().datetime(),
  signal: IntakeSignalIdSchema,
  value: IntakeValueSchema,
  quality: SensorQualitySchema,
});
export type IntakeRecord = z.infer<typeof IntakeRecordSchema>;
export const ProcessSummarySchema = z.object({
  signal: z.string(),
  count: z.number().int().nonnegative(),
  valid: z.number().int().nonnegative(),
  average: z.number().finite().nullable(),
  minimum: z.number().finite().nullable(),
  maximum: z.number().finite().nullable(),
  latest: IntakeValueSchema,
});
export type ProcessSummary = z.infer<typeof ProcessSummarySchema>;
export const IntakeHistoryResponseSchema = z.object({
  summary: z.array(ProcessSummarySchema).optional(),
  records: z.array(IntakeRecordSchema),
  nextCursor: z.string().nullable().optional(),
  configured: z.boolean().optional(),
  isDemo: z.boolean().optional(),
});

const units: Record<string, string> = {
  a: 'A',
  v: 'V',
  kw: 'kW',
  kva: 'kVA',
  kvar: 'kVAr',
  hz: 'Hz',
  c: '\u00b0C',
  bar: 'bar',
  pct: '%',
  m: 'm',
  m3: 'm³',
  m3h: 'm³/h',
  m3min: 'm³/min',
  mgl: 'mg/L',
  ntu: 'NTU',
  ph: 'pH',
};
export function processSignalUnit(id: string) {
  return units[id.slice(id.lastIndexOf('_') + 1)] ?? '';
}
