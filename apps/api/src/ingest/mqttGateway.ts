import { ingestStation, warnStationDropRateLimited } from './stationPacket.js';
import fs from 'fs';
import mqtt, { type MqttClient } from 'mqtt';
import {
  MqttTelemetryPayloadSchema,
  OhtIdSchema,
  isSafePlainObject,
  isValidTelemetryTimestamp,
  ohtHasFlowMeter,
  safeJsonParse,
  type OhtId,
  type SensorQuality,
} from '@dbl-scada/contracts';
import { env, type LtMode } from '../config/env.js';
import { liveTelemetryStore } from '../telemetry/liveStore.js';
import { wsManager } from '../live/wsServer.js';
import { intakeStore } from '../telemetry/intakeStore.js';
import { ipsStations } from '../telemetry/ipsStore.js';
import { intakeHistory, wtpHistory, ipsHistory } from '../history/intakeHistory.js';
import { wtpStore } from '../telemetry/wtpStore.js';
import { alarmEngine } from '../alarms/alarmEngine.js';
import { scadaDb, type MinuteRecord, type OhtRegistryRow } from '../storage/db.js';

interface DeviceTracker {
  bootId: string;
  lastSeq: number;
  lastSampledAt: string;
}

interface MetricAccumulator {
  sum: number;
  count: number;
  min: number;
  max: number;
}

interface MinuteBatch {
  ohtId: OhtId;
  bucketAt: string;
  bucketMs: number;
  hydrated: boolean;
  level: MetricAccumulator | null;
  chlorine: MetricAccumulator | null;
  flow: MetricAccumulator | null;
  temperature: MetricAccumulator | null;
  lastTotalizer: number | null;
  sampleCount: number;
  hasValidMetric: boolean;
  hasBadMetric: boolean;
}

const MAX_MQTT_PAYLOAD_BYTES = 16 * 1024;
// A full WTP frame now includes 108 additional meter and temperature observations.
const MAX_WTP_PAYLOAD_BYTES = 192 * 1024;
const MAX_RDATA_ITEMS = 64;
const MINUTE_BATCH_TTL_MS = 15 * 60 * 1000;
const MAX_MINUTE_BATCHES = 6000;
const MINUTE_FLUSH_INTERVAL_MS = 5000;
const REGISTRY_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

function updateAccumulator(acc: MetricAccumulator | null, value: number): MetricAccumulator {
  if (!acc) {
    return { sum: value, count: 1, min: value, max: value };
  }
  return {
    sum: acc.sum + value,
    count: acc.count + 1,
    min: Math.min(acc.min, value),
    max: Math.max(acc.max, value),
  };
}

function mergeAccumulatorFromRecord(
  acc: MetricAccumulator | null,
  avg: number | null | undefined,
  min: number | null | undefined,
  max: number | null | undefined,
  weight: number
): MetricAccumulator | null {
  if (typeof avg !== 'number' || !Number.isFinite(avg) || weight <= 0) {
    return acc;
  }
  const priorSum = avg * weight;
  const priorMin = typeof min === 'number' && Number.isFinite(min) ? min : avg;
  const priorMax = typeof max === 'number' && Number.isFinite(max) ? max : avg;
  if (!acc) {
    return { sum: priorSum, count: weight, min: priorMin, max: priorMax };
  }
  return {
    sum: acc.sum + priorSum,
    count: acc.count + weight,
    min: Math.min(acc.min, priorMin),
    max: Math.max(acc.max, priorMax),
  };
}

function mergeDbRecordIntoBatch(
  batch: MinuteBatch,
  existing: MinuteRecord,
  supportsFlowMeter: boolean
): void {
  const priorCount = Number.isFinite(existing.sample_count) ? Math.max(0, existing.sample_count) : 0;
  if (priorCount <= 0) {
    return;
  }

  batch.level = mergeAccumulatorFromRecord(
    batch.level,
    existing.level_pct_avg,
    existing.level_pct_min,
    existing.level_pct_max,
    priorCount
  );
  batch.chlorine = mergeAccumulatorFromRecord(
    batch.chlorine,
    existing.chlorine_mg_l_avg,
    existing.chlorine_mg_l_min,
    existing.chlorine_mg_l_max,
    priorCount
  );
  if (supportsFlowMeter) {
    batch.flow = mergeAccumulatorFromRecord(
      batch.flow,
      existing.flow_m3h_avg,
      existing.flow_m3h_min,
      existing.flow_m3h_max,
      priorCount
    );
    if (
      batch.lastTotalizer === null &&
      typeof existing.last_totalizer_m3 === 'number' &&
      Number.isFinite(existing.last_totalizer_m3)
    ) {
      batch.lastTotalizer = existing.last_totalizer_m3;
    }
  }
  batch.temperature = mergeAccumulatorFromRecord(
    batch.temperature,
    existing.temperature_c_avg,
    existing.temperature_c_avg,
    existing.temperature_c_avg,
    priorCount
  );

  batch.sampleCount += priorCount;

  const q = (existing.quality_coverage || 'missing').toLowerCase();
  if (q === 'good') {
    batch.hasValidMetric = true;
  } else if (q === 'uncertain' || q === 'partial') {
    batch.hasValidMetric = true;
    batch.hasBadMetric = true;
  } else if (q === 'bad') {
    batch.hasBadMetric = true;
  }
}

function buildMinuteRecordFromBatch(
  ohtId: OhtId,
  bucketAt: string,
  batch: MinuteBatch,
  supportsFlowMeter: boolean
): MinuteRecord {
  const levelAvg = batch.level ? parseFloat((batch.level.sum / batch.level.count).toFixed(1)) : null;
  const chlorineAvg = batch.chlorine
    ? parseFloat((batch.chlorine.sum / batch.chlorine.count).toFixed(3))
    : null;
  const flowAvg =
    supportsFlowMeter && batch.flow
      ? parseFloat((batch.flow.sum / batch.flow.count).toFixed(1))
      : null;
  const tempAvg = batch.temperature
    ? parseFloat((batch.temperature.sum / batch.temperature.count).toFixed(2))
    : null;

  const qualityCoverage = batch.hasValidMetric
    ? batch.hasBadMetric
      ? 'uncertain'
      : 'good'
    : batch.hasBadMetric
    ? 'bad'
    : 'missing';

  return {
    oht_id: ohtId,
    bucket_at: bucketAt,
    level_pct_avg: levelAvg,
    level_pct_min: batch.level ? batch.level.min : null,
    level_pct_max: batch.level ? batch.level.max : null,
    chlorine_mg_l_avg: chlorineAvg,
    chlorine_mg_l_min: batch.chlorine ? batch.chlorine.min : null,
    chlorine_mg_l_max: batch.chlorine ? batch.chlorine.max : null,
    flow_m3h_avg: flowAvg,
    flow_m3h_min: supportsFlowMeter && batch.flow ? batch.flow.min : null,
    flow_m3h_max: supportsFlowMeter && batch.flow ? batch.flow.max : null,
    last_totalizer_m3: supportsFlowMeter ? batch.lastTotalizer : null,
    temperature_c_avg: tempAvg,
    sample_count: batch.sampleCount,
    quality_coverage: qualityCoverage,
    created_at: new Date().toISOString(),
  };
}

export const DEFAULT_OHT01_FULL_OFFSET_METERS = env.OHT01_LT_FULL_OFFSET_METERS;
export const DEFAULT_OHT01_TANK_HEIGHT_METERS = env.OHT01_LT_TANK_HEIGHT_METERS;
export const DEFAULT_OHT01_EMPTY_OFFSET_METERS =
  DEFAULT_OHT01_FULL_OFFSET_METERS + DEFAULT_OHT01_TANK_HEIGHT_METERS;

/**
 * Convert an inverted ultrasonic/radar LT_level air-gap reading (meters from sensor down to water surface)
 * to tank fill percentage (0..100%), rounded to 2 decimals.
 *
 * OHT-01 (OHT N 25 Hanspur) calibration:
 * - fullOffsetMeters = 2.027 m (100% full; readings <= 2.027 m clamp to 100%)
 * - tankHeightMeters = 4.5 m (usable water depth / stagedHeightMeters)
 * - emptyOffsetMeters = 2.027 + 4.5 = 6.527 m (0% empty; readings >= 6.527 m clamp to 0%)
 * - level_pct = clamp(0, 100, ((emptyOffsetMeters - ltMeters) / tankHeightMeters) * 100)
 */
export function convertMetersToLevelPct(
  ltMeters: number,
  fullOffsetMeters = env.OHT01_LT_FULL_OFFSET_METERS,
  tankHeightMeters = env.OHT01_LT_TANK_HEIGHT_METERS,
): number {
  if (
    !Number.isFinite(ltMeters) ||
    !Number.isFinite(fullOffsetMeters) ||
    !Number.isFinite(tankHeightMeters) ||
    tankHeightMeters <= 0
  ) {
    throw new RangeError('Invalid LT calibration parameters or non-finite ltMeters reading');
  }
  const emptyOffsetMeters = fullOffsetMeters + tankHeightMeters;
  const pct = ((emptyOffsetMeters - ltMeters) / tankHeightMeters) * 100;
  return boundedPct(pct);
}

/**
 * Convert an inverted LT percentage reading (100 = 0% empty tank, 0 = 100% full/overflow)
 * to tank water fill percentage (0..100%), rounded to 2 decimals.
 */
export function convertInvertedPctToLevelPct(rawPct: number): number {
  if (!Number.isFinite(rawPct)) {
    throw new RangeError('Invalid non-finite inverted LT percentage reading');
  }
  const pct = 100 - rawPct;
  return boundedPct(pct);
}

export interface OhtCalibrationConfig {
  ohtId: OhtId;
  topic: string | null;
  defaultBootId: string;
  ltMode: LtMode;
  ltFullOffsetMeters: number;
  ltTankHeightMeters: number;
  totalizerMultiplier: number;
}

const CALIBRATED_RTU_OHT_IDS: readonly OhtId[] = [
  'OHT-01',
  'OHT-02',
  'OHT-03',
  'OHT-04',
  'OHT-05',
  'OHT-06',
  'OHT-07',
  'OHT-08',
  'OHT-09',
  'OHT-10',
  'OHT-11',
  'OHT-12',
  'OHT-13',
  'OHT-14',
  'OHT-15',
  'OHT-16',
  'OHT-17',
  'OHT-18',
  'OHT-19',
  'OHT-20',
  'OHT-21',
  'OHT-22',
  'OHT-23',
  'OHT-24',
  'OHT-25',
  'OHT-26',
  'OHT-27',
  'OHT-28',
  'OHT-29',
  'OHT-30',
  'OHT-31',
  'OHT-32',
  'OHT-33',
  'OHT-34',
  'OHT-35',
  'OHT-36',
  'OHT-37',
];

/**
 * Per-OHT topic, LT_level scaling, and totalizer multiplier configuration.
 * Reads from `env` dynamically so runtime/test overrides take effect immediately.
 */
export function getOhtCalibration(ohtId: OhtId): OhtCalibrationConfig {
  switch (ohtId) {
    case 'OHT-01':
      return {
        ohtId,
        topic: env.MQTT_OHT01_TOPIC,
        defaultBootId: 'rtu-hanspur',
        ltMode: env.OHT01_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT01_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-02':
      return {
        ohtId,
        topic: env.MQTT_OHT02_TOPIC,
        defaultBootId: 'rtu-khimla',
        ltMode: env.OHT02_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT02_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-03':
      return {
        ohtId,
        topic: env.MQTT_OHT03_TOPIC,
        defaultBootId: 'rtu-ohmbr01',
        ltMode: env.OHT03_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT03_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-04':
      return {
        ohtId,
        topic: env.MQTT_OHT04_TOPIC,
        defaultBootId: 'rtu-khetpaliya',
        ltMode: env.OHT04_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT04_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-05':
      return {
        ohtId,
        topic: env.MQTT_OHT05_TOPIC,
        defaultBootId: 'rtu-jodmi',
        ltMode: env.OHT05_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT05_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-06':
      return {
        ohtId,
        topic: env.MQTT_OHT06_TOPIC,
        defaultBootId: 'rtu-kundaliya',
        ltMode: env.OHT06_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT06_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-07':
      return {
        ohtId,
        topic: env.MQTT_OHT07_TOPIC,
        defaultBootId: 'rtu-amarpura',
        ltMode: env.OHT07_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT07_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-08':
      return {
        ohtId,
        topic: env.MQTT_OHT08_TOPIC,
        defaultBootId: 'rtu-kadikhurd',
        ltMode: env.OHT08_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT08_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-09':
      return {
        ohtId,
        topic: env.MQTT_OHT09_TOPIC,
        defaultBootId: 'rtu-ratanpura',
        ltMode: env.OHT09_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT09_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-10':
      return {
        ohtId,
        topic: env.MQTT_OHT10_TOPIC,
        defaultBootId: 'rtu-pipad-block',
        ltMode: env.OHT10_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT10_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-11':
      return {
        ohtId,
        topic: env.MQTT_OHT11_TOPIC,
        defaultBootId: 'rtu-banda',
        ltMode: env.OHT11_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT11_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-12':
      return {
        ohtId,
        topic: env.MQTT_OHT12_TOPIC,
        defaultBootId: 'rtu-barvadiya',
        ltMode: env.OHT12_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT12_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-13':
      return {
        ohtId,
        topic: env.MQTT_OHT13_TOPIC,
        defaultBootId: 'rtu-badkua',
        ltMode: env.OHT13_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT13_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-14':
      return {
        ohtId,
        topic: env.MQTT_OHT14_TOPIC,
        defaultBootId: 'rtu-mokhampura',
        ltMode: env.OHT14_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT14_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-15':
      return {
        ohtId,
        topic: env.MQTT_OHT15_TOPIC,
        defaultBootId: 'rtu-besla',
        ltMode: env.OHT15_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT15_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-16':
      return {
        ohtId,
        topic: env.MQTT_OHT16_TOPIC,
        defaultBootId: 'rtu-basaniya',
        ltMode: env.OHT16_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT16_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-17':
      return {
        ohtId,
        topic: env.MQTT_OHT17_TOPIC,
        defaultBootId: 'rtu-devran',
        ltMode: env.OHT17_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT17_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-18':
      return {
        ohtId,
        topic: env.MQTT_OHT18_TOPIC,
        defaultBootId: 'rtu-bhagori',
        ltMode: env.OHT18_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT18_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-19':
      return {
        ohtId,
        topic: env.MQTT_OHT19_TOPIC,
        defaultBootId: 'rtu-vishanya',
        ltMode: env.OHT19_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT19_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-20':
      return {
        ohtId,
        topic: env.MQTT_OHT20_TOPIC,
        defaultBootId: 'rtu-rewali',
        ltMode: env.OHT20_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT20_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-21':
      return {
        ohtId,
        topic: env.MQTT_OHT21_TOPIC,
        defaultBootId: 'rtu-piplon',
        ltMode: env.OHT21_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT21_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-22':
      return {
        ohtId,
        topic: env.MQTT_OHT22_TOPIC,
        defaultBootId: 'rtu-girdoda',
        ltMode: env.OHT22_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT22_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-23':
      return {
        ohtId,
        topic: env.MQTT_OHT23_TOPIC,
        defaultBootId: 'rtu-boradiyakala',
        ltMode: env.OHT23_LT_MODE,
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT23_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-24':
      return {
        ohtId,
        topic: env.MQTT_OHT24_TOPIC,
        defaultBootId: 'rtu-tilsawra',
        ltMode: env.OHT24_LT_MODE,
        ltFullOffsetMeters: env.OHT24_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT24_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT24_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-25':
      return {
        ohtId,
        topic: env.MQTT_OHT25_TOPIC,
        defaultBootId: 'rtu-pipliya-singhadiya',
        ltMode: env.OHT25_LT_MODE,
        ltFullOffsetMeters: env.OHT25_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT25_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT25_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-26':
      return {
        ohtId,
        topic: env.MQTT_OHT26_TOPIC,
        defaultBootId: 'rtu-bharampura',
        ltMode: env.OHT26_LT_MODE,
        ltFullOffsetMeters: env.OHT26_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT26_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT26_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-27':
      return {
        ohtId,
        topic: env.MQTT_OHT27_TOPIC,
        defaultBootId: 'rtu-kanakheda',
        ltMode: env.OHT27_LT_MODE,
        ltFullOffsetMeters: env.OHT27_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT27_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT27_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-28':
      return {
        ohtId,
        topic: env.MQTT_OHT28_TOPIC,
        defaultBootId: 'rtu-lasur',
        ltMode: env.OHT28_LT_MODE,
        ltFullOffsetMeters: env.OHT28_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT28_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT28_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-29':
      return {
        ohtId,
        topic: env.MQTT_OHT29_TOPIC,
        defaultBootId: 'rtu-dansiya',
        ltMode: env.OHT29_LT_MODE,
        ltFullOffsetMeters: env.OHT29_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT29_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT29_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-30':
      return {
        ohtId,
        topic: env.MQTT_OHT30_TOPIC,
        defaultBootId: 'rtu-lolpura',
        ltMode: env.OHT30_LT_MODE,
        ltFullOffsetMeters: env.OHT30_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT30_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT30_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-31':
      return {
        ohtId,
        topic: env.MQTT_OHT31_TOPIC,
        defaultBootId: 'rtu-khedi',
        ltMode: env.OHT31_LT_MODE,
        ltFullOffsetMeters: env.OHT31_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT31_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT31_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-32':
      return {
        ohtId,
        topic: env.MQTT_OHT32_TOPIC,
        defaultBootId: 'rtu-ankli',
        ltMode: env.OHT32_LT_MODE,
        ltFullOffsetMeters: env.OHT32_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT32_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT32_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-33':
      return {
        ohtId,
        topic: env.MQTT_OHT33_TOPIC,
        defaultBootId: 'rtu-somya',
        ltMode: env.OHT33_LT_MODE,
        ltFullOffsetMeters: env.OHT33_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT33_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT33_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-34':
      return {
        ohtId,
        topic: env.MQTT_OHT34_TOPIC,
        defaultBootId: 'rtu-harsol',
        ltMode: env.OHT34_LT_MODE,
        ltFullOffsetMeters: env.OHT34_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT34_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT34_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-35':
      return {
        ohtId,
        topic: env.MQTT_OHT35_TOPIC,
        defaultBootId: 'rtu-jharda',
        ltMode: env.OHT35_LT_MODE,
        ltFullOffsetMeters: env.OHT35_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT35_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT35_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-36':
      return {
        ohtId,
        topic: env.MQTT_OHT36_TOPIC,
        defaultBootId: 'rtu-bhopali',
        ltMode: env.OHT36_LT_MODE,
        ltFullOffsetMeters: env.OHT36_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT36_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT36_TOTALIZER_MULTIPLIER,
      };
    case 'OHT-37':
      return {
        ohtId,
        topic: env.MQTT_OHT37_TOPIC,
        defaultBootId: 'rtu-hanumantiya',
        ltMode: env.OHT37_LT_MODE,
        ltFullOffsetMeters: env.OHT37_LT_FULL_OFFSET_METERS ?? env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT37_LT_TANK_HEIGHT_METERS ?? env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: env.OHT37_TOTALIZER_MULTIPLIER,
      };
    default:
      return {
        ohtId,
        topic: null,
        defaultBootId: `rtu-${ohtId.toLowerCase()}`,
        ltMode: 'inverted_pct',
        ltFullOffsetMeters: env.OHT01_LT_FULL_OFFSET_METERS,
        ltTankHeightMeters: env.OHT01_LT_TANK_HEIGHT_METERS,
        totalizerMultiplier: 1,
      };
  }
}

export function getConfiguredRtuTopics(): Array<{ topic: string; ohtId: OhtId }> {
  return CALIBRATED_RTU_OHT_IDS.map((ohtId) => {
    const cfg = getOhtCalibration(ohtId);
    return cfg.topic ? { topic: cfg.topic, ohtId } : null;
  }).filter((entry): entry is { topic: string; ohtId: OhtId } => entry !== null);
}

function clampedQuality(q: unknown = 'good'): unknown {
  return q === 'good' ? 'uncertain' : q;
}

// Percentage saturation is a display boundary, not a new alarm threshold.
function boundedPct(value: number): number {
  return Number(Math.min(100, Math.max(0, value)).toFixed(2));
}

function normalizeLtLevelReading(
  rawValue: number,
  calibration: OhtCalibrationConfig,
): { value: number | null; outOfRange: boolean } {
  if (calibration.ltMode === 'inverted_pct') {
    return {
      value: convertInvertedPctToLevelPct(rawValue),
      outOfRange: rawValue < -5 || rawValue > 110,
    };
  }
  if (calibration.ltMode === 'meters_ullage') {
    if (rawValue < -2 || rawValue > 50) {
      return { value: null, outOfRange: true };
    }
    try {
      return {
        value: convertMetersToLevelPct(
          rawValue,
          calibration.ltFullOffsetMeters,
          calibration.ltTankHeightMeters,
        ),
        outOfRange: false,
      };
    } catch {
      return { value: null, outOfRange: true };
    }
  }
  return { value: boundedPct(rawValue), outOfRange: rawValue < 0 || rawValue > 100 };
}

function scaleTotalizerReading(
  rawValue: number,
  calibration: OhtCalibrationConfig,
): { value: number | null; outOfRange: boolean } {
  if (rawValue < 0 || rawValue > 1e12) {
    return { value: null, outOfRange: true };
  }
  const scaled =
    calibration.totalizerMultiplier === 1
      ? rawValue
      : parseFloat((rawValue * calibration.totalizerMultiplier).toFixed(2));
  if (!Number.isFinite(scaled) || scaled < 0 || scaled > 1e12) {
    return { value: null, outOfRange: true };
  }
  return { value: scaled, outOfRange: false };
}

class MqttGateway {
  private client: MqttClient | null = null;
  private deviceTrackers = new Map<string, DeviceTracker>();
  private minuteBatches = new Map<string, MinuteBatch>();
  private dirtyMinuteKeys = new Set<string>();
  private minuteFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private activeFlushPromise: Promise<void> | null = null;
  private registryRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private registryById = new Map<string, OhtCalibrationConfig>();
  private hasFlowMeterById = new Map<string, { hasFlowMeter: boolean }>();
  private topicToOhtMap = new Map<string, OhtCalibrationConfig>();
  private topicMapInitialized = false;

  private ensureTopicMap(): void {
    if (this.topicMapInitialized) return;
    this.rebuildTopicMap();
  }

  private rebuildTopicMap(): void {
    const nextMap = new Map<string, OhtCalibrationConfig>();
    // Seed OHT-01..37 from env first (exact casing preserved)
    for (const ohtId of CALIBRATED_RTU_OHT_IDS) {
      const cfg = getOhtCalibration(ohtId);
      const override = this.registryById.get(ohtId);
      const effective = override ?? cfg;
      if (effective.topic) {
        nextMap.set(effective.topic, effective);
      }
      if (cfg.topic && !nextMap.has(cfg.topic)) {
        nextMap.set(cfg.topic, effective);
      }
    }
    // Add all DB-registered OHTs (including OHT-38..9999)
    for (const cfg of this.registryById.values()) {
      if (cfg.topic) {
        nextMap.set(cfg.topic, cfg);
      }
    }
    this.topicToOhtMap = nextMap;
    this.topicMapInitialized = true;
  }

  /**
   * Register DB-driven OHT calibration & topic mappings in O(1) Map lookup without restart.
   * Exact string casing on MQTT topics is strictly preserved.
   */
  public registerOhtRegistry(rows: readonly OhtRegistryRow[]): number {
    let addedOrUpdated = 0;
    for (const row of rows) {
      const parsedId = OhtIdSchema.safeParse(row.id);
      if (!parsedId.success) continue;
      const ohtId = parsedId.data;
      const base = getOhtCalibration(ohtId);
      const rawTopic = row.mqttTopic?.trim() || base.topic;
      const cfg: OhtCalibrationConfig = {
        ohtId,
        topic: rawTopic || null,
        defaultBootId: base.defaultBootId,
        ltMode: row.ltMode ?? base.ltMode,
        ltFullOffsetMeters: row.ltFullOffsetMeters ?? base.ltFullOffsetMeters,
        ltTankHeightMeters: row.ltTankHeightMeters ?? base.ltTankHeightMeters,
        totalizerMultiplier:
          Number.isFinite(row.totalizerMultiplier) && row.totalizerMultiplier > 0
            ? row.totalizerMultiplier
            : base.totalizerMultiplier,
      };
      this.registryById.set(ohtId, cfg);
      this.hasFlowMeterById.set(ohtId, { hasFlowMeter: row.hasFlowMeter });
      addedOrUpdated++;
    }
    this.rebuildTopicMap();
    return addedOrUpdated;
  }

  public getTopicMapSize(): number {
    this.ensureTopicMap();
    return this.topicToOhtMap.size;
  }

  private getEffectiveCalibration(ohtId: OhtId): OhtCalibrationConfig {
    return this.registryById.get(ohtId) ?? getOhtCalibration(ohtId);
  }

  private supportsFlowMeter(ohtId: OhtId): boolean {
    return ohtHasFlowMeter(ohtId, this.hasFlowMeterById);
  }

  private startRegistryRefreshLoop(): void {
    if (this.registryRefreshTimer) return;
    this.registryRefreshTimer = setInterval(() => {
      scadaDb
        .getOhtRegistry()
        .then((rows) => {
          if (rows.length > 0) {
            liveTelemetryStore.registerOhts(rows);
            this.registerOhtRegistry(rows);
          }
        })
        .catch((err) => {
          console.warn('[MQTT] Periodic OHT registry refresh warning:', (err as Error).message);
        });
    }, REGISTRY_REFRESH_INTERVAL_MS);
    this.registryRefreshTimer.unref();
  }

  start(): void {
    this.ensureTopicMap();
    const explicitClientId = process.env.MQTT_CLIENT_ID?.trim();
    const usePersistentSession = env.NODE_ENV === 'production' && Boolean(explicitClientId);
    const clientId = usePersistentSession
      ? explicitClientId!
      : `${env.MQTT_CLIENT_ID}-${Math.random().toString(16).slice(2, 8)}`;
    const subscribeQos: 0 | 1 = usePersistentSession ? 1 : 0;

    // Connect to prototype / configured broker
    this.client = mqtt.connect(env.MQTT_BROKER_URL, {
      clientId,
      reconnectPeriod: env.MQTT_RECONNECT_PERIOD_MS,
      connectTimeout: 10000,
      clean: !usePersistentSession,
      username: env.MQTT_USERNAME || undefined,
      password: env.MQTT_PASSWORD || undefined,
      ca: env.MQTT_CA_FILE ? fs.readFileSync(env.MQTT_CA_FILE) : undefined,
      rejectUnauthorized: true,
    });

    this.client.on('connect', () => {
      const now = Date.now();
      this.ensureTopicMap();
      wsManager.isBrokerConnected = true;
      intakeStore.setConnected(true);
      wtpStore.setConnected(true);
      const rtuTopics = Array.from(this.topicToOhtMap.keys());
      const topics = Array.from(
        new Set([
          ...rtuTopics,
          'dbl/oht/#',
          'dbl/glmbr/#',
          `${env.MQTT_TOPIC_PREFIX}/+/telemetry`,
        ])
      );
      if (env.MQTT_INTAKE_TOPIC) topics.push(env.MQTT_INTAKE_TOPIC);
      for (const { topic, store } of Object.values(ipsStations)) {
        if (!topic) continue;
        topics.push(topic);
        store.setConnected(true);
        if (store.refresh(now)) wsManager.broadcastIps(store.state);
      }
      if (intakeStore.refresh(now)) wsManager.broadcastIntake();
      if (wtpStore.refresh(now)) wsManager.broadcastWtp();
      wsManager.broadcastHeartbeat();
      if (env.MQTT_WTP_TOPIC) topics.push(env.MQTT_WTP_TOPIC);
      if (env.ENABLE_DEMO_SIMULATOR) {
        topics.push(`${env.MQTT_TOPIC_PREFIX}/demo/+/telemetry`);
      }

      this.client?.subscribe(topics, { qos: subscribeQos }, (err, grants) => {
        if (err) {
          console.error('[MQTT] Subscription error:', err);
        } else {
          const accepted = new Set((grants ?? []).filter(grant => grant.qos <= 2).map(grant => grant.topic));
          const missing = topics.filter(topic => !accepted.has(topic));
          if (missing.length) console.warn(`[MQTT] No subscription grant for: ${missing.join(', ')}`);
          if (accepted.size) console.log(`[MQTT] Subscribed to live topics (${accepted.size} total)`);
        }
      });
    });

    this.startRegistryRefreshLoop();

    this.client.on('close', () => {
      // Do NOT immediately slam sampled process signals to OFFLINE on a brief
      // broker reconnect blip; freshness ages them naturally via sampledAt.
      wsManager.isBrokerConnected = false;
      intakeStore.setConnected(false);
      for (const { store } of Object.values(ipsStations)) {
        store.setConnected(false);
      }
      wtpStore.setConnected(false);
      wsManager.broadcastHeartbeat();
    });

    this.client.on('error', (err) => {
      console.warn('[MQTT] Broker connection warning:', err.message);
      wsManager.isBrokerConnected = false;
    });

    this.client.on('message', (topic, payload, packet) => {
      this.handleMessage(topic, payload, packet.retain);
    });
  }

  private resolveTopicTarget(topic: string): {
    allowed: boolean;
    expectedOhtId: OhtId | null;
    isDemo: boolean;
    isRtuTopic: boolean;
  } {
    this.ensureTopicMap();
    const rtuMatch = this.topicToOhtMap.get(topic);
    if (rtuMatch) {
      return { allowed: true, expectedOhtId: rtuMatch.ohtId, isDemo: false, isRtuTopic: true };
    }

    const prefixWithSlash = `${env.MQTT_TOPIC_PREFIX}/`;
    if (!topic.startsWith(prefixWithSlash)) {
      return { allowed: false, expectedOhtId: null, isDemo: false, isRtuTopic: false };
    }

    const segments = topic.slice(prefixWithSlash.length).split('/');
    if (segments.length === 2 && segments[1] === 'telemetry') {
      const parsedId = OhtIdSchema.safeParse(segments[0]);
      if (!parsedId.success) {
        return { allowed: false, expectedOhtId: null, isDemo: false, isRtuTopic: false };
      }
      return { allowed: true, expectedOhtId: parsedId.data, isDemo: false, isRtuTopic: false };
    }

    if (segments.length === 3 && segments[0] === 'demo' && segments[2] === 'telemetry') {
      if (!env.ENABLE_DEMO_SIMULATOR) {
        return { allowed: false, expectedOhtId: null, isDemo: true, isRtuTopic: false };
      }
      const parsedId = OhtIdSchema.safeParse(segments[1]);
      if (!parsedId.success) {
        return { allowed: false, expectedOhtId: null, isDemo: true, isRtuTopic: false };
      }
      return { allowed: true, expectedOhtId: parsedId.data, isDemo: true, isRtuTopic: false };
    }

    return { allowed: false, expectedOhtId: null, isDemo: false, isRtuTopic: false };
  }

  public normalizeTopicPayload(topic: string, rawObj: Record<string, any>): Record<string, any> {
    if (!isSafePlainObject(rawObj)) return {};

    const topicTarget = this.resolveTopicTarget(topic);
    const hasRData =
      isSafePlainObject(rawObj.params) && Array.isArray(rawObj.params.r_data);

    const defaultDeviceId: OhtId = topicTarget.expectedOhtId ?? 'OHT-01';
    const explicitDeviceId =
      typeof rawObj.device_id === 'string' ? rawObj.device_id : defaultDeviceId;
    const parsedExplicitId = OhtIdSchema.safeParse(explicitDeviceId);
    const effectiveOhtId = parsedExplicitId.success ? parsedExplicitId.data : defaultDeviceId;
    const supportsFlowMeter = this.supportsFlowMeter(effectiveOhtId);

    if (!topicTarget.isRtuTopic && !hasRData) {
      const fields = isSafePlainObject(rawObj.metrics) ? rawObj.metrics : undefined;
      const pct = fields?.level_pct;
      if (typeof pct === 'number' && Number.isFinite(pct) && (pct < 0 || pct > 100) &&
          (rawObj.quality === undefined || isSafePlainObject(rawObj.quality))) {
        rawObj = {
          ...rawObj,
          metrics: { ...fields, level_pct: boundedPct(pct) },
          quality: { ...rawObj.quality, level_pct: clampedQuality(rawObj.quality?.level_pct) },
        };
      }
      if (!supportsFlowMeter && isSafePlainObject(rawObj.metrics)) {
        return {
          ...rawObj,
          metrics: {
            ...rawObj.metrics,
            flow_m3h: null,
            totalizer_m3: null,
          },
          quality: {
            ...(isSafePlainObject(rawObj.quality) ? rawObj.quality : {}),
            flow_m3h: 'missing',
            totalizer_m3: 'missing',
          },
        };
      }
      return rawObj;
    }

    const toNum = (v: unknown): number | null | undefined => {
      if (v === null || v === undefined || typeof v === 'boolean' || typeof v === 'object') {
        return undefined;
      }
      if (typeof v === 'string' && v.trim() === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };

    const calibration = this.getEffectiveCalibration(defaultDeviceId);
    const trackerLookupKey = `${topicTarget.isDemo ? 'demo' : 'live'}:${defaultDeviceId}`;
    const prevSeq =
      this.deviceTrackers.get(trackerLookupKey)?.lastSeq ??
      this.deviceTrackers.get(defaultDeviceId)?.lastSeq ??
      0;

    // Handle RTU format: {"params":{"dir":"up","id":"...","r_data":[{"name":"LT_leveL","value":"2.077","err":"0"}, ...]}}
    if (hasRData && isSafePlainObject(rawObj.params)) {
      const rDataList = (rawObj.params.r_data as unknown[]).slice(0, MAX_RDATA_ITEMS);
      const metrics: Record<string, number | null> = {
        level_pct: null,
        chlorine_mg_l: null,
        flow_m3h: null,
        totalizer_m3: null,
        temperature_c: null,
      };
      const quality: Record<string, SensorQuality> = {
        level_pct: 'missing',
        chlorine_mg_l: 'missing',
        flow_m3h: 'missing',
        totalizer_m3: 'missing',
        temperature_c: 'missing',
      };

      for (const item of rDataList) {
        if (!isSafePlainObject(item) || typeof item.name !== 'string') continue;
        const key = item.name.trim().toLowerCase();
        const hasErrFlag =
          item.err !== undefined &&
          item.err !== null &&
          ((typeof item.err === 'string' ||
            typeof item.err === 'number' ||
            typeof item.err === 'boolean')
            ? String(item.err).trim() !== '0'
            : true);

        const val = hasErrFlag ? null : (toNum(item.value) ?? null);
        const q: SensorQuality = hasErrFlag ? 'bad' : val !== null ? 'good' : 'missing';

        if (key === 'lt_level' || key === 'level') {
          if (val === null) {
            metrics.level_pct = null;
            quality.level_pct = q;
          } else {
            const normalized = normalizeLtLevelReading(val, calibration);
            metrics.level_pct = normalized.value;
            quality.level_pct = normalized.outOfRange
              ? normalized.value === null ? 'bad' : 'uncertain'
              : q;
          }
        } else if (key === 'level_pct') {
          metrics.level_pct = val === null ? null : boundedPct(val);
          quality.level_pct = val !== null && (val < 0 || val > 100) ? 'uncertain' : q;
        } else if (key === 'flow_rate' || key === 'flow' || key === 'flow_m3h') {
          if (!supportsFlowMeter) continue;
          if (val !== null && (val < 0 || val > 100000)) {
            metrics.flow_m3h = null;
            quality.flow_m3h = 'bad';
          } else {
            metrics.flow_m3h = val;
            quality.flow_m3h = q;
          }
        } else if (key === 'totalizer' || key === 'totalizer_m3') {
          if (!supportsFlowMeter) continue;
          if (val === null) {
            metrics.totalizer_m3 = null;
            quality.totalizer_m3 = q;
          } else {
            const scaled = scaleTotalizerReading(val, calibration);
            metrics.totalizer_m3 = scaled.value;
            quality.totalizer_m3 = scaled.outOfRange ? 'bad' : q;
          }
        } else if (key === 'chlorine' || key === 'chlorine_mg_l') {
          if (
            val !== null &&
            (val < env.CHLORINE_RANGE_MIN_PPM || val > env.CHLORINE_RANGE_MAX_PPM)
          ) {
            metrics.chlorine_mg_l = null;
            quality.chlorine_mg_l = 'bad';
          } else {
            metrics.chlorine_mg_l = val;
            quality.chlorine_mg_l = q;
          }
        } else if (key === 'temperature' || key === 'temptrature' || key === 'temp' || key === 'temperature_c') {
          if (val !== null && (val < -20 || val > 100)) {
            metrics.temperature_c = null;
            quality.temperature_c = 'bad';
          } else {
            metrics.temperature_c = val;
            quality.temperature_c = q;
          }
        }
      }

      if (!supportsFlowMeter) {
        metrics.flow_m3h = null;
        metrics.totalizer_m3 = null;
        quality.flow_m3h = 'missing';
        quality.totalizer_m3 = 'missing';
      }

      return {
        schema_version: 1,
        device_id: explicitDeviceId,
        boot_id:
          typeof rawObj.params.id === 'string' && rawObj.params.id.trim().length > 0
            ? rawObj.params.id.slice(0, 128)
            : calibration.defaultBootId,
        seq: prevSeq + 1,
        ts: new Date().toISOString(),
        metrics,
        quality,
      };
    }

    const m = isSafePlainObject(rawObj.metrics) ? rawObj.metrics : rawObj;
    const rawLevelPct = toNum(m.level_pct ?? m.water_level ?? m.lvl);
    const rawLtMeters = toNum(m.lt_level ?? m.LT_level ?? m.LT_leveL);
    const rawLevelFallback = toNum(m.level);

    let normalizedLevelPct: number | null | undefined;
    let levelOutOfRange = false;
    if (rawLevelPct !== undefined && rawLevelPct !== null) {
      normalizedLevelPct = boundedPct(rawLevelPct);
      levelOutOfRange = rawLevelPct < 0 || rawLevelPct > 100;
    } else if (rawLtMeters !== undefined && rawLtMeters !== null) {
      const normalized = normalizeLtLevelReading(rawLtMeters, calibration);
      normalizedLevelPct = normalized.value;
      levelOutOfRange = normalized.outOfRange;
    } else if (rawLevelFallback !== undefined && rawLevelFallback !== null) {
      normalizedLevelPct = boundedPct(rawLevelFallback);
      levelOutOfRange = rawLevelFallback < 0 || rawLevelFallback > 100;
    }

    const rawTotalizerExplicit = supportsFlowMeter ? toNum(m.totalizer_m3) : null;
    const rawTotalizerUnscaled = supportsFlowMeter
      ? toNum(m.totalizer ?? m.total_flow ?? m.tot)
      : null;
    const normalizedTotalizer = !supportsFlowMeter
      ? null
      : rawTotalizerExplicit !== undefined
      ? rawTotalizerExplicit
      : rawTotalizerUnscaled !== undefined && rawTotalizerUnscaled !== null
      ? calibration.totalizerMultiplier === 1
        ? rawTotalizerUnscaled
        : parseFloat((rawTotalizerUnscaled * calibration.totalizerMultiplier).toFixed(2))
      : rawTotalizerUnscaled;

    const resolvedTs =
      rawObj.ts !== undefined
        ? typeof rawObj.ts === 'string' && !Number.isNaN(Date.parse(rawObj.ts))
          ? new Date(rawObj.ts).toISOString()
          : rawObj.ts
        : new Date().toISOString();

    const baseQuality = isSafePlainObject(rawObj.quality) ? rawObj.quality : undefined;
    const resolvedQuality =
      levelOutOfRange || !supportsFlowMeter
        ? {
            ...(baseQuality ?? {}),
            ...(levelOutOfRange ? {
              level_pct: normalizedLevelPct === null ? 'bad' : clampedQuality(baseQuality?.level_pct),
            } : {}),
            ...(!supportsFlowMeter ? { flow_m3h: 'missing', totalizer_m3: 'missing' } : {}),
          }
        : rawObj.quality;

    return {
      schema_version: rawObj.schema_version !== undefined ? rawObj.schema_version : 1,
      device_id: explicitDeviceId,
      boot_id:
        typeof rawObj.boot_id === 'string' && rawObj.boot_id.trim().length > 0
          ? rawObj.boot_id.slice(0, 128)
          : calibration.defaultBootId,
      seq: rawObj.seq !== undefined ? rawObj.seq : prevSeq + 1,
      ts: resolvedTs,
      metrics: {
        level_pct: normalizedLevelPct,
        chlorine_mg_l: toNum(m.chlorine_mg_l ?? m.chlorine ?? m.cl2 ?? m.cl),
        flow_m3h: supportsFlowMeter ? toNum(m.flow_m3h ?? m.flow ?? m.flow_rate) : null,
        totalizer_m3: normalizedTotalizer,
        temperature_c: toNum(m.temperature_c ?? m.temperature ?? m.temp),
      },
      quality: resolvedQuality,
    };
  }

  handleMessage(topic: string, payload: Buffer, retained = false): void {
    try {
      const station = Object.values(ipsStations).find(entry => entry.topic && entry.topic === topic);
      if (station) {
        const stationId = station.store.state.stationId;
        if (!Buffer.isBuffer(payload) || payload.length > MAX_MQTT_PAYLOAD_BYTES) {
          warnStationDropRateLimited(stationId, 'oversized', `bytes=${payload?.length ?? 0} max=${MAX_MQTT_PAYLOAD_BYTES}`);
          return;
        }
        if (!payload.length) return;
        const broadcast = () => wsManager.broadcastIps(station.store.state);
        const records = ingestStation(station.store, stationId, safeJsonParse(payload.toString('utf8')), retained, broadcast, undefined, broadcast);
        if (records.length) {
          broadcast();
          ipsHistory[stationId].append(records, false);
        }
        return;
      }
      if (topic === env.MQTT_WTP_TOPIC) {
        if (!Buffer.isBuffer(payload) || payload.length > MAX_WTP_PAYLOAD_BYTES) {
          warnStationDropRateLimited('WTP-01', 'oversized', `bytes=${payload?.length ?? 0} max=${MAX_WTP_PAYLOAD_BYTES}`);
          return;
        }
        if (!payload.length) return;
        const broadcast = () => wsManager.broadcastWtp();
        const records = ingestStation(wtpStore, 'WTP-01', safeJsonParse(payload.toString('utf8')), retained, broadcast, undefined, broadcast);
        if (records.length) {
          broadcast();
          wtpHistory.append(records, false);
        }
        return;
      }
      if (topic === env.MQTT_INTAKE_TOPIC) {
        if (!Buffer.isBuffer(payload) || payload.length > MAX_MQTT_PAYLOAD_BYTES) {
          warnStationDropRateLimited('INTAKE-01', 'oversized', `bytes=${payload?.length ?? 0} max=${MAX_MQTT_PAYLOAD_BYTES}`);
          return;
        }
        if (!payload.length) return;
        const broadcast = () => wsManager.broadcastIntake();
        const records = ingestStation(intakeStore, 'INTAKE-01', safeJsonParse(payload.toString('utf8')), retained, broadcast, undefined, broadcast);
        if (records.length) {
          broadcast();
          intakeHistory.append(records,false);
        }
        return;
      }
      const topicTarget = this.resolveTopicTarget(topic);
      if (!topicTarget.allowed) {
        return;
      }
      const isDemo = topicTarget.isDemo;

      // 1. Check payload size <= 16KB and ignore empty/whitespace payloads (e.g. retained clear)
      if (!Buffer.isBuffer(payload) || payload.length > MAX_MQTT_PAYLOAD_BYTES) {
        console.warn(`[MQTT] Dropped oversized payload on ${topic}: ${payload?.length ?? 0} bytes`);
        return;
      }
      if (payload.length === 0) {
        return;
      }

      // 2. Parse JSON safely (rejects prototype pollution keys)
      const jsonStr = payload.toString('utf8').trim();
      if (jsonStr.length === 0) {
        return;
      }
      const rawObj = safeJsonParse(jsonStr);
      if (!isSafePlainObject(rawObj)) {
        console.warn(`[MQTT] Dropped non-object telemetry payload on ${topic}`);
        return;
      }

      const candidate = this.normalizeTopicPayload(topic, rawObj);

      // 3. Validate against Zod contract
      const result = MqttTelemetryPayloadSchema.safeParse(candidate);
      if (!result.success) {
        console.warn(`[MQTT] Invalid telemetry schema on ${topic}:`, result.error.format());
        return;
      }

      const data = result.data;

      // 4. Verify topic-device match
      if (topicTarget.expectedOhtId && data.device_id !== topicTarget.expectedOhtId) {
        console.warn(
          `[MQTT] Dropping topic-device mismatch: topic=${topic} expected=${topicTarget.expectedOhtId} payload=${data.device_id}`
        );
        return;
      }

      // 5. Reject absurd future or invalid epoch timestamps (>5 min skew)
      const nowMs = Date.now();
      if (!isValidTelemetryTimestamp(data.ts, nowMs)) {
        console.warn(`[MQTT] Dropping out-of-window timestamp (${data.ts}) on ${topic}`);
        return;
      }

      const receivedAt = new Date(nowMs).toISOString();

      // 6. Sequence and deduplication tracking
      const trackerKey = `${isDemo ? 'demo' : 'live'}:${data.device_id}`;
      const tracker = this.deviceTrackers.get(trackerKey);

      if (tracker && tracker.bootId === data.boot_id) {
        if (data.seq <= tracker.lastSeq) {
          // Out of order or duplicate QoS delivery (PRD §5.2)
          console.warn(
            `[MQTT] Dropping duplicate/out-of-order seq ${data.seq} <= ${tracker.lastSeq} on ${data.device_id}`
          );
          return;
        }
      }

      this.deviceTrackers.set(trackerKey, {
        bootId: data.boot_id,
        lastSeq: data.seq,
        lastSampledAt: data.ts,
      });

      const supportsFlowMeter = this.supportsFlowMeter(data.device_id);
      const effectiveMetrics = supportsFlowMeter
        ? data.metrics
        : {
            ...data.metrics,
            flow_m3h: null,
            totalizer_m3: null,
          };
      const effectiveQuality = supportsFlowMeter
        ? data.quality
        : {
            ...data.quality,
            flow_m3h: 'missing' as SensorQuality,
            totalizer_m3: 'missing' as SensorQuality,
          };

      // Explicit empty LT samples clear the display. A sparse packet without
      // a level tag or an RTU error frame keeps the existing cache policy.
      const fields = isSafePlainObject(rawObj.metrics) ? rawObj.metrics : rawObj;
      const explicitEmptyLevel = effectiveMetrics.level_pct == null &&
        effectiveQuality.level_pct !== 'bad' && (
          ['level_pct','water_level','lvl','lt_level','LT_level','LT_leveL','level']
            .some(key => Object.hasOwn(fields, key)) ||
          (isSafePlainObject(rawObj.params) && Array.isArray(rawObj.params.r_data) &&
            rawObj.params.r_data.some(item => isSafePlainObject(item) &&
              typeof item.name === 'string' && /^(lt_level|level|level_pct)$/i.test(item.name.trim())))
        );

      // 7. Update in-memory live state IMMEDIATELY (no DB wait)
      const updatedState = liveTelemetryStore.updateTelemetry(
        data.device_id,
        effectiveMetrics,
        effectiveQuality,
        data.ts,
        receivedAt,
        data.seq,
        data.boot_id,
        isDemo,
        explicitEmptyLevel
      );

      // 8. Evaluate alarm rules
      // Do not turn an unverified endpoint into a measured full/empty event.
      const measuredMetrics = effectiveQuality.level_pct === 'uncertain' &&
        (effectiveMetrics.level_pct === 0 || effectiveMetrics.level_pct === 100)
        ? { ...effectiveMetrics, level_pct: null }
        : effectiveMetrics;
      const newAlarms = alarmEngine.evaluateMetrics(data.device_id, measuredMetrics);
      for (const alarm of newAlarms) {
        wsManager.broadcastAlarm(alarm);
      }

      // 9. Instant WebSocket fan-out delta (FleetSummary throttled to <= 1x/sec inside wsManager)
      const maybeSummary = wsManager.shouldRefreshSummary()
        ? liveTelemetryStore.getFleetSummary(isDemo)
        : undefined;
      wsManager.broadcastDelta(updatedState, maybeSummary);

      // 10. Buffer aggregate for one-minute historical bucket (never persist demo data)
      if (!isDemo) {
        this.bufferMinuteSample(data.device_id, effectiveMetrics, effectiveQuality, data.ts);
      }
    } catch (err) {
      console.error(`[MQTT] Failed to process message on ${topic}:`, (err as Error).message);
    }
  }

  private pruneMinuteBatches(nowMs: number): void {
    for (const [k, batch] of this.minuteBatches.entries()) {
      if (this.dirtyMinuteKeys.has(k)) continue;
      if (nowMs - batch.bucketMs > MINUTE_BATCH_TTL_MS) {
        this.minuteBatches.delete(k);
      }
    }
    while (this.minuteBatches.size >= MAX_MINUTE_BATCHES) {
      let evicted = false;
      for (const oldestKey of this.minuteBatches.keys()) {
        if (!this.dirtyMinuteKeys.has(oldestKey)) {
          this.minuteBatches.delete(oldestKey);
          evicted = true;
          break;
        }
      }
      if (!evicted) break;
    }
  }

  public async hydrateActiveBuckets(referenceTimeMs = Date.now()): Promise<number> {
    const minuteMs = 60 * 1000;
    const currentBucketMs = Math.floor(referenceTimeMs / minuteMs) * minuteMs;
    const prevBucketMs = currentBucketMs - minuteMs;
    const bucketAtList = [
      new Date(prevBucketMs).toISOString(),
      new Date(currentBucketMs).toISOString(),
    ];

    const records = await scadaDb.hydrateActiveMinuteBuckets(bucketAtList);
    let hydratedCount = 0;

    for (const rec of records) {
      const parsedId = OhtIdSchema.safeParse(rec.oht_id);
      if (!parsedId.success) continue;
      const ohtId = parsedId.data;
      const bucketMs = Date.parse(rec.bucket_at);
      if (!Number.isFinite(bucketMs)) continue;
      const bucketAt = new Date(bucketMs).toISOString();
      const key = `${ohtId}-${bucketAt}`;

      let batch = this.minuteBatches.get(key);
      if (!batch) {
        batch = {
          ohtId,
          bucketAt,
          bucketMs,
          hydrated: false,
          level: null,
          chlorine: null,
          flow: null,
          temperature: null,
          lastTotalizer: null,
          sampleCount: 0,
          hasValidMetric: false,
          hasBadMetric: false,
        };
        this.minuteBatches.set(key, batch);
      }
      if (!batch.hydrated) {
        mergeDbRecordIntoBatch(batch, rec, this.supportsFlowMeter(ohtId));
        batch.hydrated = true;
        hydratedCount++;
      }
    }

    return hydratedCount;
  }

  private scheduleMinuteFlush(): void {
    if (this.minuteFlushTimer) return;
    this.minuteFlushTimer = setTimeout(() => {
      this.minuteFlushTimer = null;
      this.flushPendingWrites().catch((err) => {
        console.warn('[Storage] Scheduled batched minute flush warning:', err);
      });
    }, MINUTE_FLUSH_INTERVAL_MS);
    this.minuteFlushTimer.unref?.();
  }

  private bufferMinuteSample(
    ohtId: OhtId,
    metrics: {
      level_pct?: number | null;
      chlorine_mg_l?: number | null;
      flow_m3h?: number | null;
      totalizer_m3?: number | null;
      temperature_c?: number | null;
    },
    _quality: Record<string, SensorQuality>,
    ts: string
  ): void {
    // Round to one-minute bucket boundary in UTC
    const d = new Date(ts);
    d.setUTCSeconds(0, 0);
    const bucketMs = d.getTime();
    const bucketAt = d.toISOString();
    const key = `${ohtId}-${bucketAt}`;

    this.pruneMinuteBatches(Date.now());

    let batch = this.minuteBatches.get(key);
    if (!batch) {
      batch = {
        ohtId,
        bucketAt,
        bucketMs,
        hydrated: false,
        level: null,
        chlorine: null,
        flow: null,
        temperature: null,
        lastTotalizer: null,
        sampleCount: 0,
        hasValidMetric: false,
        hasBadMetric: false,
      };
      this.minuteBatches.set(key, batch);
    }

    const supportsFlowMeter = this.supportsFlowMeter(ohtId);

    batch.sampleCount += 1;
    const coreQualities = supportsFlowMeter
      ? [
          _quality.level_pct,
          _quality.chlorine_mg_l,
          _quality.flow_m3h,
          _quality.totalizer_m3,
        ]
      : [_quality.level_pct, _quality.chlorine_mg_l];
    if (coreQualities.some((q) => q === 'bad' || q === 'uncertain')) {
      batch.hasBadMetric = true;
    }

    if (typeof metrics.level_pct === 'number' && Number.isFinite(metrics.level_pct)) {
      batch.level = updateAccumulator(batch.level, metrics.level_pct);
      batch.hasValidMetric = true;
    }
    if (typeof metrics.chlorine_mg_l === 'number' && Number.isFinite(metrics.chlorine_mg_l)) {
      batch.chlorine = updateAccumulator(batch.chlorine, metrics.chlorine_mg_l);
      batch.hasValidMetric = true;
    }
    if (supportsFlowMeter && typeof metrics.flow_m3h === 'number' && Number.isFinite(metrics.flow_m3h)) {
      batch.flow = updateAccumulator(batch.flow, metrics.flow_m3h);
      batch.hasValidMetric = true;
    }
    if (typeof metrics.temperature_c === 'number' && Number.isFinite(metrics.temperature_c)) {
      batch.temperature = updateAccumulator(batch.temperature, metrics.temperature_c);
      batch.hasValidMetric = true;
    }
    if (supportsFlowMeter && typeof metrics.totalizer_m3 === 'number' && Number.isFinite(metrics.totalizer_m3)) {
      batch.lastTotalizer = metrics.totalizer_m3;
      batch.hasValidMetric = true;
    }

    this.dirtyMinuteKeys.add(key);
    this.scheduleMinuteFlush();
  }

  private async runBatchedMinuteFlush(): Promise<void> {
    while (this.dirtyMinuteKeys.size > 0) {
      const keys = Array.from(this.dirtyMinuteKeys);
      this.dirtyMinuteKeys.clear();

      const batches: MinuteBatch[] = [];
      for (const k of keys) {
        const b = this.minuteBatches.get(k);
        if (b) batches.push(b);
      }
      if (batches.length === 0) continue;

      const unhydrated = batches.filter((b) => !b.hydrated);
      if (unhydrated.length === 1) {
        const target = unhydrated[0];
        try {
          const existing = await scadaDb.getMinuteBucketForHydration(
            target.ohtId,
            target.bucketAt
          );
          if (!target.hydrated && existing) {
            mergeDbRecordIntoBatch(target, existing, this.supportsFlowMeter(target.ohtId));
          }
          target.hydrated = true;
        } catch (err) {
          console.warn(
            `[Storage] Minute bucket hydration deferred for ${target.ohtId} ${target.bucketAt}; will retry:`,
            (err as Error).message
          );
        }
      } else if (unhydrated.length > 1) {
        const distinctBucketAts = Array.from(new Set(unhydrated.map((b) => b.bucketAt)));
        try {
          const existingRows = await scadaDb.hydrateActiveMinuteBuckets(distinctBucketAts);
          const existingByKey = new Map<string, MinuteRecord>();
          for (const rec of existingRows) {
            const ms = Date.parse(rec.bucket_at);
            if (!Number.isFinite(ms)) continue;
            existingByKey.set(`${rec.oht_id}-${new Date(ms).toISOString()}`, rec);
          }
          for (const target of unhydrated) {
            const rec = existingByKey.get(`${target.ohtId}-${target.bucketAt}`);
            if (!target.hydrated && rec) {
              mergeDbRecordIntoBatch(target, rec, this.supportsFlowMeter(target.ohtId));
            }
            target.hydrated = true;
          }
        } catch (err) {
          console.warn(
            `[Storage] Batched minute bucket hydration deferred (${unhydrated.length} buckets):`,
            (err as Error).message
          );
        }
      }

      const records = batches.map((b) =>
        buildMinuteRecordFromBatch(
          b.ohtId,
          b.bucketAt,
          b,
          this.supportsFlowMeter(b.ohtId)
        )
      );

      try {
        await scadaDb.saveMinuteRecordsBatch(records);
      } catch (err) {
        console.warn('[Storage] Asynchronous batched one-minute persistence warning:', err);
      }
    }
  }

  async flushPendingWrites(): Promise<void> {
    if (this.minuteFlushTimer) {
      clearTimeout(this.minuteFlushTimer);
      this.minuteFlushTimer = null;
    }
    while (this.activeFlushPromise || this.dirtyMinuteKeys.size > 0) {
      if (!this.activeFlushPromise) {
        const run = this.runBatchedMinuteFlush();
        this.activeFlushPromise = run;
        try {
          await run;
        } finally {
          if (this.activeFlushPromise === run) {
            this.activeFlushPromise = null;
          }
        }
      } else {
        await this.activeFlushPromise;
      }
    }
    await scadaDb.flushPendingMinuteWrites();
  }

  async stop(): Promise<void> {
    if (this.registryRefreshTimer) {
      clearInterval(this.registryRefreshTimer);
      this.registryRefreshTimer = null;
    }
    if (this.minuteFlushTimer) {
      clearTimeout(this.minuteFlushTimer);
      this.minuteFlushTimer = null;
    }
    if (this.client) {
      const client = this.client;
      this.client = null;
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          try {
            client.end(true);
          } catch {
            // Ignore forced close error
          }
          done();
        }, 2_000);
        timer.unref();
        try {
          client.end(false, {}, done);
        } catch {
          done();
        }
      });
    }
    await this.flushPendingWrites();
    this.minuteBatches.clear();
  }
}

export const mqttGateway = new MqttGateway();
