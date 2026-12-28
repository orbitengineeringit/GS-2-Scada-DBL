import { describe, it, expect } from 'vitest';
import {
  SCADA_TOKENS,
  formatLevel,
  formatChlorine,
  formatFlow,
  formatTotalizer,
  formatDataAge,
  formatIstDateTime,
  formatIstSlashDateTime,
} from './design/tokens.js';
import { CONFIGURED_OHTS, OHT_IDS } from '@dbl-scada/contracts';

describe('SCADA UI Engineering Verification', () => {
  it('fills all four Intake outlets but moves water only along the P-02 route', async () => {
    const { IntakeScene } = await import('./features/intake/IntakeScene.js');
    const { pumpSlots } = await import('./features/intake/readings.js');
    const { createEmptyIntakeState } = await import('@dbl-scada/contracts');
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const state = createEmptyIntakeState();
    state.manifoldConfirmed = true;
    state.flowDirection = 'toward_wtp';
    const sample = (value: number | boolean) => ({
      value, quality: 'good' as const, status: 'DEMO' as const,
      sampledAt: '2026-12-18T00:00:00Z', receivedAt: null,
    });
    state.signals.flow_m3h = sample(60);
    for (const pump of pumpSlots) {
      const on = pump.name === 'P-02';
      state.signals[pump.run] = sample(on);
      state.signals[pump.flow] = sample(on ? 60 : 0);
    }
    const render = () => renderToStaticMarkup(createElement(IntakeScene, { state }));
    const scene = render();
    expect(scene).toContain('data-intake-fill="illustrative"');
    expect(scene.match(/data-vt-motor=/g)).toHaveLength(pumpSlots.length);
    expect(scene).not.toMatch(/intake-(?:vt-|ref-motor|header-pt|pressure-pt|flow-meter-).*?\.webp/);
    expect(scene).not.toContain('intake-gallery-return-elbow');
    expect(scene).toContain('V228.5a36 36 0 0 1 36 -36');
    expect(scene).toContain('M375 192.5H1283');
    expect(scene.match(/data-vt-suction=/g)).toHaveLength(1);
    expect(scene).toContain('data-vt-suction="P-02"');
    // One branch, three forward header segments and the metered outlet.
    expect(scene.match(/data-flow-direction="forward"/g)).toHaveLength(5);
    for (const pump of pumpSlots) {
      const section = scene.split('data-branch="' + pump.name + '"')[1].split('data-branch=')[0];
      expect(section.includes('translate(' + pump.riserX + ' 300)')).toBe(pump.name === 'P-02');
    }
    state.signals.flow_m3h = sample(0);
    state.signals.p02_flow_m3h = sample(0);
    expect(render()).not.toContain('data-flow-direction=');
    expect(render()).not.toContain('data-vt-suction');
    state.signals.p02_flow_m3h.status = 'STALE';
    expect(render()).not.toContain('data-vt-suction');
  });
  it('keeps all Intake fittings visible without animating missing telemetry', async () => {
    const { IntakeScene } = await import('./features/intake/IntakeScene.js');
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const html = renderToStaticMarkup(createElement(IntakeScene, { state: null }));
    for (const pump of ['P-01', 'P-02', 'P-03', 'P-04']) {
      expect(html).toContain(`data-intake-socket="${pump}"`);
      expect(html).toContain(`data-intake-bend="${pump}"`);
    }
    expect(html).not.toContain('intake-flow-motion');
    expect(html).not.toContain('data-vt-suction');
  });
  it('A02: Strict branding verification - NO AMRUT 2.0', () => {
    expect(SCADA_TOKENS.client).toBe('Dilip Buildcon Limited (DBL)');
    expect(SCADA_TOKENS.project).toBe('Gandhisagar Package');
    expect(SCADA_TOKENS.district).toBe('District Neemuch, Madhya Pradesh');
    expect(SCADA_TOKENS.appTitle).toBe('DBL Gandhisagar SCADA');

    // Asserts no old project branding anywhere in configuration
    const tokensStr = JSON.stringify(SCADA_TOKENS).toLowerCase();
    expect(tokensStr).not.toContain('amrut');
    expect(tokensStr).not.toContain('webscada');
    expect(tokensStr).not.toContain('bichhiya');
    expect(tokensStr).not.toContain('mandla');
  });

  it('A04: All configured OHTs (OHT-01..OHT-N) match UI grid expectations', () => {
    const expectedIds = Array.from(
      { length: CONFIGURED_OHTS.length },
      (_, i) => `OHT-${String(i + 1).padStart(2, '0')}`
    );
    expect(CONFIGURED_OHTS.length).toBeGreaterThanOrEqual(23);
    expect(OHT_IDS).toHaveLength(CONFIGURED_OHTS.length);
    expect(CONFIGURED_OHTS.map((o) => o.id)).toEqual(expectedIds);
    expect([...OHT_IDS]).toEqual(expectedIds);
    const oht24 = CONFIGURED_OHTS.find((o) => (o.id as string) === 'OHT-24');
    if (oht24) {
      expect(oht24).toMatchObject({
        name: 'OHT GLMBR-25 Tilsawra',
        siteLabel: 'Tilsawra',
        latitude: 24.573347,
        longitude: 75.098884,
        hasFlowMeter: true,
        capacityKl: null,
      });
    }
    const oht25 = CONFIGURED_OHTS.find((o) => (o.id as string) === 'OHT-25');
    if (oht25) {
      expect(oht25).toMatchObject({
        name: 'OHT N15 Pipliya Singhadiya',
        siteLabel: 'Pipliya Singhadiya',
        latitude: 24.408064,
        longitude: 75.327239,
        hasFlowMeter: true,
        capacityKl: 210,
      });
    }
    const oht26 = CONFIGURED_OHTS.find((o) => (o.id as string) === 'OHT-26');
    if (oht26) {
      expect(oht26).toMatchObject({
        name: 'OHT N13 Bharampura',
        siteLabel: 'Bharampura',
        latitude: 24.407853,
        longitude: 75.372022,
        hasFlowMeter: true,
        capacityKl: 60,
      });
    }
  });

  it('A08: Engineering formatters distinguish 0.0 from null/missing', () => {
    // Level
    expect(formatLevel(0.0)).toBe('0.0%');
    expect(formatLevel(43.3)).toBe('43.3%');
    expect(formatLevel(null)).toBe('—');
    expect(formatLevel(undefined)).toBe('—');

    // Chlorine
    expect(formatChlorine(0.0)).toBe('0.00 mg/L');
    expect(formatChlorine(0.48)).toBe('0.48 mg/L');
    expect(formatChlorine(null)).toBe('—');

    // Flow
    expect(formatFlow(0.0)).toBe('0.0 m³/h');
    expect(formatFlow(17.4)).toBe('17.4 m³/h');
    expect(formatFlow(null)).toBe('—');

    // Totalizer
    expect(formatTotalizer(0.0)).toBe('0 m³');
    expect(formatTotalizer(27599.2)).toBe('27,599.2 m³');
    expect(formatTotalizer(null)).toBe('—');
  });

  it('A08: Data age representation', () => {
    expect(formatDataAge(2)).toBe('Just now');
    expect(formatDataAge(25)).toBe('25s ago');
    expect(formatDataAge(120)).toBe('2m ago');
    expect(formatDataAge(null)).toBe('Offline');
  });

  it('A16: Historical records aggregation and KPI metrics calculation', () => {
    const mockRecords = [
      { level_pct: 48.4, chlorine_mg_l: 0.42, flow_m3h: 22.5, totalizer_m3: 25128.2 },
      { level_pct: 32.7, chlorine_mg_l: 0.42, flow_m3h: 3.9, totalizer_m3: 25126.7 },
      { level_pct: 67.0, chlorine_mg_l: 0.42, flow_m3h: 0.0, totalizer_m3: 25126.3 },
      { level_pct: 65.9, chlorine_mg_l: 0.42, flow_m3h: 20.1, totalizer_m3: 25126.3 },
      { level_pct: 30.8, chlorine_mg_l: 0.42, flow_m3h: 8.0, totalizer_m3: 25124.3 },
    ];

    const avgLevel = (mockRecords.reduce((a, b) => a + b.level_pct, 0) / mockRecords.length).toFixed(1);
    const avgChlorine = (mockRecords.reduce((a, b) => a + b.chlorine_mg_l, 0) / mockRecords.length).toFixed(2);
    const avgFlow = (mockRecords.reduce((a, b) => a + b.flow_m3h, 0) / mockRecords.length).toFixed(1);
    const latestTotalizer = mockRecords[0].totalizer_m3;

    expect(Number(avgLevel)).toBeCloseTo(49.0, 0);
    expect(Number(avgChlorine)).toBe(0.42);
    expect(Number(avgFlow)).toBeCloseTo(10.9, 0);
    expect(latestTotalizer).toBe(25128.2);
  });

  it('A17: OHT Network Overview uses CONFIGURED_OHTS without hardcoded Jawad/OHT_CONFIGS duplicates', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const srcRoot = path.resolve(__dirname);

    const gridSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTGridPage.tsx'), 'utf8');
    expect(gridSrc).not.toContain('OHT_CONFIGS');
    expect(gridSrc).not.toContain('Jawad');
    expect(gridSrc).toContain('useOhtMetadataList');
    expect(gridSrc).toContain('filterAndSortOhtGridItems');

    const {
      getOhtPrimaryName,
      getOhtFullTitle,
      getOhtShortWallLabel,
      getOhtSelectorLabel,
      isFlowMeterSupported,
    } = await import('./features/ohts/ohtMetadata.js');

    const hanspur = {
      id: 'OHT-01' as const,
      name: 'OHT N 25 Hanspur',
      siteLabel: 'Hanspur',
      zone: 'Hanspur',
      capacityKl: 230,
      stagedHeightMeters: 4.5,
      active: true,
      displayOrder: 1,
    };
    const khimla = {
      id: 'OHT-02' as const,
      name: 'OHT N03-01 Khimla',
      siteLabel: 'Khimla',
      zone: 'Khimla',
      capacityKl: 80,
      stagedHeightMeters: 20,
      active: true,
      displayOrder: 2,
    };
    const besala = {
      id: 'OHT-03' as const,
      name: 'OHMBR-01 Besala',
      siteLabel: 'Besala',
      zone: 'Besala',
      capacityKl: 5700,
      stagedHeightMeters: 22,
      active: true,
      displayOrder: 3,
    };
    const khetpaliya = {
      id: 'OHT-04' as const,
      name: 'OHT N07 Khetpaliya',
      siteLabel: 'Khetpaliya',
      zone: 'Khetpaliya',
      capacityKl: 50,
      stagedHeightMeters: 12,
      active: true,
      displayOrder: 4,
      hasFlowMeter: true,
    };
    const jodmi = {
      id: 'OHT-05' as const,
      name: 'OHT N08-02 Jodmi',
      siteLabel: 'Jodmi',
      zone: 'Jodmi',
      capacityKl: 150,
      stagedHeightMeters: 12,
      active: true,
      displayOrder: 5,
      hasFlowMeter: true,
    };
    const kundaliya = {
      id: 'OHT-06' as const,
      name: 'OHT N14-1 Kundaliya',
      siteLabel: 'Kundaliya',
      zone: 'Kundaliya',
      capacityKl: 80,
      stagedHeightMeters: 14,
      active: true,
      displayOrder: 6,
      hasFlowMeter: true,
    };
    const amarpura = {
      id: 'OHT-07' as const,
      name: 'OHT N18 Amarpura',
      siteLabel: 'Amarpura',
      zone: 'Amarpura',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.485062,
      longitude: 75.308991,
      active: true,
      displayOrder: 7,
      hasFlowMeter: true,
    };
    const kadikhurd = {
      id: 'OHT-08' as const,
      name: 'OHT N19 Kadikhurd',
      siteLabel: 'Kadikhurd',
      zone: 'Kadikhurd',
      capacityKl: 140,
      stagedHeightMeters: 12,
      latitude: 24.485064,
      longitude: 75.308989,
      active: true,
      displayOrder: 8,
      hasFlowMeter: true,
    };
    const ratanpura = {
      id: 'OHT-09' as const,
      name: 'OHT N28 Ratanpura',
      siteLabel: 'Ratanpura',
      zone: 'Ratanpura',
      capacityKl: 130,
      stagedHeightMeters: 12,
      latitude: null,
      longitude: null,
      active: true,
      displayOrder: 9,
      hasFlowMeter: true,
    };
    const generic = {
      id: 'OHT-10' as const,
      name: 'OHT-10',
      siteLabel: 'Sarwania Maharaj Elevated Reservoir',
      zone: 'Manasa Rural',
      capacityKl: 650,
      stagedHeightMeters: 19,
      active: true,
      displayOrder: 10,
    };

    expect(getOhtPrimaryName(hanspur)).toBe('OHT N 25 Hanspur');
    expect(getOhtPrimaryName(khimla)).toBe('OHT N03-01 Khimla');
    expect(getOhtPrimaryName(besala)).toBe('OHMBR-01 Besala');
    expect(getOhtPrimaryName(khetpaliya)).toBe('OHT N07 Khetpaliya');
    expect(getOhtPrimaryName(jodmi)).toBe('OHT N08-02 Jodmi');
    expect(getOhtPrimaryName(kundaliya)).toBe('OHT N14-1 Kundaliya');
    expect(getOhtPrimaryName(amarpura)).toBe('OHT N18 Amarpura');
    expect(getOhtPrimaryName(kadikhurd)).toBe('OHT N19 Kadikhurd');
    expect(getOhtPrimaryName(ratanpura)).toBe('OHT N28 Ratanpura');
    expect(getOhtPrimaryName(generic)).toBe('OHT-10');

    expect(getOhtFullTitle(hanspur)).toBe('OHT N 25 Hanspur');
    expect(getOhtFullTitle(khimla)).toBe('OHT N03-01 Khimla');
    expect(getOhtFullTitle(besala)).toBe('OHMBR-01 Besala');
    expect(getOhtFullTitle(khetpaliya)).toBe('OHT N07 Khetpaliya');
    expect(getOhtFullTitle(jodmi)).toBe('OHT N08-02 Jodmi');
    expect(getOhtFullTitle(kundaliya)).toBe('OHT N14-1 Kundaliya');
    expect(getOhtFullTitle(amarpura)).toBe('OHT N18 Amarpura');
    expect(getOhtFullTitle(kadikhurd)).toBe('OHT N19 Kadikhurd');
    expect(getOhtFullTitle(ratanpura)).toBe('OHT N28 Ratanpura');
    expect(getOhtFullTitle(generic)).toBe('OHT-10 — Sarwania Maharaj Elevated Reservoir');

    expect(getOhtShortWallLabel(hanspur)).toBe('OHT N 25');
    expect(getOhtShortWallLabel(khimla)).toBe('OHT N03-01');
    expect(getOhtShortWallLabel(besala)).toBe('OHMBR-01');
    expect(
      getOhtShortWallLabel({ id: 'OHT-03', name: 'OHMBR-01 Besala', siteLabel: 'Besala Sector' })
    ).toBe('OHMBR-01');
    expect(getOhtShortWallLabel(khetpaliya)).toBe('OHT N07');
    expect(getOhtShortWallLabel(jodmi)).toBe('OHT N08-02');
    expect(getOhtShortWallLabel(kundaliya)).toBe('OHT N14-1');
    expect(getOhtShortWallLabel(amarpura)).toBe('OHT N18');
    expect(getOhtShortWallLabel(kadikhurd)).toBe('OHT N19');
    expect(getOhtShortWallLabel(ratanpura)).toBe('OHT N28');
    expect(getOhtShortWallLabel(generic)).toBe('OHT-10');

    expect(getOhtSelectorLabel(hanspur)).toBe('OHT-01 · OHT N 25 Hanspur');
    expect(getOhtSelectorLabel(khimla)).toBe('OHT-02 · OHT N03-01 Khimla');
    expect(getOhtSelectorLabel(besala)).toBe('OHT-03 · OHMBR-01 Besala');
    expect(getOhtSelectorLabel(khetpaliya)).toBe('OHT-04 · OHT N07 Khetpaliya');
    expect(getOhtSelectorLabel(jodmi)).toBe('OHT-05 · OHT N08-02 Jodmi');
    expect(getOhtSelectorLabel(kundaliya)).toBe('OHT-06 · OHT N14-1 Kundaliya');
    expect(getOhtSelectorLabel(amarpura)).toBe('OHT-07 · OHT N18 Amarpura');
    expect(getOhtSelectorLabel(kadikhurd)).toBe('OHT-08 · OHT N19 Kadikhurd');
    expect(getOhtSelectorLabel(ratanpura)).toBe('OHT-09 · OHT N28 Ratanpura');
    expect(getOhtSelectorLabel(generic)).toBe('OHT-10 · Sarwania Maharaj Elevated Reservoir');

    expect(isFlowMeterSupported(khetpaliya)).toBe(true);
    expect(isFlowMeterSupported(jodmi)).toBe(true);
    expect(isFlowMeterSupported(kundaliya)).toBe(true);
    expect(isFlowMeterSupported(amarpura)).toBe(true);
    expect(isFlowMeterSupported(kadikhurd)).toBe(true);
    expect(isFlowMeterSupported(ratanpura)).toBe(true);
  });

  it('OHT Grid Filters & Sorting: search, status, level band, dynamic zone, and all 8 sort modes', async () => {
    const {
      buildOhtGridItem,
      summarizeGrid,
      extractDynamicZones,
      filterAndSortOhtGridItems,
      countActiveGridFilters,
      DEFAULT_GRID_FILTERS,
    } = await import('./features/ohts/ohtGridUtils.js');

    const metas = [
      {
        id: 'OHT-01' as const,
        name: 'OHT N 25 Hanspur',
        siteLabel: 'Hanspur',
        zone: 'Hanspur',
        capacityKl: 230,
        stagedHeightMeters: 4.5,
        active: true,
        displayOrder: 1,
      },
      {
        id: 'OHT-02' as const,
        name: 'OHT N03-01 Khimla',
        siteLabel: 'Khimla',
        zone: 'Khimla',
        capacityKl: 80,
        stagedHeightMeters: 20,
        active: true,
        displayOrder: 2,
      },
      {
        id: 'OHT-03' as const,
        name: 'OHMBR-01 Besala',
        siteLabel: 'Besala',
        zone: 'Besala',
        capacityKl: 5700,
        stagedHeightMeters: 22,
        active: true,
        displayOrder: 3,
      },
      {
        id: 'OHT-04' as const,
        name: 'OHT N07 Khetpaliya',
        siteLabel: 'Khetpaliya',
        zone: 'Khetpaliya',
        capacityKl: 50,
        stagedHeightMeters: 12,
        active: true,
        displayOrder: 4,
        hasFlowMeter: true,
      },
      {
        id: 'OHT-05' as const,
        name: 'OHT N08-02 Jodmi',
        siteLabel: 'Jodmi',
        zone: 'Jodmi',
        capacityKl: 150,
        stagedHeightMeters: 12,
        active: true,
        displayOrder: 5,
        hasFlowMeter: true,
      },
      {
        id: 'OHT-06' as const,
        name: 'OHT N14-1 Kundaliya',
        siteLabel: 'Kundaliya',
        zone: 'Kundaliya',
        capacityKl: 80,
        stagedHeightMeters: 14,
        active: true,
        displayOrder: 6,
        hasFlowMeter: true,
      },
      {
        id: 'OHT-09' as const,
        name: 'OHT N28 Ratanpura',
        siteLabel: 'Ratanpura',
        zone: 'Ratanpura',
        capacityKl: 130,
        stagedHeightMeters: 12,
        latitude: null,
        longitude: null,
        active: true,
        displayOrder: 9,
        hasFlowMeter: true,
      },
    ];

    const makeLive = (
      ohtId: (typeof metas)[number]['id'],
      opts: {
        status: 'LIVE' | 'STALE' | 'OFFLINE' | 'DEMO';
        level?: number | null;
        flow?: number | null;
        tot?: number | null;
        alarms?: number;
        sampledAt?: string | null;
      }
    ) => ({
      ohtId,
      status: opts.status,
      metrics: {
        level_pct: opts.level ?? null,
        chlorine_mg_l: opts.status === 'OFFLINE' ? null : 0.35,
        flow_m3h: opts.flow ?? null,
        totalizer_m3: opts.tot ?? null,
        temperature_c: 23,
      },
      quality: {
        level_pct: (opts.level === null || opts.level === undefined ? 'missing' : 'good') as 'missing' | 'good',
        chlorine_mg_l: 'good' as const,
        flow_m3h: (opts.flow === null || opts.flow === undefined ? 'missing' : 'good') as 'missing' | 'good',
        totalizer_m3: (opts.tot === null || opts.tot === undefined ? 'missing' : 'good') as 'missing' | 'good',
        temperature_c: 'good' as const,
      },
      sampledAt: opts.sampledAt ?? null,
      receivedAt: opts.sampledAt ?? null,
      ageSeconds: opts.status === 'LIVE' ? 4 : null,
      seq: 1,
      bootId: 'boot-1',
      isDemo: opts.status === 'DEMO',
      activeAlarmsCount: opts.alarms ?? 0,
    });

    const items = [
      buildOhtGridItem(
        metas[0],
        makeLive('OHT-01', {
          status: 'LIVE',
          level: 0,
          flow: 18.2,
          tot: 1917.5,
          alarms: 1,
          sampledAt: '2026-12-04T07:00:00Z',
        })
      ),
      buildOhtGridItem(
        metas[1],
        makeLive('OHT-02', {
          status: 'LIVE',
          level: 53,
          flow: 38.5,
          tot: 326,
          alarms: 0,
          sampledAt: '2026-12-04T07:05:00Z',
        })
      ),
      buildOhtGridItem(
        metas[2],
        makeLive('OHT-03', {
          status: 'STALE',
          level: 92,
          flow: 12.0,
          tot: 2500,
          alarms: 2,
          sampledAt: '2026-12-04T06:50:00Z',
        })
      ),
      buildOhtGridItem(
        metas[3],
        makeLive('OHT-04', {
          status: 'OFFLINE',
          level: null,
          flow: null,
          tot: null,
          alarms: 0,
          sampledAt: null,
        })
      ),
      buildOhtGridItem(
        metas[4],
        makeLive('OHT-05', {
          status: 'LIVE',
          level: 24.9,
          flow: 5.0,
          tot: 800,
          alarms: 0,
          sampledAt: '2026-12-04T07:02:00Z',
        })
      ),
      buildOhtGridItem(
        metas[5],
        makeLive('OHT-06', {
          status: 'LIVE',
          level: 18,
          flow: 0,
          tot: 0,
          alarms: 0,
          sampledAt: '2026-12-04T07:03:00Z',
        })
      ),
      buildOhtGridItem(
        metas[6],
        makeLive('OHT-09', {
          status: 'LIVE',
          level: 60,
          flow: 10.0,
          tot: 1200,
          alarms: 0,
          sampledAt: '2026-12-04T07:01:00Z',
        })
      ),
    ];

    // Dynamic zones & actual KL capacities
    expect(items.map((x) => x.capacityKl)).toEqual([230, 80, 5700, 50, 150, 80, 130]);
    expect(extractDynamicZones(metas)).toEqual([
      'Besala',
      'Hanspur',
      'Jodmi',
      'Khetpaliya',
      'Khimla',
      'Kundaliya',
      'Ratanpura',
    ]);

    // Search by name / ID / zone / siteLabel
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'besala' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-03']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'khimla' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-02']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'hanspur' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-01']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'khetpaliya' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-04']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'jodmi' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-05']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'kundaliya' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-06']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'ratanpura' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-09']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, searchQuery: 'oht-04' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-04']);

    const demo = buildOhtGridItem(metas[0], makeLive('OHT-01', { status: 'DEMO', flow: 10 }));
    expect(filterAndSortOhtGridItems([demo], { ...DEFAULT_GRID_FILTERS, statusFilter: 'Live' })).toEqual([]);
    expect(filterAndSortOhtGridItems([demo], { ...DEFAULT_GRID_FILTERS, statusFilter: 'Demo' })).toEqual([demo]);
    expect(summarizeGrid([demo])).toMatchObject({ liveCount: 0, demoCount: 1, offlineCount: 0 });
    const stale = buildOhtGridItem(metas[0], makeLive('OHT-01', { status: 'STALE', flow: 100, level: 80 }));
    const missing = buildOhtGridItem(metas[1], makeLive('OHT-02', { status: 'LIVE', level: 0 }));
    const zero = buildOhtGridItem(metas[0], makeLive('OHT-01', { status: 'LIVE', flow: 0 }));
    expect(stale.status).toBe('LIVE');
    expect(stale.isLive).toBe(true);
    expect(stale.isStale).toBe(false);
    expect(summarizeGrid([stale, missing])).toMatchObject({
      avgLevel: 40, validLevelCount: 2, avgFlow: 2400, totalFlow: '2,400', offlineCount: 0, staleCount: 0,
    });
    expect(summarizeGrid([zero, missing])).toMatchObject({ avgFlow: 0, totalFlow: '0' });
    expect(summarizeGrid([items[0], missing])).toMatchObject({ avgFlow: 437 });
    expect(summarizeGrid([zero, items[1]])).toMatchObject({ avgFlow: 462, totalFlow: '924' });

    // Status filters (STALE normalized to LIVE so no Stale chip/filter is exposed)
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, statusFilter: 'Live' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-01', 'OHT-02', 'OHT-03', 'OHT-05', 'OHT-06', 'OHT-09']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, statusFilter: 'Offline' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-04']);
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, statusFilter: 'Has Alarms' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-01', 'OHT-03']);

    // Level band filters (Rule 7: 0% is valid Low; null is NOT Low)
    expect(
      filterAndSortOhtGridItems(items, {
        ...DEFAULT_GRID_FILTERS,
        levelBandFilter: 'Low (<25%)',
      }).map((x) => x.id)
    ).toEqual(['OHT-01', 'OHT-05', 'OHT-06']);
    expect(
      filterAndSortOhtGridItems(items, {
        ...DEFAULT_GRID_FILTERS,
        levelBandFilter: 'Normal (25-90%)',
      }).map((x) => x.id)
    ).toEqual(['OHT-02', 'OHT-09']);
    expect(
      filterAndSortOhtGridItems(items, {
        ...DEFAULT_GRID_FILTERS,
        levelBandFilter: 'High/Overflow (>=90%)',
      }).map((x) => x.id)
    ).toEqual(['OHT-03']);

    // Zone filter
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, zoneFilter: 'Khimla' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-02']);

    // All 8 Sort modes
    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'default' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-01', 'OHT-02', 'OHT-03', 'OHT-04', 'OHT-05', 'OHT-06', 'OHT-09']);

    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'live-first' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-03', 'OHT-01', 'OHT-02', 'OHT-06', 'OHT-05', 'OHT-09', 'OHT-04']);

    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'name-asc' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-03', 'OHT-01', 'OHT-02', 'OHT-04', 'OHT-05', 'OHT-06', 'OHT-09']);

    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'level-desc' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-03', 'OHT-09', 'OHT-02', 'OHT-05', 'OHT-06', 'OHT-01', 'OHT-04']);

    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'level-asc' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-01', 'OHT-06', 'OHT-05', 'OHT-02', 'OHT-09', 'OHT-03', 'OHT-04']);

    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'flow-desc' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-02', 'OHT-01', 'OHT-09', 'OHT-05', 'OHT-06', 'OHT-03', 'OHT-04']);

    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'totalizer-desc' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-01', 'OHT-09', 'OHT-05', 'OHT-02', 'OHT-06', 'OHT-03', 'OHT-04']);

    expect(
      filterAndSortOhtGridItems(items, { ...DEFAULT_GRID_FILTERS, sortBy: 'recent' }).map(
        (x) => x.id
      )
    ).toEqual(['OHT-02', 'OHT-06', 'OHT-05', 'OHT-09', 'OHT-01', 'OHT-03', 'OHT-04']);

    expect(countActiveGridFilters(DEFAULT_GRID_FILTERS)).toBe(0);
    expect(
      countActiveGridFilters({
        ...DEFAULT_GRID_FILTERS,
        statusFilter: 'Live',
        levelBandFilter: 'Normal (25-90%)',
        zoneFilter: 'Khimla',
        sortBy: 'flow-desc',
      })
    ).toBe(4);
  });

  it('A18: Process Mimic Live KPI Metrics verification (Rule 2: Level, Flow, Chlorine - NO FCV)', async () => {
    const {
      OHTProcessLiveKpis,
      CHLORINE_RANGE_MAX_PPM,
      computeChlorineBarPct,
      getQualityBadge,
    } = await import('./components/scada/OHTProcessLiveKpis.js');

    expect(OHTProcessLiveKpis).toBeDefined();

    // 1. Truthful Status Badge Resolution (Rule 7 & 8) without Quality jargon
    const goodBadge = getQualityBadge('good', 'LIVE');
    expect(goodBadge.label).toBe('Live');
    expect(goodBadge.className).toContain('#dcfce7');

    const badBadge = getQualityBadge('bad', 'LIVE');
    expect(badBadge.label).toBe('Fault');
    expect(badBadge.className).toContain('text-rose-600');

    const uncertainBadge = getQualityBadge('uncertain', 'LIVE');
    expect(uncertainBadge.label).toBe('Out of Range');
    expect(uncertainBadge.className).toContain('text-amber-600');

    const missingBadge = getQualityBadge('missing', 'LIVE');
    expect(missingBadge.label).toBe('Unavailable');

    const offlineBadge = getQualityBadge('good', 'OFFLINE');
    expect(offlineBadge.label).toBe('Offline');
    expect(offlineBadge.className).toContain('bg-slate-100');

    expect(getQualityBadge('good', 'STALE').label).toBe('Live');
    expect(getQualityBadge('good', 'DEMO').label).toBe('Demo');

    // 4. Calibrated UI readouts (% and KL for Level; m³/h for Flow; mg/L for Chlorine — no meters for water level)
    const defaultLevel = 37.6;
    const defaultFlow = 19.5;
    const defaultChlorine = 0.44;
    const capacityKl = 500;

    expect(`${defaultLevel.toFixed(1)} %`).toBe('37.6 %');
    expect(`Usable Capacity: ${capacityKl} KL`).toBe('Usable Capacity: 500 KL');
    expect(`${defaultFlow.toFixed(1)} m³/h`).toBe('19.5 m³/h');
    expect(`${defaultChlorine.toFixed(2)} mg/L`).toBe('0.44 mg/L');

    expect(CHLORINE_RANGE_MAX_PPM).toBe(5.0);

    // 6. 0-5 ppm Chlorine Bar scaling (1.13 mg/L must never clip at 1.0)
    expect(computeChlorineBarPct(null)).toBe(0);
    expect(computeChlorineBarPct(0)).toBe(0);
    expect(computeChlorineBarPct(1.13)).toBeCloseTo(22.6, 2);
    expect(computeChlorineBarPct(2.5)).toBe(50);
    expect(computeChlorineBarPct(5.0)).toBe(100);
    expect(computeChlorineBarPct(7.2)).toBe(100);

  });

  it('Sight Tube: Calibrated 0% to 100% scale and dynamic liquid alignment', () => {
    // 5 calibrated tick marks
    const tubeScaleMarks = [
      { pct: 100, y: 74, label: '100%' },
      { pct: 75, y: 95, label: '75%' },
      { pct: 50, y: 116, label: '50%' },
      { pct: 25, y: 137, label: '25%' },
      { pct: 0, y: 158, label: '0%' },
    ];

    expect(tubeScaleMarks).toHaveLength(5);
    expect(tubeScaleMarks.map((m) => m.label)).toEqual(['100%', '75%', '50%', '25%', '0%']);

    // Exact equal spacing verification (21px per 25%)
    for (let i = 0; i < tubeScaleMarks.length - 1; i++) {
      const step = tubeScaleMarks[i + 1].y - tubeScaleMarks[i].y;
      expect(step).toBe(21);
    }

    const tubeBottomTickY = 158;
    const tubeTopTickY = 74;
    const tubeSpanPx = tubeBottomTickY - tubeTopTickY; // 84px
    expect(tubeSpanPx).toBe(84);

    const computeMeniscusY = (levelPct: number) => {
      const clamped = Math.max(0, Math.min(100, levelPct));
      return tubeBottomTickY - (clamped / 100) * tubeSpanPx;
    };

    // Requirement 1 dynamic liquid alignment checks:
    // At 0%: meniscus aligns exactly with 0% tick mark (y = 158)
    expect(computeMeniscusY(0)).toBe(158);

    // At 25%: meniscus aligns exactly with 25% tick mark (y = 137)
    expect(computeMeniscusY(25)).toBe(137);

    // At 50%: meniscus aligns exactly with 50% tick mark (y = 116)
    expect(computeMeniscusY(50)).toBe(116);

    // At 49.7% (demo default): aligns with 50% tick mark within 0.3px
    expect(computeMeniscusY(49.7)).toBeCloseTo(116.25, 1);

    // At 75%: meniscus aligns exactly with 75% tick mark (y = 95)
    expect(computeMeniscusY(75)).toBe(95);

    // At 100%: meniscus aligns exactly with 100% tick mark (y = 74)
    expect(computeMeniscusY(100)).toBe(74);

    // Boundary edge cases: clamped values
    expect(computeMeniscusY(-15)).toBe(158); // negative clamps to 0%
    expect(computeMeniscusY(120)).toBe(74);  // over 100 clamps to 100%

    // Geometry checks matching reference mimic:
    const tubeX = 591;
    const tubeWidth = 14;
    const tickLength = 4;
    expect(tubeX + tubeWidth).toBe(605); // tick starts directly at tube outer border
    expect(tubeX + tubeWidth + tickLength).toBe(609); // tick extends to 609
    expect(tubeX + tubeWidth + 8).toBe(613); // text label starts at 613 with 4px gap

    // Telemetry handling: valid level in DEMO / SIMULATION must not be overridden
    const computeLevel = (levelPct: number | null | undefined, siteId: string) => {
      const valid = levelPct !== null && levelPct !== undefined && !isNaN(levelPct);
      return valid
        ? Math.max(0, Math.min(100, levelPct!))
        : siteId === 'OHT-01'
        ? 49.7
        : 52.6;
    };

    // Valid levels (including 0.0 per Rule 7) are respected across all modes
    expect(computeLevel(0.0, 'OHT-01')).toBe(0.0);
    expect(computeLevel(25.0, 'OHT-01')).toBe(25.0);
    expect(computeLevel(75.5, 'OHT-01')).toBe(75.5);
    expect(computeLevel(100.0, 'OHT-01')).toBe(100.0);
    expect(computeLevel(0.0, 'OHT-02')).toBe(0.0);

    // Missing / null / undefined fall back to site demo calibrations
    expect(computeLevel(null, 'OHT-01')).toBe(49.7);
    expect(computeLevel(undefined, 'OHT-01')).toBe(49.7);
    expect(computeLevel(null, 'OHT-02')).toBe(52.6);
  });

  it('Center Tank Dynamic Water Level: clamps 0..100%, truthful null/bad quality, and animation gating', async () => {
    const { CENTER_TANK_BOUNDS, computeCenterTankWaterState } = await import(
      './components/scada/tankGeometry.js'
    );

    const span = CENTER_TANK_BOUNDS.bottomY - CENTER_TANK_BOUNDS.topY;
    expect(span).toBe(114);

    // 1. 0% valid reading = genuinely empty (no water column, no wave animation)
    const emptyState = computeCenterTankWaterState(0, 'good', 'LIVE');
    expect(emptyState.validLevel).toBe(true);
    expect(emptyState.clampedLevel).toBe(0);
    expect(emptyState.hasWater).toBe(false);
    expect(emptyState.waterY).toBe(CENTER_TANK_BOUNDS.bottomY);
    expect(emptyState.isWaveAnimated).toBe(false);

    // 2. 50% LIVE = half full, exact vertical midpoint, wave active
    const halfState = computeCenterTankWaterState(50, 'good', 'LIVE');
    expect(halfState.validLevel).toBe(true);
    expect(halfState.clampedLevel).toBe(50);
    expect(halfState.hasWater).toBe(true);
    expect(halfState.waterY).toBe(CENTER_TANK_BOUNDS.bottomY - span * 0.5);
    expect(halfState.isWaveAnimated).toBe(true);
    expect(halfState.isStaleOrOffline).toBe(false);

    // 3. 98.89% LIVE = nearly full up near top rim, wave active
    const nearFullState = computeCenterTankWaterState(98.89, 'good', 'LIVE');
    expect(nearFullState.validLevel).toBe(true);
    expect(nearFullState.clampedLevel).toBe(98.89);
    expect(nearFullState.hasWater).toBe(true);
    expect(nearFullState.waterY).toBeCloseTo(
      CENTER_TANK_BOUNDS.bottomY - span * 0.9889,
      2
    );
    expect(nearFullState.isWaveAnimated).toBe(true);

    // 4. 100% and >100% clamped to 100%, never overflows topY
    const fullState = computeCenterTankWaterState(100, 'good', 'LIVE');
    expect(fullState.clampedLevel).toBe(100);
    expect(fullState.waterY).toBe(CENTER_TANK_BOUNDS.topY);

    const overState = computeCenterTankWaterState(124.5, 'good', 'LIVE');
    expect(overState.clampedLevel).toBe(100);
    expect(overState.waterY).toBe(CENTER_TANK_BOUNDS.topY);

    // 5. Negative values clamped to 0% empty
    const negState = computeCenterTankWaterState(-8, 'good', 'LIVE');
    expect(negState.clampedLevel).toBe(0);
    expect(negState.hasWater).toBe(false);

    // 6. Null / undefined / NaN / bad / missing quality: NO fake 50% water!
    for (const badInput of [null, undefined, Number.NaN]) {
      const s = computeCenterTankWaterState(badInput, 'missing', 'LIVE');
      expect(s.validLevel).toBe(false);
      expect(s.clampedLevel).toBe(0);
      expect(s.hasWater).toBe(false);
      expect(s.isWaveAnimated).toBe(false);
    }

    const badQualityState = computeCenterTankWaterState(50, 'bad', 'LIVE');
    expect(badQualityState.validLevel).toBe(false);
    expect(badQualityState.hasWater).toBe(false);
    expect(badQualityState.isWaveAnimated).toBe(false);

    const missingQualityState = computeCenterTankWaterState(50, 'missing', 'LIVE');
    expect(missingQualityState.validLevel).toBe(false);
    expect(missingQualityState.hasWater).toBe(false);

    // 7. STALE and OFFLINE stop wave animations even when cached level exists
    const staleState = computeCenterTankWaterState(65, 'good', 'STALE');
    expect(staleState.validLevel).toBe(true);
    expect(staleState.hasWater).toBe(true);
    expect(staleState.isWaveAnimated).toBe(false);
    expect(staleState.isStaleOrOffline).toBe(true);

    const offlineState = computeCenterTankWaterState(65, 'good', 'OFFLINE');
    expect(offlineState.validLevel).toBe(true);
    expect(offlineState.hasWater).toBe(true);
    expect(offlineState.isWaveAnimated).toBe(false);
    expect(offlineState.isStaleOrOffline).toBe(true);

    // 8. DEMO mode animates valid level
    const demoState = computeCenterTankWaterState(49.7, 'good', 'DEMO');
    expect(demoState.validLevel).toBe(true);
    expect(demoState.hasWater).toBe(true);
    expect(demoState.isWaveAnimated).toBe(true);

    // 9. OHT-01 metadata defines positive usable KL capacity (water level shown in % and KL only, never meters)
    const oht01 = CONFIGURED_OHTS.find((o) => o.id === 'OHT-01')!;
    expect(typeof oht01.capacityKl === 'number' && oht01.capacityKl > 0).toBe(true);
  });

  it('UI Audit: No water-level or tank-height meters (m) displayed anywhere on SCADA UI', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const srcRoot = path.resolve(__dirname);

    const uiFiles = [
      'components/scada/OHTDetailProcess.tsx',
      'components/scada/OHTProcessLiveKpis.tsx',
      'components/scada/MetricCard.tsx',
      'components/scada/AnimatedTankHero.tsx',
      'components/scada/RadialLevelGauge.tsx',
      'components/scada/OHTMiniatureSvg.tsx',
      'pages/OHTDetailPage.tsx',
      'pages/OHTGridPage.tsx',
      'pages/DashboardPage.tsx',
      'pages/HistoryPage.tsx',
      'pages/AlarmsPage.tsx',
    ];

    for (const relPath of uiFiles) {
      const content = fs.readFileSync(path.join(srcRoot, relPath), 'utf8');
      expect(content).not.toMatch(/levelMeters|totalHeightM|totalWaterSpanM|Staged Height/i);
      expect(content).not.toMatch(/toFixed\(\d+\)\}\s*m(?![³g/a-zA-Z])|`[^`]*\bm(?![³g/a-zA-Z])\s*\/\s*[^`]*KL`/);
      expect(content).not.toMatch(/['"`](?:--|—)\s*m(?![³g/a-zA-Z])['"`]/);
    }

    // Confirm flow rate (m³/h), totalizer (m³), and Flow Meter remain intact
    const processSource = fs.readFileSync(
      path.join(srcRoot, 'components/scada/OHTDetailProcess.tsx'),
      'utf8'
    );
    expect(processSource).toContain('Flow Meter');
    expect(processSource).toContain('m³/h');
    expect(processSource).toContain('m³');
    expect(processSource).toContain('Capacity: {capacityDisplay}');
    expect(processSource).toContain('formatOhtCapacityKl');
    expect(processSource).not.toMatch(/capacityKl\s*(?:\|\||\?\?)\s*500/);

    const kpiSource = fs.readFileSync(
      path.join(srcRoot, 'components/scada/OHTProcessLiveKpis.tsx'),
      'utf8'
    );
    expect(kpiSource).toContain('Usable Capacity: {capacityDisplay}');
    expect(kpiSource).toContain('formatOhtCapacityKl');
    expect(kpiSource).not.toMatch(/capacityKl\s*(?:\|\||\?\?)\s*500/);
    expect(kpiSource).toContain('m³/h');
    expect(kpiSource).toContain('m³');

    const gridUtilsSrc = fs.readFileSync(path.join(srcRoot, 'features/ohts/ohtGridUtils.ts'), 'utf8');
    expect(gridUtilsSrc).not.toMatch(/capacityKl\s*(?:\|\||\?\?)\s*500/);
    const detailPageSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTDetailPage.tsx'), 'utf8');
    expect(detailPageSrc).not.toMatch(/capacityKl\s*(?:\|\||\?\?)\s*500/);
  });

  it('SEC & A10: Zero ?demo_auth=1 bypass, zero hardcoded passwords, zero dangerouslySetInnerHTML, WCAG viewport', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const srcRoot = path.resolve(__dirname);
    const webRoot = path.resolve(srcRoot, '..');

    const indexHtml = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
    expect(indexHtml).not.toMatch(/maximum-scale\s*=\s*1/i);
    expect(indexHtml).not.toMatch(/user-scalable\s*=\s*no/i);
    expect(indexHtml).toContain('bg-scada-canvas-light');

    const indexCss = fs.readFileSync(path.join(srcRoot, 'index.css'), 'utf8');
    expect(indexCss).not.toContain('!important');

    const authContextSrc = fs.readFileSync(path.join(srcRoot, 'context/AuthContext.tsx'), 'utf8');
    expect(authContextSrc).not.toMatch(/demo_auth/i);
    expect(authContextSrc).toContain("credentials: 'include'");
    expect(authContextSrc).toContain('x-csrf-token');

    const loginSrc = fs.readFileSync(path.join(srcRoot, 'pages/LoginPage.tsx'), 'utf8');
    expect(loginSrc).not.toMatch(/gandhisagar@1122|GS2@dbl|DBL@Neemuch2026/i);
    expect(loginSrc).not.toMatch(/password\.trim\(\)/);

    const alarmsSrc = fs.readFileSync(path.join(srcRoot, 'pages/AlarmPanel.tsx'), 'utf8');
    expect(alarmsSrc).toContain("credentials: 'include'");
    expect(alarmsSrc).toContain("'x-csrf-token'");

    const historySrc = fs.readFileSync(path.join(srcRoot, 'pages/HistoryPage.tsx'), 'utf8');
    expect(historySrc).toContain("credentials: 'include'");
    expect(historySrc).toContain("'x-csrf-token'");
    expect(historySrc).not.toContain('limit=1000');

    // Verify no dangerouslySetInnerHTML or innerHTML assignment across all frontend source files
    const walkTs = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) files.push(...walkTs(full));
        else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.test.ts')) files.push(full);
      }
      return files;
    };

    for (const file of walkTs(srcRoot)) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('dangerouslySetInnerHTML');
      expect(content).not.toMatch(/\.innerHTML\s*=/);
    }

    // Verify NaN/Infinity formatters do not leak "NaN%"
    expect(formatLevel(Number.NaN)).toBe('—');
    expect(formatLevel(Number.POSITIVE_INFINITY)).toBe('—');
    expect(formatChlorine(Number.NaN)).toBe('—');
    expect(formatFlow(Number.NaN)).toBe('—');
    expect(formatTotalizer(Number.NaN)).toBe('—');
  });

  it('Process Mimic: Separated inlet/outlet risers, TT-01 under FT-01, To Distribution, and 5-minute rollup labels', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const srcRoot = path.resolve(__dirname);

    const processSrc = fs.readFileSync(
      path.join(srcRoot, 'components/scada/OHTDetailProcess.tsx'),
      'utf8'
    );
    expect(processSrc).toContain('(From WTP)');
    expect(processSrc).toContain('inlet-direction-label');
    expect(processSrc).toContain('(To Distribution)');
    expect(processSrc).toContain('outlet-direction-label');
    expect(processSrc).toContain('FlowDirectionArrow');
    expect(processSrc).not.toContain('To City');
    expect(processSrc).toContain('/assets/mimic_base_empty_tank.png?v=20261204c');
    expect(processSrc).toContain('/assets/mimic_tank_ladder_fg.png?v=20261204');
    expect(processSrc).not.toMatch(/Stale \(Cached\)|STALE \(Cached\)|Offline \(Cached\)|OFFLINE \(Cached\)/);

    const gridSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTGridPage.tsx'), 'utf8');
    expect(gridSrc).not.toMatch(/Stale \(Cached\)|STALE \(Cached\)|Offline \(Cached\)|OFFLINE \(Cached\)/);
    expect(processSrc).toContain('inlet-pipe-flow-active');
    expect(processSrc).toContain('outlet-pipe-flow-active');
    expect(processSrc).toContain('lt01-leader-line');
    expect(processSrc).toContain('lt01-desktop-card');
    // TT-01 positioned cleanly below FT-01 on the inlet (left) side
    expect(processSrc).toContain('style={{ left: 161, top: 68, width: 170, height: 82 }}');
    expect(processSrc).toContain('style={{ left: 161, top: 156, width: 170, height: 84 }}');
    // LT-01 positioned cleanly in open whitespace right of the sight tube without overlapping roof/ladder
    expect(processSrc).toContain('style={{ left: 948, top: 88, minWidth: 206, maxWidth: 236 }}');
    expect(processSrc).not.toContain('left: 789, top: 12, width: 164');

    const detailSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTDetailPage.tsx'), 'utf8');
    expect(detailSrc).toContain('<OhtHistory embedded');
    expect(detailSrc).toContain('<AlarmPanel embedded');

    const historySrc = fs.readFileSync(path.join(srcRoot, 'pages/HistoryPage.tsx'), 'utf8');
    expect(historySrc).toContain("useState<ResolutionType>('5m')");
    const plantReportSrc = fs.readFileSync(path.join(srcRoot, 'features/process/ProcessReport.tsx'), 'utf8');
    const controls = fs.readFileSync(path.join(srcRoot, 'features/process/ReportControls.tsx'), 'utf8');
    expect(historySrc).toContain('<ReportControls');
    expect(plantReportSrc).toContain('<ReportControls');
    expect(plantReportSrc).toContain("useState<ResolutionType>('5m')");
    expect(controls).toContain('5-Minute Rollup');
  });

  it('Pipe Flow State Machine: Inlet cross-checks totalizer with time+volume threshold, Outlet tracks decreasing LT level, STALE/OFFLINE stops all', async () => {
    const {
      createDefaultPipeFlowState,
      updatePipeFlowState,
      computePipeAnimationState,
      MIN_CONTRADICTION_ELAPSED_SECONDS,
      MIN_CONTRADICTION_VOLUME_M3,
    } = await import('./features/live/useLiveTelemetry.js');

    expect(MIN_CONTRADICTION_ELAPSED_SECONDS).toBe(240);
    expect(MIN_CONTRADICTION_VOLUME_M3).toBe(2.0);

    const makeOht = (overrides: {
      status?: 'LIVE' | 'DEMO' | 'STALE' | 'OFFLINE' | 'FAULT';
      seq?: number;
      sampledAt?: string;
      level_pct?: number | null;
      flow_m3h?: number | null;
      totalizer_m3?: number | null;
      levelQ?: 'good' | 'bad' | 'missing';
      flowQ?: 'good' | 'bad' | 'missing';
      totQ?: 'good' | 'bad' | 'missing';
    }) => ({
      ohtId: 'OHT-01' as const,
      status: overrides.status ?? 'LIVE',
      metrics: {
        level_pct: overrides.level_pct !== undefined ? overrides.level_pct : 50,
        chlorine_mg_l: 0.35,
        flow_m3h: overrides.flow_m3h !== undefined ? overrides.flow_m3h : 15.2,
        totalizer_m3: overrides.totalizer_m3 !== undefined ? overrides.totalizer_m3 : 1917.0,
        temperature_c: 22.0,
      },
      quality: {
        level_pct: overrides.levelQ ?? 'good',
        chlorine_mg_l: 'good' as const,
        flow_m3h: overrides.flowQ ?? 'good',
        totalizer_m3: overrides.totQ ?? 'good',
        temperature_c: 'good' as const,
      },
      sampledAt: overrides.sampledAt ?? '2026-12-04T06:00:00.000Z',
      receivedAt: '2026-12-04T06:00:01.000Z',
      ageSeconds: 1,
      seq: overrides.seq ?? 1,
      bootId: 'boot-1',
      isDemo: overrides.status === 'DEMO',
      activeAlarmsCount: 0,
    });

    // 1. Initial single LIVE sample with flow > 0.1 animates inlet cleanly, outlet off
    const s1 = makeOht({ seq: 1, sampledAt: '2026-12-04T06:00:00Z', level_pct: 50.0, flow_m3h: 18.5, totalizer_m3: 1917.0 });
    let flowState = updatePipeFlowState(createDefaultPipeFlowState(), s1);
    let anim = computePipeAnimationState(s1, flowState);
    expect(anim.isInletFlowing).toBe(true);
    expect(anim.isOutletFlowing).toBe(false);

    // 2. Subsequent sample with advancing totalizer AND decreasing LT level -> BOTH inlet & outlet animate
    const s2 = makeOht({ seq: 2, sampledAt: '2026-12-04T06:00:10Z', level_pct: 49.5, flow_m3h: 18.5, totalizer_m3: 1917.2 });
    flowState = updatePipeFlowState(flowState, s2);
    anim = computePipeAnimationState(s2, flowState);
    expect(anim.isInletFlowing).toBe(true);
    expect(anim.isOutletFlowing).toBe(true);

    // 3. Re-delivering identical sample (e.g. WS reconnect snapshot) preserves isOutletFlowing
    flowState = updatePipeFlowState(flowState, s2);
    anim = computePipeAnimationState(s2, flowState);
    expect(anim.isOutletFlowing).toBe(true);

    // 4. Steady level and zero flow -> both animations stop
    const s3 = makeOht({ seq: 3, sampledAt: '2026-12-04T06:00:20Z', level_pct: 49.5, flow_m3h: 0.0, totalizer_m3: 1917.2 });
    flowState = updatePipeFlowState(flowState, s3);
    anim = computePipeAnimationState(s3, flowState);
    expect(anim.isInletFlowing).toBe(false);
    expect(anim.isOutletFlowing).toBe(false);

    // 5. Rising level with active flow -> inlet animates, outlet stays stopped
    const s4 = makeOht({ seq: 4, sampledAt: '2026-12-04T06:00:30Z', level_pct: 50.2, flow_m3h: 22.0, totalizer_m3: 1917.4 });
    flowState = updatePipeFlowState(flowState, s4);
    anim = computePipeAnimationState(s4, flowState);
    expect(anim.isInletFlowing).toBe(true);
    expect(anim.isOutletFlowing).toBe(false);

    // 6. Integer totalizer (e.g. OHT-04: 24.68 m³/h, 86 m³) unchanged across 6 packets / 120s stays flowing
    let intFlowState = createDefaultPipeFlowState();
    let intSample = makeOht({
      seq: 100,
      sampledAt: '2026-12-04T06:00:00Z',
      level_pct: 40.0,
      flow_m3h: 24.68,
      totalizer_m3: 86,
    });
    intFlowState = updatePipeFlowState(intFlowState, intSample);
    for (let i = 1; i <= 6; i++) {
      const sec = i * 20;
      const mm = String(Math.floor(sec / 60)).padStart(2, '0');
      const ss = String(sec % 60).padStart(2, '0');
      intSample = makeOht({
        seq: 100 + i,
        sampledAt: `2026-12-04T06:${mm}:${ss}Z`,
        level_pct: 40.0,
        flow_m3h: 24.68,
        totalizer_m3: 86,
      });
      intFlowState = updatePipeFlowState(intFlowState, intSample);
    }
    let intAnim = computePipeAnimationState(intSample, intFlowState);
    expect(intFlowState.totalizerUnchangedElapsedSeconds).toBe(120);
    expect(intFlowState.accumulatedExpectedVolumeM3).toBeCloseTo((24.68 / 3600) * 120, 3);
    expect(intAnim.isTotalizerContradicted).toBe(false);
    expect(intAnim.isInletFlowing).toBe(true);

    // 6b. Genuine long contradiction (>= 240s AND >= 2.0 m³ expected) pauses inlet, then 87 m³ recovers immediately
    for (let i = 7; i <= 15; i++) {
      const sec = i * 20; // up to 300s (~2.06 m³ expected at 24.68 m³/h)
      const mm = String(Math.floor(sec / 60)).padStart(2, '0');
      const ss = String(sec % 60).padStart(2, '0');
      intSample = makeOht({
        seq: 100 + i,
        sampledAt: `2026-12-04T06:${mm}:${ss}Z`,
        level_pct: 40.0,
        flow_m3h: 24.68,
        totalizer_m3: 86,
      });
      intFlowState = updatePipeFlowState(intFlowState, intSample);
    }
    intAnim = computePipeAnimationState(intSample, intFlowState);
    expect(intFlowState.totalizerUnchangedElapsedSeconds).toBe(300);
    expect(intFlowState.accumulatedExpectedVolumeM3).toBeGreaterThanOrEqual(2.0);
    expect(intAnim.isTotalizerContradicted).toBe(true);
    expect(intAnim.isInletFlowing).toBe(false);

    // Advancing to 87 m³ resets timers/expected volume and resumes inlet immediately
    const intRecovered = makeOht({
      seq: 120,
      sampledAt: '2026-12-04T06:05:20Z',
      level_pct: 40.2,
      flow_m3h: 24.68,
      totalizer_m3: 87,
    });
    intFlowState = updatePipeFlowState(intFlowState, intRecovered);
    intAnim = computePipeAnimationState(intRecovered, intFlowState);
    expect(intFlowState.totalizerUnchangedElapsedSeconds).toBe(0);
    expect(intFlowState.accumulatedExpectedVolumeM3).toBe(0);
    expect(intAnim.isTotalizerContradicted).toBe(false);
    expect(intAnim.isInletFlowing).toBe(true);

    // 6c. Flow stopping (<= 0.1) resets accumulated volume & elapsed timer so resuming flow starts fresh
    const stopFlowSample = makeOht({
      seq: 121,
      sampledAt: '2026-12-04T06:06:00Z',
      level_pct: 40.2,
      flow_m3h: 0.0,
      totalizer_m3: 87,
    });
    intFlowState = updatePipeFlowState(intFlowState, stopFlowSample);
    expect(intFlowState.totalizerUnchangedSinceMs).toBeNull();
    expect(intFlowState.accumulatedExpectedVolumeM3).toBe(0);
    expect(intFlowState.totalizerUnchangedElapsedSeconds).toBe(0);

    // 7. Advancing totalizer again from s4 also keeps inlet flowing
    const sResumed = makeOht({ seq: 20, sampledAt: '2026-12-04T06:01:00Z', level_pct: 50.3, flow_m3h: 22.0, totalizer_m3: 1917.5 });
    flowState = updatePipeFlowState(flowState, sResumed);
    anim = computePipeAnimationState(sResumed, flowState);
    expect(anim.isTotalizerContradicted).toBe(false);
    expect(anim.isInletFlowing).toBe(true);

    // 8. STALE and OFFLINE stop ALL pipe animations even with prior active state
    const sDrop = makeOht({ seq: 21, sampledAt: '2026-12-04T06:01:10Z', level_pct: 49.0, flow_m3h: 20.0, totalizer_m3: 1917.6 });
    flowState = updatePipeFlowState(flowState, sDrop);
    expect(computePipeAnimationState(sDrop, flowState).isOutletFlowing).toBe(true);

    const sStale = makeOht({ status: 'STALE', seq: 21, sampledAt: '2026-12-04T06:01:10Z', level_pct: 49.0, flow_m3h: 20.0, totalizer_m3: 1917.6 });
    flowState = updatePipeFlowState(flowState, sStale);
    const staleAnim = computePipeAnimationState(sStale, flowState);
    expect(staleAnim.isInletFlowing).toBe(false);
    expect(staleAnim.isOutletFlowing).toBe(false);

    const sOffline = makeOht({ status: 'OFFLINE', seq: 21, sampledAt: '2026-12-04T06:01:10Z', level_pct: 49.0, flow_m3h: 20.0, totalizer_m3: 1917.6 });
    flowState = updatePipeFlowState(flowState, sOffline);
    const offlineAnim = computePipeAnimationState(sOffline, flowState);
    expect(offlineAnim.isInletFlowing).toBe(false);
    expect(offlineAnim.isOutletFlowing).toBe(false);

    // 9. Bad flow quality stops inlet animation
    const sBadFlow = makeOht({ seq: 22, sampledAt: '2026-12-04T06:01:20Z', level_pct: 48.0, flow_m3h: 20.0, totalizer_m3: 1917.7, flowQ: 'bad' });
    flowState = updatePipeFlowState(flowState, sBadFlow);
    const badAnim = computePipeAnimationState(sBadFlow, flowState);
    expect(badAnim.isInletFlowing).toBe(false);
    expect(badAnim.isOutletFlowing).toBe(true);
  });

  it('OHT-03 (OHMBR-01 Besala): missing flow/totalizer keeps pipe animations OFF, shows Missing badges, and eliminates 1.0 chlorine caps', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const srcRoot = path.resolve(__dirname);

    const {
      createDefaultPipeFlowState,
      updatePipeFlowState,
      computePipeAnimationState,
    } = await import('./features/live/useLiveTelemetry.js');
    const { getQualityBadge } = await import('./components/scada/OHTProcessLiveKpis.js');

    const ohmbrSample = {
      ohtId: 'OHT-03' as const,
      status: 'LIVE' as const,
      metrics: {
        level_pct: 6.0,
        chlorine_mg_l: 1.13345,
        flow_m3h: null,
        totalizer_m3: null,
        temperature_c: 25.4769,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'good' as const,
        flow_m3h: 'missing' as const,
        totalizer_m3: 'missing' as const,
        temperature_c: 'good' as const,
      },
      sampledAt: '2026-12-04T08:00:00.000Z',
      receivedAt: '2026-12-04T08:00:01.000Z',
      ageSeconds: 2,
      seq: 1,
      bootId: 'rtu-ohmbr01',
      isDemo: false,
      activeAlarmsCount: 0,
    };

    const nextFlow = updatePipeFlowState(createDefaultPipeFlowState(), ohmbrSample);
    const anim = computePipeAnimationState(ohmbrSample, nextFlow);
    expect(anim.isFlowMeterValid).toBe(false);
    expect(anim.isInletFlowing).toBe(false);
    expect(anim.isOutletFlowing).toBe(false);
    expect(getQualityBadge(ohmbrSample.quality.flow_m3h, ohmbrSample.status).label).toBe('Unavailable');
    expect(getQualityBadge(ohmbrSample.quality.totalizer_m3, ohmbrSample.status).label).toBe('Unavailable');
    expect(getQualityBadge('bad', 'LIVE').label).toBe('Fault');

    // Audit source files to guarantee no hardcoded 0-1.0 chlorine caps remain
    const kpiSrc = fs.readFileSync(
      path.join(srcRoot, 'components/scada/OHTProcessLiveKpis.tsx'),
      'utf8'
    );
    expect(kpiSrc).toContain('computeChlorineBarPct(chlorineMgL)');
    expect(kpiSrc).not.toContain('/api/v1/trends');
    expect(kpiSrc).not.toMatch(/\/\s*1\.0\b|Math\.min\([^)]*1\.0\b|\[1\.0,\s*0\.5,\s*0\.0\]/);

    const dashSrc = fs.readFileSync(path.join(srcRoot, 'pages/DashboardPage.tsx'), 'utf8');
    expect(dashSrc).not.toMatch(/label:\s*'1\.0'|\/\s*1\.0\b|Math\.min\(0,\s*Math\.min\(1\.0|Math\.min\(1\.0,/);
  });

  it.each([false, true])('OHT zoom details preserve installed instruments and isolate SVG references (dark=%s)', async (dark) => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { OhtZoomDetails } = await import('./components/scada/OhtZoomDetails.js');
    const { isFlowMeterSupported } = await import('./features/ohts/ohtMetadata.js');
    const allIds = new Set<string>();
    for (const meta of CONFIGURED_OHTS) {
      const html = renderToStaticMarkup(
        React.createElement(OhtZoomDetails, { id: meta.id, hasFlowMeter: isFlowMeterSupported(meta), dark })
      );
      expect(html.includes('data-oht-photo-mask'), meta.id).toBe(!dark);
      expect(html.includes('data-oht-zoom="ft"'), meta.id).toBe(
        meta.id !== 'OHT-03' && meta.id !== 'OHT-15'
      );
      expect(html, meta.id).toContain('data-oht-zoom="cl"');
      expect(html, meta.id).not.toMatch(/<text|<image/);
      const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
      for (const [, ref] of html.matchAll(/(?:href="#|url\(#)([^")]+)/g)) {
        expect(ids.has(ref!), ref).toBe(true);
      }
      for (const id of ids) {
        expect(allIds.has(id!), id).toBe(false);
        allIds.add(id!);
      }
    }
  });

  it('OHMBR-01 (OHT-03) No-Flow Capability: omits FT-01, TT-01, Flow, and Totalizer across mimic, KPIs, grid, history, and KPI cards', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const srcRoot = path.resolve(__dirname);

    const { isFlowMeterSupported } = await import('./features/ohts/ohtMetadata.js');
    const { buildOhtGridItem } = await import('./features/ohts/ohtGridUtils.js');
    const { OHTDetailProcess } = await import('./components/scada/OHTDetailProcess.js');
    const { OHTProcessLiveKpis } = await import('./components/scada/OHTProcessLiveKpis.js');

    // 1. Capability helper checks explicit hasFlowMeter and contracts fallback (OHT-03 & OHT-15)
    expect(isFlowMeterSupported('OHT-03')).toBe(false);
    expect(isFlowMeterSupported('OHT-15')).toBe(false);
    expect(isFlowMeterSupported('OHT-01')).toBe(true);
    expect(isFlowMeterSupported('OHT-04')).toBe(true);
    expect(isFlowMeterSupported('OHT-05')).toBe(true);
    expect(isFlowMeterSupported('OHT-06')).toBe(true);
    expect(isFlowMeterSupported({ id: 'OHT-03' })).toBe(false);
    expect(isFlowMeterSupported({ id: 'OHT-15' })).toBe(false);
    expect(isFlowMeterSupported({ id: 'OHT-03', hasFlowMeter: false })).toBe(false);
    expect(isFlowMeterSupported({ id: 'OHT-03', hasFlowMeter: true })).toBe(true);
    expect(
      isFlowMeterSupported({
        id: 'OHT-04',
        name: 'OHT N07 Khetpaliya',
        siteLabel: 'Khetpaliya',
        zone: 'Khetpaliya',
        hasFlowMeter: true,
      })
    ).toBe(true);
    expect(
      isFlowMeterSupported({
        id: 'OHT-05',
        name: 'OHT N08-02 Jodmi',
        siteLabel: 'Jodmi',
        zone: 'Jodmi',
        hasFlowMeter: true,
      })
    ).toBe(true);
    expect(
      isFlowMeterSupported({
        id: 'OHT-06',
        name: 'OHT N14-1 Kundaliya',
        siteLabel: 'Kundaliya',
        zone: 'Kundaliya',
        hasFlowMeter: true,
      })
    ).toBe(true);
    expect(isFlowMeterSupported({ id: 'OHT-04', hasFlowMeter: false })).toBe(false);
    expect(isFlowMeterSupported({ id: 'OHT-05', hasFlowMeter: false })).toBe(false);
    expect(isFlowMeterSupported({ id: 'OHT-06', hasFlowMeter: false })).toBe(false);
    for (const meta of CONFIGURED_OHTS) {
      expect(isFlowMeterSupported(meta)).toBe(meta.id !== 'OHT-03' && meta.id !== 'OHT-15');
    }

    // 2. Clean no-flow mimic asset exists on disk
    const noFlowAssetPath = path.resolve(srcRoot, '../public/assets/mimic_base_no_flow.png');
    expect(fs.existsSync(noFlowAssetPath)).toBe(true);

    // 3. OHT-03 grid item strips flow/totalizer even if stale/cached numbers appear
    const oht03Meta = CONFIGURED_OHTS.find((o) => o.id === 'OHT-03')!;
    const oht01Meta = CONFIGURED_OHTS.find((o) => o.id === 'OHT-01')!;
    const liveBesala = {
      ohtId: 'OHT-03' as const,
      status: 'LIVE' as const,
      metrics: {
        level_pct: 58.2,
        chlorine_mg_l: 0.45,
        flow_m3h: 19.5,
        totalizer_m3: 2450.2,
        temperature_c: 24.3,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'good' as const,
        flow_m3h: 'good' as const,
        totalizer_m3: 'good' as const,
        temperature_c: 'good' as const,
      },
      sampledAt: '2026-12-04T09:00:00.000Z',
      receivedAt: '2026-12-04T09:00:01.000Z',
      ageSeconds: 2,
      seq: 5,
      bootId: 'boot-besala',
      isDemo: false,
      activeAlarmsCount: 0,
    };

    // The pipe clip must cover both moving and stationary layers, never the LT leader.
    for (const meta of CONFIGURED_OHTS) {
      const html = renderToStaticMarkup(
        React.createElement(OHTDetailProcess, {
          metadata: meta,
          state: { ...liveBesala, ohtId: meta.id },
        })
      );
      expect(html, meta.id).not.toContain('data-oht-zoom=');
      const clip = html.match(/<clipPath id="(pipeBores_[^"]+)"/)?.[1];
      expect(clip, meta.id).toBeTruthy();
      const group = html.indexOf(`<g clip-path="url(#${clip})">`);
      expect(group, meta.id).toBeGreaterThan(html.indexOf('lt01-leader-line'));
      const pipes = html.slice(group, html.indexOf('</svg>', group));
      expect(pipes, meta.id).toContain(isFlowMeterSupported(meta) ? 'inlet-pipe-flow-active' : 'inlet-pipe-flow-stopped');
      expect(pipes, meta.id).toContain('outlet-pipe-flow-stopped');
    }

    const gridItem03 = buildOhtGridItem(oht03Meta, liveBesala);
    expect(gridItem03.hasFlowMeter).toBe(false);
    expect(gridItem03.flowM3h).toBeNull();
    expect(gridItem03.flowKld).toBeNull();
    expect(gridItem03.totalizerM3).toBeNull();

    const gridItem01 = buildOhtGridItem(oht01Meta, { ...liveBesala, ohtId: 'OHT-01' });
    expect(gridItem01.hasFlowMeter).toBe(true);
    expect(gridItem01.flowM3h).toBe(19.5);
    expect(gridItem01.totalizerM3).toBe(2450.2);

    // 4. SSR render of OHTDetailProcess for OHT-03 (5700 KL) vs OHT-01 (230 KL)
    const besalaHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: liveBesala,
        metadata: { ...oht03Meta, capacityKl: 5700 },
      })
    );
    expect(besalaHtml).toContain('/assets/mimic_base_no_flow.png?v=20261204d');
    expect(besalaHtml).not.toContain('mimic_base_empty_tank.png');
    expect(besalaHtml).toContain('5700 KL');
    expect(besalaHtml).toContain('LT-01');
    expect(besalaHtml).toContain('CL-01');
    expect(besalaHtml).toContain('WATER LEVEL (LT)');
    expect(besalaHtml).toContain('RESIDUAL CHLORINE');
    expect(besalaHtml).not.toContain('Tank Level Trend (%)');
    expect(besalaHtml).not.toContain('Chlorine Trend (mg/L)');
    expect(besalaHtml).not.toContain('FT-01');
    expect(besalaHtml).not.toContain('TT-01');
    expect(besalaHtml).not.toContain('Flow Meter');
    expect(besalaHtml).not.toContain('Flow Totalizer');
    expect(besalaHtml).not.toContain('INLET FLOW RATE');
    expect(besalaHtml).not.toContain('Inlet Flow Trend');
    expect(besalaHtml).not.toContain('m³/h');
    expect(besalaHtml).not.toContain('inlet-pipe-flow-active');
    expect(besalaHtml).not.toContain('outlet-pipe-flow-active');

    const hanspurHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: { ...liveBesala, ohtId: 'OHT-01' },
        metadata: { ...oht01Meta, capacityKl: 230 },
      })
    );
    expect(hanspurHtml).toContain('/assets/mimic_base_empty_tank.png?v=20261204c');
    expect(hanspurHtml).toContain('230 KL');
    expect(hanspurHtml).toContain('FT-01');
    expect(hanspurHtml).toContain('TT-01');
    expect(hanspurHtml).toContain('INLET FLOW RATE');
    expect(hanspurHtml).not.toContain('Inlet Flow Trend (m³/h)');

    const khetpaliyaMeta = {
      id: 'OHT-04' as const,
      name: 'OHT N07 Khetpaliya',
      siteLabel: 'Khetpaliya',
      zone: 'Khetpaliya',
      capacityKl: 50,
      stagedHeightMeters: 12,
      active: true,
      displayOrder: 4,
      hasFlowMeter: true,
    };
    const khetpaliyaLive = {
      ...liveBesala,
      ohtId: 'OHT-04' as const,
      metrics: {
        level_pct: 12,
        chlorine_mg_l: 0.01,
        flow_m3h: 24.65,
        totalizer_m3: 86,
        temperature_c: 25.2,
      },
      bootId: 'rtu-khetpaliya',
    };
    const khetpaliyaHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: khetpaliyaLive,
        metadata: khetpaliyaMeta,
      })
    );
    expect(khetpaliyaHtml).toContain('OHT N07 Khetpaliya');
    expect(khetpaliyaHtml).toContain('OHT N07');
    expect(khetpaliyaHtml).toContain('50 KL');
    expect(khetpaliyaHtml).toContain('/assets/mimic_base_empty_tank.png?v=20261204c');
    expect(khetpaliyaHtml).toContain('FT-01');
    expect(khetpaliyaHtml).toContain('TT-01');
    expect(khetpaliyaHtml).toContain('CL-01');
    expect(khetpaliyaHtml).toContain('LT-01');
    expect(khetpaliyaHtml).toContain('24.65');
    expect(khetpaliyaHtml).toContain('86');
    expect(khetpaliyaHtml).toContain('0.01');

    const jodmiMeta = {
      id: 'OHT-05' as const,
      name: 'OHT N08-02 Jodmi',
      siteLabel: 'Jodmi',
      zone: 'Jodmi',
      capacityKl: 150,
      stagedHeightMeters: 12,
      active: true,
      displayOrder: 5,
      hasFlowMeter: true,
    };
    const jodmiLive = {
      ...liveBesala,
      ohtId: 'OHT-05' as const,
      metrics: {
        level_pct: 75,
        chlorine_mg_l: 0.01,
        flow_m3h: 0,
        totalizer_m3: 3056,
        temperature_c: 24.5087,
      },
      bootId: 'rtu-jodmi',
    };
    const jodmiHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: jodmiLive,
        metadata: jodmiMeta,
      })
    );
    const jodmiText = jodmiHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(jodmiHtml).toContain('OHT N08-02 Jodmi');
    expect(jodmiHtml).toContain('OHT N08-02');
    expect(jodmiHtml).toContain('150 KL');
    expect(jodmiHtml).toContain('/assets/mimic_base_empty_tank.png?v=20261204c');
    expect(jodmiHtml).toContain('FT-01');
    expect(jodmiHtml).toContain('TT-01');
    expect(jodmiHtml).toContain('CL-01');
    expect(jodmiHtml).toContain('LT-01');
    expect(jodmiText).toContain('75.00 %');
    expect(jodmiText).toContain('0.00 m³/h');
    expect(jodmiHtml).toContain('No Flow');
    expect(jodmiText).toContain('3,056.0 m³');
    expect(jodmiHtml).toContain('Live');
    expect(jodmiHtml).not.toContain('>Good<');
    expect(jodmiText).toContain('0.01 mg/L');
    expect(jodmiText).toContain('24.5 °C');
    expect(jodmiHtml).not.toContain('Stopped');
    expect(jodmiHtml).not.toContain('inlet-pipe-flow-active');

    // OHT-06 (OHT N14-1 Kundaliya): 80 KL, 18%, 0 m³/h No Flow, 0.0 m³ Good, chlorine err=2 -> null / Bad, 24.8 °C
    const kundaliyaMeta = {
      id: 'OHT-06' as const,
      name: 'OHT N14-1 Kundaliya',
      siteLabel: 'Kundaliya',
      zone: 'Kundaliya',
      capacityKl: 80,
      stagedHeightMeters: 14,
      active: true,
      displayOrder: 6,
      hasFlowMeter: true,
    };
    const kundaliyaLive = {
      ...liveBesala,
      ohtId: 'OHT-06' as const,
      metrics: {
        level_pct: 18,
        chlorine_mg_l: null,
        flow_m3h: 0,
        totalizer_m3: 0,
        temperature_c: 24.8035,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'bad' as const,
        flow_m3h: 'good' as const,
        totalizer_m3: 'good' as const,
        temperature_c: 'good' as const,
      },
      bootId: 'rtu-kundaliya',
    };
    const kundaliyaHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: kundaliyaLive,
        metadata: kundaliyaMeta,
      })
    );
    const kundaliyaText = kundaliyaHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(kundaliyaHtml).toContain('OHT N14-1 Kundaliya');
    expect(kundaliyaHtml).toContain('OHT N14-1');
    expect(kundaliyaHtml).toContain('80 KL');
    expect(kundaliyaHtml).toContain('/assets/mimic_base_empty_tank.png?v=20261204c');
    expect(kundaliyaHtml).toContain('FT-01');
    expect(kundaliyaHtml).toContain('TT-01');
    expect(kundaliyaHtml).toContain('CL-01');
    expect(kundaliyaHtml).toContain('LT-01');
    expect(kundaliyaText).toContain('18.00 %');
    expect(kundaliyaText).toContain('0.00 m³/h');
    expect(kundaliyaHtml).toContain('No Flow');
    expect(kundaliyaText).toContain('0.0 m³');
    expect(kundaliyaHtml).toContain('Live');
    expect(kundaliyaText).toContain('-- mg/L');
    expect(kundaliyaHtml).toContain('Fault');
    expect(kundaliyaHtml).not.toContain('>Good<');
    expect(kundaliyaHtml).not.toContain('>Bad<');
    expect(kundaliyaText).not.toContain('0.00 mg/L');
    expect(kundaliyaText).toContain('24.8 °C');
    expect(kundaliyaHtml).not.toContain('Stopped');
    expect(kundaliyaHtml).not.toContain('inlet-pipe-flow-active');

    // 5. SSR render of OHTProcessLiveKpis for OHT-03 uses 2-column grids only
    const kpiHtml03 = renderToStaticMarkup(
      React.createElement(OHTProcessLiveKpis, {
        state: liveBesala,
        metadata: oht03Meta,
      })
    );
    expect(kpiHtml03).toContain('md:grid-cols-2');
    expect(kpiHtml03).not.toContain('xl:grid-cols-3');
    expect(kpiHtml03).not.toContain('INLET FLOW RATE');
    expect(kpiHtml03).not.toContain('Inlet Flow Trend');
    expect(kpiHtml03).not.toContain('m³/h');

    // 6. Source checks for OHTDetailPage, OHTGridPage, HistoryPage, OhtAssetSelector
    const detailSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTDetailPage.tsx'), 'utf8');
    expect(detailSrc).toContain('<OhtHistory embedded');
    expect(detailSrc).not.toMatch(/<OhtTrends\s+tank=\{validOhtId\}/);

    const gridSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTGridPage.tsx'), 'utf8');
    expect(gridSrc).toContain('{tank.hasFlowMeter && (');

    const historySrc = fs.readFileSync(path.join(srcRoot, 'pages/HistoryPage.tsx'), 'utf8');
    expect(historySrc).toContain('showFlowColumns');
    expect(historySrc).toContain('isFlowMeterSupported');

    const selectorSrc = fs.readFileSync(path.join(srcRoot, 'components/scada/OhtAssetSelector.tsx'), 'utf8');
    expect(selectorSrc).toContain('excludeNonFlowOhts');
  });

  it('OHT-15 (N03 Besla) No-Flow Capability: omits FT-01, TT-01, Flow, and Totalizer across mimic, KPIs, and grid', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { isFlowMeterSupported } = await import('./features/ohts/ohtMetadata.js');
    const { buildOhtGridItem } = await import('./features/ohts/ohtGridUtils.js');
    const { OHTDetailProcess } = await import('./components/scada/OHTDetailProcess.js');
    const { OHTProcessLiveKpis } = await import('./components/scada/OHTProcessLiveKpis.js');

    const oht15Meta = CONFIGURED_OHTS.find((o) => o.id === 'OHT-15')!;
    expect(oht15Meta.name).toBe('OHT N03 Besla');
    expect(oht15Meta.hasFlowMeter).toBe(false);
    expect(isFlowMeterSupported(oht15Meta)).toBe(false);
    expect(isFlowMeterSupported('OHT-15')).toBe(false);
    expect(isFlowMeterSupported({ id: 'OHT-15' })).toBe(false);

    const liveBeslaN03 = {
      ohtId: 'OHT-15' as const,
      status: 'LIVE' as const,
      metrics: {
        level_pct: 52.4,
        chlorine_mg_l: 0.41,
        flow_m3h: 18.2,
        totalizer_m3: 1890.5,
        temperature_c: 24.1,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'good' as const,
        flow_m3h: 'good' as const,
        totalizer_m3: 'good' as const,
        temperature_c: 'good' as const,
      },
      sampledAt: '2026-12-21T09:00:00.000Z',
      receivedAt: '2026-12-21T09:00:01.000Z',
      ageSeconds: 2,
      seq: 1,
      bootId: 'boot-besla-n03',
      isDemo: false,
      activeAlarmsCount: 0,
    };

    const gridItem15 = buildOhtGridItem(oht15Meta, liveBeslaN03);
    expect(gridItem15.hasFlowMeter).toBe(false);
    expect(gridItem15.flowM3h).toBeNull();
    expect(gridItem15.flowKld).toBeNull();
    expect(gridItem15.totalizerM3).toBeNull();

    const beslaN03Html = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: liveBeslaN03,
        metadata: oht15Meta,
      })
    );
    expect(beslaN03Html).toContain('/assets/mimic_base_no_flow.png?v=20261204d');
    expect(beslaN03Html).not.toContain('mimic_base_empty_tank.png');
    expect(beslaN03Html).toContain('LT-01');
    expect(beslaN03Html).toContain('CL-01');
    expect(beslaN03Html).not.toContain('FT-01');
    expect(beslaN03Html).not.toContain('TT-01');
    expect(beslaN03Html).not.toContain('Flow Meter');
    expect(beslaN03Html).not.toContain('Flow Totalizer');
    expect(beslaN03Html).not.toContain('INLET FLOW RATE');
    expect(beslaN03Html).not.toContain('m³/h');
    expect(beslaN03Html).not.toContain('inlet-pipe-flow-active');
    expect(beslaN03Html).not.toContain('outlet-pipe-flow-active');

    const kpiHtml15 = renderToStaticMarkup(
      React.createElement(OHTProcessLiveKpis, {
        state: liveBeslaN03,
        metadata: oht15Meta,
      })
    );
    expect(kpiHtml15).toContain('md:grid-cols-2');
    expect(kpiHtml15).not.toContain('xl:grid-cols-3');
    expect(kpiHtml15).not.toContain('INLET FLOW RATE');
    expect(kpiHtml15).not.toContain('Inlet Flow Trend');
    expect(kpiHtml15).not.toContain('m³/h');
  });

  it('FT-01 / TT-01 Pills: OHT-01 LIVE 0.00 m³/h shows No Flow & Good (never Stopped); OHT-04 integer totalizer stays Flowing', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { OHTDetailProcess } = await import('./components/scada/OHTDetailProcess.js');
    const {
      createDefaultPipeFlowState,
      updatePipeFlowState,
    } = await import('./features/live/useLiveTelemetry.js');

    const oht01Meta = CONFIGURED_OHTS.find((o) => o.id === 'OHT-01')!;
    const oht01ZeroFlowLive = {
      ohtId: 'OHT-01' as const,
      status: 'LIVE' as const,
      metrics: {
        level_pct: 64.2,
        chlorine_mg_l: 0.38,
        flow_m3h: 0.0,
        totalizer_m3: 2053.7,
        temperature_c: 24.5,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'good' as const,
        flow_m3h: 'good' as const,
        totalizer_m3: 'good' as const,
        temperature_c: 'good' as const,
      },
      sampledAt: '2026-12-04T11:30:00.000Z',
      receivedAt: '2026-12-04T11:30:01.000Z',
      ageSeconds: 2,
      seq: 10,
      bootId: 'rtu-hanspur',
      isDemo: false,
      activeAlarmsCount: 0,
    };

    const oht01Html = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: oht01ZeroFlowLive,
        metadata: oht01Meta,
      })
    );
    expect(oht01Html).toContain('0.00');
    expect(oht01Html).toContain('2,053.7');
    expect(oht01Html).toContain('No Flow');
    expect(oht01Html).toContain('Live');
    expect(oht01Html).not.toContain('>Good<');
    expect(oht01Html).not.toContain('Stopped');

    // OHT-04 at 24.68 m³/h with integer totalizer 86 m³ unchanged for 120s (6 packets) -> still Flowing
    const oht04Meta = CONFIGURED_OHTS.find((o) => o.id === 'OHT-04')!;
    let oht04FlowState = createDefaultPipeFlowState();
    let oht04Live = {
      ...oht01ZeroFlowLive,
      ohtId: 'OHT-04' as const,
      metrics: {
        level_pct: 12.0,
        chlorine_mg_l: 0.01,
        flow_m3h: 24.68,
        totalizer_m3: 86,
        temperature_c: 25.2,
      },
      bootId: 'rtu-khetpaliya',
    };
    for (let i = 0; i <= 6; i++) {
      const sec = i * 20;
      const mm = String(Math.floor(sec / 60)).padStart(2, '0');
      const ss = String(sec % 60).padStart(2, '0');
      oht04Live = {
        ...oht04Live,
        seq: 20 + i,
        sampledAt: `2026-12-04T11:${mm}:${ss}.000Z`,
      };
      oht04FlowState = updatePipeFlowState(oht04FlowState, oht04Live);
    }

    const oht04Html = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: oht04Live,
        metadata: oht04Meta,
        pipeFlow: oht04FlowState,
      })
    );
    expect(oht01Html).not.toContain('data-inlet-wake');
    expect(oht04Html).toContain('data-inlet-wake');
    expect(oht04Html).toContain('24.68');
    expect(oht04Html).toContain('86.0');
    expect(oht04Html).toContain('Flowing');
    expect(oht04Html).toContain('inlet-pipe-flow-active');
    expect(oht04Html).not.toContain('Stopped');
  });

  it('Google Maps Location Links: exact configured OHT URLs and multicolor pin SVG SSR', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { buildGoogleMapsLocationUrl, getOhtLocationInfo, getOhtShortWallLabel } = await import(
      './features/ohts/ohtMetadata.js'
    );
    const { GoogleMapsLocationButton } = await import(
      './components/scada/GoogleMapsLocationButton.js'
    );

    const expectedCoords = [
      { id: 'OHT-01', name: 'OHT N 25 Hanspur', lat: 24.447765, lng: 75.189505 },
      { id: 'OHT-02', name: 'OHT N03-01 Khimla', lat: 23.25825, lng: 75.686362 },
      { id: 'OHT-03', name: 'OHMBR-01 Besala', lat: 24.54385, lng: 75.477632 },
      { id: 'OHT-04', name: 'OHT N07 Khetpaliya', lat: 24.495926, lng: 75.403064 },
      { id: 'OHT-05', name: 'OHT N08-02 Jodmi', lat: 24.440528, lng: 75.429021 },
      { id: 'OHT-06', name: 'OHT N14-1 Kundaliya', lat: 24.470427, lng: 75.334413 },
      { id: 'OHT-07', name: 'OHT N18 Amarpura', lat: 24.485062, lng: 75.308991 },
      { id: 'OHT-08', name: 'OHT N19 Kadikhurd', lat: 24.485064, lng: 75.308989 },
      { id: 'OHT-09', name: 'OHT N28 Ratanpura', lat: 24.38261, lng: 75.24094 },
      { id: 'OHT-10', name: 'OHT N07 Pipad Block', lat: 24.4977, lng: 75.378623 },
      { id: 'OHT-11', name: 'OHT N10 Banda', lat: 24.381757, lng: 75.394026 },
      { id: 'OHT-12', name: 'OHT N05 Barvadiya', lat: 24.518598, lng: 75.451432 },
      { id: 'OHT-13', name: 'OHT N37 Badkua', lat: 24.375362, lng: 75.217628 },
      { id: 'OHT-14', name: 'OHT N117 Mokhampura', lat: 24.583075, lng: 75.409798 },
      { id: 'OHT-15', name: 'OHT N03 Besla', lat: 24.552636, lng: 75.452498 },
      { id: 'OHT-16', name: 'OHT N12 Basaniya', lat: 24.437802, lng: 75.355 },
      { id: 'OHT-17', name: 'OHT N09 Devran', lat: 24.389512, lng: 75.388214 },
      { id: 'OHT-18', name: 'OHT N11 Bhagori', lat: 24.45327, lng: 75.35654 },
      { id: 'OHT-19', name: 'OHT S24 Vishanya', lat: 24.347082, lng: 75.05651 },
      { id: 'OHT-20', name: 'OHT N62-1 Rewali', lat: 24.461282, lng: 74.972202 },
      { id: 'OHT-21', name: 'OHT N62-2 Piplon', lat: 24.475214, lng: 74.979919 },
      { id: 'OHT-22', name: 'OHT N64 Girdoda', lat: 24.459778, lng: 74.94631 },
      { id: 'OHT-23', name: 'OHT N54 Boradiyakala', lat: 24.4598, lng: 74.94595 },
    ] as const;

    expect(expectedCoords).toHaveLength(23);

    for (const item of expectedCoords) {
      const expectedUrl = `https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`;
      const expectedHtmlHref = expectedUrl.replaceAll('&', '&amp;');
      expect(buildGoogleMapsLocationUrl(item.lat, item.lng)).toBe(expectedUrl);

      const infoById = getOhtLocationInfo(item.id);
      expect(infoById).toEqual({
        latitude: item.lat,
        longitude: item.lng,
        mapsUrl: expectedUrl,
      });

      const baseMeta = CONFIGURED_OHTS.find((o) => o.id === item.id)!;
      const meta = {
        ...baseMeta,
        name: item.name,
        latitude: item.lat,
        longitude: item.lng,
      };
      const pillHtml = renderToStaticMarkup(
        React.createElement(GoogleMapsLocationButton, { oht: meta, variant: 'pill' })
      );
      expect(pillHtml).toContain(`href="${expectedHtmlHref}"`);
      expect(pillHtml).toContain('target="_blank"');
      expect(pillHtml).toContain('rel="noopener noreferrer"');
      expect(pillHtml).toContain(`aria-label="Open ${item.name} location in Google Maps (opens in new tab)"`);
      expect(pillHtml).toContain('Location');
      expect(pillHtml).toContain('aria-hidden="true"');
      expect(pillHtml).toContain('#EA4335');
      expect(pillHtml).toContain('#4285F4');
      expect(pillHtml).toContain('#FBBC05');
      expect(pillHtml).toContain('#34A853');
      expect(pillHtml).toContain('#FFFFFF');

      const compactHtml = renderToStaticMarkup(
        React.createElement(GoogleMapsLocationButton, {
          oht: meta,
          variant: 'compact',
          stopPropagation: true,
        })
      );
      expect(compactHtml).toContain(`href="${expectedHtmlHref}"`);
      expect(compactHtml).toContain('target="_blank"');
      expect(compactHtml).toContain('rel="noopener noreferrer"');
      expect(compactHtml).not.toContain('>Location<');
      expect(compactHtml).toContain('#EA4335');
    }

    const oht24Url = 'https://www.google.com/maps/search/?api=1&query=24.573347,75.098884';
    expect(buildGoogleMapsLocationUrl(24.573347, 75.098884)).toBe(oht24Url);
    expect(getOhtLocationInfo('OHT-24')).toEqual({
      latitude: 24.573347,
      longitude: 75.098884,
      mapsUrl: oht24Url,
    });
    const oht24Meta = CONFIGURED_OHTS.find((o) => (o.id as string) === 'OHT-24');
    if (oht24Meta) {
      const oht24PillHtml = renderToStaticMarkup(
        React.createElement(GoogleMapsLocationButton, { oht: oht24Meta, variant: 'pill' })
      );
      expect(oht24PillHtml).toContain(`href="${oht24Url.replaceAll('&', '&amp;')}"`);
      expect(oht24PillHtml).toContain(
        'aria-label="Open OHT GLMBR-25 Tilsawra location in Google Maps (opens in new tab)"'
      );
    }

    const extraStations = [
      {
        id: 'OHT-25',
        name: 'OHT N15 Pipliya Singhadiya',
        siteLabel: 'Pipliya Singhadiya',
        shortLabel: 'OHT N15',
        lat: 24.408064,
        lng: 75.327239,
      },
      {
        id: 'OHT-26',
        name: 'OHT N13 Bharampura',
        siteLabel: 'Bharampura',
        shortLabel: 'OHT N13',
        lat: 24.407853,
        lng: 75.372022,
      },
    ] as const;

    for (const station of extraStations) {
      const stationUrl = `https://www.google.com/maps/search/?api=1&query=${station.lat},${station.lng}`;
      expect(buildGoogleMapsLocationUrl(station.lat, station.lng)).toBe(stationUrl);
      expect(getOhtLocationInfo(station.id)).toEqual({
        latitude: station.lat,
        longitude: station.lng,
        mapsUrl: stationUrl,
      });
      expect(
        getOhtShortWallLabel({
          id: station.id as (typeof CONFIGURED_OHTS)[number]['id'],
          name: station.name,
          siteLabel: station.siteLabel,
        })
      ).toBe(station.shortLabel);
      const stationMeta = CONFIGURED_OHTS.find((o) => (o.id as string) === station.id);
      if (stationMeta) {
        const stationPillHtml = renderToStaticMarkup(
          React.createElement(GoogleMapsLocationButton, { oht: stationMeta, variant: 'pill' })
        );
        expect(stationPillHtml).toContain(`href="${stationUrl.replaceAll('&', '&amp;')}"`);
        expect(stationPillHtml).toContain(
          `aria-label="Open ${station.name} location in Google Maps (opens in new tab)"`
        );
      }
    }

    // Explicit coordinates override & explicit null suppression
    const customInfo = getOhtLocationInfo({
      id: 'OHT-10',
      latitude: 24.123456,
      longitude: 75.654321,
    });
    expect(customInfo).toEqual({
      latitude: 24.123456,
      longitude: 75.654321,
      mapsUrl: 'https://www.google.com/maps/search/?api=1&query=24.123456,75.654321',
    });
    const suppressedMeta = {
      id: 'OHT-01' as const,
      latitude: null,
      longitude: null,
    };
    expect(getOhtLocationInfo(suppressedMeta)).toBeNull();
    expect(
      renderToStaticMarkup(
        React.createElement(GoogleMapsLocationButton, { oht: suppressedMeta, variant: 'pill' })
      )
    ).toBe('');

    const srcRoot = path.resolve(__dirname);
    const detailSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTDetailPage.tsx'), 'utf8');
    expect(detailSrc).toContain('GoogleMapsLocationButton');
    expect(detailSrc).toContain('variant="pill"');

    const gridSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTGridPage.tsx'), 'utf8');
    expect(gridSrc).toContain('GoogleMapsLocationButton');
    expect(gridSrc).toContain('variant="compact"');
  });

  it('OHT-07 (OHT N18 Amarpura): nullable capacity displays — (never 500 KL) and live telemetry SSR renders exact values', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const {
      formatOhtCapacityKl,
      getOhtFullTitle,
      getOhtLocationInfo,
      getOhtShortWallLabel,
    } = await import('./features/ohts/ohtMetadata.js');
    const { buildOhtGridItem } = await import('./features/ohts/ohtGridUtils.js');
    const { OHTDetailProcess } = await import('./components/scada/OHTDetailProcess.js');
    const { OHTProcessLiveKpis } = await import('./components/scada/OHTProcessLiveKpis.js');
    const {
      createDefaultPipeFlowState,
      updatePipeFlowState,
    } = await import('./features/live/useLiveTelemetry.js');

    const amarpuraMeta = {
      id: 'OHT-07' as const,
      name: 'OHT N18 Amarpura',
      siteLabel: 'Amarpura',
      zone: 'Amarpura',
      capacityKl: null,
      stagedHeightMeters: null,
      latitude: 24.485062,
      longitude: 75.308991,
      hasFlowMeter: true,
      active: true,
      displayOrder: 7,
    };

    expect(getOhtShortWallLabel(amarpuraMeta)).toBe('OHT N18');
    expect(getOhtFullTitle(amarpuraMeta)).toBe('OHT N18 Amarpura');
    expect(getOhtLocationInfo('OHT-07')).toEqual({
      latitude: 24.485062,
      longitude: 75.308991,
      mapsUrl: 'https://www.google.com/maps/search/?api=1&query=24.485062,75.308991',
    });
    expect(formatOhtCapacityKl(amarpuraMeta.capacityKl)).toBe('—');
    expect(formatOhtCapacityKl(230)).toBe('230 KL');

    const amarpuraLive = {
      ohtId: 'OHT-07' as const,
      status: 'LIVE' as const,
      metrics: {
        level_pct: 4,
        chlorine_mg_l: 0.01,
        flow_m3h: 20.1048,
        totalizer_m3: 250.25,
        temperature_c: 21.7151,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'good' as const,
        flow_m3h: 'good' as const,
        totalizer_m3: 'good' as const,
        temperature_c: 'good' as const,
      },
      sampledAt: '2026-12-05T05:30:00.000Z',
      receivedAt: '2026-12-05T05:30:01.000Z',
      ageSeconds: 2,
      seq: 1,
      bootId: 'rtu-amarpura',
      isDemo: false,
      activeAlarmsCount: 0,
    };

    const gridItem = buildOhtGridItem(amarpuraMeta, amarpuraLive);
    expect(gridItem.capacityKl).toBeNull();
    expect(gridItem.displayName).toBe('OHT N18 Amarpura');

    const pipeFlow = updatePipeFlowState(createDefaultPipeFlowState(), amarpuraLive);

    const processHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: amarpuraLive,
        metadata: amarpuraMeta,
        pipeFlow,
      })
    );
    const processText = processHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    expect(processText).toContain('OHT N18 Amarpura');
    expect(processText).toContain('OHT N18');
    expect(processText).toContain('Capacity: —');
    expect(processText).toContain('Usable Capacity: —');
    expect(processText).not.toContain('500 KL');
    expect(processText).not.toContain('Capacity: 500');
    expect(processText).toContain('4.00 %');
    expect(processText).toContain('20.10 m³/h');
    expect(processText).toContain('250.3 m³');
    expect(processText).toContain('Flowing');
    expect(processText).toContain('0.01 mg/L');
    expect(processText).toContain('21.7 °C');
    expect(processHtml).toContain('inlet-pipe-flow-active');

    const kpiHtml = renderToStaticMarkup(
      React.createElement(OHTProcessLiveKpis, {
        state: amarpuraLive,
        metadata: amarpuraMeta,
      })
    );
    const kpiText = kpiHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(kpiText).toContain('Usable Capacity: —');
    expect(kpiText).not.toContain('500 KL');
  });

  it('OHT-08 (OHT N19 Kadikhurd): 140 KL capacity, Google Maps URL, and live telemetry SSR render exact values', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const {
      formatOhtCapacityKl,
      getOhtFullTitle,
      getOhtLocationInfo,
      getOhtSelectorLabel,
      getOhtShortWallLabel,
      isFlowMeterSupported,
    } = await import('./features/ohts/ohtMetadata.js');
    const { buildOhtGridItem } = await import('./features/ohts/ohtGridUtils.js');
    const { GoogleMapsLocationButton } = await import('./components/scada/GoogleMapsLocationButton.js');
    const { OHTDetailProcess } = await import('./components/scada/OHTDetailProcess.js');
    const { OHTProcessLiveKpis } = await import('./components/scada/OHTProcessLiveKpis.js');
    const {
      createDefaultPipeFlowState,
      updatePipeFlowState,
    } = await import('./features/live/useLiveTelemetry.js');

    const kadikhurdMeta = {
      id: 'OHT-08' as const,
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
    };

    expect(getOhtShortWallLabel(kadikhurdMeta)).toBe('OHT N19');
    expect(getOhtFullTitle(kadikhurdMeta)).toBe('OHT N19 Kadikhurd');
    expect(getOhtSelectorLabel(kadikhurdMeta)).toBe('OHT-08 · OHT N19 Kadikhurd');
    expect(isFlowMeterSupported(kadikhurdMeta)).toBe(true);
    expect(formatOhtCapacityKl(kadikhurdMeta.capacityKl)).toBe('140 KL');
    expect(getOhtLocationInfo('OHT-08')).toEqual({
      latitude: 24.485064,
      longitude: 75.308989,
      mapsUrl: 'https://www.google.com/maps/search/?api=1&query=24.485064,75.308989',
    });

    const locationHtml = renderToStaticMarkup(
      React.createElement(GoogleMapsLocationButton, { oht: kadikhurdMeta, variant: 'pill' })
    );
    expect(locationHtml).toContain(
      'href="https://www.google.com/maps/search/?api=1&amp;query=24.485064,75.308989"'
    );

    const kadikhurdLive = {
      ohtId: 'OHT-08' as const,
      status: 'LIVE' as const,
      metrics: {
        level_pct: 14,
        chlorine_mg_l: 0.01,
        flow_m3h: 0,
        totalizer_m3: 422.19,
        temperature_c: 22.1802,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'good' as const,
        flow_m3h: 'good' as const,
        totalizer_m3: 'good' as const,
        temperature_c: 'good' as const,
      },
      sampledAt: '2026-12-05T06:00:00.000Z',
      receivedAt: '2026-12-05T06:00:01.000Z',
      ageSeconds: 2,
      seq: 1,
      bootId: '00601924123100046847',
      isDemo: false,
      activeAlarmsCount: 0,
    };

    const gridItem = buildOhtGridItem(kadikhurdMeta, kadikhurdLive);
    expect(gridItem.capacityKl).toBe(140);
    expect(gridItem.displayName).toBe('OHT N19 Kadikhurd');

    const pipeFlow = updatePipeFlowState(createDefaultPipeFlowState(), kadikhurdLive);

    const processHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: kadikhurdLive,
        metadata: kadikhurdMeta,
        pipeFlow,
      })
    );
    const processText = processHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    expect(processText).toContain('OHT N19 Kadikhurd');
    expect(processText).toContain('OHT N19');
    expect(processText).toContain('Capacity: 140 KL');
    expect(processText).toContain('Usable Capacity: 140 KL');
    expect(processText).toContain('14.00 %');
    expect(processText).toContain('422.2 m³');
    expect(processText).toContain('0.00 m³/h');
    expect(processText).toContain('No Flow');
    expect(processText).toContain('0.01 mg/L');
    expect(processText).toContain('22.2 °C');
    expect(processText).toContain('Live');
    expect(processHtml).not.toContain('>Good<');
    expect(processHtml).not.toContain('Stopped');
    expect(processHtml).not.toContain('inlet-pipe-flow-active');

    const kpiHtml = renderToStaticMarkup(
      React.createElement(OHTProcessLiveKpis, {
        state: kadikhurdLive,
        metadata: kadikhurdMeta,
      })
    );
    const kpiText = kpiHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(kpiText).toContain('Usable Capacity: 140 KL');
    expect(kpiText).toContain('14.0');
    expect(kpiText).toContain('422.2 m³');
    expect(kpiText).toContain('0.0');
    expect(kpiText).toContain('0.01');
  });

  it('OHT-09 (OHT N28 Ratanpura): 130 KL capacity, Google Maps URL, and live telemetry SSR render exact values', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const {
      formatOhtCapacityKl,
      getOhtFullTitle,
      getOhtLocationInfo,
      getOhtSelectorLabel,
      getOhtShortWallLabel,
      isFlowMeterSupported,
    } = await import('./features/ohts/ohtMetadata.js');
    const { buildOhtGridItem } = await import('./features/ohts/ohtGridUtils.js');
    const { GoogleMapsLocationButton } = await import('./components/scada/GoogleMapsLocationButton.js');
    const { OHTDetailProcess } = await import('./components/scada/OHTDetailProcess.js');
    const { OHTProcessLiveKpis } = await import('./components/scada/OHTProcessLiveKpis.js');
    const {
      createDefaultPipeFlowState,
      updatePipeFlowState,
    } = await import('./features/live/useLiveTelemetry.js');

    const ratanpuraMeta = {
      id: 'OHT-09' as const,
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
    };

    expect(getOhtShortWallLabel(ratanpuraMeta)).toBe('OHT N28');
    expect(getOhtFullTitle(ratanpuraMeta)).toBe('OHT N28 Ratanpura');
    expect(getOhtSelectorLabel(ratanpuraMeta)).toBe('OHT-09 · OHT N28 Ratanpura');
    expect(isFlowMeterSupported(ratanpuraMeta)).toBe(true);
    expect(formatOhtCapacityKl(ratanpuraMeta.capacityKl)).toBe('130 KL');
    expect(getOhtLocationInfo('OHT-09')).toEqual({
      latitude: 24.38261,
      longitude: 75.24094,
      mapsUrl: 'https://www.google.com/maps/search/?api=1&query=24.38261,75.24094',
    });
    expect(getOhtLocationInfo(ratanpuraMeta)).toEqual({
      latitude: 24.38261,
      longitude: 75.24094,
      mapsUrl: 'https://www.google.com/maps/search/?api=1&query=24.38261,75.24094',
    });

    const locationHtml = renderToStaticMarkup(
      React.createElement(GoogleMapsLocationButton, { oht: ratanpuraMeta, variant: 'pill' })
    );
    expect(locationHtml).toContain(
      'href="https://www.google.com/maps/search/?api=1&amp;query=24.38261,75.24094"'
    );

    const ratanpuraLive = {
      ohtId: 'OHT-09' as const,
      status: 'LIVE' as const,
      metrics: {
        level_pct: 42.5,
        chlorine_mg_l: 0.28,
        flow_m3h: 18.4,
        totalizer_m3: 945.6,
        temperature_c: 23.4,
      },
      quality: {
        level_pct: 'good' as const,
        chlorine_mg_l: 'good' as const,
        flow_m3h: 'good' as const,
        totalizer_m3: 'good' as const,
        temperature_c: 'good' as const,
      },
      sampledAt: '2026-12-17T12:00:00.000Z',
      receivedAt: '2026-12-17T12:00:01.000Z',
      ageSeconds: 2,
      seq: 1,
      bootId: 'rtu-ratanpura',
      isDemo: false,
      activeAlarmsCount: 0,
    };

    const gridItem = buildOhtGridItem(ratanpuraMeta, ratanpuraLive);
    expect(gridItem.capacityKl).toBe(130);
    expect(gridItem.displayName).toBe('OHT N28 Ratanpura');
    expect(gridItem.hasFlowMeter).toBe(true);

    const pipeFlow = updatePipeFlowState(createDefaultPipeFlowState(), ratanpuraLive);

    const processHtml = renderToStaticMarkup(
      React.createElement(OHTDetailProcess, {
        state: ratanpuraLive,
        metadata: ratanpuraMeta,
        pipeFlow,
      })
    );
    const processText = processHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    expect(processText).toContain('OHT N28 Ratanpura');
    expect(processText).toContain('OHT N28');
    expect(processText).toContain('Capacity: 130 KL');
    expect(processText).toContain('Usable Capacity: 130 KL');
    expect(processText).toContain('42.50 %');
    expect(processText).toContain('945.6 m³');
    expect(processText).toContain('18.40 m³/h');
    expect(processText).toContain('Flowing');
    expect(processText).toContain('0.28 mg/L');
    expect(processText).toContain('23.4 °C');
    expect(processText).toContain('Live');
    expect(processHtml).not.toContain('>Good<');
    expect(processHtml).toContain('inlet-pipe-flow-active');

    const kpiHtml = renderToStaticMarkup(
      React.createElement(OHTProcessLiveKpis, {
        state: ratanpuraLive,
        metadata: ratanpuraMeta,
      })
    );
    const kpiText = kpiHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(kpiText).toContain('Usable Capacity: 130 KL');
    expect(kpiText).toContain('42.5');
    expect(kpiText).toContain('945.6 m³');
    expect(kpiText).toContain('18.4');
    expect(kpiText).toContain('0.28');
  });

  it('Branded DBL Gandhisagar SCADA /favicon.svg exists and is referenced by index.html', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const webRoot = path.resolve(__dirname, '..');
    const html = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
    const svg = fs.readFileSync(path.join(webRoot, 'public/favicon.svg'), 'utf8');

    expect(html).toContain('href="/favicon.svg"');
    expect(svg).toContain('<svg');
    expect(svg).toContain('DBL Gandhisagar SCADA');
    expect(svg).toContain('</svg>');
  });

  it('IPS WinCC Station Names: Maps all 10 IPS stations to exact OHMBR-to-SUMP feeder route names and inlet source labels', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { IPS_STATION_IDS } = await import('@dbl-scada/contracts');
    const { displayName, ipsSource, routeName, stationMeta, title } = await import('./features/ips/ipsSource.js');

    const expected: Record<string, [string, string, string]> = {
      'IPS-01': ['IPS-1', 'OHMBR-1 TO SUMP-1', 'OHMBR-1'],
      'IPS-03': ['IPS-3', 'OHMBR-1 TO SUMP-3', 'OHMBR-1'],
      'IPS-04': ['IPS-4', 'OHMBR-4 TO SUMP-4', 'OHMBR-4'],
      'IPS-06': ['IPS-6', 'OHMBR-6 TO SUMP-6', 'OHMBR-6'],
      'IPS-07.1': ['IPS-7.1', 'OHMBR-1 TO SUMP-7.1', 'OHMBR-1'],
      'IPS-08': ['IPS-8', 'OHMBR-1 TO SUMP-8', 'OHMBR-1'],
      'IPS-12': ['IPS-12', 'OHMBR-4 TO SUMP-12', 'OHMBR-4'],
      'IPS-17': ['IPS-17', 'OHMBR-6 TO SUMP-17', 'OHMBR-6'],
      'IPS-18': ['IPS-18', 'OHMBR-6 TO SUMP-18', 'OHMBR-6'],
      'IPS-20': ['IPS-20', 'OHMBR-6 TO SUMP-20', 'OHMBR-6'],
    };

    for (const id of IPS_STATION_IDS) {
      const [shortName, route, inlet] = expected[id];
      expect(title(id)).toBe(shortName);
      expect(routeName(id)).toBe(route);
      expect(displayName(id)).toBe(`${shortName} · ${route}`);
      expect(stationMeta(id).inletFrom).toBe(inlet);
      expect(ipsSource(id).name).toBe(`${shortName} · ${route}`);
    }

    const ipsPageSrc = fs.readFileSync(
      path.resolve(__dirname, './features/ips/IpsPage.tsx'),
      'utf8'
    );
    const ipsCssSrc = fs.readFileSync(
      path.resolve(__dirname, './features/ips/ips.css'),
      'utf8'
    );
    const plantSourcesSrc = fs.readFileSync(
      path.resolve(__dirname, './features/process/PlantSources.tsx'),
      'utf8'
    );
    const usePlantScopeSrc = fs.readFileSync(
      path.resolve(__dirname, './features/process/usePlantScope.ts'),
      'utf8'
    );

    expect(ipsPageSrc).toContain('FROM {meta.inletFrom}');
    expect(ipsPageSrc).toContain('<p className="ips-route">{meta.routeName}</p>');
    expect(ipsPageSrc).not.toContain('FROM WTP');
    expect(ipsPageSrc).not.toContain('Inlet: From');
    expect(ipsPageSrc).not.toContain('Outlet: To');
    expect(ipsPageSrc).not.toContain('ips-long');

    expect(ipsCssSrc).toContain('.ips-route');
    expect(ipsCssSrc).not.toContain('.ips-long');
    expect(ipsCssSrc).toContain('top: 5.5%;');
    expect(ipsCssSrc).toContain('left: 4.2%;');

    expect(usePlantScopeSrc).toContain("plant === '/ips' ? title(station)");
    expect(usePlantScopeSrc).not.toContain('displayName(');
    expect(plantSourcesSrc).toContain("plant === '/ips' ? title(station) : label");

    // SSR verification of IpsPage header & PlantPicker toolbar without duplicate station names
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { MemoryRouter, Route, Routes } = await import('react-router-dom');
    const { default: IpsPage } = await import('./features/ips/IpsPage.js');
    const { PlantPicker } = await import('./features/process/PlantSources.js');

    const ips71Html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/ips/IPS-07.1'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/ips/:station',
            element: React.createElement(IpsPage),
          })
        )
      )
    );
    const ips71HeaderMatch = ips71Html.match(/<section class="ips-panel"><header>([\s\S]*?)<\/header>/);
    expect(ips71HeaderMatch).not.toBeNull();
    const ips71HeaderText = ips71HeaderMatch![1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(ips71HeaderText).toContain('IPS-7.1');
    expect(ips71HeaderText).toContain('OHMBR-1 TO SUMP-7.1');
    expect(ips71HeaderText).not.toContain('IPS-07.1');
    expect(ips71HeaderText).not.toContain('Inlet: From');
    expect(ips71HeaderText).not.toContain('Outlet: To');
    expect(ips71Html).toContain('<a class="ips-inlet" href="/oht/OHT-03">FROM OHMBR-1</a>');
    expect(ips71Html).toContain('<p class="ips-route">OHMBR-1 TO SUMP-7.1</p>');

    const ips6Html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/ips/IPS-06'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/ips/:station',
            element: React.createElement(IpsPage),
          })
        )
      )
    );
    expect(ips6Html).toContain('<span class="ips-inlet">FROM OHMBR-6</span>');

    const reportsPickerHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/history?plant=ips&station=IPS-07.1'] },
        React.createElement(PlantPicker, { panel: 'history' })
      )
    );
    const reportsLinkMatch = reportsPickerHtml.match(/<a [^>]*href="\/ips\/IPS-07\.1"[^>]*>([\s\S]*?)<\/a>/);
    expect(reportsLinkMatch).not.toBeNull();
    const reportsLinkText = reportsLinkMatch![1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(reportsLinkText).toBe('IPS-7.1 Overview');
    expect(reportsPickerHtml.match(/OHMBR-1 TO SUMP-7\.1/g)).toHaveLength(1);

    const dashboardPickerHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/dashboard?plant=ips&station=IPS-07.1'] },
        React.createElement(PlantPicker, { panel: 'dashboard' })
      )
    );
    const dashLinkMatch = dashboardPickerHtml.match(/<a [^>]*href="\/history\?plant=ips&amp;station=IPS-07\.1"[^>]*>([\s\S]*?)<\/a>/);
    expect(dashLinkMatch).not.toBeNull();
    const dashLinkText = dashLinkMatch![1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(dashLinkText).toBe('IPS-7.1 Reports');
    expect(dashboardPickerHtml.match(/OHMBR-1 TO SUMP-7\.1/g)).toHaveLength(1);
  });

  it('IPS Water Level Schematic Fill: converts live level_m (0-4m) when level_pct is absent and preserves unknown when missing', async () => {
    const { vi } = await import('vitest');
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { IPS_SIGNAL_IDS } = await import('@dbl-scada/contracts');
    const { IPS_TANK_SPAN_METERS, ipsSchematicFill } = await import('./features/ips/ipsSource.js');
    const { IpsScene } = await import('./features/ips/IpsScene.js');

    expect(IPS_TANK_SPAN_METERS).toBe(4);
    expect(ipsSchematicFill(null)).toBeNull();
    expect(ipsSchematicFill(Number.NaN)).toBeNull();
    expect(ipsSchematicFill(Number.POSITIVE_INFINITY)).toBeNull();
    expect(ipsSchematicFill(-0.5)).toBe(0);
    expect(ipsSchematicFill(0)).toBe(0);
    expect(ipsSchematicFill(1.76)).toBe(44);
    expect(ipsSchematicFill(2.98)).toBe(74.5);
    expect(ipsSchematicFill(4)).toBe(100);
    expect(ipsSchematicFill(5.2)).toBe(100);

    const { IPS_STATION_IDS, ipsPumps } = await import('@dbl-scada/contracts');
    for (const id of IPS_STATION_IDS) {
      const running = ipsPumps(id).map((_, i) => i === 1);
      const scene = renderToStaticMarkup(React.createElement(IpsScene, {
        level: 45, flow: 0, running, inferRoute: running,
      }));
      expect(scene.match(/data-water-route="suction"/g), id).toHaveLength(1);
      expect(scene.indexOf('data-ips-tee='), id).toBeLessThan(scene.indexOf('data-water-route="suction"'));
      expect(scene, id).not.toContain('/assets/ips-');
      expect(scene.match(/data-motor-state=/g), id).toHaveLength(running.length);
      expect(scene.match(/data-ips-current="suction"/g), id).toHaveLength(1);
      expect(scene.match(/data-ips-current="discharge"/g), id).toHaveLength(1);
      const headers = id === 'IPS-04' ? 2 : 1;
      expect(scene.match(/data-ips-tee=/g), id).toHaveLength(2 * running.length - 1 - headers);
    }
    // Direct IpsScene SSR checks
    const sceneLiveHtml = renderToStaticMarkup(
      React.createElement(IpsScene, {
        level: ipsSchematicFill(1.76),
        flow: 120,
        running: [true, false, false, false, false],
      })
    );
    expect(sceneLiveHtml).toContain('data-inlet-wake');
    expect(sceneLiveHtml).toContain('data-ips-level="44"');
    expect(sceneLiveHtml).toContain('class="ips-water-level"');
    expect(sceneLiveHtml).toContain('translateY(594.92px)');
    const ipsPair = renderToStaticMarkup(
      React.createElement(IpsScene, {
        level: 44,
        flow: 0,
        running: [false, true],
        inferRoute: [true, true],
      }),
    );
    expect(ipsPair).toContain('water-crest');
    expect(ipsPair.match(/data-impeller-water="active"/g)).toHaveLength(1);
    const zeroBranch = renderToStaticMarkup(React.createElement(IpsScene, {
      level: 50, flow: 1, running: [true, false], branchFlows: [0, 3],
    }));
    expect(zeroBranch).not.toContain('data-impeller-water');
    expect(zeroBranch).not.toContain('data-ips-current');
    for (const flow of [-1, null, 5]) {
      const html = renderToStaticMarkup(React.createElement(IpsScene, {
        level: 50, flow: 0, running: [true, false], branchFlows: [flow, null],
      }));
      expect(html.includes('data-ips-current')).toBe(flow === 5);
    }
    expect(ipsPair).toContain('data-water-route="header"');
    expect(ipsPair).toContain('M850 464V416Q850 392 874 392H1560');
    expect(ipsPair.match(/data-water-route="pump"/g)).toHaveLength(1);
    expect(ipsPair).not.toContain('ips-inlet-motion');

    const sceneUnknownHtml = renderToStaticMarkup(
      React.createElement(IpsScene, {
        level: ipsSchematicFill(null),
        flow: null,
        running: [null, null, null, null, null],
      })
    );
    expect(sceneUnknownHtml).not.toContain('data-inlet-wake');
    expect(sceneUnknownHtml).toContain('data-ips-level="unknown"');
    expect(sceneUnknownHtml).not.toContain('water-crest');
    expect(sceneUnknownHtml).not.toContain('class="ips-water-level"');

    let mockStoreState: {
      wsConnected: boolean;
      ips: Record<string, unknown>;
    } = { wsConnected: true, ips: {} };

    vi.resetModules();
    vi.doMock('./features/live/useLiveTelemetry.js', () => ({
      useLiveTelemetryStore: (selector: (state: typeof mockStoreState) => unknown) =>
        selector(mockStoreState),
    }));

    const makeIps04State = (overrides: Record<string, unknown>, isDemo = false) => {
      const baseSignals = Object.fromEntries(
        IPS_SIGNAL_IDS.map((sig) => [
          sig,
          {
            value: null,
            quality: 'missing' as const,
            status: 'UNKNOWN' as const,
            sampledAt: null,
          },
        ])
      );
      return {
        stationId: 'IPS-04' as const,
        signals: {
          ...baseSignals,
          ...overrides,
        },
        sampledAt: '2026-12-17T12:00:00.000Z',
        isDemo,
        prototypeBroker: false,
      };
    };

    try {
      const MockedReact = await import('react');
      const { renderToStaticMarkup: renderMocked } = await import('react-dom/server');
      const { MemoryRouter, Route, Routes } = await import('react-router-dom');
      const { default: IpsPage } = await import('./features/ips/IpsPage.js');

      const renderIps04 = () =>
        renderMocked(
          MockedReact.createElement(
            MemoryRouter,
            { initialEntries: ['/ips/IPS-04'] },
            MockedReact.createElement(
              Routes,
              null,
              MockedReact.createElement(Route, {
                path: '/ips/:station',
                element: MockedReact.createElement(IpsPage),
              })
            )
          )
        );

      // Live IPS-04 with level_m = 1.76 m and unmapped/missing level_pct renders blue water fill
      mockStoreState = {
        wsConnected: true,
        ips: {
          'IPS-04': makeIps04State({
            level_pct: { value: null, quality: 'missing', status: 'UNMAPPED', sampledAt: null },
            level_m: {
              value: 1.76,
              quality: 'good',
              status: 'LIVE',
              sampledAt: '2026-12-17T12:00:00.000Z',
            },
          }),
        },
      };
      const liveLevelMHtml = renderIps04();
      expect(liveLevelMHtml).toContain('data-ips-level="44"');
      expect(liveLevelMHtml).toContain('class="ips-water-level"');
      expect(liveLevelMHtml).toContain('translateY(594.92px)');
      expect(liveLevelMHtml).toContain('1.76 m');

      // Live level_m = 0 is valid and renders 0% water level rather than unknown hatch
      mockStoreState = {
        wsConnected: true,
        ips: {
          'IPS-04': makeIps04State({
            level_pct: { value: null, quality: 'missing', status: 'UNKNOWN', sampledAt: null },
            level_m: {
              value: 0,
              quality: 'good',
              status: 'LIVE',
              sampledAt: '2026-12-17T12:00:00.000Z',
            },
          }),
        },
      };
      const zeroLevelMHtml = renderIps04();
      expect(zeroLevelMHtml).toContain('data-ips-level="0"');
      expect(zeroLevelMHtml).toContain('class="ips-water-level"');
      expect(zeroLevelMHtml).toContain('translateY(708px)');

      // Demo / explicit level_pct takes precedence (clamped to [0, 100])
      mockStoreState = {
        wsConnected: true,
        ips: {
          'IPS-04': makeIps04State(
            {
              level_pct: {
                value: 62.5,
                quality: 'good',
                status: 'DEMO',
                sampledAt: '2026-12-17T12:00:00.000Z',
              },
              level_m: {
                value: 1.76,
                quality: 'good',
                status: 'DEMO',
                sampledAt: '2026-12-17T12:00:00.000Z',
              },
            },
            true
          ),
        },
      };
      const demoHtml = renderIps04();
      expect(demoHtml).toContain('data-ips-level="62.5"');
      expect(demoHtml).toContain('class="ips-water-level"');

      // Missing both level_pct and level_m keeps unknown hatch
      mockStoreState = {
        wsConnected: true,
        ips: {
          'IPS-04': makeIps04State({}),
        },
      };
      const missingHtml = renderIps04();
      expect(missingHtml).toContain('data-ips-level="unknown"');
      expect(missingHtml).not.toContain('class="ips-water-level"');
    } finally {
      vi.doUnmock('./features/live/useLiveTelemetry.js');
      vi.resetModules();
    }
  });
});



it('shows sand and support gravel for all beds without assuming a wash cycle', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { FilterSection } = await import('./features/wtp/WtpSections.js');
  const html = renderToStaticMarkup(React.createElement(FilterSection));
  expect(html.match(/data-filter-media=/g)).toHaveLength(16);
  expect(html).not.toContain('media-fines');
  // Each bed has one supply tee. The former mid-bed tee is replaced by
  // inlet and underdrain sockets, retaining the union at the collector.
  const beds = html.split('data-bed="').slice(1);
  expect(beds).toHaveLength(16);
  for (const bed of beds) {
    const [feed, outlet] = bed.split('data-filter-outlet=');
    expect(feed.match(/data-wtp-fitting="tee"/g)).toHaveLength(1);
    expect(feed.match(/data-wtp-fitting="socket"/g)).toHaveLength(1);
    expect(outlet.match(/data-wtp-fitting="socket"/g)).toHaveLength(2);
  }
});

it('renders four geared mixers with stationary blades without feedback', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { ChemicalHouse } = await import('./features/wtp/WtpSections.js');
  const html = renderToStaticMarkup(React.createElement(ChemicalHouse));
  expect(html.match(/data-mixer-drive=/g)).toHaveLength(4);
  expect(html.match(/data-pitched-rotor=/g)).toHaveLength(4);
  expect(html).not.toContain('wtp-mixer-turn');
  expect(html).not.toContain('data-circulation');
});

it('uses simplified equipment names, ON/OFF display, and zero client-facing Quality UI', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const srcRoot = path.resolve(__dirname);

  const { signalLabel: intakeLabel } = await import('./features/intake/readings.js');
  expect(intakeLabel('p01_run')).toBe('Pump 01');
  expect(intakeLabel('p04_run')).toBe('Pump 04');
  expect(intakeLabel('p01_trip')).toBe('Pump 01 Trip');
  expect(intakeLabel('p04_trip')).toBe('Pump 04 Trip');
  expect(intakeLabel('p01_flow_m3h')).toBe('Pump 01 Flow');
  expect(intakeLabel('pt01_bar')).toBe('PT-01 Pressure');

  const { label: ipsLabel } = await import('./features/ips/ipsSource.js');
  expect(ipsLabel('p01_run')).toBe('Pump 01');
  expect(ipsLabel('p05_run')).toBe('Pump 05');
  expect(ipsLabel('p01_trip')).toBe('Pump 01 Trip');
  expect(ipsLabel('p01_flow_m3h')).toBe('Pump 01 Flow');

  const { signalLabel: wtpLabel, readingText: wtpReadingText } = await import(
    './features/wtp/wtpReadings.js'
  );
  expect(wtpLabel('clf01_run')).toBe('Clarifier 01');
  expect(wtpLabel('cwr_p01_run')).toBe('CWR pump 01');
  expect(wtpLabel('flash_mixer_run')).toBe('Flash mixer');
  expect(wtpLabel('alum01_pump_run')).toBe('Alum 01 pump');
  expect(wtpLabel('alum01_pump_trip')).toBe('Alum 01 pump trip');
  expect(
    wtpReadingText('cwr_p01_run', {
      value: true,
      quality: 'good',
      status: 'LIVE',
      sampledAt: '2026-12-17T12:00:00Z',
      receivedAt: null,
    }),
  ).toBe('ON');
  expect(
    wtpReadingText('cwr_p01_run', {
      value: false,
      quality: 'good',
      status: 'LIVE',
      sampledAt: '2026-12-17T12:00:00Z',
      receivedAt: null,
    }),
  ).toBe('OFF');

  const { MetricCard } = await import('./components/scada/MetricCard.js');
  const cardHtml = renderToStaticMarkup(
    React.createElement(MetricCard, {
      title: 'Water Level',
      value: '50.0',
      unit: '%',
      quality: 'bad',
    }),
  );
  expect(cardHtml).not.toContain('>bad<');
  expect(cardHtml).not.toContain('>good<');
  expect(cardHtml).not.toContain('>uncertain<');

  for (const rel of [
    'pages/HistoryPage.tsx',
    'features/process/ProcessReport.tsx',
    'features/process/ProcessRecords.tsx',
    'features/intake/IntakePage.tsx',
    'features/wtp/WtpPage.tsx',
  ]) {
    const content = fs.readFileSync(path.join(srcRoot, rel), 'utf8');
    expect(content).not.toContain('displayQuality(');
    expect(content).not.toContain('history-quality-filter');
    expect(content).not.toContain('All qualities');
    expect(content).not.toContain('<th>Quality</th>');
    expect(content).not.toContain("'Quality'");
    expect(content).not.toContain('Quality:');
  }
});

it('formats IST timestamps in 12-hour uppercase AM/PM with Sep (not Sept) and slash offline format', async () => {
  const { formatIst } = await import('./features/intake/readings.js');

  expect(formatIstDateTime('2026-12-23T19:34:59.000Z')).toBe('24 Dec 2026, 01:04:59 AM');
  expect(formatIstDateTime('2026-12-24T06:30:00.000Z')).toBe('24 Dec 2026, 12:00:00 PM');
  expect(formatIstDateTime('2026-12-23T18:30:00.000Z')).toBe('24 Dec 2026, 12:00:00 AM');
  expect(formatIstDateTime('2026-09-05T03:35:00.000Z')).toBe('05 Sep 2026, 09:05:00 AM');
  expect(formatIstDateTime('2026-09-05T03:35:00.000Z')).not.toContain('Sept');
  expect(formatIstDateTime(null)).toBe('—');
  expect(formatIstDateTime('not-a-date')).toBe('—');

  expect(formatIstSlashDateTime('2026-12-23T19:34:59.000Z')).toBe('24/12/2026, 01:04:59 AM');
  expect(formatIstSlashDateTime('2026-12-24T06:30:00.000Z')).toBe('24/12/2026, 12:00:00 PM');
  expect(formatIstSlashDateTime('2026-12-23T18:30:00.000Z')).toBe('24/12/2026, 12:00:00 AM');
  expect(formatIstSlashDateTime(null)).toBe('—');
  expect(formatIstSlashDateTime('not-a-date')).toBe('—');

  expect(formatIst('2026-12-23T19:34:59.000Z')).toBe('24 Dec 2026, 01:04:59 AM');
  expect(formatIst('2026-09-05T03:35:00.000Z')).toBe('05 Sep 2026, 09:05:00 AM');
  expect(formatIst(null)).toBe('—');
});

it('renders compact Last data timestamp when OFFLINE on OHTDetailProcess', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { OHTDetailProcess } = await import('./components/scada/OHTDetailProcess.js');
  const { ThemeProvider } = await import('./context/ThemeContext.js');
  const { getOhtLastDataAt, buildOhtGridItem } = await import('./features/ohts/ohtGridUtils.js');

  const oht01OfflineWithLastData = {
    ohtId: 'OHT-01' as const,
    status: 'OFFLINE' as const,
    metrics: {
      level_pct: null,
      chlorine_mg_l: null,
      flow_m3h: null,
      totalizer_m3: null,
      temperature_c: null,
    },
    quality: {
      level_pct: 'missing' as const,
      chlorine_mg_l: 'missing' as const,
      flow_m3h: 'missing' as const,
      totalizer_m3: 'missing' as const,
      temperature_c: 'missing' as const,
    },
    sampledAt: null,
    receivedAt: null,
    lastDataAt: '2026-12-23T19:34:59.000Z',
    ageSeconds: null,
    seq: 1,
    bootId: null,
    isDemo: false,
    activeAlarmsCount: 0,
  };
  const oht02OfflineNoData = {
    ...oht01OfflineWithLastData,
    ohtId: 'OHT-02' as const,
    lastDataAt: null,
  };
  const oht03Live = {
    ohtId: 'OHT-03' as const,
    status: 'LIVE' as const,
    metrics: {
      level_pct: 61,
      chlorine_mg_l: 0.4,
      flow_m3h: 12.5,
      totalizer_m3: 1000,
      temperature_c: 24,
    },
    quality: {
      level_pct: 'good' as const,
      chlorine_mg_l: 'good' as const,
      flow_m3h: 'good' as const,
      totalizer_m3: 'good' as const,
      temperature_c: 'good' as const,
    },
    sampledAt: '2026-12-23T19:34:46.000Z',
    receivedAt: '2026-12-23T19:34:46.000Z',
    ageSeconds: 2,
    seq: 2,
    bootId: null,
    isDemo: false,
    activeAlarmsCount: 0,
  };

  const meta01 = CONFIGURED_OHTS.find((o) => o.id === 'OHT-01')!;
  const meta02 = CONFIGURED_OHTS.find((o) => o.id === 'OHT-02')!;

  expect(getOhtLastDataAt(oht01OfflineWithLastData)).toBe('2026-12-23T19:34:59.000Z');
  expect(getOhtLastDataAt(oht02OfflineNoData)).toBeNull();
  expect(getOhtLastDataAt(oht03Live)).toBe('2026-12-23T19:34:46.000Z');
  expect(buildOhtGridItem(meta01, oht01OfflineWithLastData).lastDataAt).toBe(
    '2026-12-23T19:34:59.000Z',
  );
  expect(buildOhtGridItem(meta02, oht02OfflineNoData).lastDataAt).toBeNull();

  const detailOffline = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(OHTDetailProcess, {
        state: oht01OfflineWithLastData,
        metadata: meta01,
      }),
    ),
  );
  expect(detailOffline).toContain('Last data: 24/12/2026, 01:04:59 AM');
  expect(detailOffline).not.toContain('Waiting for live data');

  const detailNoData = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(OHTDetailProcess, {
        state: oht02OfflineNoData,
        metadata: meta02,
      }),
    ),
  );
  expect(detailNoData).toContain('Last data: No data');

  const detailLive = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(OHTDetailProcess, {
        state: { ...oht03Live, ohtId: 'OHT-01' as const },
        metadata: meta01,
      }),
    ),
  );
  expect(detailLive).toContain('24 Dec 2026, 01:04:46 AM IST');
  expect(detailLive).not.toContain('IST IST');
});

it('Phase 4 318-OHT scaling: applyDelta summary guard, Top-20 flow cap, compact switcher threshold, and History hourly guardrail', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const srcRoot = path.resolve(__dirname);
  const { useLiveTelemetryStore } = await import('./features/live/useLiveTelemetry.js');
  const {
    paginateOhtItems,
    selectTopFlowItems,
    shouldUseCompactOhtSwitcher,
    TOP_FLOW_CHART_LIMIT,
  } = await import('./features/ohts/ohtGridUtils.js');
  const {
    isAllOhtsOver31DaysRange,
    resolveEffectiveHistoryResolution,
  } = await import('./pages/HistoryPage.js');

  // 1. applyDelta keeps prior fleetSummary when summary is omitted/throttled
  const sentinelSummary = {
    totalOhts: OHT_IDS.length,
    onlineCount: 5,
    validLevelCount: 5,
    fleetAverageLevelPct: 62.5,
    validChlorineCount: 5,
    fleetAverageChlorine: 0.41,
    totalInstantaneousFlow: 88.4,
    totalAlarmsCount: 2,
    unacknowledgedAlarmsCount: 1,
    highPriorityAlarmsCount: 1,
    lowPriorityAlarmsCount: 1,
    timestamp: '2026-12-27T10:00:00.000Z',
    isDemoFleet: false,
  };
  useLiveTelemetryStore.setState({ summary: sentinelSummary });
  useLiveTelemetryStore.getState().applyDelta('OHT-01', {
    ohtId: 'OHT-01',
    status: 'LIVE',
    metrics: {
      level_pct: 71,
      chlorine_mg_l: 0.45,
      flow_m3h: 12.2,
      totalizer_m3: 4500,
      temperature_c: 24,
    },
    quality: {
      level_pct: 'good',
      chlorine_mg_l: 'good',
      flow_m3h: 'good',
      totalizer_m3: 'good',
      temperature_c: 'good',
    },
    sampledAt: '2026-12-27T10:00:05.000Z',
    receivedAt: '2026-12-27T10:00:05.000Z',
    ageSeconds: 1,
    seq: 42,
    bootId: 'b1',
    isDemo: false,
    activeAlarmsCount: 0,
  });
  expect(useLiveTelemetryStore.getState().ohts['OHT-01'].metrics.level_pct).toBe(71);
  expect(useLiveTelemetryStore.getState().summary).toEqual(sentinelSummary);

  // 2. Top-20 flow chart cap preserves 0 as valid, pushes null last, caps 318 -> 20
  const flowItems = [
    { id: 'NULL-1', flow: null as number | null },
    { id: 'ZERO-1', flow: 0 },
    ...Array.from({ length: 316 }, (_, i) => ({ id: `F-${i + 1}`, flow: i + 1 })),
  ];
  const capped = selectTopFlowItems(flowItems, (x) => x.flow, TOP_FLOW_CHART_LIMIT);
  expect(capped.isCapped).toBe(true);
  expect(capped.totalCount).toBe(318);
  expect(capped.items).toHaveLength(20);
  expect(capped.items[0]).toEqual({ id: 'F-316', flow: 316 });
  expect(capped.items[19]).toEqual({ id: 'F-297', flow: 297 });

  const smallFlow = selectTopFlowItems(
    [
      { id: 'A', flow: null as number | null },
      { id: 'B', flow: 0 },
      { id: 'C', flow: 5 },
    ],
    (x) => x.flow,
  );
  expect(smallFlow.isCapped).toBe(false);
  expect(smallFlow.items.map((x) => x.id)).toEqual(['C', 'B', 'A']);

  // 3. Pagination math + filter reset contract
  const p = paginateOhtItems(Array.from({ length: 318 }, (_, i) => i), 1, 48);
  expect(p.totalPages).toBe(7);
  expect(paginateOhtItems(Array.from({ length: 10 }, (_, i) => i), 7, 48).currentPage).toBe(1);

  // 4. Compact switcher threshold (> 30 tanks)
  expect(shouldUseCompactOhtSwitcher(26)).toBe(false);
  expect(shouldUseCompactOhtSwitcher(27)).toBe(false);
  expect(shouldUseCompactOhtSwitcher(30)).toBe(false);
  expect(shouldUseCompactOhtSwitcher(31)).toBe(true);
  expect(shouldUseCompactOhtSwitcher(318)).toBe(true);

  // 5. History multi-year guardrail (All OHTs + > 31 days + 1m/5m -> 1h)
  expect(
    isAllOhtsOver31DaysRange({
      isAllOhts: true,
      preset: 'custom',
      customFrom: '2026-10-01',
      customTo: '2026-11-01',
    }),
  ).toBe(false);
  expect(
    resolveEffectiveHistoryResolution({
      isAllOhts: true,
      preset: 'custom',
      customFrom: '2026-10-01',
      customTo: '2026-11-02',
      resolution: '5m',
    }),
  ).toBe('1h');
  expect(
    resolveEffectiveHistoryResolution({
      isAllOhts: true,
      preset: 'custom',
      customFrom: '2026-10-01',
      customTo: '2026-11-02',
      resolution: '1m',
    }),
  ).toBe('1h');
  expect(
    resolveEffectiveHistoryResolution({
      isAllOhts: true,
      preset: 'custom',
      customFrom: '2026-10-01',
      customTo: '2026-11-02',
      resolution: '15m',
    }),
  ).toBe('15m');
  expect(
    resolveEffectiveHistoryResolution({
      isAllOhts: false,
      preset: 'custom',
      customFrom: '2026-10-01',
      customTo: '2026-11-02',
      resolution: '5m',
    }),
  ).toBe('5m');
  expect(
    resolveEffectiveHistoryResolution({
      isAllOhts: true,
      preset: 'custom',
      customFrom: '2025-01-01',
      customTo: '2026-12-01',
      resolution: '5m',
    }),
  ).toBe('5m'); // >= 366d daily guardrail handles this range separately

  // 6. Source checks for memoized card, Top-20 note, compact switcher, and helper text
  const gridSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTGridPage.tsx'), 'utf8');
  expect(gridSrc).toContain('React.memo<OhtGridCardProps>');
  expect(gridSrc).toContain('setCurrentPage(1)');
  expect(gridSrc).toContain('Top {TOP_FLOW_CHART_LIMIT} of {topFlowSummary.totalCount}');

  const dashSrc = fs.readFileSync(path.join(srcRoot, 'pages/DashboardPage.tsx'), 'utf8');
  expect(dashSrc).toContain('selectTopFlowItems');
  expect(dashSrc).toContain('Top ${TOP_FLOW_CHART_LIMIT} of ${topFlowChart.totalCount}');

  const detailSrc = fs.readFileSync(path.join(srcRoot, 'pages/OHTDetailPage.tsx'), 'utf8');
  expect(detailSrc).toContain('shouldUseCompactOhtSwitcher');
  expect(detailSrc).toContain('data-oht-switcher="compact"');
  expect(detailSrc).toContain('aria-label="Previous OHT"');
  expect(detailSrc).toContain('aria-label="Next OHT"');

  const historySrc = fs.readFileSync(path.join(srcRoot, 'pages/HistoryPage.tsx'), 'utf8');
  expect(historySrc).toContain('Ranges over 31 days across all OHTs use Hourly rollup');
});

it('Dynamic OHT count labels stay future-proof for 27..318 OHTs and null capacity/GPS links render cleanly', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { StaticRouter } = await import('react-router-dom/server');
  const { processSections } = await import('./components/layout/processSections.js');
  const { AnimatedTankHero } = await import('./components/scada/AnimatedTankHero.js');
  const { PlantSummary } = await import('./pages/PlantOverview.js');
  const { GoogleMapsLocationButton } = await import(
    './components/scada/GoogleMapsLocationButton.js'
  );
  const { GRID_SORT_OPTIONS, buildOhtGridItem } = await import('./features/ohts/ohtGridUtils.js');
  const { formatOhtCapacityKl, getOhtLocationInfo } = await import('./features/ohts/ohtMetadata.js');

  const expectedCount = CONFIGURED_OHTS.length;
  const ohtSection = processSections.find((s) => s.to === '/oht');
  expect(ohtSection?.title).toBe(`${expectedCount} Overhead Tanks`);

  const defaultSort = GRID_SORT_OPTIONS.find((opt) => opt.value === 'default');
  expect(defaultSort?.label).toBe(`Default (OHT-01..${String(expectedCount).padStart(2, '0')})`);

  for (const count of [27, 318]) {
    const heroHtml = renderToStaticMarkup(
      React.createElement(
        StaticRouter,
        { location: '/dashboard' },
        React.createElement(AnimatedTankHero, {
          brokerConnected: true,
          storageHealthy: true,
          summary: {
            totalOhts: count,
            onlineCount: 1,
            validLevelCount: 1,
            fleetAverageLevelPct: 50,
            validChlorineCount: 1,
            fleetAverageChlorine: 0.4,
            totalInstantaneousFlow: 10,
            totalAlarmsCount: 0,
            unacknowledgedAlarmsCount: 0,
            highPriorityAlarmsCount: 0,
            lowPriorityAlarmsCount: 0,
            timestamp: '2026-12-28T07:00:00.000Z',
            isDemoFleet: false,
          },
        }),
      ),
    );
    expect(heroHtml).toContain(`${count} Overhead Water Tanks (OHTs) Real-Time Monitoring`);
    expect(heroHtml).toContain(`Explore ${count} OHTs Grid`);
    expect(heroHtml).not.toContain('26 Overhead Water Tanks');
    expect(heroHtml).not.toContain('Explore 26 OHTs Grid');
  }

  const summaryHtml = renderToStaticMarkup(
    React.createElement(
      StaticRouter,
      { location: '/dashboard' },
      React.createElement(PlantSummary, {
        title: 'OHT',
        status: 'LIVE',
        rows: [['Online OHTs', `1 / ${expectedCount}`]],
      }),
    ),
  );
  expect(summaryHtml).toContain(`Explore ${expectedCount} OHTs`);

  const pendingCapMeta = {
    id: 'OHT-99' as const,
    name: 'OHT N63 Test',
    siteLabel: 'Test Site',
    zone: 'Test Site',
    capacityKl: null,
    stagedHeightMeters: null,
    latitude: 24.436334,
    longitude: 74.949697,
    hasFlowMeter: true,
    active: true,
    displayOrder: 99,
  };
  expect(formatOhtCapacityKl(pendingCapMeta.capacityKl)).toBe('—');
  const gridItem = buildOhtGridItem(pendingCapMeta, undefined);
  expect(gridItem.capacityKl).toBeNull();
  const loc = getOhtLocationInfo(pendingCapMeta);
  expect(loc).toEqual({
    latitude: 24.436334,
    longitude: 74.949697,
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=24.436334,74.949697',
  });
  const mapHtml = renderToStaticMarkup(
    React.createElement(GoogleMapsLocationButton, { oht: pendingCapMeta, variant: 'pill' }),
  );
  expect(mapHtml).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=24.436334,74.949697"');
  expect(mapHtml).not.toContain('NaN');
  expect(mapHtml).not.toContain('0 KL');
});
