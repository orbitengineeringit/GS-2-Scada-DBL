import { createEmptyWtpState, type WtpLiveState } from '@dbl-scada/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WtpScene } from './WtpScene.js';

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});

function draw(state: WtpLiveState, overview = false) {
  return renderToStaticMarkup(
    <StaticRouter location="/wtp">
      <WtpScene section={overview ? undefined : 'cwr'} state={state} />
    </StaticRouter>,
  );
}

function live(value: boolean | number) {
  return { value, quality: 'good', status: 'LIVE' } as const;
}

function outlet(svg: string, line: 'cwr' | 'booster') {
  const group = svg.split(`data-wtp-flow="${line}_flow_m3h"`)[1];
  return {
    direction: group?.match(/data-direction="([^"]+)"/)?.[1],
    path: group?.match(/<path d="([^"]+)"/)?.[1],
  };
}

describe('Clear water reservoir routing', () => {
  it.each([true, false])(
    'joins active pumps to their own outlet and keeps rear spans still (overview %s)',
    (overview) => {
      const state = createEmptyWtpState();
      const { signals } = state;
      Object.assign(signals.cwr_flow_m3h, live(30));
      Object.assign(signals.booster_flow_m3h, live(12));
      for (const unit of ['cwr_p01', 'cwr_p03', 'booster_p02'] as const) {
        Object.assign(signals[`${unit}_run`], live(true));
        Object.assign(signals[`${unit}_trip`], live(false));
      }
      const svg = draw(state, overview);
      expect(svg.match(/data-cwr-moving="true"/g)).toHaveLength(3);
      expect(outlet(svg, 'cwr')).toEqual({
        direction: 'forward',
        path: 'M351 580H85',
      });
      expect(outlet(svg, 'booster')).toEqual({
        direction: 'forward',
        path: 'M665 646H817',
      });
      expect(svg).toMatch(/data-water-route="header".*?<path d="M607 580H85"/);
      Object.assign(signals.booster_p01_run, live(true));
      Object.assign(signals.booster_p01_trip, live(false));
      expect(outlet(draw(state, overview), 'booster').path).toBe(
        'M557 666V657Q557 646 568 646H817',
      );
    },
  );

  it('keeps motor feedback independent of zero, stale and reverse flow', () => {
    const state = createEmptyWtpState();
    const { signals } = state;
    Object.assign(signals.cwr_p02_run, live(true));
    Object.assign(signals.cwr_p02_trip, live(false));
    Object.assign(signals.cwr_pressure_bar, live(4));
    Object.assign(signals.cwr_flow_m3h, live(0));
    const still = draw(state);
    expect(still).toContain('data-wtp-drive="cwr_p02_run" data-running="true"');
    expect(still).toContain('data-water-route="header"');
    expect(still).not.toContain('data-water-layers=');
    Object.assign(signals.cwr_flow_m3h, live(20), { status: 'STALE' });
    expect(draw(state)).not.toContain('data-water-layers=');
    Object.assign(signals.cwr_flow_m3h, live(-20));
    const reverse = draw(state);
    expect(outlet(reverse, 'cwr')).toEqual({
      direction: 'reverse',
      path: 'M183 580H85',
    });
    expect(reverse).not.toContain('data-cwr-moving="true"');
    Object.assign(signals.cwr_flow_m3h, live(20));
    expect(draw(state).match(/data-water-route="pump"/g)).toHaveLength(2);
    signals.cwr_p02_run.status = 'STALE';
    expect(draw(state)).not.toContain('data-water-route="pump"');
    Object.assign(signals.cwr_p02_run, live(true));
    Object.assign(signals.cwr_p02_trip, live(true));
    expect(draw(state)).not.toContain('data-water-route="pump"');
  });

  it('returns positive filter discharge to the fresh level, independent of dosing', () => {
    const state = createEmptyWtpState();
    const { signals } = state;
    Object.assign(signals.filter16_flow_m3h, live(4));
    Object.assign(signals.cwr_level_pct, live(25));
    const wet = draw(state);
    expect(wet).toContain('data-cwr-inlet="filters"');
    expect(wet).toContain('682 759V765V790');
    expect(wet).not.toContain('data-medium="chlorine"');
    signals.cwr_level_pct.status = 'STALE';
    expect(draw(state)).not.toContain('682 759V765V790');
    signals.filter16_flow_m3h.status = 'STALE';
    expect(draw(state)).not.toContain('data-cwr-inlet=');
    Object.assign(signals.filter16_flow_m3h, live(-4));
    expect(draw(state)).not.toContain('data-cwr-inlet=');
  });
});
