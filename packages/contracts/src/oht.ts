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
] as const;

export type OhtId = (typeof OHT_IDS)[number];

export const OhtIdSchema = z.enum(OHT_IDS);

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
  displayOrder: z.number().int().min(1).max(12),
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
    name: 'OHT-07',
    siteLabel: 'Diken Village Distribution Point',
    zone: 'Jawad Rural',
    capacityKl: 350,
    stagedHeightMeters: 15,
    latitude: null,
    longitude: null,
    hasFlowMeter: true,
    active: true,
    displayOrder: 7,
  },
  {
    id: 'OHT-08',
    name: 'OHT-08',
    siteLabel: 'Ratanpur Central Headworks OHT',
    zone: 'Neemuch Central',
    capacityKl: 700,
    stagedHeightMeters: 20,
    latitude: null,
    longitude: null,
    hasFlowMeter: true,
    active: true,
    displayOrder: 8,
  },
  {
    id: 'OHT-09',
    name: 'OHT-09',
    siteLabel: 'Athana Town Zone B Elevated Tank',
    zone: 'Jawad South',
    capacityKl: 500,
    stagedHeightMeters: 18,
    latitude: null,
    longitude: null,
    hasFlowMeter: true,
    active: true,
    displayOrder: 9,
  },
  {
    id: 'OHT-10',
    name: 'OHT-10',
    siteLabel: 'Sarwania Maharaj Elevated Reservoir',
    zone: 'Manasa Rural',
    capacityKl: 650,
    stagedHeightMeters: 19,
    latitude: null,
    longitude: null,
    hasFlowMeter: true,
    active: true,
    displayOrder: 10,
  },
  {
    id: 'OHT-11',
    name: 'OHT-11',
    siteLabel: 'Jiran Distribution High Tank',
    zone: 'Neemuch South',
    capacityKl: 400,
    stagedHeightMeters: 16,
    latitude: null,
    longitude: null,
    hasFlowMeter: true,
    active: true,
    displayOrder: 11,
  },
  {
    id: 'OHT-12',
    name: 'OHT-12',
    siteLabel: 'Kukreshwar Rural Feeder OHT',
    zone: 'Manasa East',
    capacityKl: 550,
    stagedHeightMeters: 18,
    latitude: null,
    longitude: null,
    hasFlowMeter: true,
    active: true,
    displayOrder: 12,
  },
] as const;

const OHT_FLOW_METER_BY_ID = new Map<OhtId, boolean>(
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

const OHT_COORDINATES_BY_ID = new Map<OhtId, { latitude: number; longitude: number } | null>(
  CONFIGURED_OHTS.map((oht) => [oht.id, normalizeCoordinates(oht.latitude, oht.longitude)])
);

/**
 * Returns whether the given OHT asset has a physical flow meter / totalizer installed.
 * OHT-03 (OHMBR-01 Besala) is LT + CL2 only (hasFlowMeter: false).
 */
export function ohtHasFlowMeter(
  ohtOrId: OhtId | (Pick<OhtMetadata, 'id'> & { hasFlowMeter?: boolean })
): boolean {
  if (typeof ohtOrId === 'string') {
    return OHT_FLOW_METER_BY_ID.get(ohtOrId) ?? true;
  }
  if (typeof ohtOrId.hasFlowMeter === 'boolean') {
    return ohtOrId.hasFlowMeter;
  }
  return OHT_FLOW_METER_BY_ID.get(ohtOrId.id) ?? true;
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
