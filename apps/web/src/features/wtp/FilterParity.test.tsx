import { createEmptyWtpState } from '@dbl-scada/contracts';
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
      expect(svg.includes('wtp-travel')).toBe(
        direction === 'forward' || direction === 'reverse',
      );
      expect(svg.includes('media-fines')).toBe(false);
    }
  });
});
