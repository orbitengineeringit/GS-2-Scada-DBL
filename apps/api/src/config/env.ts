import {siteTags} from './siteTags.js';
import { isValidArgon2idHash } from '../auth/password.js';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';
import { IPS_SIGNAL_IDS, IpsSignalIdSchema, type IpsSignalId } from '@dbl-scada/contracts';
import { INTAKE_SIGNAL_IDS, WTP_SIGNAL_IDS, WtpSignalIdSchema, type WtpSignalId } from '@dbl-scada/contracts';
import { IntakeDirectionSchema, IntakeSignalIdSchema, safeJsonParse, type IntakeLiveState, type IntakeSignalId } from '@dbl-scada/contracts';

const intakeMappingSchema = z.record(IntakeSignalIdSchema, z.string().trim().min(1).max(128))
  .refine(mapping => new Set(Object.values(mapping)).size === Object.keys(mapping).length,
    'Each intake signal must use a distinct tag');

const isTestRuntime = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
function readTagMap(raw: string, ids: readonly string[]) {
  return raw === 'contract-ids'
    ? Object.fromEntries(ids.map(id => [id, id]))
    : safeJsonParse(raw);
}
const ipsTopic = z.string().trim().min(1).max(512).regex(/^[^+#\u0000]+$/).optional();
const ipsMapping = z.record(IpsSignalIdSchema, z.string().trim().min(1).max(128))
  .refine(mapping => new Set(Object.values(mapping)).size === Object.keys(mapping).length,
    'Each IPS signal must use a distinct tag');
const ipsTags = z.string().max(32768).default('{}').transform(raw => ipsMapping.parse(readTagMap(raw, IPS_SIGNAL_IDS)));
const wtpMappingSchema = z.record(WtpSignalIdSchema, z.string().trim().min(1).max(128))
  .refine(mapping => new Set(Object.values(mapping)).size === Object.keys(mapping).length,
    'Each WTP signal must use a distinct tag');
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
  MQTT_INTAKE_TOPIC: z.string().trim().min(1).max(512).regex(/^[^+#\u0000]+$/).optional(),
  MQTT_IPS01_TOPIC: ipsTopic,
  MQTT_IPS03_TOPIC: ipsTopic,
  MQTT_IPS06_TOPIC: ipsTopic,
  MQTT_IPS08_TOPIC: ipsTopic,
  MQTT_IPS04_TOPIC: ipsTopic,
  MQTT_IPS071_TOPIC: ipsTopic,
  MQTT_IPS12_TOPIC: ipsTopic,
  MQTT_IPS17_TOPIC: ipsTopic,
  MQTT_IPS18_TOPIC: ipsTopic,
  MQTT_IPS20_TOPIC: ipsTopic,
  IPS01_TAG_MAP: ipsTags,
  IPS03_TAG_MAP: ipsTags,
  IPS06_TAG_MAP: ipsTags,
  IPS08_TAG_MAP: ipsTags,
  IPS04_TAG_MAP: ipsTags,
  IPS071_TAG_MAP: ipsTags,
  IPS12_TAG_MAP: ipsTags,
  IPS17_TAG_MAP: ipsTags,
  IPS18_TAG_MAP: ipsTags,
  IPS20_TAG_MAP: ipsTags,
  MQTT_WTP_TOPIC: z.string().trim().min(1).max(512).regex(/^[^+#\u0000]+$/).optional(),
  WTP_TAG_MAP: z.string().max(32768).default('{}').transform(raw => wtpMappingSchema.parse(readTagMap(raw, WTP_SIGNAL_IDS))),
  INTAKE_TAG_MAP: z.string().max(8192).default('{}').transform(raw => intakeMappingSchema.parse(readTagMap(raw, INTAKE_SIGNAL_IDS))),
  INTAKE_FLOW_DIRECTION: IntakeDirectionSchema.default('unconfirmed'),
  INTAKE_MANIFOLD_CONFIRMED: optionalBooleanEnv(),
  MQTT_TOPIC_PREFIX: z.string().min(1).default('dbl/gandhisagar/oht/v1'),
  MQTT_OHT01_TOPIC: z.string().min(1).default('dbl/oht/n25/hanspur'),
  MQTT_OHT02_TOPIC: z.string().min(1).default('dbl/oht/n03-01/khimla'),
  MQTT_OHT03_TOPIC: z.string().min(1).default('dbl/oht/OHMBR-01'),
  MQTT_OHT04_TOPIC: z.string().min(1).default('dbl/oht/n07/khetpaliya'),
  MQTT_OHT05_TOPIC: z.string().min(1).default('dbl/oht/n08-02/jodmi'),
  MQTT_OHT06_TOPIC: z.string().min(1).default('dbl/oht/n14-1/kundaliya'),
  MQTT_OHT07_TOPIC: z.string().min(1).default('dbl/oht/n18/amarpura'),
  MQTT_OHT08_TOPIC: z.string().min(1).default('dbl/oht/n19/kadikhurd'),
  MQTT_OHT09_TOPIC: z.string().min(1).default('dbl/oht/n28/ratanpura'),
  MQTT_OHT10_TOPIC: z.string().min(1).default('dbl/oht/N07-1/Pipaldablock'),
  MQTT_OHT11_TOPIC: z.string().min(1).default('dbl/oht/N10/Banda'),
  MQTT_OHT12_TOPIC: z.string().min(1).default('dbl/oht/N05/Barvadiya'),
  MQTT_OHT13_TOPIC: z.string().min(1).default('dbl/oht/n37-2/Badkua'),
  MQTT_OHT14_TOPIC: z.string().min(1).default('dbl/oht/n117/mokhampura'),
  MQTT_OHT15_TOPIC: z.string().min(1).default('dbl/oht/N03-2/Besla'),
  MQTT_OHT16_TOPIC: z.string().min(1).default('dbl/oht/n12/Basaniya'),
  MQTT_OHT17_TOPIC: z.string().min(1).default('dbl/oht/N09/Devran'),
  MQTT_OHT18_TOPIC: z.string().min(1).default('dbl/oht/n11/Bhagori'),
  MQTT_OHT19_TOPIC: z.string().min(1).default('dbl/oht/s24/vishanya'),
  MQTT_OHT20_TOPIC: z.string().min(1).default('dbl/oht/n62-1/rewali'),
  MQTT_OHT21_TOPIC: z.string().min(1).default('dbl/oht/n62-2/piplon'),
  MQTT_OHT22_TOPIC: z.string().min(1).default('dbl/oht/n64/girdoda'),
  MQTT_OHT23_TOPIC: z.string().min(1).default('dbl/oht/n65/borkhedikalan'),
  MQTT_OHT24_TOPIC: z.string().min(1).default('dbl/glmbr/25/tilsawra'),
  MQTT_OHT25_TOPIC: z.string().min(1).default('dbl/oht/n15/sighdiyapipalya'),
  MQTT_OHT26_TOPIC: z.string().min(1).default('dbl/oht/n13/bharampura'),
  MQTT_OHT27_TOPIC: z.string().min(1).default('dbl/oht/n63/kanakheda'),
  MQTT_OHT28_TOPIC: z.string().min(1).default('dbl/oht/j06/lasur'),
  MQTT_OHT29_TOPIC: z.string().min(1).default('dbl/oht/n76/dansiya'),
  MQTT_OHT30_TOPIC: z.string().min(1).default('dbl/oht/n68/lolpura'),
  MQTT_OHT31_TOPIC: z.string().min(1).default('dbl/oht/n40/khedi'),
  MQTT_OHT32_TOPIC: z.string().min(1).default('dbl/oht/n44/ankli'),
  MQTT_OHT33_TOPIC: z.string().min(1).default('dbl/oht/s29-1/somya'),
  MQTT_OHT34_TOPIC: z.string().min(1).default('dbl/oht/s29-2/harsol'),
  MQTT_OHT35_TOPIC: z.string().min(1).default('dbl/oht/s23/jharda'),
  MQTT_OHT36_TOPIC: z.string().min(1).default('dbl/oht/n36/bhopali'),
  MQTT_OHT37_TOPIC: z.string().min(1).default('dbl/oht/n21/hanumantiya'),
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

  // OHT-09 (OHT N28 Ratanpura) Level Transmitter (LT_level) & Totalizer Calibration
  // Uses same 006019241231... RTU series (inverted_pct: 100 = 0% water, 0 = 100% water)
  // Ratanpura physical SBEM 151 MFM display equals MQTT totalizer directly (multiplier = 1)
  OHT09_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT09_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-10 (OHT N07 Pipad Block) Level Transmitter (LT_level) & Totalizer Calibration
  OHT10_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT10_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-11 (OHT N10 Banda) Level Transmitter (LT_level) & Totalizer Calibration
  OHT11_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT11_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-12 (OHT N05 Barvadiya) Level Transmitter (LT_level) & Totalizer Calibration
  OHT12_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT12_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-13 (OHT N37 Badkua) Level Transmitter (LT_level) & Totalizer Calibration
  OHT13_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT13_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-14 (OHT N117 Mokhampura) Level Transmitter (LT_level) & Totalizer Calibration
  OHT14_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT14_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-15 (OHT N03 Besla) Level Transmitter (LT_level) & Totalizer Calibration (LT + CL2 only, no flow meter)
  OHT15_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT15_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-16 (OHT N12 Basaniya) Level Transmitter (LT_level) & Totalizer Calibration
  OHT16_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT16_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-17 (OHT N09 Devran) Level Transmitter (LT_level) & Totalizer Calibration
  OHT17_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT17_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-18 (OHT N11 Bhagori) Level Transmitter (LT_level) & Totalizer Calibration
  OHT18_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT18_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-19 (OHT S24 Vishanya) Level Transmitter (LT_level) & Totalizer Calibration
  // Live topic dbl/oht/s24/vishanya verified; multiplier=1 pending site totalizer verification
  OHT19_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT19_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-20 (OHT N62-1 Rewali) Level Transmitter (LT_level) & Totalizer Calibration
  OHT20_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT20_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-21 (OHT N62-2 Piplon) Level Transmitter (LT_level) & Totalizer Calibration
  // Live topic dbl/oht/n62-2/piplon verified; multiplier=1 pending site totalizer verification
  OHT21_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT21_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-22 (OHT N64 Girdoda) Level Transmitter (LT_level) & Totalizer Calibration
  OHT22_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT22_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-23 (OHT N65 Boradiyakala) Level Transmitter (LT_level) & Totalizer Calibration
  OHT23_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT23_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-24 (OHT GLMBR-25 Tilsawra) Level Transmitter (LT_level) & Totalizer Calibration
  // Live topic dbl/glmbr/25/tilsawra verified; multiplier=1 pending site totalizer verification
  OHT24_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT24_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT24_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT24_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-25 (OHT N15 Pipliya Singhadiya) Level Transmitter (LT_level) & Totalizer Calibration
  // Live topic dbl/oht/n15/sighdiyapipalya verified; multiplier=1 pending site totalizer verification
  OHT25_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT25_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT25_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT25_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-26 (OHT N13 Bharampura) Level Transmitter (LT_level) & Totalizer Calibration
  // Live topic dbl/oht/n13/bharampura verified; multiplier=1 pending site totalizer verification
  OHT26_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT26_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT26_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT26_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-27 (OHT N63 Kanakheda) Level Transmitter (LT_level) & Totalizer Calibration
  // Live topic dbl/oht/n63/kanakheda verified; multiplier=1 pending site totalizer verification
  OHT27_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT27_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT27_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT27_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-28 (OHT J06 Lasur) Level Transmitter (LT_level) & Totalizer Calibration
  // Live topic dbl/oht/j06/lasur verified; multiplier=1 pending site totalizer verification
  OHT28_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT28_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT28_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT28_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-29 (OHT N76 Dansiya) Level Transmitter (LT_level) & Totalizer Calibration
  // Topic dbl/oht/n76/dansiya configured; multiplier=1 pending site totalizer verification
  OHT29_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT29_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT29_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT29_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-30 (OHT N68 Lolpura) Level Transmitter (LT_level) & Totalizer Calibration
  // Topic dbl/oht/n68/lolpura configured; multiplier=1 pending site totalizer verification
  OHT30_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT30_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT30_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT30_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-31 (OHT N40 Khedi) Level Transmitter (LT_level) & Totalizer Calibration
  // RTU 00601924123100039178 on dbl/oht/n40/khedi; multiplier=1 pending site totalizer verification (currently err:"2")
  OHT31_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT31_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT31_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT31_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-32 (OHT N44 Ankli) Level Transmitter (LT_level) & Totalizer Calibration
  // RTU 00601924123100048367 on dbl/oht/n44/ankli; multiplier=1 pending site totalizer verification
  OHT32_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT32_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT32_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT32_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-33 (OHT S29-1 Somya) Level Transmitter (LT_level) & Totalizer Calibration
  // RTU 00601924123100057997 on dbl/oht/s29-1/somya; multiplier=1 pending site totalizer verification
  OHT33_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT33_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT33_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT33_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-34 (OHT S29-2 Harsol) Level Transmitter (LT_level) & Totalizer Calibration
  // RTU 00601924123100047021 on dbl/oht/s29-2/harsol; multiplier=1 pending site totalizer verification
  OHT34_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT34_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT34_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT34_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-35 (OHT S23 Jharda) Level Transmitter (LT_level) & Totalizer Calibration
  // RTU 00601924123100082808 on dbl/oht/s23/jharda; multiplier=1 pending site totalizer verification
  OHT35_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT35_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT35_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT35_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-36 (OHT N36 Bhopali) Level Transmitter (LT_level) & Totalizer Calibration
  // RTU 00601924123100043631 on dbl/oht/n36/bhopali; multiplier=1 pending site totalizer verification
  OHT36_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT36_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT36_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT36_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // OHT-37 (OHT N21 Hanumantiya) Level Transmitter (LT_level) & Totalizer Calibration
  // RTU 00601924123100052262 on dbl/oht/n21/hanumantiya; multiplier=1 pending site totalizer verification
  OHT37_LT_MODE: LtModeSchema.default('inverted_pct'),
  OHT37_LT_FULL_OFFSET_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().nonnegative().optional(),
  ),
  OHT37_LT_TANK_HEIGHT_METERS: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().finite().positive().optional(),
  ),
  OHT37_TOTALIZER_MULTIPLIER: z.coerce.number().finite().positive().default(1),

  // Operational Chlorine Analyzer Range (ppm / mg/L)
  CHLORINE_RANGE_MIN_PPM: z.coerce.number().finite().min(0).max(20).default(0),
  CHLORINE_RANGE_MAX_PPM: z.coerce.number().finite().positive().max(20).default(5),

  // Freshness thresholds (3 min stale covers normal 30-60s RTU cadence; 10 min offline)
  FRESHNESS_STALE_SECONDS: z.coerce.number().finite().positive().default(180),
  FRESHNESS_OFFLINE_SECONDS: z.coerce.number().finite().positive().default(600),

  // Storage
  STORAGE_MODE: z.enum(['postgres', 'memory']).default('memory'),
  DATABASE_URL: z.string().optional(),
  DB_WRITE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_READ_POOL_MAX: z.coerce.number().int().min(1).max(100).default(12),
  SPOOL_DIR: z.string().optional(),
  SPOOL_MAX_BYTES: z.coerce.number().int().positive().default(2147483648),
  DB_MAINTENANCE_PAUSE_FILE: z.string().optional(),
  PROCESS_PERSIST_INTERVAL_MS: z.coerce.number().int().min(0).max(3600000).default(60000),
  PROCESS_DUAL_WRITE_COMPACT: optionalBooleanEnv(),

  // Optional built SPA serving
  SERVE_STATIC_WEB: optionalBooleanEnv(),
  WEB_DIST_DIR: z.string().optional(),

  // Simulator
  ENABLE_DEMO_SIMULATOR: optionalBooleanEnv(),
  SIMULATOR_PUBLISH_INTERVAL_MS: z.coerce.number().int().positive().default(2000),

  // Automated & Manual Report Email System (all optional; unlock/send fail closed 503 when unset)
  SMTP_HOST: z.string().trim().min(1).max(253).default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: optionalBooleanEnv(),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASS: z.string().default('').transform((v) => v.replace(/\s+/g, '')),
  SMTP_FROM: z.string().trim().default(''),
  SMTP_FROM_NAME: z.string().trim().min(1).max(128).default('Orbit Engineering WebSCADA'),
  REPORT_EMAIL_LOCK_HASH: z.string().trim().default(''),
  REPORT_EMAIL_LOCK_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  REPORT_EMAIL_SCHEDULER_ENABLED: optionalBooleanEnv(),
  REPORT_EMAIL_MAX_ATTACHMENT_BYTES: z.coerce.number().int().min(1024).max(25 * 1024 * 1024).default(18874368),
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
  MQTT_INTAKE_TOPIC?: string;
  MQTT_IPS01_TOPIC?: string;
  MQTT_IPS03_TOPIC?: string;
  MQTT_IPS06_TOPIC?: string;
  MQTT_IPS08_TOPIC?: string;
  MQTT_IPS04_TOPIC?: string;
  MQTT_IPS071_TOPIC?: string;
  MQTT_IPS12_TOPIC?: string;
  MQTT_IPS17_TOPIC?: string;
  MQTT_IPS18_TOPIC?: string;
  MQTT_IPS20_TOPIC?: string;
  IPS01_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS03_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS06_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS08_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS04_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS071_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS12_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS17_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS18_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  IPS20_TAG_MAP: Partial<Record<IpsSignalId,string>>;
  MQTT_WTP_TOPIC?: string;
  WTP_TAG_MAP: Partial<Record<WtpSignalId,string>>;
  INTAKE_TAG_MAP: Partial<Record<IntakeSignalId,string>>;
  INTAKE_FLOW_DIRECTION: IntakeLiveState['flowDirection'];
  INTAKE_MANIFOLD_CONFIRMED?: boolean;
  MQTT_TOPIC_PREFIX: string;
  MQTT_OHT01_TOPIC: string;
  MQTT_OHT02_TOPIC: string;
  MQTT_OHT03_TOPIC: string;
  MQTT_OHT04_TOPIC: string;
  MQTT_OHT05_TOPIC: string;
  MQTT_OHT06_TOPIC: string;
  MQTT_OHT07_TOPIC: string;
  MQTT_OHT08_TOPIC: string;
  MQTT_OHT09_TOPIC: string;
  MQTT_OHT10_TOPIC: string;
  MQTT_OHT11_TOPIC: string;
  MQTT_OHT12_TOPIC: string;
  MQTT_OHT13_TOPIC: string;
  MQTT_OHT14_TOPIC: string;
  MQTT_OHT15_TOPIC: string;
  MQTT_OHT16_TOPIC: string;
  MQTT_OHT17_TOPIC: string;
  MQTT_OHT18_TOPIC: string;
  MQTT_OHT19_TOPIC: string;
  MQTT_OHT20_TOPIC: string;
  MQTT_OHT21_TOPIC: string;
  MQTT_OHT22_TOPIC: string;
  MQTT_OHT23_TOPIC: string;
  MQTT_OHT24_TOPIC: string;
  MQTT_OHT25_TOPIC: string;
  MQTT_OHT26_TOPIC: string;
  MQTT_OHT27_TOPIC: string;
  MQTT_OHT28_TOPIC: string;
  MQTT_OHT29_TOPIC: string;
  MQTT_OHT30_TOPIC: string;
  MQTT_OHT31_TOPIC: string;
  MQTT_OHT32_TOPIC: string;
  MQTT_OHT33_TOPIC: string;
  MQTT_OHT34_TOPIC: string;
  MQTT_OHT35_TOPIC: string;
  MQTT_OHT36_TOPIC: string;
  MQTT_OHT37_TOPIC: string;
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
  OHT09_LT_MODE: LtMode;
  OHT09_TOTALIZER_MULTIPLIER: number;
  OHT10_LT_MODE: LtMode;
  OHT10_TOTALIZER_MULTIPLIER: number;
  OHT11_LT_MODE: LtMode;
  OHT11_TOTALIZER_MULTIPLIER: number;
  OHT12_LT_MODE: LtMode;
  OHT12_TOTALIZER_MULTIPLIER: number;
  OHT13_LT_MODE: LtMode;
  OHT13_TOTALIZER_MULTIPLIER: number;
  OHT14_LT_MODE: LtMode;
  OHT14_TOTALIZER_MULTIPLIER: number;
  OHT15_LT_MODE: LtMode;
  OHT15_TOTALIZER_MULTIPLIER: number;
  OHT16_LT_MODE: LtMode;
  OHT16_TOTALIZER_MULTIPLIER: number;
  OHT17_LT_MODE: LtMode;
  OHT17_TOTALIZER_MULTIPLIER: number;
  OHT18_LT_MODE: LtMode;
  OHT18_TOTALIZER_MULTIPLIER: number;
  OHT19_LT_MODE: LtMode;
  OHT19_TOTALIZER_MULTIPLIER: number;
  OHT20_LT_MODE: LtMode;
  OHT20_TOTALIZER_MULTIPLIER: number;
  OHT21_LT_MODE: LtMode;
  OHT21_TOTALIZER_MULTIPLIER: number;
  OHT22_LT_MODE: LtMode;
  OHT22_TOTALIZER_MULTIPLIER: number;
  OHT23_LT_MODE: LtMode;
  OHT23_TOTALIZER_MULTIPLIER: number;
  OHT24_LT_MODE: LtMode;
  OHT24_LT_FULL_OFFSET_METERS?: number;
  OHT24_LT_TANK_HEIGHT_METERS?: number;
  OHT24_TOTALIZER_MULTIPLIER: number;
  OHT25_LT_MODE: LtMode;
  OHT25_LT_FULL_OFFSET_METERS?: number;
  OHT25_LT_TANK_HEIGHT_METERS?: number;
  OHT25_TOTALIZER_MULTIPLIER: number;
  OHT26_LT_MODE: LtMode;
  OHT26_LT_FULL_OFFSET_METERS?: number;
  OHT26_LT_TANK_HEIGHT_METERS?: number;
  OHT26_TOTALIZER_MULTIPLIER: number;
  OHT27_LT_MODE: LtMode;
  OHT27_LT_FULL_OFFSET_METERS?: number;
  OHT27_LT_TANK_HEIGHT_METERS?: number;
  OHT27_TOTALIZER_MULTIPLIER: number;
  OHT28_LT_MODE: LtMode;
  OHT28_LT_FULL_OFFSET_METERS?: number;
  OHT28_LT_TANK_HEIGHT_METERS?: number;
  OHT28_TOTALIZER_MULTIPLIER: number;
  OHT29_LT_MODE: LtMode;
  OHT29_LT_FULL_OFFSET_METERS?: number;
  OHT29_LT_TANK_HEIGHT_METERS?: number;
  OHT29_TOTALIZER_MULTIPLIER: number;
  OHT30_LT_MODE: LtMode;
  OHT30_LT_FULL_OFFSET_METERS?: number;
  OHT30_LT_TANK_HEIGHT_METERS?: number;
  OHT30_TOTALIZER_MULTIPLIER: number;
  OHT31_LT_MODE: LtMode;
  OHT31_LT_FULL_OFFSET_METERS?: number;
  OHT31_LT_TANK_HEIGHT_METERS?: number;
  OHT31_TOTALIZER_MULTIPLIER: number;
  OHT32_LT_MODE: LtMode;
  OHT32_LT_FULL_OFFSET_METERS?: number;
  OHT32_LT_TANK_HEIGHT_METERS?: number;
  OHT32_TOTALIZER_MULTIPLIER: number;
  OHT33_LT_MODE: LtMode;
  OHT33_LT_FULL_OFFSET_METERS?: number;
  OHT33_LT_TANK_HEIGHT_METERS?: number;
  OHT33_TOTALIZER_MULTIPLIER: number;
  OHT34_LT_MODE: LtMode;
  OHT34_LT_FULL_OFFSET_METERS?: number;
  OHT34_LT_TANK_HEIGHT_METERS?: number;
  OHT34_TOTALIZER_MULTIPLIER: number;
  OHT35_LT_MODE: LtMode;
  OHT35_LT_FULL_OFFSET_METERS?: number;
  OHT35_LT_TANK_HEIGHT_METERS?: number;
  OHT35_TOTALIZER_MULTIPLIER: number;
  OHT36_LT_MODE: LtMode;
  OHT36_LT_FULL_OFFSET_METERS?: number;
  OHT36_LT_TANK_HEIGHT_METERS?: number;
  OHT36_TOTALIZER_MULTIPLIER: number;
  OHT37_LT_MODE: LtMode;
  OHT37_LT_FULL_OFFSET_METERS?: number;
  OHT37_LT_TANK_HEIGHT_METERS?: number;
  OHT37_TOTALIZER_MULTIPLIER: number;
  CHLORINE_RANGE_MIN_PPM: number;
  CHLORINE_RANGE_MAX_PPM: number;
  FRESHNESS_STALE_SECONDS: number;
  FRESHNESS_OFFLINE_SECONDS: number;
  STORAGE_MODE: 'postgres' | 'memory';
  DATABASE_URL?: string;
  DB_WRITE_POOL_MAX: number;
  DB_READ_POOL_MAX: number;
  SPOOL_DIR?: string;
  SPOOL_MAX_BYTES: number;
  DB_MAINTENANCE_PAUSE_FILE?: string;
  PROCESS_PERSIST_INTERVAL_MS: number;
  PROCESS_DUAL_WRITE_COMPACT: boolean;
  SERVE_STATIC_WEB: boolean;
  WEB_DIST_DIR?: string;
  ENABLE_DEMO_SIMULATOR: boolean;
  SIMULATOR_PUBLISH_INTERVAL_MS: number;
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_SECURE: boolean;
  SMTP_USER: string;
  SMTP_PASS: string;
  SMTP_FROM: string;
  SMTP_FROM_NAME: string;
  REPORT_EMAIL_LOCK_HASH: string;
  REPORT_EMAIL_LOCK_TTL_SECONDS: number;
  REPORT_EMAIL_SCHEDULER_ENABLED: boolean;
  REPORT_EMAIL_MAX_ATTACHMENT_BYTES: number;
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
  const configured = {...rawEnv};
  for(const [id,tags] of Object.entries(siteTags)){
    const key=(id.startsWith('IPS')?id.replace(/[-.]/g,''):id.split('-')[0])+'_TAG_MAP';
    if(configured[key]==='gandhisagar-v1') configured[key]=JSON.stringify(tags);
  }
  const parsed = RawEnvSchema.parse(configured);
  const intakeTopic = parsed.MQTT_INTAKE_TOPIC;
  const wtpTopic = parsed.MQTT_WTP_TOPIC;
  const assigned = new Set([intakeTopic, wtpTopic]);
  for (const code of ['IPS01', 'IPS03', 'IPS06', 'IPS08', 'IPS04','IPS071','IPS12','IPS17','IPS18','IPS20'] as const) {
    const topic = parsed[`MQTT_${code}_TOPIC`];
    if (Boolean(topic) !== (Object.keys(parsed[`${code}_TAG_MAP`]).length > 0))
      throw new Error(`Configure MQTT_${code}_TOPIC and ${code}_TAG_MAP together`);
    if (!topic) continue;
    if (assigned.has(topic) || topic.startsWith(parsed.MQTT_TOPIC_PREFIX + '/') ||
        Object.entries(parsed).some(([key, value]) => /^MQTT_OHT\d+_TOPIC$/.test(key) && value === topic))
      throw new Error(code + ' must have its own MQTT topic');
    if (parsed.ENABLE_DEMO_SIMULATOR) throw new Error('Disable the simulator with mapped IPS topics');
    assigned.add(topic);
  }
  if (Boolean(wtpTopic) !== (Object.keys(parsed.WTP_TAG_MAP).length > 0)) {
    throw new Error('Configure MQTT_WTP_TOPIC and WTP_TAG_MAP together');
  }
  if (wtpTopic && (wtpTopic === intakeTopic || wtpTopic.startsWith(parsed.MQTT_TOPIC_PREFIX + '/') ||
      Object.entries(parsed).some(([key, value]) => /^MQTT_OHT\d+_TOPIC$/.test(key) && value === wtpTopic))) {
    throw new Error('WTP must have its own MQTT topic');
  }
  if (wtpTopic && parsed.ENABLE_DEMO_SIMULATOR) throw new Error('Disable the simulator with a mapped WTP topic');
  if (intakeTopic && (intakeTopic.startsWith(parsed.MQTT_TOPIC_PREFIX + '/') ||
      Object.entries(parsed).some(([key, value]) => /^MQTT_OHT\d+_TOPIC$/.test(key) && value === intakeTopic))) {
    throw new Error('Intake and OHT MQTT namespaces must be distinct');
  }
  if (Boolean(intakeTopic) !== (Object.keys(parsed.INTAKE_TAG_MAP).length > 0)) {
    throw new Error('Configure MQTT_INTAKE_TOPIC and INTAKE_TAG_MAP together');
  }
  if (parsed.ENABLE_DEMO_SIMULATOR && parsed.MQTT_INTAKE_TOPIC) {
    throw new Error('Disable the simulator when using a mapped Intake topic');
  }
  if (parsed.CHLORINE_RANGE_MIN_PPM >= parsed.CHLORINE_RANGE_MAX_PPM) {
    throw new Error('[CONFIG] CHLORINE_RANGE_MIN_PPM must be strictly less than CHLORINE_RANGE_MAX_PPM');
  }
  const reportEmailLockHash = parsed.REPORT_EMAIL_LOCK_HASH.trim();
  if (reportEmailLockHash && !isValidArgon2idHash(reportEmailLockHash)) {
    throw new Error('[CONFIG] REPORT_EMAIL_LOCK_HASH must be a valid non-placeholder Argon2id PHC hash string');
  }
  const smtpSecure = parsed.SMTP_SECURE ?? parsed.SMTP_PORT === 465;
  const reportEmailSchedulerEnabled = parsed.REPORT_EMAIL_SCHEDULER_ENABLED ?? true;
  const isProduction = parsed.NODE_ENV === 'production';

  if (isProduction) {
    const errors: string[] = [];
    if (parsed.STORAGE_MODE !== 'postgres') errors.push('Require postgres storage');
    if (!parsed.MQTT_USERNAME?.trim() || !parsed.MQTT_PASSWORD?.trim()) errors.push('Require MQTT_USERNAME and MQTT_PASSWORD');
    if (rawEnv.DATABASE_SSL_REJECT_UNAUTHORIZED === 'false') errors.push('Require database certificate verification');
    if (parsed.DATABASE_URL) {
      try {
        const db = new URL(parsed.DATABASE_URL);
        if (!db.hostname || [...db.searchParams.keys()].some(k => /^ssl/i.test(k)))
          errors.push('Use DATABASE_SSL_CA instead of URL SSL overrides');
      } catch { errors.push('Invalid DATABASE_URL'); }
    }
    if (parsed.ENABLE_DEMO_SIMULATOR) errors.push('Simulation is disabled in production');
    if (
      reportEmailLockHash &&
      KNOWN_DEV_OR_PLACEHOLDER_HASH_FRAGMENTS.some((frag) => reportEmailLockHash.includes(frag))
    ) {
      errors.push('REPORT_EMAIL_LOCK_HASH must not use a development, test, or placeholder hash in production');
    }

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
        if (corsOrigin.split(',').some(o => !o.trim().startsWith('https://'))) errors.push('CORS_ORIGIN requires HTTPS');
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
      PROCESS_DUAL_WRITE_COMPACT: parsed.PROCESS_DUAL_WRITE_COMPACT ?? true,
      SERVE_STATIC_WEB: parsed.SERVE_STATIC_WEB ?? false,
      WEB_DIST_DIR: parsed.WEB_DIST_DIR?.trim() || undefined,
      ENABLE_DEMO_SIMULATOR: parsed.ENABLE_DEMO_SIMULATOR ?? false,
      SMTP_SECURE: smtpSecure,
      REPORT_EMAIL_LOCK_HASH: reportEmailLockHash,
      REPORT_EMAIL_SCHEDULER_ENABLED: reportEmailSchedulerEnabled,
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
    PROCESS_PERSIST_INTERVAL_MS:
      rawEnv.PROCESS_PERSIST_INTERVAL_MS === undefined &&
      (parsed.NODE_ENV === 'test' || parsed.STORAGE_MODE === 'memory')
        ? 0
        : parsed.PROCESS_PERSIST_INTERVAL_MS,
    PROCESS_DUAL_WRITE_COMPACT: parsed.PROCESS_DUAL_WRITE_COMPACT ?? true,
    SERVE_STATIC_WEB: parsed.SERVE_STATIC_WEB ?? false,
    WEB_DIST_DIR: parsed.WEB_DIST_DIR?.trim() || undefined,
    ENABLE_DEMO_SIMULATOR: parsed.ENABLE_DEMO_SIMULATOR ?? false,
    SMTP_SECURE: smtpSecure,
    REPORT_EMAIL_LOCK_HASH: reportEmailLockHash,
    REPORT_EMAIL_SCHEDULER_ENABLED: reportEmailSchedulerEnabled,
  };
}

export const env: Env = parseEnv(process.env);
