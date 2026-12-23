import { createEmptyWtpState, type WtpSignalId } from '@dbl-scada/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SceneData } from './WtpEquipment.js';
import { Bed, FilterSection } from './WtpSections.js';
import { FilterBank } from './WtpUnits.js';

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});

describe('Filter beds in overview, section and single views', () => {
  it('shares static media per bank while only the washing bed expands', () => {
    const state = createEmptyWtpState();
    Object.assign(state.signals.filter09_backwash_path, {
      status: 'LIVE',
      quality: 'good',
      value: true,
    });
    const svg = renderToStaticMarkup(
      <SceneData.Provider value={{ state, prefix: 'test-' }}>
        <svg>
          <FilterBank />
          <FilterSection />
          <Bed index={16} />
        </svg>
      </SceneData.Provider>,
    );
    const drains = [...svg.matchAll(/id="(bed\w+drain)"/g)].map((m) => m[1]);
    expect(new Set(drains).size).toBe(3);
    expect(
      drains.map((id) => svg.split('fill="url(#' + id + ')"').length - 1),
    ).toEqual([16, 16, 1]);
    expect(svg.match(/<rect y="-4" width="100" height="16"/g)).toHaveLength(2);
  });

  it('scales each visible water window from its own metre reading, independent of other beds', () => {
    const state = createEmptyWtpState();
    const cases = [
      [0, 0],
      [0.875, 25],
      [1.75, 50],
      [2.625, 75],
      [3.5, 100],
      [3.81, 100],
    ];
    const beds = Array.from({ length: 16 }, (_, i) => {
      const id = 'filter' + String(i + 1).padStart(2, '0') + '_inlet_level_';
      const [metres, pct] = cases[i % cases.length];
      const live = { status: 'LIVE', quality: 'good' };
      Object.assign(state.signals[(id + 'm') as WtpSignalId], live, {
        value: metres,
      });
      Object.assign(state.signals[(id + 'pct') as WtpSignalId], live, {
        value: 91,
      });
      return { id, pct };
    });
    for (const view of [
      <FilterBank />,
      <FilterSection />,
      <Bed index={16} />,
    ]) {
      const svg = renderToStaticMarkup(
        <SceneData.Provider value={{ state, prefix: 'test-' }}>
          <svg>{view}</svg>
        </SceneData.Provider>,
      );
      for (const { id, pct } of view.type === Bed ? beds.slice(-1) : beds) {
        const window = svg
          .split('data-wtp-level="' + id + 'pct"')[1]
          .split('</svg>')[0];
        expect(window).toContain('data-pct="' + pct + '"');
        const space = Number(window.match(/<rect [^>]*height="([^"]+)"/)?.[1]);
        const water = Number(window.match(/<svg [^>]*height="([^"]+)"/)?.[1]);
        expect(water).toBeCloseTo((space * pct) / 100);
      }
      if (view.type !== Bed) expect(svg).toContain('3.81');
    }
  });

  it('does not fill from an obsolete percentage when the metre signal is unavailable', () => {
    const state = createEmptyWtpState();
    const { filter09_inlet_level_m: depth, filter09_inlet_level_pct: legacy } =
      state.signals;
    Object.assign(legacy, { value: 37, status: 'LIVE', quality: 'good' });
    const draw = () =>
      renderToStaticMarkup(
        <SceneData.Provider value={{ state, prefix: 'test-' }}>
          <svg>
            <Bed index={9} />
          </svg>
        </SceneData.Provider>,
      );
    expect(draw()).toContain('data-pct="37"');
    for (const status of ['STALE', 'OFFLINE', 'FAULT', 'LIVE']) {
      Object.assign(depth, {
        status,
        value: status === 'LIVE' ? null : 1.75,
        quality: status === 'FAULT' ? 'bad' : 'good',
      });
      const svg = draw();
      expect(svg).toContain('data-pct="unknown"');
      expect(svg).not.toContain('wtp-water-window');
      expect(svg).not.toContain('data-wtp-signal="filter09_inlet_level_pct"');
    }
  });

  it.each(
    [<FilterBank />, <FilterSection />].map((view) => ({
      view,
      pitch: view.type === FilterBank ? 111 : 119,
    })),
  )(
    'routes both rows from the outer feed to the left collector with pitch $pitch',
    ({ view, pitch }) => {
      const state = createEmptyWtpState();
      const draw = () =>
        renderToStaticMarkup(
          <SceneData.Provider value={{ state, prefix: 'test-' }}>
            <svg>{view}</svg>
          </SceneData.Provider>,
        );
      const forward = { value: 4, quality: 'good', status: 'LIVE' };
      Object.assign(state.signals.filter03_flow_m3h, forward);
      Object.assign(state.signals.filter09_flow_m3h, forward, {
        status: 'OFFLINE',
      });
      Object.assign(state.signals.filter10_flow_m3h, forward, {
        quality: 'bad',
      });
      Object.assign(state.signals.filter16_flow_m3h, forward, { value: 0 });
      const upperOnly = draw();
      expect(upperOnly.match(/>INLET<\/text>/g)).toHaveLength(16);
      expect(upperOnly.match(/>OUTLET<\/text>/g)).toHaveLength(16);
      expect(upperOnly.match(/class="media-fall"/g)).toHaveLength(1);
      expect(upperOnly.includes(`d="M10 38H${66 + 2 * pitch}"`)).toBe(true);
      expect(upperOnly.includes(`d="M${66 + 2 * pitch} 216H10"`)).toBe(true);

      Object.assign(state.signals.filter11_flow_m3h, forward);
      Object.assign(state.signals.filter15_flow_m3h, forward);
      const both = draw();
      expect(both.match(/class="media-fall"/g)).toHaveLength(3);
      // Lower feed travels right to left up to bed 11. Bed 15 starts the collector.
      expect(both.includes(`V391q0 11-11 11H${66 + 2 * pitch + 49}"`)).toBe(
        true,
      );
      expect(both.includes(`d="M${66 + 6 * pitch} 216H10"`)).toBe(true);
      for (let i = 1; i <= 16; i++) {
        const feed = both
          .split(`data-filter-feed="${i}"`)[1]
          .split('data-filter-outlet=')[0];
        expect(feed.includes('data-water-route="filter"')).toBe(
          [3, 11, 15].includes(i),
        );
        expect(feed.includes(i <= 8 ? 'M0 38V63' : 'M49 402V256')).toBe(true);
      }
    },
  );

  it.each([
    { status: 'DEMO', value: 5, direction: 'forward' },
    { status: 'LIVE', value: 0, direction: 'stopped' },
    { status: 'LIVE', value: -5, direction: 'reverse' },
    { status: 'STALE', value: 5, direction: 'unknown' },
  ])('renders $direction flow consistently', ({ status, value, direction }) => {
    const state = createEmptyWtpState();
    Object.assign(state.signals.filter16_flow_m3h, {
      quality: 'good',
      status,
      value,
    });
    for (const view of [
      <FilterBank />,
      <FilterSection />,
      <Bed index={16} />,
    ]) {
      const svg = renderToStaticMarkup(
        <SceneData.Provider value={{ state, prefix: 'test-' }}>
          <svg>{view}</svg>
        </SceneData.Provider>,
      );
      const count = view.type === Bed ? 1 : 16;
      expect(svg.match(/data-bed=/g)).toHaveLength(count);
      expect(svg.match(/data-filter-media=/g)).toHaveLength(count);
      expect(
        svg.includes(
          `data-wtp-flow="filter16_flow_m3h" data-direction="${direction}"`,
        ),
      ).toBe(true);
      expect(svg.includes('data-water-route="filter"')).toBe(
        direction === 'forward',
      );
      expect(svg.includes('class="media-fall"')).toBe(direction === 'forward');
      expect(svg.includes('wtp-travel')).toBe(
        direction === 'forward' || direction === 'reverse',
      );
      expect(svg.includes('media-fines')).toBe(false);
    }
  });
});
