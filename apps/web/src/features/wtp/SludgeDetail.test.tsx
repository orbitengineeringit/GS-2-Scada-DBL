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

      for (const unit of ['sludge', 'drying', 'recirc'] as const) {
        const run = state.signals[`${unit}_p02_run`];
        const trip = state.signals[`${unit}_p02_trip`];
        Object.assign(run, { quality: 'good', status: 'DEMO', value: true });
        Object.assign(trip, { quality: 'good', status: 'DEMO', value: false });
        const moving = draw();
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
