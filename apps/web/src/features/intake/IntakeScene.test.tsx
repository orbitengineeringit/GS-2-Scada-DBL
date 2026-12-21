import { createEmptyIntakeState } from '@dbl-scada/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IntakeScene } from './IntakeScene.js';
import { pumpSlots } from './readings.js';
import { wellNightStrength } from './wellVisual.js';

const sample = (value: number | boolean) => ({
  value,
  sampledAt: '2026-12-18T00:00:00Z',
  receivedAt: null,
  status: 'LIVE' as const,
  quality: 'good' as const,
});

function fixture(index = 1) {
  const state = createEmptyIntakeState();
  state.signals.flow_m3h = sample(120);
  pumpSlots.forEach((pump, i) => {
    state.signals[pump.run] = sample(i === index);
  });
  const draw = () => renderToStaticMarkup(<IntakeScene state={state} />);
  return { state, draw };
}

describe('Intake well lighting', () => {
  it.each([
    ['00:00', 1],
    ['05:30', 1],
    ['06:00', 0.5],
    ['06:30', 0],
    ['12:00', 0],
    ['18:00', 0],
    ['18:30', 0.5],
    ['19:00', 1],
    ['23:59', 1],
  ] as const)('uses plant time at %s IST', (time, strength) => {
    const instant = Date.parse(`2026-12-21T${time}:00+05:30`);
    expect(wellNightStrength(instant)).toBe(strength);
  });

  it('keeps empty, stale and unavailable levels distinct from shaded water', () => {
    const { state, draw } = fixture();
    state.signals.well_level_pct = sample(0);
    expect(draw()).not.toContain('data-well-night=');
    state.signals.well_level_pct = sample(60);
    expect(draw()).toContain('data-well-night=');
    state.signals.well_level_pct.status = 'STALE';
    expect(draw()).not.toContain('data-well-night=');
    state.signals.well_level_pct.value = null;
    expect(draw()).not.toContain('data-well-night=');
  });
});

describe('Intake common header', () => {
  it('colours each motor from its feedback even at zero flow', () => {
    const { state, draw } = fixture(2);
    state.signals.flow_m3h = sample(0);
    const motors = () =>
      Array.from(draw().matchAll(/data-motor-state="([^"]+)"/g), (m) => m[1]);
    expect(motors()).toEqual(['off', 'off', 'run', 'off']);
    state.signals.p01_run.status = 'STALE';
    state.signals.p02_run.status = 'OFFLINE';
    state.signals.p03_trip = sample(true);
    state.signals.p04_trip = sample(true);
    expect(motors()).toEqual(['unknown', 'unknown', 'unknown', 'trip']);
  });

  it.each([0, 1, 2, 3])(
    'starts the schematic wave at active tee %i and resumes after the meter',
    (index) => {
      const { draw } = fixture(index);
      const html = draw();
      for (const [i, pump] of pumpSlots.entries()) {
        const tee =
          'data-branch="' + pump.name + '" data-intake-header-motion="pump"';
        expect(html.includes(tee)).toBe(i >= index);
      }
      expect(html.match(/data-intake-header-motion="pump"/g)).toHaveLength(
        5 - index,
      );
      expect(html).not.toContain('data-flow-direction=');
    },
  );

  it('keeps the upstream branch still with two separate running pumps', () => {
    const { state, draw } = fixture();
    state.signals.p04_run = sample(true);
    const html = draw();
    expect(html.match(/data-vt-suction=/g)).toHaveLength(2);
    expect(html.match(/data-intake-header-motion="pump"/g)).toHaveLength(4);
  });

  it('requires fresh pump feedback and positive delivery for schematic travel', () => {
    const { state, draw } = fixture();
    const still = () => {
      const html = draw();
      expect(html).not.toContain('data-intake-header-motion');
      expect(html).not.toContain('data-vt-suction');
    };
    state.signals.flow_m3h.status = 'STALE';
    still();
    state.signals.flow_m3h = sample(0);
    still();
    state.signals.flow_m3h = sample(-1);
    still();
    state.signals.flow_m3h = sample(120);
    state.signals.p02_run.status = 'OFFLINE';
    still();
    state.signals.p02_run = sample(true);
    state.signals.p02_trip = sample(true);
    still();
    state.signals.p02_trip = sample(false);
    state.signals.p02_flow_m3h = sample(0);
    still();
  });

  it('respects a signed reverse meter and does not animate a forward pump route', () => {
    const { state, draw } = fixture();
    state.flowDirection = 'away_from_wtp';
    const html = draw();
    expect(html).toContain('data-flow-direction="reverse"');
    expect(html).not.toContain('data-intake-header-motion="pump"');
    expect(html).not.toContain('data-vt-suction');
  });

  it('drives DeckCabinet doors and feeder drop lines from honest incomer telemetry', () => {
    const { state, draw } = fixture();
    const unmapped = draw();
    expect(unmapped).toContain('data-select-signal="incom1_voltage_v"');
    expect(unmapped).toContain('data-select-signal="incom2_voltage_v"');
    expect(unmapped).toContain('data-incomer-door="incom1" data-incomer-mode="PENDING"');
    expect(unmapped).toContain('data-incomer-door="incom2" data-incomer-mode="PENDING"');
    expect(unmapped).toContain('data-incomer-feeder="incom1" data-incomer-mode="PENDING" data-incomer-energized="no"');
    expect(unmapped).not.toContain('data-incomer-pulse=');

    state.signals.incom1_voltage_v = sample(6433.6);
    state.signals.incom1_current_a = sample(18.4);
    state.signals.incom2_voltage_v = sample(6433.6);
    state.signals.incom2_current_a = sample(0);
    const energized = draw();
    expect(energized).toContain('data-incomer-door="incom1" data-incomer-mode="LOAD"');
    expect(energized).toContain('data-incomer-door="incom2" data-incomer-mode="NO_LOAD"');
    expect(energized).toContain('data-incomer-pulse="incom1"');
    expect(energized).not.toContain('data-incomer-pulse="incom2"');

    state.signals.incom1_voltage_v.status = 'OFFLINE';
    const offline = draw();
    expect(offline).toContain('data-incomer-door="incom1" data-incomer-mode="OFFLINE"');
    expect(offline).not.toContain('data-incomer-pulse=');

    const focused = renderToStaticMarkup(
      <IntakeScene state={state} focus="incom1_voltage_v" />,
    );
    expect(focused).toContain('viewBox="80 280 205 205"');

    // Mapped-but-null incomers render AWAITING_POLL without duplicating title text
    state.signals.incom1_voltage_v = {
      value: null,
      sampledAt: '2026-12-18T00:00:00Z',
      receivedAt: null,
      status: 'UNKNOWN',
      quality: 'missing',
    };
    const awaiting = draw();
    expect(awaiting).toContain(
      'data-incomer-door="incom1" data-incomer-mode="AWAITING_POLL"',
    );
    expect(awaiting).toContain('<title>Incomer 1 · Awaiting poll</title>');
    expect(awaiting).not.toContain('Awaiting poll · Awaiting poll');
    expect(awaiting).not.toContain('data-incomer-pulse="incom1"');
  });

  it('zooms onto the matching pump for pump1..4 electrical focus signals', () => {
    const { state } = fixture();
    for (const slot of pumpSlots) {
      const expected = slot.x - 150 + ' 145 260 524';
      for (const sig of [slot.voltage, slot.current, slot.pf]) {
        const html = renderToStaticMarkup(
          <IntakeScene state={state} focus={sig} />,
        );
        expect(html).toContain(`viewBox="${expected}"`);
        expect(html).not.toContain('viewBox="1228 139 205 100"');
      }
    }
  });
});
