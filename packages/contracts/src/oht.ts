import { z } from 'zod';

export const OHT_IDS = [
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
] as const;

export type ConfiguredOhtId = (typeof OHT_IDS)[number];

export const OHT_ID_REGEX = /^OHT-(?:0[1-9]|[1-9]\d{1,3})$/;

export const OhtIdSchema = z
  .string()
  .regex(OHT_ID_REGEX, 'Expected OHT ID in range OHT-01..OHT-9999');

export type OhtId = z.infer<typeof OhtIdSchema>;

export const OhtMetadataSchema = z.object({
  id: OhtIdSchema,
  name: z.string().min(1),
  siteLabel: z.string().min(1),
  zone: z.string().default('Neemuch Sector'),
  capacityKl: z.number().positive().nullable().optional(),
  stagedHeightMeters: z.number().positive().nullable().optional(),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  hasFlowMeter: z.boolean().default(true),
  active: z.boolean().default(true),
  displayOrder: z.number().int().min(1).max(9999),
});

export type OhtMetadata = z.infer<typeof OhtMetadataSchema>;

export const CONFIGURED_OHTS: readonly OhtMetadata[] = [
  {
    id: 'OHT-01',
    name: 'OHT N 25 Hanspur',
    siteLabel: 'Hanspur',
    zone: 'Hanspur',
    capacityKl: 230,
    stagedHeightMeters: 4.5,
    latitude: 24.447765,
    longitude: 75.189505,
    hasFlowMeter: true,
    active: true,
    displayOrder: 1,
  },
  {
    id: 'OHT-02',
    name: 'OHT N03-01 Khimla',
    siteLabel: 'Khimla',
    zone: 'Khimla',
    capacityKl: 80,
    stagedHeightMeters: 20,
    latitude: 23.25825,
    longitude: 75.686362,
    hasFlowMeter: true,
    active: true,
    displayOrder: 2,
  },
  {
    id: 'OHT-03',
    name: 'OHMBR-01 Besala',
    siteLabel: 'Besala',
    zone: 'Besala',
    capacityKl: 5700,
    stagedHeightMeters: 22,
    latitude: 24.54385,
    longitude: 75.477632,
    hasFlowMeter: false,
    active: true,
    displayOrder: 3,
  },
  {
    id: 'OHT-04',
    name: 'OHT N07 Khetpaliya',
    siteLabel: 'Khetpaliya',
    zone: 'Khetpaliya',
    capacityKl: 50,
    stagedHeightMeters: 12,
    latitude: 24.495926,
    longitude: 75.403064,
    hasFlowMeter: true,
    active: true,
    displayOrder: 4,
  },
  {
    id: 'OHT-05',
    name: 'OHT N08-02 Jodmi',
    siteLabel: 'Jodmi',
    zone: 'Jodmi',
    capacityKl: 150,
    stagedHeightMeters: 12,
    latitude: 24.440528,
    longitude: 75.429021,
    hasFlowMeter: true,
    active: true,
    displayOrder: 5,
  },
  {
    id: 'OHT-06',
    name: 'OHT N14-1 Kundaliya',
    siteLabel: 'Kundaliya',
    zone: 'Kundaliya',
    capacityKl: 80,
    stagedHeightMeters: 14,
    latitude: 24.470427,
    longitude: 75.334413,
    hasFlowMeter: true,
    active: true,
    displayOrder: 6,
  },
  {
    id: 'OHT-07',
    name: 'OHT N18 Amarpura',
    siteLabel: 'Amarpura',
    zone: 'Amarpura',
    capacityKl: 260,
    stagedHeightMeters: 12,
    latitude: 24.485062,
    longitude: 75.308991,
    hasFlowMeter: true,
    active: true,
    displayOrder: 7,
  },
  {
    id: 'OHT-08',
    name: 'OHT N19 Kadikhurd',
    siteLabel: 'Kadikhurd',
    zone: 'Kadikhurd',
    capacityKl: 140,
    stagedHeightMeters: 12,
    latitude: 24.485064,
    longitude: 75.308989,
    hasFlowMeter: true,
    active: true,
    displayOrder: 8,
  },
  {
    id: 'OHT-09',
    name: 'OHT N28 Ratanpura',
    siteLabel: 'Ratanpura',
    zone: 'Ratanpura',
    capacityKl: 130,
    stagedHeightMeters: 12,
    latitude: 24.38261,
    longitude: 75.24094,
    hasFlowMeter: true,
    active: true,
    displayOrder: 9,
  },
  {
    id: 'OHT-10',
    name: 'OHT N07 Pipad Block',
    siteLabel: 'Pipad Block',
    zone: 'Pipad Block',
    capacityKl: 50,
    stagedHeightMeters: null,
    latitude: 24.4977,
    longitude: 75.378623,
    hasFlowMeter: true,
    active: true,
    displayOrder: 10,
  },
  {
    id: 'OHT-11',
    name: 'OHT N10 Banda',
    siteLabel: 'Banda',
    zone: 'Banda',
    capacityKl: 190,
    stagedHeightMeters: 12,
    latitude: 24.381757,
    longitude: 75.394026,
    hasFlowMeter: true,
    active: true,
    displayOrder: 11,
  },
  {
    id: 'OHT-12',
    name: 'OHT N05 Barvadiya',
    siteLabel: 'Barvadiya',
    zone: 'Barvadiya',
    capacityKl: 80,
    stagedHeightMeters: 12,
    latitude: 24.518598,
    longitude: 75.451432,
    hasFlowMeter: true,
    active: true,
    displayOrder: 12,
  },
  {
    id: 'OHT-13',
    name: 'OHT N37 Badkua',
    siteLabel: 'Badkua',
    zone: 'Badkua',
    capacityKl: 130,
    stagedHeightMeters: 12,
    latitude: 24.375362,
    longitude: 75.217628,
    hasFlowMeter: true,
    active: true,
    displayOrder: 13,
  },
  {
    id: 'OHT-14',
    name: 'OHT N117 Mokhampura',
    siteLabel: 'Mokhampura',
    zone: 'Mokhampura',
    capacityKl: 50,
    stagedHeightMeters: null,
    latitude: 24.583075,
    longitude: 75.409798,
    hasFlowMeter: true,
    active: true,
    displayOrder: 14,
  },
  {
    id: 'OHT-15',
    name: 'OHT N03 Besla',
    siteLabel: 'Besla',
    zone: 'Besla',
    capacityKl: 130,
    stagedHeightMeters: null,
    latitude: 24.552636,
    longitude: 75.452498,
    hasFlowMeter: false,
    active: true,
    displayOrder: 15,
  },
  {
    id: 'OHT-16',
    name: 'OHT N12 Basaniya',
    siteLabel: 'Basaniya',
    zone: 'Basaniya',
    capacityKl: 330,
    stagedHeightMeters: 12,
    latitude: 24.437802,
    longitude: 75.355,
    hasFlowMeter: true,
    active: true,
    displayOrder: 16,
  },
  {
    id: 'OHT-17',
    name: 'OHT N09 Devran',
    siteLabel: 'Devran',
    zone: 'Devran',
    capacityKl: 140,
    stagedHeightMeters: null,
    latitude: 24.389512,
    longitude: 75.388214,
    hasFlowMeter: true,
    active: true,
    displayOrder: 17,
  },
  {
    id: 'OHT-18',
    name: 'OHT N11 Bhagori',
    siteLabel: 'Bhagori',
    zone: 'Bhagori',
    capacityKl: 260,
    stagedHeightMeters: 12,
    latitude: 24.45327,
    longitude: 75.35654,
    hasFlowMeter: true,
    active: true,
    displayOrder: 18,
  },
  {
    id: 'OHT-19',
    name: 'OHT S24 Vishanya',
    siteLabel: 'Vishanya',
    zone: 'Vishanya',
    capacityKl: 240,
    stagedHeightMeters: 12,
    latitude: 24.347082,
    longitude: 75.05651,
    hasFlowMeter: true,
    active: true,
    displayOrder: 19,
  },
  {
    id: 'OHT-20',
    name: 'OHT N62-1 Rewali',
    siteLabel: 'Rewali',
    zone: 'Rewali',
    capacityKl: null,
    stagedHeightMeters: null,
    latitude: 24.461282,
    longitude: 74.972202,
    hasFlowMeter: true,
    active: true,
    displayOrder: 20,
  },
  {
    id: 'OHT-21',
    name: 'OHT N62-2 Piplon',
    siteLabel: 'Piplon',
    zone: 'Piplon',
    capacityKl: null,
    stagedHeightMeters: null,
    latitude: 24.475214,
    longitude: 74.979919,
    hasFlowMeter: true,
    active: true,
    displayOrder: 21,
  },
  {
    id: 'OHT-22',
    name: 'OHT N64 Girdoda',
    siteLabel: 'Girdoda',
    zone: 'Girdoda',
    capacityKl: null,
    stagedHeightMeters: null,
    latitude: 24.459778,
    longitude: 74.94631,
    hasFlowMeter: true,
    active: true,
    displayOrder: 22,
  },
  {
    id: 'OHT-23',
    name: 'OHT N65 Boradiyakala',
    siteLabel: 'Boradiyakala',
    zone: 'Boradiyakala',
    capacityKl: 160,
    stagedHeightMeters: 12,
    latitude: 24.4598,
    longitude: 74.94595,
    hasFlowMeter: true,
    active: true,
    displayOrder: 23,
  },
  {
    id: 'OHT-24',
    name: 'OHT GLMBR-25 Tilsawra',
    siteLabel: 'Tilsawra',
    zone: 'Tilsawra',
    capacityKl: null,
    stagedHeightMeters: null,
    latitude: 24.573347,
    longitude: 75.098884,
    hasFlowMeter: true,
    active: true,
    displayOrder: 24,
  },
  {
    id: 'OHT-25',
    name: 'OHT N15 Pipliya Singhadiya',
    siteLabel: 'Pipliya Singhadiya',
    zone: 'Pipliya Singhadiya',
    capacityKl: 210,
    stagedHeightMeters: 12,
    latitude: 24.408064,
    longitude: 75.327239,
    hasFlowMeter: true,
    active: true,
    displayOrder: 25,
  },
  {
    id: 'OHT-26',
    name: 'OHT N13 Bharampura',
    siteLabel: 'Bharampura',
    zone: 'Bharampura',
    capacityKl: 60,
    stagedHeightMeters: 12,
    latitude: 24.407853,
    longitude: 75.372022,
    hasFlowMeter: true,
    active: true,
    displayOrder: 26,
  },
  {
    id: 'OHT-27',
    name: 'OHT N63 Kanakheda',
    siteLabel: 'Kanakheda',
    zone: 'Kanakheda',
    capacityKl: null,
    stagedHeightMeters: null,
    latitude: 24.436334,
    longitude: 74.949697,
    hasFlowMeter: true,
    active: true,
    displayOrder: 27,
  },
  {
    id: 'OHT-28',
    name: 'OHT J06 Lasur',
    siteLabel: 'Lasur',
    zone: 'Lasur',
    capacityKl: null,
    stagedHeightMeters: null,
    latitude: 24.57877,
    longitude: 75.065589,
    hasFlowMeter: true,
    active: true,
    displayOrder: 28,
  },
  {
    id: 'OHT-29',
    name: 'OHT N76 Dansiya',
    siteLabel: 'Dansiya',
    // Excel ESR row 171 zone OHMBR-4, survey lat/long 24.40492, 74.98638
    zone: 'Dansiya',
    capacityKl: null,
    stagedHeightMeters: null,
    // Physical tank GPS Map Camera photo 29/12/2026 11:54 AM IST, Cx3p+fx3, Dansiya, MP 458441
    latitude: 24.404887,
    longitude: 74.986453,
    hasFlowMeter: true,
    active: true,
    displayOrder: 29,
  },
  {
    id: 'OHT-30',
    name: 'OHT N68 Lolpura',
    siteLabel: 'Lolpura',
    // Excel ESR row 166 zone OHMBR-4, survey lat/long 24.50853, 74.91364
    zone: 'Lolpura',
    capacityKl: null,
    stagedHeightMeters: null,
    // Physical tank GPS Map Camera photo 29/12/2026 02:29 PM IST, Neemuch - Ratangarh Rd, Lolpura, MP 458441
    latitude: 24.508697,
    longitude: 74.913619,
    hasFlowMeter: true,
    active: true,
    displayOrder: 30,
  },
  {
    id: 'OHT-31',
    name: 'OHT N40 Khedi',
    siteLabel: 'Khedi',
    // Excel Sheet1 row 4: OHMBR-1 | Khedi | N40 | 60 | 12 | Full 4331 | Container 3650 | Over Flow 3150; ESR row 42 survey 24.34369, 75.17539
    zone: 'Khedi',
    capacityKl: 60,
    stagedHeightMeters: 12,
    // Physical tank GPS Map Camera photo 30/12/2026 11:55 AM IST, 85vf+6cm, Khedi, MP 458113
    latitude: 24.343785,
    longitude: 75.175242,
    // RTU 00601924123100039178 (flow_rate err:"0"; totalizer currently err:"2" handled as missing/null)
    hasFlowMeter: true,
    active: true,
    displayOrder: 31,
  },
  {
    id: 'OHT-32',
    name: 'OHT N44 Ankli',
    siteLabel: 'Ankli',
    // Excel Sheet1 row 16: OHMBR-1 | Ankli | N44 | 120 | 12 | Full 5825 | Container 4825 | Over Flow 4325; ESR row 46 survey 24.34225, 75.14033
    zone: 'Ankli',
    capacityKl: 120,
    stagedHeightMeters: 12,
    // Physical tank GPS Map Camera photo 30/12/2026 12:55 PM IST, Ankli, MP 458113
    latitude: 24.34258,
    longitude: 75.140397,
    // RTU 00601924123100048367 (all 5 sensors err:"0")
    hasFlowMeter: true,
    active: true,
    displayOrder: 32,
  },
  {
    id: 'OHT-33',
    name: 'OHT S29-1 Somya',
    siteLabel: 'Somya',
    // Excel Sheet1 row 36: 35* | OHMBR-1 | Somya | S29-1 | 160 | 12 | Full 5902 | Container 4735 | Over Flow 4235*; ESR row 53 zone OHMBR-1 survey 24.30112, 75.07458
    zone: 'Somya',
    capacityKl: 160,
    stagedHeightMeters: 12,
    // Physical tank GPS Map Camera photo 30/12/2026 02:20 PM IST, 832f+7rw, Somiya, MP 458553
    latitude: 24.301016,
    longitude: 75.074341,
    // RTU 00601924123100057997 (all 5 sensors err:"0")
    hasFlowMeter: true,
    active: true,
    displayOrder: 33,
  },
  {
    id: 'OHT-34',
    name: 'OHT S29-2 Harsol',
    siteLabel: 'Harsol',
    // Excel Sheet1 row 29: 28 | OHMBR-1 | Harsol | S29-2 | 150 | 14 | 5642 | 4475 | 3975; ESR row 54 zone OHMBR-1 survey 24.28938, 75.09614
    zone: 'Harsol',
    capacityKl: 150,
    stagedHeightMeters: 14,
    // Physical tank GPS Map Camera photo 30/12/2026 03:04 PM IST, 73qw+rf8, Harsol, MP 458553
    latitude: 24.289458,
    longitude: 75.096097,
    // RTU 00601924123100047021 (all 5 sensors err:"0")
    hasFlowMeter: true,
    active: true,
    displayOrder: 34,
  },
  {
    id: 'OHT-35',
    name: 'OHT S23 Jharda',
    siteLabel: 'Jharda',
    // Excel Sheet1 row 95: 94 | OHMBR-1 | Jharda | S23 | 320 | 12 | 6317 | 4650 | 4150; ESR row 50 zone OHMBR-1 survey 24.35197, 75.10527
    zone: 'Jharda',
    capacityKl: 320,
    stagedHeightMeters: 12,
    // Physical tank GPS Map Camera photo 31/12/2026 11:29 AM IST, 9423+hmj, Bordia, MP 458553
    latitude: 24.351885,
    longitude: 75.105171,
    // RTU 00601924123100082808 (all 5 sensors err:"0"; temperature -100.144 rejected as bad out-of-range)
    hasFlowMeter: true,
    active: true,
    displayOrder: 35,
  },
  {
    id: 'OHT-36',
    name: 'OHT N36 Bhopali',
    siteLabel: 'Bhopali',
    // NOT present in uploaded OHSR_height.xlsx Sheet1 (capacityKl/stagedHeightMeters null); ESR row 143 zone OHMBR-4 survey 24.43105, 75.17172 (~19 m from photo)
    zone: 'Bhopali',
    capacityKl: null,
    stagedHeightMeters: null,
    // Physical tank GPS Map Camera photo 01/01/2027 03:07 PM IST, C5jc+8rw, Bhopali, MP 458110
    latitude: 24.430975,
    longitude: 75.171898,
    // RTU 00601924123100043631 (all 5 sensors err:"0"; topic dbl/oht/n36/bhopali)
    hasFlowMeter: true,
    active: true,
    displayOrder: 36,
  },
  {
    id: 'OHT-37',
    name: 'OHT N21 Hanumantiya',
    siteLabel: 'Hanumantiya',
    // Excel Sheet1 row 49: 48 | OHMBR-1 | Hanumantiya | N21 | 200 | 12 | 5517 | 4100 | 3600; ESR row 26 zone OHMBR-1 survey 24.46490, 75.26450 (~480 m from photo)
    zone: 'Hanumantiya',
    capacityKl: 200,
    stagedHeightMeters: 12,
    // Physical tank GPS Map Camera photo 01/01/2027 01:02 PM IST, Udakheda, MP 458116
    latitude: 24.461056,
    longitude: 75.266682,
    // RTU 00601924123100052262 (all 5 sensors err:"0"; topic dbl/oht/n21/hanumantiya)
    hasFlowMeter: true,
    active: true,
    displayOrder: 37,
  },
] as const;

const OHT_FLOW_METER_BY_ID = new Map<string, boolean>(
  CONFIGURED_OHTS.map((oht) => [oht.id, oht.hasFlowMeter])
);

function normalizeCoordinates(
  latitude: number | null | undefined,
  longitude: number | null | undefined
): { latitude: number; longitude: number } | null {
  if (
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  ) {
    return { latitude, longitude };
  }
  return null;
}

const OHT_COORDINATES_BY_ID = new Map<string, { latitude: number; longitude: number } | null>(
  CONFIGURED_OHTS.map((oht) => [oht.id, normalizeCoordinates(oht.latitude, oht.longitude)])
);

export type OhtFlowMeterRegistry =
  | ReadonlyMap<string, Pick<OhtMetadata, 'hasFlowMeter'>>
  | ReadonlyArray<Pick<OhtMetadata, 'id' | 'hasFlowMeter'>>;

/**
 * Returns whether the given OHT asset has a physical flow meter / totalizer installed.
 * OHT-03 (OHMBR-01 Besala) and OHT-15 (OHT N03 Besla) are LT + CL2 only (hasFlowMeter: false).
 * Unknown dynamic OHTs default to true unless overridden in the optional registry.
 */
export function ohtHasFlowMeter(
  ohtOrId: OhtId | (Pick<OhtMetadata, 'id'> & { hasFlowMeter?: boolean }),
  registry?: OhtFlowMeterRegistry
): boolean {
  if (typeof ohtOrId !== 'string' && typeof ohtOrId.hasFlowMeter === 'boolean') {
    return ohtOrId.hasFlowMeter;
  }
  const id = typeof ohtOrId === 'string' ? ohtOrId : ohtOrId.id;
  if (registry) {
    if (registry instanceof Map) {
      const entry = registry.get(id);
      if (typeof entry?.hasFlowMeter === 'boolean') {
        return entry.hasFlowMeter;
      }
    } else if (Array.isArray(registry)) {
      const entry = registry.find((item) => item.id === id);
      if (typeof entry?.hasFlowMeter === 'boolean') {
        return entry.hasFlowMeter;
      }
    }
  }
  return OHT_FLOW_METER_BY_ID.get(id) ?? true;
}

/**
 * Returns verified GPS coordinates for the given OHT asset or ID, or null when unavailable.
 */
export function getOhtCoordinates(
  ohtOrId: OhtId | Pick<OhtMetadata, 'id' | 'latitude' | 'longitude'>
): { latitude: number; longitude: number } | null {
  if (typeof ohtOrId === 'string') {
    const cached = OHT_COORDINATES_BY_ID.get(ohtOrId) ?? null;
    return cached ? { ...cached } : null;
  }
  if (ohtOrId.latitude === undefined && ohtOrId.longitude === undefined) {
    const cached = OHT_COORDINATES_BY_ID.get(ohtOrId.id) ?? null;
    return cached ? { ...cached } : null;
  }
  return normalizeCoordinates(ohtOrId.latitude, ohtOrId.longitude);
}

/**
 * Returns the canonical Google Maps search URL for the given OHT asset's coordinates, or null when unavailable.
 */
export function getOhtGoogleMapsUrl(
  ohtOrId: OhtId | Pick<OhtMetadata, 'id' | 'latitude' | 'longitude'>
): string | null {
  const coords = getOhtCoordinates(ohtOrId);
  if (!coords) return null;
  return `https://www.google.com/maps/search/?api=1&query=${coords.latitude},${coords.longitude}`;
}
