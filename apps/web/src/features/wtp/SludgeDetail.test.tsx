import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createEmptyWtpState } from '@dbl-scada/contracts';
import { SceneData } from './WtpEquipment.js';
import { SludgeDetail } from './SludgeDetail.js';

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});

describe('WTP sludge overview and standalone', () => {
  it.each([true, false])(
    'shows the same drives, levels and fresh routes (compact %s)',
    (compact) => {
      const state = createEmptyWtpState();
      const draw = () =>
        renderToStaticMarkup(
          <SceneData.Provider value={{ state, prefix: 'unit-' }}>
            <svg>
              <SludgeDetail compact={compact} />
            </svg>
          </SceneData.Provider>,
        );
      const empty = draw();
      expect(empty.match(/data-wtp-drive=/g)).toHaveLength(6);
      expect(empty.match(/data-wtp-fitting="sludge-bed"/g)).toHaveLength(8);
      expect(empty.match(/data-wtp-level=/g)).toHaveLength(3);
      expect(empty).not.toContain('data-medium=');
      expect(empty).toContain('data-wtp-route="filter-waste"');
      const waste = state.signals.filter11_backwash_path;
      const level = state.signals.sludge_level_m;
      Object.assign(waste, { quality: 'good', status: 'LIVE', value: true });
      expect(draw()).toContain('data-wash-beds="11"');
      if (compact) {
        expect(draw()).toContain('data-waste-column="3"');
        expect(draw()).not.toContain('data-waste-column="4"');
        Object.assign(state.signals.filter07_backwash_path, waste);
        expect(draw()).toContain('data-wash-beds="7,11"');
        expect(draw()).toContain('data-waste-column="7"');
        state.signals.filter07_backwash_path.status = 'STALE';
      }
      expect(draw()).toContain('data-medium="waste"');
      expect(draw()).not.toContain('data-waste-impact');
      Object.assign(level, { quality: 'good', status: 'LIVE', value: 4 });
      expect(draw()).toContain('data-waste-impact');
      level.status = 'STALE';
      expect(draw()).not.toContain('data-waste-impact');
      level.status = 'LIVE';
      for (const [status, value, quality] of [
        ['LIVE', false, 'good'],
        ['LIVE', -1, 'good'],
        ['LIVE', null, 'good'],
        ['LIVE', true, 'bad'],
        ['STALE', true, 'good'],
        ['OFFLINE', true, 'good'],
      ]) {
        Object.assign(waste, { status, value, quality });
        const stopped = draw();
        expect(stopped).not.toContain('data-medium="waste"');
        expect(stopped).not.toContain('data-waste-impact');
      }

      for (const unit of ['sludge', 'drying', 'recirc'] as const) {
        const run = state.signals[`${unit}_p02_run`];
        const trip = state.signals[`${unit}_p02_trip`];
        Object.assign(run, { quality: 'good', status: 'DEMO', value: true });
        Object.assign(trip, { quality: 'good', status: 'DEMO', value: false });
        const moving = draw();
        const parallel = moving
          .split(`data-wtp-fitting="${unit}_p01_run"`)[1]
          .split(`data-wtp-drive="${unit}_p01_run"`)[0];
        expect(parallel.includes('data-water-route="header"')).toBe(true);
        expect(parallel.includes('data-water-layers=')).toBe(false);
        expect(moving).toContain(
          `data-wtp-drive="${unit}_p02_run" data-running="true"`,
        );
        expect(moving).toContain(
          unit === 'recirc' ? 'data-medium="return"' : 'data-medium="sludge"',
        );
        expect(moving).not.toContain(
          unit === 'recirc' ? 'data-medium="sludge"' : 'data-medium="return"',
        );
        run.status = 'STALE';
        expect(draw()).not.toContain('data-medium=');
      }
    },
  );
});
