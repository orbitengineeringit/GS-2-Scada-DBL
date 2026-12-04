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
    capacityKl: 500,
    stagedHeightMeters: 4.5,
    hasFlowMeter: true,
    active: true,
    displayOrder: 1,
  },
  {
    id: 'OHT-02',
    name: 'OHT N03-01 Khimla',
    siteLabel: 'Khimla',
    zone: 'Khimla',
    capacityKl: 750,
    stagedHeightMeters: 20,
    hasFlowMeter: true,
    active: true,
    displayOrder: 2,
  },
  {
    id: 'OHT-03',
    name: 'OHMBR-01 Besala',
    siteLabel: 'Besala',
    zone: 'Besala',
    capacityKl: 1000,
    stagedHeightMeters: 22,
    hasFlowMeter: false,
    active: true,
    displayOrder: 3,
  },
  {
    id: 'OHT-04',
    name: 'OHT-04',
    siteLabel: 'Rampura Highway Junction (Feeder 3)',
    zone: 'Rampura Sector',
    capacityKl: 450,
    stagedHeightMeters: 16,
    hasFlowMeter: true,
    active: true,
    displayOrder: 4,
  },
  {
    id: 'OHT-05',
    name: 'OHT-05',
    siteLabel: 'Singoli Ward 4 Water Tower',
    zone: 'Singoli Block',
    capacityKl: 600,
    stagedHeightMeters: 18,
    hasFlowMeter: true,
    active: true,
    displayOrder: 5,
  },
  {
    id: 'OHT-06',
    name: 'OHT-06',
    siteLabel: 'Gandhisagar Intake & Campus OHT',
    zone: 'Gandhisagar Headworks',
    capacityKl: 800,
    stagedHeightMeters: 24,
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
    hasFlowMeter: true,
    active: true,
    displayOrder: 12,
  },
] as const;

const OHT_FLOW_METER_BY_ID = new Map<OhtId, boolean>(
  CONFIGURED_OHTS.map((oht) => [oht.id, oht.hasFlowMeter])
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
