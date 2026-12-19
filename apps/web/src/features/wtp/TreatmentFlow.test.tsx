import { createEmptyWtpState, type WtpLiveState } from '@dbl-scada/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, it, expect } from 'vitest';
import {
  BypassGate,
  ClarifierFeeds,
  ClarifierManifold,
} from './TreatmentFlow.js';
import { SceneData } from './WtpEquipment.js';
import { WtpScene } from './WtpScene.js';
import { signalLabel } from './wtpReadings.js';

const fresh = (value: number | boolean) =>
  ({ value, status: 'LIVE', quality: 'good' }) as const;
function route(state: WtpLiveState) {
  return renderToStaticMarkup(
    <SceneData.Provider value={{ state, prefix: 'test-' }}>
      <svg>
        <ClarifierFeeds />
        <ClarifierManifold />
      </svg>
    </SceneData.Provider>,
  );
}

describe('Raw water and clarification', () => {
  it('keeps the bores filled up to the sockets and joins the header with straight tees', () => {
    const state = createEmptyWtpState();
    for (const flow of [0, 130]) {
      Object.assign(state.signals.inlet_flow_m3h, fresh(flow));
      Object.assign(state.signals.clarified_flow_m3h, fresh(flow));
      const svg = route(state);
      for (const [i, end] of ['L504 153', 'V155', 'L809 153'].entries()) {
        const feed = svg.split(`data-clf-inlet="${i + 1}"`)[1];
        const tube = feed.match(/<path d="([^"]+)"/)?.[1];
        expect(tube?.endsWith(end)).toBe(true);
        expect(feed.includes(`d="${tube}" stroke="#007ab6"`)).toBe(true);
      }
      for (const x of [656, 845]) {
        expect(svg.includes(`d="M${x} 164V197" stroke="#007ab6"`)).toBe(true);
        expect(svg.includes(`M${x} 164V190Q`)).toBe(false);
      }
    }
  });

  it('uses the same raw water labels on the diagram and in the readings list', () => {
    const svg = renderToStaticMarkup(
      <StaticRouter location="/wtp">
        <WtpScene state={null} section="clf" />
      </StaticRouter>,
    );
    expect(signalLabel('aeration_ph')).toBe('Raw Water pH');
    expect(signalLabel('aeration_turbidity_ntu')).toBe('Raw Water Turbidity');
    for (const label of ['Raw Water pH', 'Raw Water Turbidity'])
      expect(svg.includes(label)).toBe(true);
    expect(svg.match(/data-clf-inlet=/g)).toHaveLength(3);
    const feeds = svg.indexOf('data-wtp-route="flash-to-clf"');
    const collector = svg.indexOf('data-wtp-route="clf-to-filters"');
    expect(collector).toBeGreaterThan(feeds);
    for (const id of ['clf01', 'clf02', 'clf03']) {
      const tank = svg.indexOf(`data-wtp-drive="${id}_run"`);
      expect(tank).toBeGreaterThan(-1);
      expect(feeds).toBeGreaterThan(tank);
    }
    expect(svg.match(/data-wtp-fitting="bypass-gate"/g)).toHaveLength(1);
    const gate = renderToStaticMarkup(
      <svg>
        <BypassGate />
      </svg>,
    );
    expect(gate).not.toMatch(
      /water-route|data-wtp-drive|button|onClick|OPEN|CLOSED/,
    );
  });

  it('keeps unmetered motion schematic and requires fresh positive flow across the plant', () => {
    const state = createEmptyWtpState();
    const s = state.signals;
    Object.assign(s.inlet_flow_m3h, fresh(128));
    const before = route(state);
    expect(before.match(/data-water-route="process"/g)).toHaveLength(3);
    expect(before).toContain('M626 277V155');
    Object.assign(s.filter13_flow_m3h, fresh(3));
    const through = route(state);
    expect(through.match(/data-water-route="process"/g)).toHaveLength(6);
    expect(through).not.toMatch(/data-water-route="(meter|pump)"/);
    s.filter13_flow_m3h.status = 'STALE';
    expect(route(state)).toBe(before);
    s.filter13_flow_m3h.status = 'LIVE';
    for (const change of [
      { value: 0 },
      { value: -2 },
      { value: null },
      { ...fresh(12), status: 'STALE' },
      { ...fresh(12), quality: 'bad' },
    ]) {
      Object.assign(s.inlet_flow_m3h, change);
      expect(route(state)).not.toContain('data-water-layers');
    }
  });

  it('honours a fitted clarified flow meter including zero, missing, stale and reverse', () => {
    const state = createEmptyWtpState();
    const s = state.signals;
    Object.assign(s.inlet_flow_m3h, fresh(130));
    Object.assign(s.filter01_flow_m3h, fresh(4));
    for (const [status, value, direction] of [
      ['LIVE', 0, 'stopped'],
      ['OFFLINE', 8, 'unknown'],
      ['STALE', 8, 'unknown'],
      ['LIVE', null, 'unknown'],
      ['LIVE', -23, 'reverse'],
      ['LIVE', 5, 'forward'],
    ] as const) {
      Object.assign(s.clarified_flow_m3h, { status, value, quality: 'good' });
      const svg = route(state).split('data-wtp-route="clf-to-filters"')[1];
      expect(svg).toContain('data-direction="' + direction + '"');
      expect(svg.includes('data-water-route="meter"')).toBe(
        direction === 'forward' || direction === 'reverse',
      );
      expect(svg.includes('data-water-route="process"')).toBe(
        direction === 'forward',
      );
    }
  });
});
