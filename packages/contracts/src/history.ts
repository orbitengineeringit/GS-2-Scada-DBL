import { z } from 'zod';
import { OhtIdSchema, type OhtId } from './oht.js';

export const HistoryPresetSchema = z.enum(['today', 'yesterday', '7d', '30d', 'custom']);
export type HistoryPreset = z.infer<typeof HistoryPresetSchema>;

export const HistoryResolutionSchema = z.enum(['raw', '1m', '5m', '15m', '1h', '1d']);
export type HistoryResolution = z.infer<typeof HistoryResolutionSchema>;

const ValidIsoDateString = z
  .string()
  .max(64)
  .refine((val) => Number.isFinite(Date.parse(val)), 'Invalid ISO timestamp');

const ValidHistoryCursor = z
  .string()
  .max(96)
  .refine((val) => {
    const parts = val.split('|');
    if (parts.length > 2) return false;
    if (!Number.isFinite(Date.parse(parts[0]))) return false;
    if (parts.length === 2 && !OhtIdSchema.safeParse(parts[1]).success) return false;
    return true;
  }, 'Invalid pagination cursor');

export const HistoryQuerySchema = z.object({
  preset: HistoryPresetSchema.default('today'),
  from: ValidIsoDateString.optional(), // ISO UTC string
  to: ValidIsoDateString.optional(), // ISO UTC string
  ohtIds: z.array(OhtIdSchema).max(12).optional(),
  resolution: HistoryResolutionSchema.default('5m'),
  timeOfDayStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), // e.g. "09:00"
  timeOfDayEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), // e.g. "17:00"
  cursor: ValidHistoryCursor.optional(),
  quality: z.enum(['good', 'uncertain', 'bad', 'missing']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export type HistoryQuery = z.infer<typeof HistoryQuerySchema>;

export const HistoryRecordSchema = z.object({
  id: z.string(),
  bucketAt: z.string(), // ISO UTC
  bucketAtIst: z.string(), // Formatted IST "YYYY-MM-DD HH:mm:ss"
  ohtId: OhtIdSchema,
  level_pct: z.number().nullable(),
  chlorine_mg_l: z.number().nullable(),
  flow_m3h: z.number().nullable(),
  totalizer_m3: z.number().nullable(),
  sampleCount: z.number().int().nonnegative(),
  quality: z.string(),
  resolution: HistoryResolutionSchema,
});
export type HistoryRecord = z.infer<typeof HistoryRecordSchema>;

export const HistoryResponseSchema = z.object({
  records: z.array(HistoryRecordSchema),
  nextCursor: z.string().nullable(),
  totalEstimated: z.number().int().nonnegative(),
  queryBoundsUtc: z.object({
    from: z.string(),
    to: z.string(),
  }),
  queryBoundsIst: z.object({
    from: z.string(),
    to: z.string(),
  }),
  resolution: HistoryResolutionSchema,
  filteredCount: z.number().int().nonnegative(),
});
export type HistoryResponse = z.infer<typeof HistoryResponseSchema>;

/**
 * Trends query and response
 */
export const TrendsQuerySchema = z.object({
  ohtIds: z.array(OhtIdSchema).min(1).max(12),
  metric: z.enum(['level_pct', 'chlorine_mg_l', 'flow_m3h', 'totalizer_m3']),
  range: z.enum(['15m', '1h', '6h', '12h', '24h', '7d', 'custom']).default('1h'),
  from: ValidIsoDateString.optional(),
  to: ValidIsoDateString.optional(),
  resolution: HistoryResolutionSchema.default('5m'),
});
export type TrendsQuery = z.infer<typeof TrendsQuerySchema>;

export const TrendPointSchema = z.object({
  timestamp: z.string(), // ISO UTC
  timestampIst: z.string(), // IST formatted
  value: z.number().nullable(),
  quality: z.string(),
});
export type TrendPoint = z.infer<typeof TrendPointSchema>;

export const TankTrendSeriesSchema = z.object({
  ohtId: OhtIdSchema,
  points: z.array(TrendPointSchema),
  min: z.number().nullable(),
  max: z.number().nullable(),
  avg: z.number().nullable(),
  current: z.number().nullable(),
  rateOfChangePerHour: z.number().nullable(),
});
export type TankTrendSeries = z.infer<typeof TankTrendSeriesSchema>;

export const TrendsResponseSchema = z.object({
  metric: z.enum(['level_pct', 'chlorine_mg_l', 'flow_m3h', 'totalizer_m3']),
  series: z.array(TankTrendSeriesSchema),
  range: z.string(),
  resolution: HistoryResolutionSchema,
});
export type TrendsResponse = z.infer<typeof TrendsResponseSchema>;
