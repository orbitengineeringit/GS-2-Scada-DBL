import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CONFIGURED_OHTS, type OhtId, type OhtLiveState } from '@dbl-scada/contracts';

const mockOhts: Partial<Record<OhtId, OhtLiveState & { lastDataAt?: string | null }>> = {
  'OHT-01': {
    ohtId: 'OHT-01',
    status: 'OFFLINE',
    metrics: {
      level_pct: null,
      chlorine_mg_l: null,
      flow_m3h: null,
      totalizer_m3: null,
      temperature_c: null,
    },
    quality: {
      level_pct: 'missing',
      chlorine_mg_l: 'missing',
      flow_m3h: 'missing',
      totalizer_m3: 'missing',
      temperature_c: 'missing',
    },
    sampledAt: null,
    receivedAt: null,
    lastDataAt: '2026-12-23T19:34:59.000Z',
    ageSeconds: null,
    seq: 1,
    bootId: null,
    isDemo: false,
    activeAlarmsCount: 0,
  },
  'OHT-02': {
    ohtId: 'OHT-02',
    status: 'OFFLINE',
    metrics: {
      level_pct: null,
      chlorine_mg_l: null,
      flow_m3h: null,
      totalizer_m3: null,
      temperature_c: null,
    },
    quality: {
      level_pct: 'missing',
      chlorine_mg_l: 'missing',
      flow_m3h: 'missing',
      totalizer_m3: 'missing',
      temperature_c: 'missing',
    },
    sampledAt: null,
    receivedAt: null,
    lastDataAt: null,
    ageSeconds: null,
    seq: 1,
    bootId: null,
    isDemo: false,
    activeAlarmsCount: 0,
  },
  'OHT-03': {
    ohtId: 'OHT-03',
    status: 'LIVE',
    metrics: {
      level_pct: 61,
      chlorine_mg_l: 0.4,
      flow_m3h: 12.5,
      totalizer_m3: 1000,
      temperature_c: 24,
    },
    quality: {
      level_pct: 'good',
      chlorine_mg_l: 'good',
      flow_m3h: 'good',
      totalizer_m3: 'good',
      temperature_c: 'good',
    },
    sampledAt: '2026-12-23T19:34:46.000Z',
    receivedAt: '2026-12-23T19:34:46.000Z',
    ageSeconds: 2,
    seq: 2,
    bootId: null,
    isDemo: false,
    activeAlarmsCount: 0,
  },
};

vi.mock('../features/live/useLiveTelemetry.js', () => ({
  useLiveTelemetryStore: (selector: (s: { wsConnected: boolean; ohts: typeof mockOhts }) => unknown) =>
    selector({ wsConnected: true, ohts: mockOhts }),
}));

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});

import { OHTGridPage } from './OHTGridPage.js';
import {
  DEFAULT_GRID_PAGE_SIZE,
  paginateOhtItems,
  selectTopFlowItems,
  shouldShowGridPagination,
  TOP_FLOW_CHART_LIMIT,
} from '../features/ohts/ohtGridUtils.js';

describe('OHTGridPage offline Last data timestamp', () => {
  it('renders slash Last data for OFFLINE with lastDataAt, No data when null, and AM/PM IST for LIVE', () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/oht">
        <OHTGridPage />
      </StaticRouter>,
    );
    const card01 = html.slice(html.indexOf('data-oht-id="OHT-01"'), html.indexOf('data-oht-id="OHT-02"'));
    const card02 = html.slice(html.indexOf('data-oht-id="OHT-02"'), html.indexOf('data-oht-id="OHT-03"'));
    const card03 = html.slice(html.indexOf('data-oht-id="OHT-03"'), html.indexOf('data-oht-id="OHT-04"'));

    expect(card01).toContain('Last data: 24/12/2026, 01:04:59 AM');
    expect(card01).toContain('OHT-01 · 230 KL · Offline');
    expect(card02).toContain('Last data: No data');
    expect(card03).toContain('24 Dec 2026, 01:04:46 AM IST');
    expect(card03).not.toContain('IST IST');
    expect(card03).toContain('Just now');
    expect(html).toContain('aria-label="OHT grid pagination"');
    expect(html).toContain(`Showing 1–${CONFIGURED_OHTS.length} of ${CONFIGURED_OHTS.length} OHTs`);
    expect(html).not.toContain('aria-label="Next OHT page"');
  });

  it('paginates 27 OHTs cleanly at default 48/page and 24/page', () => {
    const items = Array.from({ length: 27 }, (_, i) => i + 1);
    const pDefault = paginateOhtItems(items, 1, DEFAULT_GRID_PAGE_SIZE);
    expect(pDefault.totalPages).toBe(1);
    expect(pDefault.startIndex).toBe(0);
    expect(pDefault.endIndex).toBe(27);
    expect(pDefault.pageItems).toHaveLength(27);

    const p24Page1 = paginateOhtItems(items, 1, 24);
    expect(p24Page1.totalPages).toBe(2);
    expect(p24Page1.endIndex).toBe(24);

    const p24Page2 = paginateOhtItems(items, 2, 24);
    expect(p24Page2.startIndex).toBe(24);
    expect(p24Page2.endIndex).toBe(27);
    expect(p24Page2.pageItems).toHaveLength(3);
  });

  it('paginates 318 OHTs into 7 pages at default 48/page and clamps/handles All', () => {
    const items = Array.from({ length: 318 }, (_, i) => i + 1);
    expect(DEFAULT_GRID_PAGE_SIZE).toBe(48);

    const p1 = paginateOhtItems(items, 1, 48);
    expect(p1.totalPages).toBe(7);
    expect(p1.currentPage).toBe(1);
    expect(p1.startIndex).toBe(0);
    expect(p1.endIndex).toBe(48);
    expect(p1.pageItems).toHaveLength(48);

    const p7 = paginateOhtItems(items, 7, 48);
    expect(p7.currentPage).toBe(7);
    expect(p7.startIndex).toBe(288);
    expect(p7.endIndex).toBe(318);
    expect(p7.pageItems).toHaveLength(30);

    const clamped = paginateOhtItems(items, 99, 48);
    expect(clamped.currentPage).toBe(7);

    const all = paginateOhtItems(items, 4, 'all');
    expect(all.totalPages).toBe(1);
    expect(all.currentPage).toBe(1);
    expect(all.pageItems).toHaveLength(318);

    expect(shouldShowGridPagination(24, 24, 48)).toBe(false);
    expect(shouldShowGridPagination(26, 26, 48)).toBe(true);
    expect(shouldShowGridPagination(27, 27, 48)).toBe(true);
    expect(shouldShowGridPagination(318, 20, 'all')).toBe(true);
    expect(shouldShowGridPagination(318, 318, 48)).toBe(true);
  });

  it('caps and sorts flow summary bars to Top 20 descending out of 318 items', () => {
    const items = Array.from({ length: 318 }, (_, i) => ({
      id: `OHT-${String(i + 1).padStart(2, '0')}`,
      flowKld: i % 5 === 0 ? null : i === 7 ? 0 : i * 10,
    }));

    const result = selectTopFlowItems(items, (x) => x.flowKld, TOP_FLOW_CHART_LIMIT);
    expect(result.isCapped).toBe(true);
    expect(result.totalCount).toBe(318);
    expect(result.items).toHaveLength(20);
    expect(result.items[0].flowKld).toBe(3170);
    for (let i = 1; i < result.items.length; i++) {
      expect(result.items[i - 1].flowKld!).toBeGreaterThanOrEqual(result.items[i].flowKld!);
    }
    expect(result.items.every((item) => item.flowKld !== null)).toBe(true);
  });
});
