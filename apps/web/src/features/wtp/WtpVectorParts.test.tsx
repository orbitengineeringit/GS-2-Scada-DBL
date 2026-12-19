import { describe, expect, it, vi } from 'vitest';
import { StaticRouter } from 'react-router-dom/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { createEmptyWtpState } from '@dbl-scada/contracts';
import type { WtpZone } from './wtpReadings.js';
import { WtpScene } from './WtpScene.js';
import { MaterialDefs, Pump, SceneData } from './WtpEquipment.js';

// The server renderer has no SVG layout to measure.
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});

describe('WTP equipment at high zoom', () => {
  const sections = [
    'inlet',
    'clf',
    'chemical',
    'blower',
    'cwr',
    'sludge',
    'filter',
  ] as const;
  const demo = createEmptyWtpState();
  demo.isDemo = true;
  for (const [id, signal] of Object.entries(demo.signals)) {
    const value = id.endsWith('_trip')
      ? false
      : id.endsWith('_run')
        ? !id.includes('02')
        : id.endsWith('_pct')
          ? 65
          : 2;
    Object.assign(signal, { status: 'DEMO', quality: 'good', value });
  }

  const draw = (
    section?: WtpZone,
    focus?: string,
    state: typeof demo | null = demo,
  ) =>
    renderToStaticMarkup(
      <StaticRouter location="/wtp">
        <WtpScene section={section} focus={focus} state={state} />
      </StaticRouter>,
    );

  it('keeps hydraulic motion, actuator position and drive feedback independent', () => {
    const state = createEmptyWtpState(),
      s = state.signals;
    const live = {
      quality: 'good',
      status: 'LIVE',
      sampledAt: '2026-12-19T02:22:22Z',
    };
    Object.assign(s.inlet_flow_m3h, live, { value: 100 });
    Object.assign(s.filter06_flow_m3h, live, { value: 4 });
    Object.assign(s.flash_mixer_run, live, { value: false });
    Object.assign(s.clf01_actuator_open, live, { value: true });
    Object.assign(s.clf01_actuator_closed, live, { value: false });
    Object.assign(s.clf01_actuator_trip, live, { value: false });
    const html = draw('clf', undefined, state);
    expect(html).toContain('data-clf-valve="OPEN"');
    expect(html.match(/data-clf-through-flow/g)).toHaveLength(3);
    expect(html).toContain('data-flash-inlet');
    for (const name of ['clf01', 'clf02', 'clf03', 'flash_mixer'])
      expect(html).toContain(
        `data-wtp-drive="${name}_run" data-running="false"`,
      );
    s.clf01_actuator_closed.value = true;
    s.inlet_flow_m3h.status = 'STALE';
    s.flash_mixer_run.value = true;
    const next = draw('clf', undefined, state);
    expect(next).not.toContain('data-clf-valve="OPEN"');
    expect(next).not.toContain('data-clf-through-flow');
    expect(next).not.toContain('data-flash-inlet');
    expect(next).toContain(
      'data-wtp-drive="flash_mixer_run" data-running="true"',
    );
  });
  it('requires a healthy blower and open air inlet on the same sample and bed', () => {
    const state = createEmptyWtpState(),
      s = state.signals;
    const live = { status: 'LIVE', quality: 'good', value: true };
    Object.assign(s.blower01_run, live);
    Object.assign(s.blower01_trip, live, { value: false });
    Object.assign(s.filter07_inlet_level_m, live, { value: 2 });
    Object.assign(s.filter07_aiv2_open, live);
    for (const section of ['filter', undefined] as const) {
      const html = draw(section, undefined, state);
      expect(html.match(/data-air-scour="filter07"/g)).toHaveLength(1);
      expect(html).not.toContain('data-backwash="true"');
    }
    s.filter07_aiv2_open.sampledAt = '2026-12-19T00:00:00Z';
    expect(draw('filter', undefined, state)).not.toContain('data-air-scour');
    s.filter07_aiv2_open.sampledAt = s.blower01_run.sampledAt;
    s.blower01_trip.value = true;
    expect(draw('filter', undefined, state)).not.toContain('data-air-scour');
    s.blower01_trip.value = false;
    s.filter07_aiv2_open.status = 'STALE';
    expect(draw('filter', undefined, state)).not.toContain('data-air-scour');
  });
  it('retains metered ROF but stops travel across closed filter valves', () => {
    const state = createEmptyWtpState(),
      s = state.signals;
    const live = { status: 'LIVE', quality: 'good', value: false };
    Object.assign(s.filter01_flow_m3h, live, { value: 4.25 });
    for (const v of [
      s.filter01_fiv_open,
      s.filter01_fov1_open,
      s.filter01_fov2_open,
    ])
      Object.assign(v, live);
    const html = draw('filter', 'filter01_flow_m3h', state);
    expect(html).toContain('4.25');
    expect(html).not.toContain('data-wtp-flow="filter01_flow_m3h"');
    expect(html).not.toContain('data-actuator="clf03"');
    s.filter01_fov1_open.value = true;
    expect(draw('filter', 'filter01_flow_m3h', state)).toContain(
      'data-wtp-flow="filter01_flow_m3h"',
    );
  });
  it('keeps motor, valve travel, valve trip and metered flow independent', () => {
    const state = createEmptyWtpState(),
      s = state.signals;
    const live = { status: 'LIVE', quality: 'good', value: true };
    for (const point of [s.cwr_p01_run, s.cwr_p01_actuator_closed])
      Object.assign(point, live);
    for (const point of [
      s.cwr_p01_trip,
      s.cwr_p01_actuator_trip,
      s.cwr_p01_actuator_open,
      s.cwr_p01_actuator_opening,
      s.cwr_p01_actuator_closing,
    ])
      Object.assign(point, live, { value: false });
    Object.assign(s.cwr_flow_m3h, live, { value: 25 });
    const html = draw('cwr', undefined, state);
    expect(html).toContain('data-position="SHUT"');
    expect(html).toContain('data-wtp-drive="cwr_p01_run" data-running="true"');
    expect(html).not.toContain('data-cwr-moving="true"');
    s.cwr_p01_actuator_closed.value = false;
    s.cwr_p01_actuator_opening.value = true;
    expect(draw('cwr', undefined, state)).toContain('data-position="OPENING"');
    s.cwr_p01_actuator_trip.value = true;
    expect(draw('cwr', undefined, state)).toContain('data-position="TRIP"');
  });
  it('energizes only the common chlorine feed and confirmed pump branch', () => {
    const state = createEmptyWtpState(),
      s = state.signals;
    Object.assign(s.chlorine_p02_run, {
      status: 'LIVE',
      quality: 'good',
      value: true,
    });
    Object.assign(s.chlorine_p02_trip, {
      status: 'LIVE',
      quality: 'good',
      value: false,
    });
    for (const section of ['chemical', undefined] as const)
      expect(draw(section, undefined, state)).toContain('data-chlorine-feed');
    s.chlorine_p02_run.status = 'STALE';
    expect(draw('chemical', undefined, state)).not.toContain(
      'data-chlorine-feed',
    );
  });
  it('suppresses normal filtration during backwash only on the affected bed', () => {
    const state = createEmptyWtpState();
    const s = state.signals;
    const live = { quality: 'good', status: 'LIVE', value: 2 };
    Object.assign(s.filter01_flow_m3h, live);
    Object.assign(s.filter01_inlet_level_m, live);
    Object.assign(s.filter01_backwash_path, live, { value: true });
    for (const view of [
      draw(undefined, undefined, state),
      draw('filter', undefined, state),
      draw('filter', 'filter01_flow_m3h', state),
    ]) {
      expect(view.match(/data-backwash="true"/g)).toHaveLength(1);
      expect(view).toContain('data-wash-upflow');
      expect(view).not.toContain('data-water-route="filter"');
    }
    s.filter01_backwash_path.status = 'STALE';
    expect(draw('filter', undefined, state)).not.toContain('data-wash-upflow');
  });
  it('keeps both wash discharges full but only animates contributing paths', () => {
    const state = createEmptyWtpState();
    const s = state.signals;
    const live = { status: 'LIVE', quality: 'good' };
    const routes = (section?: WtpZone) => {
      const header = draw(section, undefined, state)
        .split('data-wash-line="discharge"')[1]
        ?.split('data-wtp-drive="blower02_run"')[0];
      return header
        ?.split('data-water-route="header"')
        .slice(1)
        .map((leg) => leg.includes('data-water-layers='));
    };
    expect(routes('blower')).toBeUndefined();
    Object.assign(s.wash_p01_run, live, { value: false });
    Object.assign(s.wash_p02_run, live, { value: true });
    expect(routes()).toEqual([false, true, true]);
    expect(routes('blower')).toEqual([false, true, true]);
    s.wash_p01_run.value = true;
    expect(routes('blower')).toEqual([true, true, true]);
    s.wash_p02_run.status = 'STALE';
    expect(routes('blower')).toEqual([true, false, true]);
    s.wash_p01_run.value = false;
    Object.assign(s.backwash_level_m, live, { value: 2 });
    expect(routes('blower')).toEqual([false, false, false]);
  });

  it('routes air only from running blowers into one common filter line', () => {
    const state = createEmptyWtpState();
    const s = state.signals;
    const routes = (section?: WtpZone) => {
      const svg = draw(section, undefined, state);
      const lines = Array.from(
        svg.matchAll(/data-air-route="([^"]+)"/g),
        (m) => m[1],
      );
      expect(svg.match(/data-air-intake=/g)?.length ?? 0).toBe(
        lines.filter((id) => id !== 'filter').length,
      );
      return lines;
    };
    expect(routes('blower')).toEqual([]);
    const on = { status: 'LIVE', quality: 'good', value: true };
    Object.assign(s.blower02_run, on);
    expect(routes('blower')).toEqual(['blower02', 'filter']);
    Object.assign(s.blower01_run, on);
    expect(routes()).toEqual(['blower02', 'blower01', 'filter']);
    Object.assign(s.blower02_trip, on);
    expect(routes('blower')).toEqual(['blower01', 'filter']);
    for (const change of [
      { status: 'STALE' },
      { status: 'OFFLINE' },
      { quality: 'bad' },
      { value: false },
    ]) {
      Object.assign(s.blower01_run, on, change);
      expect(routes('blower')).toEqual([]);
    }
  });

  it.each([undefined, ...sections])(
    'resolves only vector assets in %s',
    (section) => {
      for (const svg of [draw(section), draw(section, undefined, null)]) {
        const ids = new Set(
          [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]),
        );
        const missing = [...svg.matchAll(/(?:href="#|url\(#)([^")]+)/g)]
          .map((match) => match[1])
          .filter((id) => !ids.has(id));
        expect(missing).toEqual([]);
        expect(svg.match(/<image\b|\.(?:webp|png|jpeg|jpg)\b/gi)).toBeNull();
      }
    },
  );

  it('uses the same drive states, tank levels and flow directions across views', () => {
    const marks = (html: string) =>
      new Set(
        html.match(
          /data-wtp-(?:drive|level|flow)="[^"]+"(?: data-(?:running|pct|direction)="[^"]+")?/g,
        ),
      );
    const plant = draw();
    const overview = marks(plant);
    const separate = marks(sections.map((section) => draw(section)).join(''));
    expect(overview).toEqual(separate);
    expect(plant.match(/data-vt-pump=/g)).toHaveLength(4);
    expect(plant.match(/data-bed=/g)).toHaveLength(16);
    expect(plant.indexOf('data-wtp-drive="blower02_run"')).toBeLessThan(
      plant.indexOf('data-wtp-drive="blower01_run"'),
    );
    for (const drive of [
      'alum01_mixer_run',
      'lime01_mixer_run',
      'flash_mixer_run',
      'sludge_p01_run',
      'blower01_run',
      'clf01_run',
      'cwr_p01_run',
    ]) {
      expect(
        overview.has('data-wtp-drive="' + drive + '" data-running="true"'),
        drive,
      ).toBe(true);
    }
  });

  it.each([
    ['filter', 'filter01_flow_m3h'],
    ['filter', 'filter16_inlet_level_m'],
    ['chemical', 'lime02_pump_run'],
    ['chemical', 'chlorine_p01_run'],
    ['blower', 'blower02_run'],
    ['clf', 'clf01_run'],
    ['cwr', 'cwr_p02_run'],
    ['sludge', 'recirc_p01_run'],
    ['sludge', 'drying_level_m'],
  ] as const)(
    'keeps the same drawing when opening %s / %s directly',
    (zone, signal) => {
      const focused = draw(undefined, signal);
      expect(focused === draw(zone, signal)).toBe(true);
      expect(focused.includes('data-wtp-signal="' + signal + '"')).toBe(true);
      if (zone === 'filter')
        expect(focused.match(/data-bed=/g)).toHaveLength(1);
      else expect(focused.includes('equipment-window')).toBe(true);
    },
  );

  it('keeps nearby machines out of the close-up tab order', () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/wtp">
        <WtpScene state={demo} focus="blower02_run" onSelect={() => {}} />
      </StaticRouter>,
    );
    const active = [
      ...html.matchAll(/data-wtp-signal="([^"]+)"[^>]*tabindex="0"/gi),
    ];
    expect(active.map((match) => match[1])).toEqual(['blower02_run']);
  });

  it('drives vector motor colour and rotation only from fresh feedback', () => {
    const state = createEmptyWtpState();
    const render = () =>
      renderToStaticMarkup(
        <SceneData.Provider value={{ state, prefix: 'unit-' }}>
          <svg>
            <MaterialDefs prefix="unit-" />
            <Pump id="wash_p01_run" x={0} y={0} />
          </svg>
        </SceneData.Provider>,
      );
    const run = state.signals.wash_p01_run;
    const trip = state.signals.wash_p01_trip;
    for (const s of [run, trip])
      Object.assign(s, { quality: 'good', status: 'DEMO', value: false });
    expect(render()).toContain('href="#unit-pumpBody" fill="url(#unit-red)"');
    run.value = true;
    expect(render()).toContain('href="#unit-pumpBody" fill="url(#unit-green)"');
    expect(render()).toContain('wtp-coupling');
    run.status = 'STALE';
    expect(render()).toContain('href="#unit-pumpBody" fill="url(#unit-grey)"');
    expect(render()).not.toContain('wtp-coupling');
  });
});
