import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

const isTestRuntime = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
if (!isTestRuntime || process.env.LOAD_DOTENV_IN_TEST === 'true') {
  dotenv.config();
  dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
  dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
}

const KNOWN_WEAK_SESSION_SECRETS = new Set([
  'dbl_gandhisagar_secure_session_secret_key_2026_super_strong',
  'dbl-gandhisagar-super-secret-signing-key-32chars-min!',
  'replace_with_64_char_secure_random_hex_string_for_production_sessions',
  'replace_with_64_char_random_hex_secret',
]);

const KNOWN_DEV_OR_PLACEHOLDER_HASH_FRAGMENTS = [
  'dGVzdHNhbHR2YWx1ZQ',
  'REPLACE_WITH',
  '6EJ3k5SjPVPzj+MjE6AagA',
  'cIoM80JAwztf2i+FK198DA',
  'YGU9nHThKDtcuT0xy8x5OQ',
  'UpyY3LwgDP4yXZXEWFjdUw',
  'ygNS3lqEyiOufeCzl8VBnA',
  'o7T8q6N08E4J4c5O6n7M8s9D0e1F2a3B4c5D6e7F8g',
];

const DEV_ONLY_DEFAULT_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$6EJ3k5SjPVPzj+MjE6AagA$Wpm4nHEe6qVFuAW/ehvA8D3Qn5czW+0jjELU+Nvf++0';

const ARGON2ID_PHC_REGEX =
  /^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

const PLACEHOLDER_PATTERN = /replace_with|placeholder|changeme|your_project_ref/i;

function parseBooleanInput(val: unknown): unknown {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  }
  return val;
}

function optionalBooleanEnv() {
  return z.preprocess(parseBooleanInput, z.boolean().optional());
}

export type LtMode = 'inverted_pct' | 'meters_ullage' | 'direct_pct';
const LtModeSchema = z.enum(['inverted_pct', 'meters_ullage', 'direct_pct']);

const RawEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().min(1).default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().optional(),
  TRUST_PROXY_LOOPBACK: optionalBooleanEnv(),

  // Auth & Security
  SCADA_USERNAME: z.string().optional(),
  SCADA_PASSWORD_HASH: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  COOKIE_SECURE: optionalBooleanEnv(),
  RATE_LIMIT_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(15),

  // MQTT Ingestion
  MQTT_BROKER_URL: z.string().optional(),
  MQTT_ALLOW_INSECURE_PROTOTYPE: optionalBooleanEnv(),
  MQTT_CLIENT_ID: z.string().min(1).default('dbl-gandhisagar-gateway'),
  MQTT_TOPIC_PREFIX: z.string().min(1).default('dbl/gandhisagar/oht/v1'),
  MQTT_OHT01_TOPIC: z.string().min(1).default('dbl/oht/n25/hanspur'),
  MQTT_OHT02_TOPIC: z.string().min(1).default('dbl/oht/n03-01/khimla'),
  MQTT_OHT03_TOPIC: z.string().min(1).default('dbl/oht/OHMBR-01'),
  MQTT_OHT04_TOPIC: z.string().min(1).default('dbl/oht/n07/khetpaliya'),
  MQTT_OHT05_TOPIC: z.string().min(1).default('dbl/oht/n08-02/jodmi'),
  MQTT_OHT06_TOPIC: z.string().min(1).default('dbl/oht/n14-1/kundaliya'),
  MQTT_OHT07_TOPIC: z.string().min(1).default('dbl/oht/n18/amarpura'),
  MQTT_OHT08_TOPIC: z.string().min(1).default('dbl/oht/n19/kadikhurd'),
  MQTT_USERNAME: z.string().optional(),
  MQTT_PASSWORD: z.string().optional(),
  MQTT_CA_FILE: z.string().optional(),
  MQTT_RECONNECT_PERIOD_MS: z.coerce.number().int().positive().default(5000),

  // OHT-01 (OHT N 25 Hanspur) Level Transmitter (LT_level) & Totalizer Calibration
  // inverted_pct: LT_level 100 = 0% water (empty), 0 = 100% water (full/overflow)
  // meters_ullage: inverted air-gap distance in meters (2.027m full, 4.5m depth)
  OHT01_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT01_LT_FULL_OFFSET_METERS: z.coerce.number().finite().nonnegative().default(2.027),
  OHT01_LT_TANK_HEIGHT_METERS: z.coerce.number().finite().positive().default(4.5),
  OHT01_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(10),

  // OHT-02 (OHT N03-01 Khimla) Level Transmitter (LT_level) & Totalizer Calibration
  // inverted_pct: LT_level 100 = 0% water (empty), 0 = 100% water (full/overflow)
  // Khimla physical SBEM 151 MFM display equals MQTT totalizer directly (multiplier = 1)
  OHT02_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT02_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-03 (OHMBR-01 Besala) Level Transmitter (LT_level) & Totalizer Calibration
  // Uses same 006019241231... RTU series (inverted_pct: 100 = 0% water, 0 = 100% water)
  OHT03_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT03_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-04 (OHT N07 Khetpaliya) Level Transmitter (LT_level) & Totalizer Calibration
  // Uses same 006019241231... RTU series (inverted_pct: 100 = 0% water, 0 = 100% water)
  // Khetpaliya physical SBEM 151 MFM display equals MQTT totalizer directly (multiplier = 1)
  OHT04_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT04_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-05 (OHT N08-02 Jodmi) Level Transmitter (LT_level) & Totalizer Calibration
  // Uses same 006019241231... RTU series (inverted_pct: 100 = 0% water, 0 = 100% water)
  // Jodmi physical SBEM 151 MFM display equals MQTT totalizer directly (multiplier = 1)
  OHT05_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT05_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-06 (OHT N14-1 Kundaliya) Level Transmitter (LT_level) & Totalizer Calibration
  // Uses same 006019241231... RTU series (inverted_pct: 100 = 0% water, 0 = 100% water)
  // Kundaliya physical SBEM MFM display (T+ 0000000.00 m3) equals MQTT totalizer directly (multiplier = 1)
  OHT06_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT06_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-07 (OHT N18 Amarpura) Level Transmitter (LT_level) & Totalizer Calibration
  // Uses same 006019241231... RTU series (inverted_pct: 100 = 0% water, 0 = 100% water)
  // Amarpura physical SBEM 151 MFM display (T+ 0000250.49 m3) equals MQTT totalizer directly (multiplier = 1)
  OHT07_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT07_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-08 (OHT N19 Kadikhurd) Level Transmitter (LT_level) & Totalizer Calibration
  // Uses same 006019241231... RTU series (inverted_pct: 100 = 0% water, 0 = 100% water)
  // Kadikhurd physical SBEM 151 MFM display (T+ 0000422.19 m3) equals MQTT totalizer directly (multiplier = 1)
  OHT08_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT08_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // Operational Chlorine Analyzer Range (ppm / mg/L)
  CHLORINE_RANGE_MIN_PPM: z.coerce.number().finite().min(0).max(20).default(0),
  CHLORINE_RANGE_MAX_PPM: z.coerce.number().finite().positive().max(20).default(5),

  // Freshness thresholds (3 min stale covers normal 30-60s RTU cadence; 10 min offline)
  FRESHNESS_STALE_SECONDS: z.coerce.number().finite().positive().default(180),
  FRESHNESS_OFFLINE_SECONDS: z.coerce.number().finite().positive().default(600),

  // Storage
  STORAGE_MODE: z.enum(['postgres', 'memory']).default('memory'),
  DATABASE_URL: z.string().optional(),
  SPOOL_DIR: z.string().optional(),
  SPOOL_MAX_BYTES: z.coerce.number().int().positive().default(536870912),
  DB_MAINTENANCE_PAUSE_FILE: z.string().optional(),

  // Optional built SPA serving
  SERVE_STATIC_WEB: optionalBooleanEnv(),
  WEB_DIST_DIR: z.string().optional(),

  // Simulator
  ENABLE_DEMO_SIMULATOR: optionalBooleanEnv(),
  SIMULATOR_PUBLISH_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
});

export interface Env {
  PORT: number;
  HOST: string;
  NODE_ENV: 'development' | 'production' | 'test';
  CORS_ORIGIN: string;
  TRUST_PROXY_LOOPBACK: boolean;
  SCADA_USERNAME: string;
  SCADA_PASSWORD_HASH: string;
  SESSION_SECRET: string;
  COOKIE_SECURE: boolean;
  RATE_LIMIT_MAX_ATTEMPTS: number;
  RATE_LIMIT_WINDOW_MINUTES: number;
  MQTT_BROKER_URL: string;
  MQTT_ALLOW_INSECURE_PROTOTYPE: boolean;
  MQTT_CLIENT_ID: string;
  MQTT_TOPIC_PREFIX: string;
  MQTT_OHT01_TOPIC: string;
  MQTT_OHT02_TOPIC: string;
  MQTT_OHT03_TOPIC: string;
  MQTT_OHT04_TOPIC: string;
  MQTT_OHT05_TOPIC: string;
  MQTT_OHT06_TOPIC: string;
  MQTT_OHT07_TOPIC: string;
  MQTT_OHT08_TOPIC: string;
  MQTT_USERNAME?: string;
  MQTT_PASSWORD?: string;
  MQTT_CA_FILE?: string;
  MQTT_RECONNECT_PERIOD_MS: number;
  OHT01_LT_MODE: LtMode;
  OHT01_LT_FULL_OFFSET_METERS: number;
  OHT01_LT_TANK_HEIGHT_METERS: number;
  OHT01_TOTALIZER_MULTIPLIER: number;
  OHT02_LT_MODE: LtMode;
  OHT02_TOTALIZER_MULTIPLIER: number;
  OHT03_LT_MODE: LtMode;
  OHT03_TOTALIZER_MULTIPLIER: number;
  OHT04_LT_MODE: LtMode;
  OHT04_TOTALIZER_MULTIPLIER: number;
  OHT05_LT_MODE: LtMode;
  OHT05_TOTALIZER_MULTIPLIER: number;
  OHT06_LT_MODE: LtMode;
  OHT06_TOTALIZER_MULTIPLIER: number;
  OHT07_LT_MODE: LtMode;
  OHT07_TOTALIZER_MULTIPLIER: number;
  OHT08_LT_MODE: LtMode;
  OHT08_TOTALIZER_MULTIPLIER: number;
  CHLORINE_RANGE_MIN_PPM: number;
  CHLORINE_RANGE_MAX_PPM: number;
  FRESHNESS_STALE_SECONDS: number;
  FRESHNESS_OFFLINE_SECONDS: number;
  STORAGE_MODE: 'postgres' | 'memory';
  DATABASE_URL?: string;
  SPOOL_DIR?: string;
  SPOOL_MAX_BYTES: number;
  DB_MAINTENANCE_PAUSE_FILE?: string;
  SERVE_STATIC_WEB: boolean;
  WEB_DIST_DIR?: string;
  ENABLE_DEMO_SIMULATOR: boolean;
  SIMULATOR_PUBLISH_INTERVAL_MS: number;
}

function validateCorsOrigins(rawCors: string): string[] {
  const entries = rawCors
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (entries.length === 0) {
    throw new Error('CORS_ORIGIN must specify at least one explicit origin');
  }

  for (const origin of entries) {
    if (origin === '*' || origin === 'null') {
      throw new Error('CORS_ORIGIN must not contain wildcard "*" or "null"');
    }
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGIN contains an invalid URL: ${origin}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`CORS_ORIGIN entries must use http: or https: protocol: ${origin}`);
    }
    if (parsed.origin !== origin) {
      throw new Error(`CORS_ORIGIN entry must be an origin without path/query/hash: ${origin}`);
    }
  }

  return entries;
}

export function parseEnv(rawEnv: Record<string, string | undefined>): Env {
  const parsed = RawEnvSchema.parse(rawEnv);
  if (parsed.CHLORINE_RANGE_MIN_PPM >= parsed.CHLORINE_RANGE_MAX_PPM) {
    throw new Error('[CONFIG] CHLORINE_RANGE_MIN_PPM must be strictly less than CHLORINE_RANGE_MAX_PPM');
  }
  const isProduction = parsed.NODE_ENV === 'production';

  if (isProduction) {
    const errors: string[] = [];

    const sessionSecret = parsed.SESSION_SECRET?.trim() ?? '';
    if (!sessionSecret) {
      errors.push('SESSION_SECRET is required in production');
    } else if (sessionSecret.length < 32) {
      errors.push('SESSION_SECRET must be at least 32 characters in production');
    } else if (
      KNOWN_WEAK_SESSION_SECRETS.has(sessionSecret.toLowerCase()) ||
      KNOWN_WEAK_SESSION_SECRETS.has(sessionSecret) ||
      PLACEHOLDER_PATTERN.test(sessionSecret) ||
      /secret_key|super_strong/i.test(sessionSecret) ||
      new Set(sessionSecret).size < 8
    ) {
      errors.push('SESSION_SECRET uses a weak, default, or placeholder value');
    }

    const scadaUsername = parsed.SCADA_USERNAME?.trim() ?? '';
    if (!scadaUsername || scadaUsername.length < 3 || PLACEHOLDER_PATTERN.test(scadaUsername)) {
      errors.push('SCADA_USERNAME must be explicitly configured (min 3 chars, non-placeholder) in production');
    }

    const passwordHash = parsed.SCADA_PASSWORD_HASH?.trim() ?? '';
    if (!passwordHash) {
      errors.push('SCADA_PASSWORD_HASH is required in production');
    } else if (!ARGON2ID_PHC_REGEX.test(passwordHash)) {
      errors.push('SCADA_PASSWORD_HASH must be a valid Argon2id PHC hash string');
    } else if (
      KNOWN_DEV_OR_PLACEHOLDER_HASH_FRAGMENTS.some((frag) => passwordHash.includes(frag))
    ) {
      errors.push('SCADA_PASSWORD_HASH must not use a development, test, or placeholder hash in production');
    }

    const corsOrigin = parsed.CORS_ORIGIN?.trim() ?? '';
    if (!corsOrigin) {
      errors.push('CORS_ORIGIN is required in production');
    } else {
      try {
        validateCorsOrigins(corsOrigin);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'CORS_ORIGIN is invalid');
      }
    }

    if (parsed.COOKIE_SECURE !== true) {
      errors.push('COOKIE_SECURE must be explicitly set to true in production');
    }

    const mqttUrlRaw = parsed.MQTT_BROKER_URL?.trim() ?? '';
    if (!mqttUrlRaw) {
      errors.push('MQTT_BROKER_URL is required in production');
    } else {
      let mqttUrl: URL | null = null;
      try {
        mqttUrl = new URL(mqttUrlRaw);
      } catch {
        errors.push('MQTT_BROKER_URL must be a valid URL');
      }
      if (mqttUrl) {
        const host = mqttUrl.hostname.toLowerCase();
        if (host === 'broker.hivemq.com' || host.endsWith('.hivemq.com') && host.startsWith('broker.')) {
          errors.push('MQTT_BROKER_URL must not point to public unauthenticated broker.hivemq.com in production');
        }
        if (mqttUrl.protocol !== 'mqtts:' && mqttUrl.protocol !== 'wss:') {
          errors.push('MQTT_BROKER_URL must use encrypted TLS (mqtts:// or wss://) in production');
        }
      }
    }

    if (parsed.MQTT_ALLOW_INSECURE_PROTOTYPE === true) {
      errors.push('MQTT_ALLOW_INSECURE_PROTOTYPE cannot be enabled in production');
    }

    if (parsed.STORAGE_MODE === 'postgres') {
      const dbUrl = parsed.DATABASE_URL?.trim() ?? '';
      if (!dbUrl) {
        errors.push('DATABASE_URL is required in production when STORAGE_MODE=postgres');
      } else if (
        !/^postgres(ql)?:\/\//i.test(dbUrl) ||
        PLACEHOLDER_PATTERN.test(dbUrl) ||
        dbUrl.includes('postgrespassword') ||
        dbUrl.includes('dbl_local_dev_postgres_only')
      ) {
        errors.push('DATABASE_URL must be a valid non-placeholder PostgreSQL connection string in production');
      }
    }

    if (errors.length > 0) {
      throw new Error(`[CONFIG] Production startup blocked due to insecure configuration:\n - ${errors.join('\n - ')}`);
    }

    return {
      ...parsed,
      CORS_ORIGIN: validateCorsOrigins(corsOrigin).join(','),
      TRUST_PROXY_LOOPBACK: parsed.TRUST_PROXY_LOOPBACK ?? false,
      SCADA_USERNAME: scadaUsername,
      SCADA_PASSWORD_HASH: passwordHash,
      SESSION_SECRET: sessionSecret,
      COOKIE_SECURE: true,
      MQTT_BROKER_URL: mqttUrlRaw,
      MQTT_ALLOW_INSECURE_PROTOTYPE: false,
      MQTT_CA_FILE: parsed.MQTT_CA_FILE?.trim() || undefined,
      SPOOL_DIR: parsed.SPOOL_DIR?.trim() || undefined,
      SPOOL_MAX_BYTES: parsed.SPOOL_MAX_BYTES,
      DB_MAINTENANCE_PAUSE_FILE: parsed.DB_MAINTENANCE_PAUSE_FILE?.trim() || undefined,
      SERVE_STATIC_WEB: parsed.SERVE_STATIC_WEB ?? false,
      WEB_DIST_DIR: parsed.WEB_DIST_DIR?.trim() || undefined,
      ENABLE_DEMO_SIMULATOR: parsed.ENABLE_DEMO_SIMULATOR ?? false,
    };
  }

  // Non-production (development / test) safe defaults only
  const devSessionSecret =
    parsed.SESSION_SECRET?.trim() && parsed.SESSION_SECRET.trim().length >= 16
      ? parsed.SESSION_SECRET.trim()
      : crypto.randomBytes(32).toString('hex');

  const devCors = parsed.CORS_ORIGIN?.trim() || 'http://localhost:5173';
  const devUsername = parsed.SCADA_USERNAME?.trim() || 'AdminGS2';
  const devPasswordHash = parsed.SCADA_PASSWORD_HASH?.trim() || DEV_ONLY_DEFAULT_HASH;
  const devBrokerUrl = parsed.MQTT_BROKER_URL?.trim() || 'mqtt://mqtt.orbitengineerings.com:1883';

  return {
    ...parsed,
    CORS_ORIGIN: devCors,
    TRUST_PROXY_LOOPBACK: parsed.TRUST_PROXY_LOOPBACK ?? false,
    SCADA_USERNAME: devUsername,
    SCADA_PASSWORD_HASH: devPasswordHash,
    SESSION_SECRET: devSessionSecret,
    COOKIE_SECURE: parsed.COOKIE_SECURE ?? false,
    MQTT_BROKER_URL: devBrokerUrl,
    MQTT_ALLOW_INSECURE_PROTOTYPE: parsed.MQTT_ALLOW_INSECURE_PROTOTYPE ?? false,
    MQTT_CA_FILE: parsed.MQTT_CA_FILE?.trim() || undefined,
    SPOOL_DIR: parsed.SPOOL_DIR?.trim() || undefined,
    SPOOL_MAX_BYTES: parsed.SPOOL_MAX_BYTES,
    DB_MAINTENANCE_PAUSE_FILE: parsed.DB_MAINTENANCE_PAUSE_FILE?.trim() || undefined,
    SERVE_STATIC_WEB: parsed.SERVE_STATIC_WEB ?? false,
    WEB_DIST_DIR: parsed.WEB_DIST_DIR?.trim() || undefined,
    ENABLE_DEMO_SIMULATOR: parsed.ENABLE_DEMO_SIMULATOR ?? false,
  };
}

export const env: Env = parseEnv(process.env);
