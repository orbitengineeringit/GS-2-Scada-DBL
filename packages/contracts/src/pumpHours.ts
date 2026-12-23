import { z } from 'zod';
import { formatProcessSignalLabel } from './processLabels.js';

// The physical numbering restarts for each CWR motor rating.
export const CWR_PUMPS = [
  { kw: 275, number: 1 },
  { kw: 500, number: 1 },
  { kw: 500, number: 2 },
  { kw: 275, number: 2 },
] as const;

export function pumpLabel(plant: string, signal: string) {
  const cwr = /^cwr_p0([1-4])_run$/.exec(signal);
  if (cwr) {
    const { kw, number } = CWR_PUMPS[Number(cwr[1]) - 1];
    return 'CWR ' + kw + ' kW P' + number;
  }
  const booster = /^booster_p0([12])_run$/.exec(signal);
  if (booster) return 'Booster 22 kW P' + booster[1];
  return formatProcessSignalLabel(plant, signal);
}

/** Further restricted to the installed station's mapped signals by the API. */
export function isPumpRunSignal(id: string): boolean {
  return /^(?:(?:(?:inlet|wash|chlorine|cwr|booster|sludge|recirc|drying)_)?p\d{2}|(?:alum|lime)\d{2}_pump|(?:pre|post)chlorine)_run$/.test(
    id,
  );
}

const pump = z.object({
  signal: z.string().refine(isPumpRunSignal),
  label: z.string().min(1),
});
const count = z.number().int().nonnegative();
const timestamp = z.string().datetime({ offset: true });

export const PumpHoursRecordSchema = pump.extend({
  periodStart: timestamp,
  periodEnd: timestamp,
  runningMs: count.nullable(),
  stoppedMs: count.nullable(),
  gapMs: count,
  starts: count.nullable(),
});
export type PumpHoursRecord = z.infer<typeof PumpHoursRecordSchema>;

export const PumpHoursReportSchema = z.object({
  isDemo: z.boolean(),
  asOf: timestamp,
  pumps: z.array(pump),
  records: z.array(PumpHoursRecordSchema).max(100),
  nextCursor: z.string().nullable(),
});
export type PumpHoursReport = z.infer<typeof PumpHoursReportSchema>;
