import { z } from 'zod';
import { OhtIdSchema } from './oht.js';

export const HistoryPresetSchema = z.enum([
  'today',
  'yesterday',
  '7d',
  '30d',
  'custom',
]);
export type HistoryPreset = z.infer<typeof HistoryPresetSchema>;

export const HistoryResolutionSchema = z.enum([
  'raw',
  '1m',
  '5m',
  '15m',
  '1h',
  '1d',
]);
export type HistoryResolution = z.infer<typeof HistoryResolutionSchema>;

const ValidIsoDateString = z
  .string()
  .max(64)
  .refine((val) => Number.isFinite(Date.parse(val)), 'Invalid ISO timestamp');

export const HistorySortFieldSchema = z.enum([
  'time',
  'ohtId',
  'level_pct',
  'chlorine_mg_l',
  'flow_m3h',
  'totalizer_m3',
]);
export type HistorySortField = z.infer<typeof HistorySortFieldSchema>;
export const HistorySortDirectionSchema = z.enum(['asc', 'desc']);
export type HistorySortDirection = z.infer<typeof HistorySortDirectionSchema>;

export interface HistoryOrder {
  sortField?: HistorySortField;
  sortDir?: HistorySortDirection;
  cursor?: string;
}

// Only newest-first accepts the legacy timestamp or timestamp|OHT cursor.
// Other orders carry the full sorting key including an explicit missing-value marker.
export function parseHistoryCursor({
  cursor,
  sortField = 'time',
  sortDir = 'desc',
}: HistoryOrder) {
  if (!cursor || cursor.length > 96) return null;
  const parts = cursor.split('|');
  const [timestamp, id, field, direction, value] = parts;
  const time = Date.parse(timestamp);
  if (!Number.isFinite(time)) return null;
  if (parts.length > 1 && !OhtIdSchema.safeParse(id).success) return null;
  const bucketIso = new Date(time).toISOString();
  if (sortField === 'time' && sortDir === 'desc') {
    return parts.length <= 2
      ? { bucketIso, ohtId: id ?? null, value: null }
      : null;
  }
  if (field !== sortField || direction !== sortDir) return null;
  if (field === 'time' || field === 'ohtId') {
    return parts.length === 4 ? { bucketIso, ohtId: id, value: null } : null;
  }
  if (parts.length !== 5) return null;
  if (value === 'n') return { bucketIso, ohtId: id, value: null };
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || String(numeric) !== value) return null;
  return { bucketIso, ohtId: id, value: numeric };
}

export function matchesHistoryCursor(order: HistoryOrder) {
  return order.cursor === undefined || parseHistoryCursor(order) !== null;
}

export const HistoryQueryFields = z.object({
  preset: HistoryPresetSchema.default('today'),
  from: ValidIsoDateString.optional(), // ISO UTC string
  to: ValidIsoDateString.optional(), // ISO UTC string
  ohtIds: z.array(OhtIdSchema).max(9999).optional(),
  resolution: HistoryResolutionSchema.default('5m'),
  timeOfDayStart: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(), // e.g. "09:00"
  timeOfDayEnd: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(), // e.g. "17:00"
  sortField: HistorySortFieldSchema.optional(),
  sortDir: HistorySortDirectionSchema.optional(),
  cursor: z.string().max(96).optional(),
  quality: z.enum(['good', 'uncertain', 'bad', 'missing']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export const HistoryQuerySchema = HistoryQueryFields.refine(
  matchesHistoryCursor,
  {
    message: 'Invalid pagination cursor for this order',
    path: ['cursor'],
  },
);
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
