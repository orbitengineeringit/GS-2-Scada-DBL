import { z } from 'zod';
import { OhtIdSchema } from './oht.js';

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Parse JSON while rejecting prototype pollution keys (__proto__, constructor, prototype).
 */
export function safeJsonParse(raw: string): unknown {
  if (typeof raw !== 'string') {
    throw new TypeError('JSON input must be a string');
  }
  let forbiddenKey: string | null = null;
  const parsed: unknown = JSON.parse(raw, (key, value) => {
    if (FORBIDDEN_JSON_KEYS.has(key)) {
      forbiddenKey = key;
      return undefined;
    }
    return value;
  });
  if (forbiddenKey !== null) {
    throw new Error(`Forbidden prototype pollution key detected in JSON: ${forbiddenKey}`);
  }
  return parsed;
}

/**
 * Verify an unknown value is a plain non-array object without prototype-pollution own keys.
 */
export function isSafePlainObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  for (const key of Object.keys(val)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) return false;
  }
  return true;
}

export const MIN_VALID_TELEMETRY_EPOCH_MS = Date.UTC(2020, 0, 1);
export const MAX_VALID_TELEMETRY_EPOCH_MS = Date.UTC(2100, 0, 1);
export const DEFAULT_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

/**
 * Validate telemetry timestamp is finite, post-2020, and not absurdly in the future.
 */
export function isValidTelemetryTimestamp(
  ts: string,
  nowMs = Date.now(),
  maxFutureSkewMs = DEFAULT_MAX_FUTURE_SKEW_MS
): boolean {
  const ms = Date.parse(ts);
  return (
    Number.isFinite(ms) &&
    ms >= MIN_VALID_TELEMETRY_EPOCH_MS &&
    ms <= MAX_VALID_TELEMETRY_EPOCH_MS &&
    ms <= nowMs + maxFutureSkewMs
  );
}

export const SensorQualitySchema = z.enum(['good', 'bad', 'uncertain', 'missing']);
export type SensorQuality = z.infer<typeof SensorQualitySchema>;

export const TelemetryStatusSchema = z.enum(['LIVE', 'STALE', 'OFFLINE', 'DEMO', 'FAULT']);
export type TelemetryStatus = z.infer<typeof TelemetryStatusSchema>;

/**
 * 4 logical measurements derived from exactly 3 physical instruments:
 * 1. Level transmitter -> level_pct (%)
 * 2. Chlorine sensor -> chlorine_mg_l (mg/L)
 * 3. Electromagnetic flow meter -> flow_m3h (m3/h) + totalizer_m3 (m3)
 */
export const LogicalMetricsSchema = z.object({
  level_pct: z.number().finite().min(0).max(100).nullable().optional(),
  chlorine_mg_l: z.number().finite().min(0).max(20).nullable().optional(),
  flow_m3h: z.number().finite().min(0).max(100000).nullable().optional(),
  totalizer_m3: z.number().finite().min(0).max(1e12).nullable().optional(),
  temperature_c: z.number().finite().min(-20).max(100).nullable().optional(),
});
export type LogicalMetrics = z.infer<typeof LogicalMetricsSchema>;

export const QualityMapSchema = z.object({
  level_pct: SensorQualitySchema.default('good'),
  chlorine_mg_l: SensorQualitySchema.default('good'),
  flow_m3h: SensorQualitySchema.default('good'),
  totalizer_m3: SensorQualitySchema.default('good'),
  temperature_c: SensorQualitySchema.default('good'),
});
export type QualityMap = z.infer<typeof QualityMapSchema>;

/**
 * Inbound MQTT RTU Telemetry payload matching contracts/mqtt-example.json
 */
export const MqttTelemetryPayloadSchema = z.object({
  schema_version: z.number().int().min(1).max(10).default(1),
  device_id: OhtIdSchema,
  boot_id: z.string().min(1).max(128),
  seq: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  ts: z
    .string()
    .datetime({ offset: true })
    .refine((val) => {
      const ms = Date.parse(val);
      return (
        Number.isFinite(ms) &&
        ms >= MIN_VALID_TELEMETRY_EPOCH_MS &&
        ms <= MAX_VALID_TELEMETRY_EPOCH_MS
      );
    }, 'Timestamp out of valid operational epoch range'),
  metrics: LogicalMetricsSchema,
  quality: QualityMapSchema.default({
    level_pct: 'good',
    chlorine_mg_l: 'good',
    flow_m3h: 'good',
    totalizer_m3: 'good',
    temperature_c: 'good',
  }),
});
export type MqttTelemetryPayload = z.infer<typeof MqttTelemetryPayloadSchema>;

/**
 * Authoritative normalized live state per OHT
 */
export const OhtLiveStateSchema = z.object({
  ohtId: OhtIdSchema,
  status: TelemetryStatusSchema,
  metrics: z.object({
    level_pct: z.number().finite().min(0).max(100).nullable(),
    chlorine_mg_l: z.number().finite().min(0).max(20).nullable(),
    flow_m3h: z.number().finite().min(0).max(100000).nullable(),
    totalizer_m3: z.number().finite().min(0).max(1e12).nullable(),
    temperature_c: z.number().finite().min(-20).max(100).nullable().optional(),
  }),
  quality: z.object({
    level_pct: SensorQualitySchema,
    chlorine_mg_l: SensorQualitySchema,
    flow_m3h: SensorQualitySchema,
    totalizer_m3: SensorQualitySchema,
    temperature_c: SensorQualitySchema.optional(),
  }),
  sampledAt: z.string().max(64).nullable(),
  lastDataAt: z.string().max(64).nullable().optional(),
  receivedAt: z.string().max(64).nullable(),
  ageSeconds: z.number().finite().nonnegative().nullable(),
  seq: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  bootId: z.string().max(128).nullable(),
  isDemo: z.boolean().default(false),
  activeAlarmsCount: z.number().int().nonnegative().default(0),
});
export type OhtLiveState = z.infer<typeof OhtLiveStateSchema>;

/**
 * Fleet-wide summary KPIs with honest denominators (PRD §3.2, A03)
 */
export const FleetSummarySchema = z.object({
  totalOhts: z.number().int().min(1).max(9999),
  onlineCount: z.number().int().min(0).max(9999),
  validLevelCount: z.number().int().min(0).max(9999),
  fleetAverageLevelPct: z.number().finite().min(0).max(100).nullable(), // null if validLevelCount === 0
  validChlorineCount: z.number().int().min(0).max(9999),
  fleetAverageChlorine: z.number().finite().min(0).max(20).nullable(), // null if validChlorineCount === 0
  totalInstantaneousFlow: z.number().finite().min(0).max(100000000), // sum of fresh valid flow readings
  totalAlarmsCount: z.number().int().min(0),
  unacknowledgedAlarmsCount: z.number().int().min(0),
  highPriorityAlarmsCount: z.number().int().min(0),
  lowPriorityAlarmsCount: z.number().int().min(0),
  timestamp: z.string().max(64),
  isDemoFleet: z.boolean().default(false),
});
export type FleetSummary = z.infer<typeof FleetSummarySchema>;
