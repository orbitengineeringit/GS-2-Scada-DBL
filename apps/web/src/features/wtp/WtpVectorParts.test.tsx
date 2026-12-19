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
