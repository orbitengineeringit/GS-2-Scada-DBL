import { z } from 'zod';
import {
  IntakePacketSchema,
  IntakeRecordSchema,
  IntakeSignalSchema,
  IntakeHistoryResponseSchema,
  type IntakeSignal,
} from './intake.js';

export const IPS_STATION_IDS = [
  'IPS-01',
  'IPS-03',
  'IPS-04',
  'IPS-06',
  'IPS-07.1',
  'IPS-08',
  'IPS-12',
  'IPS-17',
  'IPS-18',
  'IPS-20',
] as const;
export const IpsStationIdSchema = z.enum(IPS_STATION_IDS);
export type IpsStationId = z.infer<typeof IpsStationIdSchema>;
export const IPS_SIGNAL_IDS = [
  'flow_m3h',
  'totalizer_m3',
  'header_pressure_bar',
  'level_m',
  'level_pct',
  'p01_run',
  'p01_trip',
  'p01_flow_m3h',
  'pt01_bar',
  'p02_run',
  'p02_trip',
  'p02_flow_m3h',
  'pt02_bar',
  'p03_run',
  'p03_trip',
  'p03_flow_m3h',
  'pt03_bar',
  'p04_run',
  'p04_trip',
  'p04_flow_m3h',
  'pt04_bar',
  'p05_run',
  'p05_trip',
  'p05_flow_m3h',
  'pt05_bar',
  'header2_pressure_bar',
] as const;
export const IpsSignalIdSchema = z.enum(IPS_SIGNAL_IDS);
export type IpsSignalId = z.infer<typeof IpsSignalIdSchema>;
export function ipsPumps(id: IpsStationId) {
  const count =
    id === 'IPS-04'
      ? 5
      : ['IPS-01', 'IPS-03', 'IPS-06', 'IPS-08'].includes(id)
        ? 3
        : 2;
  return (['01', '02', '03', '04', '05'] as const).slice(0, count);
}
export function ipsStationSignals(id: IpsStationId) {
  const pumps = ipsPumps(id);
  return IPS_SIGNAL_IDS.filter((key) => {
    if (key === 'header2_pressure_bar') return id === 'IPS-04';
    return !key.startsWith('p') || pumps.some((n) => key.includes(n));
  });
}
export const IpsPacketSchema = IntakePacketSchema.extend({
  device_id: IpsStationIdSchema,
});
export const IpsRecordSchema = IntakeRecordSchema.extend({
  signal: IpsSignalIdSchema,
});
export type IpsRecord = z.infer<typeof IpsRecordSchema>;
export const IpsHistoryResponseSchema = IntakeHistoryResponseSchema.extend({
  records: z.array(IpsRecordSchema),
});
export const IpsLiveStateSchema = z.object({
  stationId: IpsStationIdSchema,
  signals: z
    .record(IpsSignalIdSchema, IntakeSignalSchema)
    .refine((s) => IPS_SIGNAL_IDS.every((id) => s[id] !== undefined))
    .transform((s) => s as Record<IpsSignalId, IntakeSignal>),
  sampledAt: z.string().datetime().nullable(),
  isDemo: z.boolean(),
  prototypeBroker: z.boolean(),
});
export type IpsLiveState = z.infer<typeof IpsLiveStateSchema>;
