import {
  HistorySortFieldSchema,
  OHT_IDS,
  ohtHasFlowMeter,
  type HistoryRecord,
} from '@dbl-scada/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  appendHistoryBatch,
  formatOhtHistoryTimestamp,
  historyRequestParams,
  OhtHistory,
  pinHistoryRange,
} from './HistoryPage.js';

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});

function renderReport(location: string, embedded = false) {
  return renderToStaticMarkup(
    <StaticRouter location={location}>
      <OhtHistory embedded={embedded} />
    </StaticRouter>,
  );
}

describe('OHT report sheets', () => {
  it('uses one table with the configured tank selector below it', () => {
    const html = renderReport('/history');
    expect(html.match(/<table\b/g)).toHaveLength(1);
    expect(html.indexOf('aria-label="Report sections"')).toBeGreaterThan(
      html.indexOf('</table>'),
    );
    expect(html).toContain('aria-pressed="true">All OHTs</button>');
    for (const id of OHT_IDS) expect(html).toContain('>' + id + '</button>');
    expect(html).toContain('aria-label="Filters" aria-expanded="false"');
    expect(html).toContain('aria-label="Print current page"');
  });

  it('offers both directions for each sortable column, defaulting to newest', () => {
    const html = renderReport('/history');
    expect(html).toContain('aria-label="Sort records"');
    expect(html).toContain('value="time:desc" selected="">Time (Newest)');
    expect(html).toContain('value="time:asc">Time (Oldest)');
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain('title="Sort records by Event time"');
    for (const field of HistorySortFieldSchema.options) {
      expect(html).toContain('value="' + field + ':asc"');
      expect(html).toContain('value="' + field + ':desc"');
    }
  });

  it('respects direct links and instrument support in global and embedded reports', () => {
    for (const id of OHT_IDS) {
      const global = renderReport('/history?oht=' + id);
      const embedded = renderReport('/oht/' + id + '?tab=history', true);
      expect(global).toContain('aria-pressed="true">' + id + '</button>');
      expect(embedded).not.toContain('aria-label="Report sections"');
      for (const html of [global, embedded]) {
        const head = html.slice(
          html.indexOf('<thead>'),
          html.indexOf('</thead>'),
        );
        expect(head).toContain('Level');
        expect(head).toContain('Chlorine');
        expect(head.includes('Flow')).toBe(ohtHasFlowMeter(id));
        expect(head.includes('Totalizer')).toBe(ohtHasFlowMeter(id));
        expect(html).not.toContain('value="ohtId:asc"');
        expect(html).toContain('value="time:asc"');
        expect(html.includes('value="flow_m3h:desc"')).toBe(
          ohtHasFlowMeter(id),
        );
        expect(html.includes('value="totalizer_m3:asc"')).toBe(
          ohtHasFlowMeter(id),
        );
      }
    }
  });
});

function reading(minute: number, totalizer: number | null): HistoryRecord {
  const bucketAt = new Date(
    Date.parse('2026-12-22T18:30Z') + minute * 60_000,
  ).toISOString();
  return {
    id: OHT_IDS[0] + '-' + bucketAt,
    bucketAt,
    bucketAtIst: new Date(Date.parse(bucketAt) + 330 * 60_000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' '),
    ohtId: OHT_IDS[0],
    level_pct: 0,
    chlorine_mg_l: null,
    flow_m3h: 0,
    totalizer_m3: totalizer,
    sampleCount: 1,
    quality: 'good',
    resolution: '1m',
  };
}

describe('OHT report requests and display order', () => {
  it('pins the initial IST day for cursor and export requests, and re-resolves the preset on refresh', () => {
    const query = {
      preset: 'today' as const,
      resolution: '5m' as const,
      sortField: 'time' as const,
      sortDir: 'asc' as const,
    };
    const bounds = {
      from: '2026-12-22T18:30:00.000Z',
      to: '2026-12-23T18:30:00.000Z',
    };
    const pinned = pinHistoryRange(query, bounds);
    expect(pinned).toEqual({ ...query, preset: 'custom', ...bounds });
    const next = historyRequestParams(pinned, 'cursor');
    expect(Object.fromEntries(next)).toMatchObject(pinned);
    expect(pinHistoryRange(query)).toEqual(query);
    expect(historyRequestParams(query).get('preset')).toBe('today');
    expect(historyRequestParams(query).has('from')).toBe(false);
  });

  it('keeps sorting and the exact export range across pages and drops the cursor for a fresh request', () => {
    const query = {
      preset: 'custom' as const,
      from: '2026-12-22T18:30:00.000Z',
      to: '2026-12-23T18:30:00.000Z',
      timeOfDayStart: '00:00',
      timeOfDayEnd: '12:30',
      resolution: '1m' as const,
      ohtIds: [OHT_IDS[0]],
      sortField: 'time' as const,
      sortDir: 'asc' as const,
    };
    const first = historyRequestParams(query);
    const next = historyRequestParams(query, 'server-cursor');
    expect(next.get('cursor')).toBe('server-cursor');
    next.delete('cursor');
    expect(next.toString()).toBe(first.toString());
    expect(first.has('cursor')).toBe(false);
    expect(Object.fromEntries(first)).toMatchObject({
      ...query,
      ohtIds: OHT_IDS[0],
    });
    expect(
      historyRequestParams({ ...query, sortDir: 'desc' }).get('sortDir'),
    ).toBe('desc');
    expect(query).not.toHaveProperty('cursor');
    expect(query).not.toHaveProperty('limit');
  });

  it('preserves server order beyond 500 readings and ignores repeated boundary rows', () => {
    const rows = Array.from({ length: 521 }, (_, i) => reading(i, i));
    const size = Number(
      historyRequestParams({ preset: 'today', resolution: '1m' }).get('limit'),
    );
    for (const page of [10, 25, 50, 100]) expect(size % page).toBe(0);
    for (const ordered of [rows, [...rows].reverse()]) {
      let loaded: HistoryRecord[] = [];
      for (let i = 0; i < ordered.length; i += size) {
        loaded = appendHistoryBatch(
          loaded,
          ordered.slice(Math.max(0, i - 1), i + size),
        );
      }
      expect(loaded).toEqual(ordered);
    }
  });

  it('formats OHT row timestamps from UTC ISO into DD Mon YYYY and 12-hour AM/PM IST', () => {
    expect(
      formatOhtHistoryTimestamp('2026-12-23T19:30:00.000Z', '2026-12-24 01:00:00'),
    ).toEqual({
      date: '24 Dec 2026',
      time: '01:00:00 AM',
    });
    expect(
      formatOhtHistoryTimestamp('2026-09-05T06:30:00.000Z', '2026-09-05 12:00:00'),
    ).toEqual({
      date: '05 Sep 2026',
      time: '12:00:00 PM',
    });
    expect(formatOhtHistoryTimestamp(null, '2026-12-24 01:00:00')).toEqual({
      date: '2026-12-24',
      time: '01:00:00',
    });
    expect(formatOhtHistoryTimestamp('invalid-date', null)).toEqual({
      date: '—',
      time: '',
    });
  });

  it('omits report summary strip and Samples column from OHT history markup', () => {
    const html = renderReport('/history');
    expect(html).not.toContain('Summary of');
    expect(html).not.toContain('loaded readings');
    expect(html).not.toContain('Summary, Data');
    const head = html.slice(html.indexOf('<thead>'), html.indexOf('</thead>'));
    expect(head).not.toContain('Samples');
  });
});
