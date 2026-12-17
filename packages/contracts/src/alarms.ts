import { z } from 'zod';
import { OhtIdSchema, type OhtId } from './oht.js';

export const AlarmPrioritySchema = z.enum(['CRITICAL', 'HIGH', 'LOW']);
export type AlarmPriority = z.infer<typeof AlarmPrioritySchema>;

export const AlarmStateSchema = z.enum([
  'ACTIVE_UNACK',
  'ACTIVE_ACK',
  'CLEARED_UNACK',
  'CLEARED_ACK',
]);
export type AlarmState = z.infer<typeof AlarmStateSchema>;

export const AlarmComparatorSchema = z.enum([
  'GT',
  'LT',
  'GTE',
  'LTE',
  'EQ',
  'STALE_TIMEOUT',
]);
export type AlarmComparator = z.infer<typeof AlarmComparatorSchema>;

export const AlarmRuleSchema = z.object({
  id: z.string(),
  ohtId: OhtIdSchema.nullable().optional(), // null means fleet-wide rule
  metric: z.enum([
    'level_pct',
    'chlorine_mg_l',
    'flow_m3h',
    'heartbeat_timeout',
  ]),
  comparator: AlarmComparatorSchema,
  threshold: z.number().nullable(),
  hysteresis: z.number().default(0),
  dwellSeconds: z.number().int().default(5),
  severity: AlarmPrioritySchema,
  messageTemplate: z.string(),
  enabled: z.boolean().default(false), // PRD §14: site engineer approval required before enabling
  version: z.number().int().default(1),
});
export type AlarmRule = z.infer<typeof AlarmRuleSchema>;

export const AlarmEventSchema = z.object({
  id: z.string(),
  ohtId: OhtIdSchema,
  ruleId: z.string(),
  severity: AlarmPrioritySchema,
  state: AlarmStateSchema,
  message: z.string(),
  metric: z.string(),
  measuredValue: z.number().nullable(),
  unit: z.string(),
  source: z.string().default('RTU-Telemetry'),
  raisedAt: z.string(), // ISO UTC
  clearedAt: z.string().nullable(),
  acknowledgedAt: z.string().nullable(),
  acknowledgedBy: z.string().nullable(),
});
export type AlarmEvent = z.infer<typeof AlarmEventSchema>;

export const AlarmSummarySchema = z.object({
  todayCount: z.number().int().min(0),
  unacknowledgedCount: z.number().int().min(0),
  highPriorityCount: z.number().int().min(0),
  lowPriorityCount: z.number().int().min(0),
  totalActiveCount: z.number().int().min(0),
});
export type AlarmSummary = z.infer<typeof AlarmSummarySchema>;

export const AlarmFilterSchema = z.object({
  ohtId: OhtIdSchema.optional(),
  severity: AlarmPrioritySchema.optional(),
  state: z.enum(['ALL', 'ACTIVE', 'UNACK', 'ACK', 'CLEARED']).default('ALL'),
  from: z
    .string()
    .max(64)
    .refine((val) => Number.isFinite(Date.parse(val)), 'Invalid ISO timestamp')
    .optional(),
  to: z
    .string()
    .max(64)
    .refine((val) => Number.isFinite(Date.parse(val)), 'Invalid ISO timestamp')
    .optional(),
  cursor: z.string().max(96).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AlarmFilter = z.infer<typeof AlarmFilterSchema>;

export const AcknowledgeAlarmRequestSchema = z.object({
  note: z.string().max(500).optional(),
});
export type AcknowledgeAlarmRequest = z.infer<
  typeof AcknowledgeAlarmRequestSchema
>;

export const BulkAcknowledgeRequestSchema = z.object({
  ohtId: OhtIdSchema.optional(),
  severity: AlarmPrioritySchema.optional(),
  note: z.string().max(500).optional(),
});
export type BulkAcknowledgeRequest = z.infer<
  typeof BulkAcknowledgeRequestSchema
>;

export const TripEventSchema = z.object({
  id: z.string().uuid(),
  signal: z.string().endsWith('_trip'),
  raisedAt: z.string().datetime(),
  clearedAt: z.string().datetime().nullable(),
  acknowledgedAt: z.string().datetime().nullable(),
  acknowledgedBy: z.string().nullable(),
});
export type TripEvent = z.infer<typeof TripEventSchema>;
export const TripFeedSchema = z.object({
  configured: z.boolean(),
  isDemo: z.boolean(),
  events: z.array(TripEventSchema).max(200),
  summary: AlarmSummarySchema,
});
