import { describe, it, expect } from 'vitest';
import {
  OHT_IDS,
  CONFIGURED_OHTS,
  OhtIdSchema,
  OhtMetadataSchema,
  ohtHasFlowMeter,
  getOhtCoordinates,
  getOhtGoogleMapsUrl,
  MqttTelemetryPayloadSchema,
  LogicalMetricsSchema,
  OhtLiveStateSchema,
  FleetSummarySchema,
  HistoryQuerySchema,
  CreateExportRequestSchema,
  IPS_STATION_IDS,
  IPS_STATION_METADATA,
  getIpsStationMeta,
  INTAKE_SIGNAL_IDS,
  IPS_SIGNAL_IDS,
  WTP_SIGNAL_IDS,
  IntakeLiveStateSchema,
  IntakeValueSchema,
  createEmptyIntakeState,
  processSignalUnit,
  formatProcessSignalLabel,
  normalizeProcessStoredValue,
  formatProcessDisplayValue,
  toProcessNumericValue,
  safeJsonParse,
  isSafePlainObject,
  isValidTelemetryTimestamp,
} from './index.js';

describe('Contracts & Schema Acceptance Verification', () => {
  it('A06/A04: Exactly 37 configured OHT IDs OHT-01..OHT-37', () => {
    expect(OHT_IDS).toHaveLength(37);
    expect(CONFIGURED_OHTS).toHaveLength(37);
    expect(OHT_IDS[0]).toBe('OHT-01');
    expect(OHT_IDS[1]).toBe('OHT-02');
    expect(OHT_IDS[11]).toBe('OHT-12');
    expect(OHT_IDS[17]).toBe('OHT-18');
    expect(OHT_IDS[18]).toBe('OHT-19');
    expect(OHT_IDS[19]).toBe('OHT-20');
    expect(OHT_IDS[20]).toBe('OHT-21');
    expect(OHT_IDS[21]).toBe('OHT-22');
    expect(OHT_IDS[22]).toBe('OHT-23');
    expect(OHT_IDS[23]).toBe('OHT-24');
    expect(OHT_IDS[24]).toBe('OHT-25');
    expect(OHT_IDS[25]).toBe('OHT-26');
    expect(OHT_IDS[26]).toBe('OHT-27');
    expect(OHT_IDS[27]).toBe('OHT-28');
    expect(OHT_IDS[28]).toBe('OHT-29');
    expect(OHT_IDS[29]).toBe('OHT-30');
    expect(OHT_IDS[30]).toBe('OHT-31');
    expect(OHT_IDS[31]).toBe('OHT-32');
    expect(OHT_IDS[32]).toBe('OHT-33');
    expect(OHT_IDS[33]).toBe('OHT-34');
    expect(OHT_IDS[34]).toBe('OHT-35');
    expect(OHT_IDS[35]).toBe('OHT-36');
    expect(OHT_IDS[36]).toBe('OHT-37');
    expect(CONFIGURED_OHTS[0]).toMatchObject({
      id: 'OHT-01',
      name: 'OHT N 25 Hanspur',
      siteLabel: 'Hanspur',
      zone: 'Hanspur',
      capacityKl: 230,
      latitude: 24.447765,
      longitude: 75.189505,
    });
    expect(CONFIGURED_OHTS[1]).toMatchObject({
      id: 'OHT-02',
      name: 'OHT N03-01 Khimla',
      siteLabel: 'Khimla',
      zone: 'Khimla',
      capacityKl: 80,
      latitude: 23.25825,
      longitude: 75.686362,
    });
    expect(CONFIGURED_OHTS[2]).toMatchObject({
      id: 'OHT-03',
      name: 'OHMBR-01 Besala',
      siteLabel: 'Besala',
      zone: 'Besala',
      capacityKl: 5700,
      latitude: 24.54385,
      longitude: 75.477632,
      hasFlowMeter: false,
    });
    expect(CONFIGURED_OHTS[3]).toMatchObject({
      id: 'OHT-04',
      name: 'OHT N07 Khetpaliya',
      siteLabel: 'Khetpaliya',
      zone: 'Khetpaliya',
      capacityKl: 50,
      stagedHeightMeters: 12,
      latitude: 24.495926,
      longitude: 75.403064,
      hasFlowMeter: true,
    });
    expect(CONFIGURED_OHTS[4]).toMatchObject({
      id: 'OHT-05',
      name: 'OHT N08-02 Jodmi',
      siteLabel: 'Jodmi',
      zone: 'Jodmi',
      capacityKl: 150,
      stagedHeightMeters: 12,
      latitude: 24.440528,
      longitude: 75.429021,
      hasFlowMeter: true,
    });
    expect(CONFIGURED_OHTS[5]).toMatchObject({
      id: 'OHT-06',
      name: 'OHT N14-1 Kundaliya',
      siteLabel: 'Kundaliya',
      zone: 'Kundaliya',
      capacityKl: 80,
      stagedHeightMeters: 14,
      latitude: 24.470427,
      longitude: 75.334413,
      hasFlowMeter: true,
    });
    expect(CONFIGURED_OHTS[6]).toMatchObject({
      id: 'OHT-07',
      name: 'OHT N18 Amarpura',
      siteLabel: 'Amarpura',
      zone: 'Amarpura',
      capacityKl: 260,
      stagedHeightMeters: 12,
      latitude: 24.485062,
      longitude: 75.308991,
      hasFlowMeter: true,
    });
    expect(CONFIGURED_OHTS[7]).toMatchObject({
      id: 'OHT-08',
      name: 'OHT N19 Kadikhurd',
      siteLabel: 'Kadikhurd',
      zone: 'Kadikhurd',
      capacityKl: 140,
      stagedHeightMeters: 12,
      latitude: 24.485064,
      longitude: 75.308989,
      hasFlowMeter: true,
    });
    expect(CONFIGURED_OHTS[8]).toMatchObject({
      id: 'OHT-09',
      name: 'OHT N28 Ratanpura',
      siteLabel: 'Ratanpura',
      zone: 'Ratanpura',
      capacityKl: 130,
      stagedHeightMeters: 12,
      latitude: 24.38261,
      longitude: 75.24094,
      hasFlowMeter: true,
    });
    expect(CONFIGURED_OHTS[9]).toMatchObject({
      id: 'OHT-10',
      name: 'OHT N07 Pipad Block',
      siteLabel: 'Pipad Block',
      zone: 'Pipad Block',
      capacityKl: 50,
      stagedHeightMeters: null,
      latitude: 24.4977,
      longitude: 75.378623,
      hasFlowMeter: true,
      displayOrder: 10,
    });
    expect(CONFIGURED_OHTS[10]).toMatchObject({
      id: 'OHT-11',
      name: 'OHT N10 Banda',
      siteLabel: 'Banda',
      zone: 'Banda',
      capacityKl: 190,
      stagedHeightMeters: 12,
      latitude: 24.381757,
      longitude: 75.394026,
      hasFlowMeter: true,
      displayOrder: 11,
    });
    expect(CONFIGURED_OHTS[11]).toMatchObject({
      id: 'OHT-12',
      name: 'OHT N05 Barvadiya',
      siteLabel: 'Barvadiya',
      zone: 'Barvadiya',
      capacityKl: 80,
      stagedHeightMeters: 12,
      latitude: 24.518598,
      longitude: 75.451432,
      hasFlowMeter: true,
      displayOrder: 12,
    });
    expect(CONFIGURED_OHTS[12]).toMatchObject({
      id: 'OHT-13',
      name: 'OHT N37 Badkua',
      siteLabel: 'Badkua',
      zone: 'Badkua',
      capacityKl: 130,
      stagedHeightMeters: 12,
      latitude: 24.375362,
      longitude: 75.217628,
      hasFlowMeter: true,
      displayOrder: 13,
    });
    expect(CONFIGURED_OHTS[13]).toMatchObject({
      id: 'OHT-14',
      name: 'OHT N117 Mokhampura',
      siteLabel: 'Mokhampura',
      zone: 'Mokhampura',
      capacityKl: 50,
      stagedHeightMeters: null,
      latitude: 24.583075,
      longitude: 75.409798,
      hasFlowMeter: true,
      displayOrder: 14,
    });
    expect(CONFIGURED_OHTS[14]).toMatchObject({
      id: 'OHT-15',
      name: 'OHT N03 Besla',
      siteLabel: 'Besla',
      zone: 'Besla',
      capacityKl: 130,
      stagedHeightMeters: null,
      latitude: 24.552636,
      longitude: 75.452498,
      hasFlowMeter: false,
      displayOrder: 15,
    });
    expect(CONFIGURED_OHTS[15]).toMatchObject({
      id: 'OHT-16',
      name: 'OHT N12 Basaniya',
      siteLabel: 'Basaniya',
      zone: 'Basaniya',
      capacityKl: 330,
      stagedHeightMeters: 12,
      latitude: 24.437802,
      longitude: 75.355,
      hasFlowMeter: true,
      displayOrder: 16,
    });
    expect(CONFIGURED_OHTS[16]).toMatchObject({
      id: 'OHT-17',
      name: 'OHT N09 Devran',
      siteLabel: 'Devran',
      zone: 'Devran',
      capacityKl: 140,
      stagedHeightMeters: null,
      latitude: 24.389512,
      longitude: 75.388214,
      hasFlowMeter: true,
      displayOrder: 17,
    });
    expect(CONFIGURED_OHTS[17]).toMatchObject({
      id: 'OHT-18',
      name: 'OHT N11 Bhagori',
      siteLabel: 'Bhagori',
      zone: 'Bhagori',
      capacityKl: 260,
      stagedHeightMeters: 12,
      latitude: 24.45327,
      longitude: 75.35654,
      hasFlowMeter: true,
      displayOrder: 18,
    });
    expect(CONFIGURED_OHTS[18]).toMatchObject({
      id: 'OHT-19',
      name: 'OHT S24 Vishanya',
      siteLabel: 'Vishanya',
      zone: 'Vishanya',
      capacityKl: 240,
      stagedHeightMeters: 12,
      latitude: 24.347082,
      longitude: 75.05651,
      hasFlowMeter: true,
      displayOrder: 19,
    });
    expect(CONFIGURED_OHTS[19]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[20]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[21]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[22]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[23]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[24]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[25]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[26]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[27]).toMatchObject({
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
    });
    expect(CONFIGURED_OHTS[28]).toMatchObject({
      id: 'OHT-29',
      name: 'OHT N76 Dansiya',
      siteLabel: 'Dansiya',
      zone: 'Dansiya',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.404887,
      longitude: 74.986453,
      hasFlowMeter: true,
      active: true,
      displayOrder: 29,
    });
    expect(CONFIGURED_OHTS[29]).toMatchObject({
      id: 'OHT-30',
      name: 'OHT N68 Lolpura',
      siteLabel: 'Lolpura',
      zone: 'Lolpura',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.508697,
      longitude: 74.913619,
      hasFlowMeter: true,
      active: true,
      displayOrder: 30,
    });
    expect(CONFIGURED_OHTS[30]).toMatchObject({
      id: 'OHT-31',
      name: 'OHT N40 Khedi',
      siteLabel: 'Khedi',
      zone: 'Khedi',
      capacityKl: 60,
      stagedHeightMeters: 12,
      latitude: 24.343785,
      longitude: 75.175242,
      hasFlowMeter: true,
      active: true,
      displayOrder: 31,
    });
    expect(CONFIGURED_OHTS[31]).toMatchObject({
      id: 'OHT-32',
      name: 'OHT N44 Ankli',
      siteLabel: 'Ankli',
      zone: 'Ankli',
      capacityKl: 120,
      stagedHeightMeters: 12,
      latitude: 24.34258,
      longitude: 75.140397,
      hasFlowMeter: true,
      active: true,
      displayOrder: 32,
    });
    expect(CONFIGURED_OHTS[32]).toMatchObject({
      id: 'OHT-33',
      name: 'OHT S29-1 Somya',
      siteLabel: 'Somya',
      zone: 'Somya',
      capacityKl: 160,
      stagedHeightMeters: 12,
      latitude: 24.301016,
      longitude: 75.074341,
      hasFlowMeter: true,
      active: true,
      displayOrder: 33,
    });
    expect(CONFIGURED_OHTS[33]).toMatchObject({
      id: 'OHT-34',
      name: 'OHT S29-2 Harsol',
      siteLabel: 'Harsol',
      zone: 'Harsol',
      capacityKl: 150,
      stagedHeightMeters: 14,
      latitude: 24.289458,
      longitude: 75.096097,
      hasFlowMeter: true,
      active: true,
      displayOrder: 34,
    });
    expect(CONFIGURED_OHTS[34]).toMatchObject({
      id: 'OHT-35',
      name: 'OHT S23 Jharda',
      siteLabel: 'Jharda',
      zone: 'Jharda',
      capacityKl: 320,
      stagedHeightMeters: 12,
      latitude: 24.351885,
      longitude: 75.105171,
      hasFlowMeter: true,
      active: true,
      displayOrder: 35,
    });
    expect(CONFIGURED_OHTS[35]).toMatchObject({
      id: 'OHT-36',
      name: 'OHT N36 Bhopali',
      siteLabel: 'Bhopali',
      zone: 'Bhopali',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.430975,
      longitude: 75.171898,
      hasFlowMeter: true,
      active: true,
      displayOrder: 36,
    });
    expect(CONFIGURED_OHTS[36]).toMatchObject({
      id: 'OHT-37',
      name: 'OHT N21 Hanumantiya',
      siteLabel: 'Hanumantiya',
      zone: 'Hanumantiya',
      capacityKl: 200,
      stagedHeightMeters: 12,
      latitude: 24.461056,
      longitude: 75.266682,
      hasFlowMeter: true,
      active: true,
      displayOrder: 37,
    });

    // GPS coordinates and canonical Google Maps URL helpers
    expect(getOhtCoordinates('OHT-01')).toEqual({ latitude: 24.447765, longitude: 75.189505 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[1])).toEqual({ latitude: 23.25825, longitude: 75.686362 });
    expect(getOhtCoordinates({ id: 'OHT-03' })).toEqual({ latitude: 24.54385, longitude: 75.477632 });
    expect(getOhtCoordinates('OHT-04')).toEqual({ latitude: 24.495926, longitude: 75.403064 });
    expect(getOhtCoordinates('OHT-05')).toEqual({ latitude: 24.440528, longitude: 75.429021 });
    expect(getOhtCoordinates('OHT-06')).toEqual({ latitude: 24.470427, longitude: 75.334413 });
    expect(getOhtCoordinates('OHT-07')).toEqual({ latitude: 24.485062, longitude: 75.308991 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[6])).toEqual({ latitude: 24.485062, longitude: 75.308991 });
    expect(getOhtCoordinates('OHT-08')).toEqual({ latitude: 24.485064, longitude: 75.308989 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[7])).toEqual({ latitude: 24.485064, longitude: 75.308989 });
    expect(getOhtCoordinates('OHT-09')).toEqual({ latitude: 24.38261, longitude: 75.24094 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[8])).toEqual({ latitude: 24.38261, longitude: 75.24094 });
    expect(getOhtCoordinates('OHT-10')).toEqual({ latitude: 24.4977, longitude: 75.378623 });
    expect(getOhtCoordinates('OHT-11')).toEqual({ latitude: 24.381757, longitude: 75.394026 });
    expect(getOhtCoordinates('OHT-12')).toEqual({ latitude: 24.518598, longitude: 75.451432 });
    expect(getOhtCoordinates('OHT-13')).toEqual({ latitude: 24.375362, longitude: 75.217628 });
    expect(getOhtCoordinates('OHT-14')).toEqual({ latitude: 24.583075, longitude: 75.409798 });
    expect(getOhtCoordinates('OHT-15')).toEqual({ latitude: 24.552636, longitude: 75.452498 });
    expect(getOhtCoordinates('OHT-16')).toEqual({ latitude: 24.437802, longitude: 75.355 });
    expect(getOhtCoordinates('OHT-17')).toEqual({ latitude: 24.389512, longitude: 75.388214 });
    expect(getOhtCoordinates('OHT-18')).toEqual({ latitude: 24.45327, longitude: 75.35654 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[17])).toEqual({ latitude: 24.45327, longitude: 75.35654 });
    expect(getOhtCoordinates('OHT-19')).toEqual({ latitude: 24.347082, longitude: 75.05651 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[18])).toEqual({ latitude: 24.347082, longitude: 75.05651 });
    expect(getOhtCoordinates('OHT-20')).toEqual({ latitude: 24.461282, longitude: 74.972202 });
    expect(getOhtCoordinates('OHT-21')).toEqual({ latitude: 24.475214, longitude: 74.979919 });
    expect(getOhtCoordinates('OHT-22')).toEqual({ latitude: 24.459778, longitude: 74.94631 });
    expect(getOhtCoordinates('OHT-23')).toEqual({ latitude: 24.4598, longitude: 74.94595 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[22])).toEqual({ latitude: 24.4598, longitude: 74.94595 });
    expect(getOhtCoordinates('OHT-24')).toEqual({ latitude: 24.573347, longitude: 75.098884 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[23])).toEqual({ latitude: 24.573347, longitude: 75.098884 });
    expect(getOhtCoordinates('OHT-25')).toEqual({ latitude: 24.408064, longitude: 75.327239 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[24])).toEqual({ latitude: 24.408064, longitude: 75.327239 });
    expect(getOhtCoordinates('OHT-26')).toEqual({ latitude: 24.407853, longitude: 75.372022 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[25])).toEqual({ latitude: 24.407853, longitude: 75.372022 });
    expect(getOhtCoordinates('OHT-27')).toEqual({ latitude: 24.436334, longitude: 74.949697 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[26])).toEqual({ latitude: 24.436334, longitude: 74.949697 });
    expect(getOhtCoordinates('OHT-28')).toEqual({ latitude: 24.57877, longitude: 75.065589 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[27])).toEqual({ latitude: 24.57877, longitude: 75.065589 });
    expect(getOhtCoordinates('OHT-29')).toEqual({ latitude: 24.404887, longitude: 74.986453 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[28])).toEqual({ latitude: 24.404887, longitude: 74.986453 });
    expect(getOhtCoordinates('OHT-30')).toEqual({ latitude: 24.508697, longitude: 74.913619 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[29])).toEqual({ latitude: 24.508697, longitude: 74.913619 });
    expect(getOhtCoordinates('OHT-31')).toEqual({ latitude: 24.343785, longitude: 75.175242 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[30])).toEqual({ latitude: 24.343785, longitude: 75.175242 });
    expect(getOhtCoordinates('OHT-32')).toEqual({ latitude: 24.34258, longitude: 75.140397 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[31])).toEqual({ latitude: 24.34258, longitude: 75.140397 });
    expect(getOhtCoordinates('OHT-33')).toEqual({ latitude: 24.301016, longitude: 75.074341 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[32])).toEqual({ latitude: 24.301016, longitude: 75.074341 });
    expect(getOhtCoordinates('OHT-34')).toEqual({ latitude: 24.289458, longitude: 75.096097 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[33])).toEqual({ latitude: 24.289458, longitude: 75.096097 });
    expect(getOhtCoordinates('OHT-35')).toEqual({ latitude: 24.351885, longitude: 75.105171 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[34])).toEqual({ latitude: 24.351885, longitude: 75.105171 });
    expect(getOhtCoordinates('OHT-36')).toEqual({ latitude: 24.430975, longitude: 75.171898 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[35])).toEqual({ latitude: 24.430975, longitude: 75.171898 });
    expect(getOhtCoordinates('OHT-37')).toEqual({ latitude: 24.461056, longitude: 75.266682 });
    expect(getOhtCoordinates(CONFIGURED_OHTS[36])).toEqual({ latitude: 24.461056, longitude: 75.266682 });
    expect(getOhtCoordinates({ id: 'OHT-01', latitude: null, longitude: null })).toBeNull();

    expect(getOhtGoogleMapsUrl('OHT-01')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.447765,75.189505'
    );
    expect(getOhtGoogleMapsUrl(CONFIGURED_OHTS[5])).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.470427,75.334413'
    );
    expect(getOhtGoogleMapsUrl('OHT-07')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.485062,75.308991'
    );
    expect(getOhtGoogleMapsUrl('OHT-08')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.485064,75.308989'
    );
    expect(getOhtGoogleMapsUrl('OHT-09')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.38261,75.24094'
    );
    expect(getOhtGoogleMapsUrl(CONFIGURED_OHTS[8])).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.38261,75.24094'
    );
    expect(getOhtGoogleMapsUrl('OHT-10')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.4977,75.378623'
    );
    expect(getOhtGoogleMapsUrl('OHT-16')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.437802,75.355'
    );
    expect(getOhtGoogleMapsUrl('OHT-18')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.45327,75.35654'
    );
    expect(getOhtGoogleMapsUrl(CONFIGURED_OHTS[17])).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.45327,75.35654'
    );
    expect(getOhtGoogleMapsUrl('OHT-19')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.347082,75.05651'
    );
    expect(getOhtGoogleMapsUrl(CONFIGURED_OHTS[18])).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.347082,75.05651'
    );
    expect(getOhtGoogleMapsUrl('OHT-20')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.461282,74.972202'
    );
    expect(getOhtGoogleMapsUrl('OHT-21')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.475214,74.979919'
    );
    expect(getOhtGoogleMapsUrl('OHT-22')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.459778,74.94631'
    );
    expect(getOhtGoogleMapsUrl('OHT-23')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.4598,74.94595'
    );
    expect(getOhtGoogleMapsUrl('OHT-24')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.573347,75.098884'
    );
    expect(getOhtGoogleMapsUrl('OHT-25')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.408064,75.327239'
    );
    expect(getOhtGoogleMapsUrl('OHT-26')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.407853,75.372022'
    );
    expect(getOhtGoogleMapsUrl('OHT-27')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.436334,74.949697'
    );
    expect(getOhtGoogleMapsUrl('OHT-28')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.57877,75.065589'
    );
    expect(getOhtGoogleMapsUrl('OHT-29')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.404887,74.986453'
    );
    expect(getOhtGoogleMapsUrl('OHT-30')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.508697,74.913619'
    );
    expect(getOhtGoogleMapsUrl('OHT-31')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.343785,75.175242'
    );
    expect(getOhtGoogleMapsUrl('OHT-32')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.34258,75.140397'
    );
    expect(getOhtGoogleMapsUrl('OHT-33')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.301016,75.074341'
    );
    expect(getOhtGoogleMapsUrl('OHT-34')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.289458,75.096097'
    );
    expect(getOhtGoogleMapsUrl('OHT-35')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.351885,75.105171'
    );
    expect(getOhtGoogleMapsUrl('OHT-36')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.430975,75.171898'
    );
    expect(getOhtGoogleMapsUrl('OHT-37')).toBe(
      'https://www.google.com/maps/search/?api=1&query=24.461056,75.266682'
    );
    expect(getOhtGoogleMapsUrl({ id: 'OHT-01', latitude: Number.NaN, longitude: 75.189505 })).toBeNull();

    expect(
      OhtMetadataSchema.safeParse({
        id: 'OHT-01',
        name: 'OHT N 25 Hanspur',
        siteLabel: 'Hanspur',
        displayOrder: 1,
        latitude: 95,
        longitude: 75,
      }).success
    ).toBe(false);
    expect(
      OhtMetadataSchema.safeParse({
        id: 'OHT-01',
        name: 'OHT N 25 Hanspur',
        siteLabel: 'Hanspur',
        displayOrder: 1,
        latitude: 24,
        longitude: 185,
      }).success
    ).toBe(false);

    // OHT-03 and OHT-15 have no flow meter; all other OHTs have hasFlowMeter: true
    expect(ohtHasFlowMeter('OHT-03')).toBe(false);
    expect(ohtHasFlowMeter(CONFIGURED_OHTS[2])).toBe(false);
    expect(ohtHasFlowMeter('OHT-15')).toBe(false);
    expect(ohtHasFlowMeter(CONFIGURED_OHTS[14])).toBe(false);
    expect(ohtHasFlowMeter('OHT-01')).toBe(true);
    expect(ohtHasFlowMeter('OHT-02')).toBe(true);
    expect(ohtHasFlowMeter('OHT-04')).toBe(true);
    expect(ohtHasFlowMeter('OHT-05')).toBe(true);
    expect(ohtHasFlowMeter('OHT-06')).toBe(true);
    expect(ohtHasFlowMeter('OHT-07')).toBe(true);
    expect(ohtHasFlowMeter('OHT-08')).toBe(true);
    for (const oht of CONFIGURED_OHTS) {
      const expectedFlow = oht.id !== 'OHT-03' && oht.id !== 'OHT-15';
      expect(oht.hasFlowMeter).toBe(expectedFlow);
      expect(ohtHasFlowMeter(oht)).toBe(expectedFlow);
    }

    // OhtMetadataSchema defaults hasFlowMeter to true when omitted and accepts displayOrder up to 9999
    const parsedDefaultFlow = OhtMetadataSchema.parse({
      id: 'OHT-37',
      name: 'OHT N21 Hanumantiya',
      siteLabel: 'Hanumantiya',
      displayOrder: 37,
    });
    expect(parsedDefaultFlow.hasFlowMeter).toBe(true);
    expect(
      OhtMetadataSchema.safeParse({
        id: 'OHT-318',
        name: 'OHT Dynamic 318',
        siteLabel: 'Dynamic Site',
        displayOrder: 9999,
      }).success
    ).toBe(true);
    expect(
      OhtMetadataSchema.safeParse({
        id: 'OHT-318',
        name: 'OHT Dynamic 318',
        siteLabel: 'Dynamic Site',
        displayOrder: 10000,
      }).success
    ).toBe(false);
    expect(ohtHasFlowMeter('OHT-318')).toBe(true);
    expect(
      ohtHasFlowMeter('OHT-318', new Map([['OHT-318', { hasFlowMeter: false }]]))
    ).toBe(false);

    // Confirm OhtIdSchema accepts OHT-01..OHT-9999 and rejects invalid IDs
    expect(OhtIdSchema.safeParse('OHT-01').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-18').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-19').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-20').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-21').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-22').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-23').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-24').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-25').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-26').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-27').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-28').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-29').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-30').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-31').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-32').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-33').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-34').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-35').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-36').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-37').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-38').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-318').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-9999').success).toBe(true);
    expect(OhtIdSchema.safeParse('OHT-00').success).toBe(false);
    expect(OhtIdSchema.safeParse('OHT-001').success).toBe(false);
    expect(OhtIdSchema.safeParse('OHT-10000').success).toBe(false);
    expect(OhtIdSchema.safeParse('OHT-XYZ').success).toBe(false);
    expect(OhtIdSchema.safeParse('INTAKE-01').success).toBe(false);
  });

  it('A06: Validates contracts/mqtt-example.json fixture payload', () => {
    const fixture = {
      schema_version: 1,
      device_id: 'OHT-01',
      boot_id: 'rtu-boot-20261016-01',
      seq: 15298,
      ts: '2026-10-16T06:40:12.154Z',
      metrics: {
        level_pct: 43.3,
        chlorine_mg_l: 0.48,
        flow_m3h: 17.4,
        totalizer_m3: 27599.2,
      },
      quality: {
        level_pct: 'good',
        chlorine_mg_l: 'good',
        flow_m3h: 'good',
        totalizer_m3: 'good',
      },
    };

    const parsed = MqttTelemetryPayloadSchema.safeParse(fixture);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.device_id).toBe('OHT-01');
      expect(parsed.data.metrics.level_pct).toBe(43.3);
      expect(parsed.data.metrics.chlorine_mg_l).toBe(0.48);
      expect(parsed.data.metrics.flow_m3h).toBe(17.4);
      expect(parsed.data.metrics.totalizer_m3).toBe(27599.2);
    }
  });

  it('A08: Distinguishes true 0.0 from null / missing values', () => {
    // 0.0 is a valid measurement (empty tank, zero flow)
    const zeroMetrics = {
      level_pct: 0.0,
      chlorine_mg_l: 0.0,
      flow_m3h: 0.0,
      totalizer_m3: 0.0,
    };
    const parsedZero = LogicalMetricsSchema.safeParse(zeroMetrics);
    expect(parsedZero.success).toBe(true);
    if (parsedZero.success) {
      expect(parsedZero.data.level_pct).toBe(0.0);
      expect(parsedZero.data.level_pct).not.toBeNull();
    }

    // null represents missing / disconnected sensor
    const nullMetrics = {
      level_pct: null,
      chlorine_mg_l: 0.45,
      flow_m3h: null,
      totalizer_m3: 1200.0,
    };
    const parsedNull = LogicalMetricsSchema.safeParse(nullMetrics);
    expect(parsedNull.success).toBe(true);
    if (parsedNull.success) {
      expect(parsedNull.data.level_pct).toBeNull();
      expect(parsedNull.data.chlorine_mg_l).toBe(0.45);
    }
  });

  it('A03: Fleet summary rejects invalid denominators', () => {
    const summary = {
      totalOhts: 26 as const,
      onlineCount: 8,
      validLevelCount: 8,
      fleetAverageLevelPct: 54.2,
      validChlorineCount: 7,
      fleetAverageChlorine: 0.52,
      totalInstantaneousFlow: 142.8,
      totalAlarmsCount: 2,
      unacknowledgedAlarmsCount: 1,
      highPriorityAlarmsCount: 0,
      lowPriorityAlarmsCount: 1,
      timestamp: new Date().toISOString(),
      isDemoFleet: false,
    };

    const parsed = FleetSummarySchema.safeParse(summary);
    expect(parsed.success).toBe(true);

    // If 0 valid tanks, average must be null
    const zeroValidSummary = {
      ...summary,
      validLevelCount: 0,
      fleetAverageLevelPct: null,
    };
    expect(FleetSummarySchema.safeParse(zeroValidSummary).success).toBe(true);

    // Dynamic 318-OHT fleet summary accepted; 0 and >9999 rejected
    expect(
      FleetSummarySchema.safeParse({
        ...summary,
        totalOhts: 318,
        onlineCount: 318,
        validLevelCount: 318,
        validChlorineCount: 318,
        totalInstantaneousFlow: 5000000,
      }).success
    ).toBe(true);
    expect(FleetSummarySchema.safeParse({ ...summary, totalOhts: 0 }).success).toBe(false);
    expect(FleetSummarySchema.safeParse({ ...summary, totalOhts: 10000 }).success).toBe(false);
  });

  it('SEC: Rejects prototype-pollution JSON keys via safeJsonParse & isSafePlainObject', () => {
    expect(() => safeJsonParse('{"__proto__":{"polluted":true}}')).toThrow(/prototype pollution/i);
    expect(() => safeJsonParse('{"constructor":{"prototype":{"admin":true}}}')).toThrow(
      /prototype pollution/i
    );
    expect(() => safeJsonParse('{"nested":{"prototype":{"x":1}}}')).toThrow(/prototype pollution/i);
    expect(isSafePlainObject({ device_id: 'OHT-01' })).toBe(true);
    expect(isSafePlainObject(['OHT-01'])).toBe(false);
    expect(isSafePlainObject(null)).toBe(false);

    const parsed = safeJsonParse('{"device_id":"OHT-01","seq":1}') as Record<string, unknown>;
    expect(parsed.device_id).toBe('OHT-01');
  });

  it('SEC: Rejects NaN, Infinity, out-of-range metrics, and invalid telemetry timestamps', () => {
    expect(
      LogicalMetricsSchema.safeParse({
        level_pct: Number.NaN,
        chlorine_mg_l: 0.4,
      }).success
    ).toBe(false);
    expect(
      LogicalMetricsSchema.safeParse({
        level_pct: Number.POSITIVE_INFINITY,
      }).success
    ).toBe(false);
    expect(
      LogicalMetricsSchema.safeParse({
        level_pct: 105,
      }).success
    ).toBe(false);
    expect(
      LogicalMetricsSchema.safeParse({
        chlorine_mg_l: -0.1,
      }).success
    ).toBe(false);
    expect(
      LogicalMetricsSchema.safeParse({
        chlorine_mg_l: 25,
      }).success
    ).toBe(false);

    const nowMs = Date.UTC(2026, 9, 16, 12, 0, 0);
    expect(isValidTelemetryTimestamp('2026-10-16T12:00:00.000Z', nowMs)).toBe(true);
    expect(isValidTelemetryTimestamp('2026-10-16T12:06:00.000Z', nowMs)).toBe(false); // > 5 min future
    expect(isValidTelemetryTimestamp('2019-12-31T23:59:59.000Z', nowMs)).toBe(false); // pre-2020
    expect(isValidTelemetryTimestamp('not-a-timestamp', nowMs)).toBe(false);

    expect(
      OhtLiveStateSchema.safeParse({
        ohtId: 'OHT-01',
        status: 'LIVE',
        metrics: {
          level_pct: 50,
          chlorine_mg_l: 0.5,
          flow_m3h: 12,
          totalizer_m3: 1000,
        },
        quality: {
          level_pct: 'good',
          chlorine_mg_l: 'good',
          flow_m3h: 'good',
          totalizer_m3: 'good',
        },
        sampledAt: '2026-10-16T12:00:00.000Z',
        receivedAt: '2026-10-16T12:00:01.000Z',
        ageSeconds: 1,
        seq: 1,
        bootId: 'b1',
        isDemo: false,
        activeAlarmsCount: 0,
      }).success
    ).toBe(true);
  });

  it('SEC: Enforces HistoryQuerySchema limits, bounds, and composite cursor format', () => {
    expect(HistoryQuerySchema.safeParse({ preset: 'today', limit: 500 }).success).toBe(true);
    expect(HistoryQuerySchema.safeParse({ preset: 'today', limit: 501 }).success).toBe(false);
    expect(
      HistoryQuerySchema.safeParse({
        preset: 'today',
        cursor: '2026-10-16T12:00:00.000Z|OHT-01',
      }).success
    ).toBe(true);
    expect(
      HistoryQuerySchema.safeParse({
        preset: 'today',
        cursor: 'invalid-cursor-payload',
      }).success
    ).toBe(false);
    expect(
      HistoryQuerySchema.safeParse({
        preset: 'today',
        cursor: '2026-10-16T12:00:00.000Z|OHT-318',
      }).success
    ).toBe(true);
    expect(
      HistoryQuerySchema.safeParse({
        preset: 'today',
        cursor: '2026-10-16T12:00:00.000Z|OHT-00',
      }).success
    ).toBe(false);

    const parsedDefaultHist = HistoryQuerySchema.parse({ preset: 'today' });
    expect(parsedDefaultHist.resolution).toBe('5m');


    const parsedExportNoLimit = CreateExportRequestSchema.parse({
      format: 'xlsx',
      query: { preset: 'today' },
    });
    expect(parsedExportNoLimit.query.limit).toBeUndefined();
    expect(parsedExportNoLimit.query.resolution).toBe('5m');
  });

  it('IPS-NAMES: All 10 IPS stations define exact WinCC OHMBR-to-SUMP feeder route names', () => {
    expect(Object.keys(IPS_STATION_METADATA)).toEqual([...IPS_STATION_IDS]);
    expect(getIpsStationMeta('IPS-01')).toEqual({
      shortName: 'IPS-1',
      routeName: 'OHMBR-1 TO SUMP-1',
      inletFrom: 'OHMBR-1',
      outletTo: 'SUMP-1',
    });
    expect(getIpsStationMeta('IPS-03').routeName).toBe('OHMBR-1 TO SUMP-3');
    expect(getIpsStationMeta('IPS-04').routeName).toBe('OHMBR-4 TO SUMP-4');
    expect(getIpsStationMeta('IPS-06').routeName).toBe('OHMBR-6 TO SUMP-6');
    expect(getIpsStationMeta('IPS-07.1').routeName).toBe('OHMBR-1 TO SUMP-7.1');
    expect(getIpsStationMeta('IPS-08').routeName).toBe('OHMBR-1 TO SUMP-8');
    expect(getIpsStationMeta('IPS-12').routeName).toBe('OHMBR-4 TO SUMP-12');
    expect(getIpsStationMeta('IPS-17').routeName).toBe('OHMBR-6 TO SUMP-17');
    expect(getIpsStationMeta('IPS-18').routeName).toBe('OHMBR-6 TO SUMP-18');
    expect(getIpsStationMeta('IPS-20').routeName).toBe('OHMBR-6 TO SUMP-20');
  });

  it('PROCESS-LABELS: Formats clean signal labels and normalizes ON/OFF values without true/false or feedback suffixes', () => {
    expect(formatProcessSignalLabel('intake', 'p01_run')).toBe('Pump 01');
    expect(formatProcessSignalLabel('intake', 'p04_run')).toBe('Pump 04');
    expect(formatProcessSignalLabel('intake', 'p02_trip')).toBe('Pump 02 Trip');
    expect(formatProcessSignalLabel('intake', 'p03_flow_m3h')).toBe('Pump 03 Flow');
    expect(formatProcessSignalLabel('intake', 'pt01_bar')).toBe('PT-01 Pressure');
    expect(formatProcessSignalLabel('intake', 'flow_m3h')).toBe('Flow');
    expect(formatProcessSignalLabel('intake', 'totalizer_m3')).toBe('Totalized Flow');
    expect(formatProcessSignalLabel('intake', 'header_pressure_bar')).toBe('Header Pressure');
    expect(formatProcessSignalLabel('intake', 'well_level_pct')).toBe('Well Level');
    expect(formatProcessSignalLabel('intake', 'incom1_voltage_v')).toBe('Incomer 1 Voltage');
    expect(formatProcessSignalLabel('intake', 'incom1_current_a')).toBe('Incomer 1 Current');
    expect(formatProcessSignalLabel('intake', 'incom1_pf')).toBe('Incomer 1 Power Factor');
    expect(formatProcessSignalLabel('intake', 'incom2_voltage_v')).toBe('Incomer 2 Voltage');
    expect(formatProcessSignalLabel('intake', 'incom2_current_a')).toBe('Incomer 2 Current');
    expect(formatProcessSignalLabel('intake', 'incom2_pf')).toBe('Incomer 2 Power Factor');
    expect(formatProcessSignalLabel('intake', 'pump1_voltage_v')).toBe('Pump 01 Voltage');
    expect(formatProcessSignalLabel('intake', 'pump1_current_a')).toBe('Pump 01 Current');
    expect(formatProcessSignalLabel('intake', 'pump1_pf')).toBe('Pump 01 Power Factor');
    expect(formatProcessSignalLabel('intake', 'pump2_voltage_v')).toBe('Pump 02 Voltage');
    expect(formatProcessSignalLabel('intake', 'pump2_current_a')).toBe('Pump 02 Current');
    expect(formatProcessSignalLabel('intake', 'pump2_pf')).toBe('Pump 02 Power Factor');
    expect(formatProcessSignalLabel('intake', 'pump3_voltage_v')).toBe('Pump 03 Voltage');
    expect(formatProcessSignalLabel('intake', 'pump3_current_a')).toBe('Pump 03 Current');
    expect(formatProcessSignalLabel('intake', 'pump3_pf')).toBe('Pump 03 Power Factor');
    expect(formatProcessSignalLabel('intake', 'pump4_voltage_v')).toBe('Pump 04 Voltage');
    expect(formatProcessSignalLabel('intake', 'pump4_current_a')).toBe('Pump 04 Current');
    expect(formatProcessSignalLabel('intake', 'pump4_pf')).toBe('Pump 04 Power Factor');

    expect(formatProcessSignalLabel('IPS-04', 'p05_run')).toBe('Pump 05');
    expect(formatProcessSignalLabel('IPS-04', 'p05_trip')).toBe('Pump 05 Trip');
    expect(formatProcessSignalLabel('IPS-04', 'p01_flow_m3h')).toBe('Pump 01 Flow');
    expect(formatProcessSignalLabel('IPS-04', 'pt03_bar')).toBe('PT-03');
    expect(formatProcessSignalLabel('IPS-04', 'totalizer_m3')).toBe('Totalized');
    expect(formatProcessSignalLabel('IPS-04', 'level_m')).toBe('Level');
    expect(formatProcessSignalLabel('IPS-04', 'level_pct')).toBe('Tank Level');
    expect(formatProcessSignalLabel('IPS-04', 'header_pressure_bar')).toBe('Pressure (Header)');
    expect(formatProcessSignalLabel('IPS-04', 'header2_pressure_bar')).toBe('Pressure (Header 2)');

    expect(formatProcessSignalLabel('wtp', 'cwr_mfm_incom1_active_kw')).toBe('CWR Incomer 1 / Active power');
    expect(formatProcessSignalLabel('wtp', 'cwr_temp_275kw_p1_de_c')).toBe('CWR Pump 1 / 275 kW / Drive end');
    expect(formatProcessSignalLabel('wtp', 'clf01_run')).toBe('Clarifier 1');
    expect(formatProcessSignalLabel('wtp', 'cwr_p01_run')).toBe('CWR Pump 1');
    expect(formatProcessSignalLabel('wtp', 'flash_mixer_run')).toBe('Flash Mixer');
    expect(formatProcessSignalLabel('wtp', 'alum01_pump_run')).toBe('Alum 01 Pump');
    expect(formatProcessSignalLabel('wtp', 'alum01_mixer_run')).toBe('Alum 01 Agitator');
    expect(formatProcessSignalLabel('wtp', 'blower01_run')).toBe('Blower 1');
    expect(formatProcessSignalLabel('wtp', 'wash_p01_run')).toBe('Backwash Pump 1');
    expect(formatProcessSignalLabel('wtp', 'booster_p01_run')).toBe('Booster Pump 1');
    expect(formatProcessSignalLabel('wtp', 'sludge_p01_run')).toBe('Sludge Pump 1');
    expect(formatProcessSignalLabel('wtp', 'recirc_p01_run')).toBe('Recirculation Pump 1');
    expect(formatProcessSignalLabel('wtp', 'drying_p01_run')).toBe('Drying Bed Pump 1');
    expect(formatProcessSignalLabel('wtp', 'chlorine_p01_run')).toBe('Chlorine Pump 1');
    expect(formatProcessSignalLabel('wtp', 'prechlorine_run')).toBe('Pre-chlorine Pump');
    expect(formatProcessSignalLabel('wtp', 'postchlorine_run')).toBe('Post-chlorine Pump');
    expect(formatProcessSignalLabel('wtp', 'cwr_p01_trip')).toBe('CWR Pump 1 Trip');

    for (const id of INTAKE_SIGNAL_IDS) {
      const label = formatProcessSignalLabel('intake', id);
      expect(label.toLowerCase()).not.toContain('feedback');
    }
    for (const id of IPS_SIGNAL_IDS) {
      const label = formatProcessSignalLabel('IPS-01', id);
      expect(label.toLowerCase()).not.toContain('feedback');
    }
    for (const id of WTP_SIGNAL_IDS) {
      const label = formatProcessSignalLabel('wtp', id);
      expect(label.toLowerCase()).not.toContain('feedback');
    }

    expect(normalizeProcessStoredValue('p01_run', true)).toBe('ON');
    expect(normalizeProcessStoredValue('p01_run', false)).toBe('OFF');
    expect(normalizeProcessStoredValue('p01_run', 'ON')).toBe('ON');
    expect(normalizeProcessStoredValue('p01_run', 'OFF')).toBe('OFF');
    expect(normalizeProcessStoredValue('p01_run', null)).toBeNull();
    expect(normalizeProcessStoredValue('p01_trip', true)).toBe(true);
    expect(normalizeProcessStoredValue('flow_m3h', 0)).toBe(0);

    expect(formatProcessDisplayValue(null, 'bar', 'pt01_bar')).toBe('—');
    expect(formatProcessDisplayValue(undefined, 'bar', 'pt01_bar')).toBe('—');
    expect(formatProcessDisplayValue(true, '', 'p01_run')).toBe('ON');
    expect(formatProcessDisplayValue(false, '', 'p01_run')).toBe('OFF');
    expect(formatProcessDisplayValue('ON', '', 'p01_run')).toBe('ON');
    expect(formatProcessDisplayValue('OFF', '', 'p01_run')).toBe('OFF');
    expect(formatProcessDisplayValue(true, '', 'p01_trip')).toBe('TRIP');
    expect(formatProcessDisplayValue(false, '', 'p01_trip')).toBe('CLEAR');
    expect(formatProcessDisplayValue(42.5, 'm³/h', 'flow_m3h')).toBe('42.5 m³/h');
    expect(formatProcessDisplayValue(6433.6, 'V', 'incom1_voltage_v')).toBe('6,433.6 V');
    expect(formatProcessDisplayValue(0, 'A', 'incom2_current_a')).toBe('0 A');
    expect(formatProcessDisplayValue(0.92, '', 'incom1_pf')).toBe('0.92');

    expect(toProcessNumericValue(true)).toBe(1);
    expect(toProcessNumericValue('ON')).toBe(1);
    expect(toProcessNumericValue(false)).toBe(0);
    expect(toProcessNumericValue('OFF')).toBe(0);
    expect(toProcessNumericValue(0)).toBe(0);
    expect(toProcessNumericValue(18.5)).toBe(18.5);
    expect(toProcessNumericValue(null)).toBeNull();

    expect(IntakeValueSchema.safeParse('ON').success).toBe(true);
    expect(IntakeValueSchema.safeParse('OFF').success).toBe(true);
    expect(IntakeValueSchema.safeParse('INVALID').success).toBe(false);
  });

  it('INTAKE-ELECTRICAL: Defines 38 intake signals, electrical units, and backfills older 20- and 26-signal snapshots', () => {
    expect(INTAKE_SIGNAL_IDS).toHaveLength(38);
    const incomerIds = [
      'incom1_voltage_v',
      'incom1_current_a',
      'incom1_pf',
      'incom2_voltage_v',
      'incom2_current_a',
      'incom2_pf',
    ] as const;
    const pumpElectricalIds = [
      'pump1_voltage_v',
      'pump1_current_a',
      'pump1_pf',
      'pump2_voltage_v',
      'pump2_current_a',
      'pump2_pf',
      'pump3_voltage_v',
      'pump3_current_a',
      'pump3_pf',
      'pump4_voltage_v',
      'pump4_current_a',
      'pump4_pf',
    ] as const;
    for (const id of [...incomerIds, ...pumpElectricalIds]) {
      expect(INTAKE_SIGNAL_IDS).toContain(id);
    }

    expect(processSignalUnit('incom1_voltage_v')).toBe('V');
    expect(processSignalUnit('incom2_voltage_v')).toBe('V');
    expect(processSignalUnit('incom1_current_a')).toBe('A');
    expect(processSignalUnit('incom2_current_a')).toBe('A');
    expect(processSignalUnit('incom1_pf')).toBe('');
    expect(processSignalUnit('incom2_pf')).toBe('');
    for (const i of [1, 2, 3, 4] as const) {
      expect(processSignalUnit(`pump${i}_voltage_v`)).toBe('V');
      expect(processSignalUnit(`pump${i}_current_a`)).toBe('A');
      expect(processSignalUnit(`pump${i}_pf`)).toBe('');
    }

    const unmapped = {
      value: null,
      quality: 'missing',
      sampledAt: null,
      receivedAt: null,
      status: 'UNMAPPED',
    };

    // 26-signal snapshot (pre-pump electrical) preserves incomers & backfills pump1..4_*
    const snapshot26 = createEmptyIntakeState();
    snapshot26.signals.incom1_voltage_v = {
      value: 6433.6,
      quality: 'good',
      sampledAt: '2026-12-20T21:30:33.000Z',
      receivedAt: '2026-12-20T21:30:34.000Z',
      status: 'LIVE',
    };
    const signals26 = { ...snapshot26.signals } as Record<string, unknown>;
    for (const id of pumpElectricalIds) {
      delete signals26[id];
    }
    expect(Object.keys(signals26)).toHaveLength(26);
    const parsed26 = IntakeLiveStateSchema.parse({
      ...snapshot26,
      signals: signals26,
    });
    expect(parsed26.signals.incom1_voltage_v.value).toBe(6433.6);
    expect(parsed26.signals.incom1_voltage_v.status).toBe('LIVE');
    for (const id of pumpElectricalIds) {
      expect(parsed26.signals[id]).toEqual(unmapped);
    }

    // 20-signal snapshot (pre-incomers & pre-pump electrical) backfills all 18 electrical signals
    const legacy = createEmptyIntakeState();
    const legacySignals = { ...legacy.signals } as Record<string, unknown>;
    for (const id of [...incomerIds, ...pumpElectricalIds]) {
      delete legacySignals[id];
    }
    expect(Object.keys(legacySignals)).toHaveLength(20);

    const parsed20 = IntakeLiveStateSchema.parse({
      ...legacy,
      signals: legacySignals,
    });
    for (const id of [...incomerIds, ...pumpElectricalIds]) {
      expect(parsed20.signals[id]).toEqual(unmapped);
    }
  });
});
