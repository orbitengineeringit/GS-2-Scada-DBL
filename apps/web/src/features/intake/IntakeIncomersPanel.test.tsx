import { createEmptyIntakeState } from '@dbl-scada/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IntakeIncomersPanel } from './IntakeIncomersPanel.js';
import { intakeSource } from './IntakeRecords.js';
import {
  formatIntakeValue,
  formatSampleAge,
  formatVoltageKv,
  incomerMetricStatus,
  incomerSlots,
  incomerSummaryText,
  incomerVisualState,
  pressureValue,
  signalLabel,
  signalUnit,
} from './readings.js';
import { getStationStatusSummary, plantStatus } from '../wtp/wtpReadings.js';

const fresh = (
  value: number | boolean | null,
  status: 'LIVE' | 'DEMO' | 'STALE' | 'OFFLINE' | 'FAULT' = 'LIVE',
  quality: 'good' | 'bad' | 'uncertain' | 'missing' = 'good',
  sampledAt: string | null = '2026-12-20T21:00:00Z',
) => ({
  value,
  quality,
  status,
  sampledAt,
  receivedAt: sampledAt,
});

const NOW = Date.parse('2026-12-20T21:00:15Z');

function assertCleanClientCopy(html: string) {
  const visibleText = html.replace(/<[^>]+>/g, ' ');
  expect(visibleText).not.toMatch(/\bquality\b/i);
  expect(visibleText).not.toMatch(/\bfeedback\b/i);
  expect(visibleText).not.toMatch(/\b(true|false)\b/i);
  expect(visibleText).not.toContain('6.6 kV');
  expect(visibleText).not.toMatch(/\b(breaker|CB-1|CB-2|open|closed)\b/i);
}

describe('Intake incomer helpers', () => {
  it('defines labels, units, and records groups for both incomers', () => {
    expect(signalLabel('incom1_voltage_v')).toBe('Incomer 1 Voltage');
    expect(signalLabel('incom1_current_a')).toBe('Incomer 1 Current');
    expect(signalLabel('incom1_pf')).toBe('Incomer 1 Power Factor');
    expect(signalLabel('incom2_voltage_v')).toBe('Incomer 2 Voltage');
    expect(signalLabel('incom2_current_a')).toBe('Incomer 2 Current');
    expect(signalLabel('incom2_pf')).toBe('Incomer 2 Power Factor');

    expect(signalUnit('incom1_voltage_v')).toBe('V');
    expect(signalUnit('incom1_current_a')).toBe('A');
    expect(signalUnit('incom1_pf')).toBe('');
    expect(signalUnit('incom2_pf')).toBe('');

    expect(intakeSource.group?.('incom1_voltage_v')).toBe('Incomer 1');
    expect(intakeSource.group?.('incom1_pf')).toBe('Incomer 1');
    expect(intakeSource.group?.('incom2_current_a')).toBe('Incomer 2');
    expect(intakeSource.group?.('pt01_bar')).toBe('Pump 01');
    expect(intakeSource.group?.('flow_m3h')).toBe('Inlet & header');
  });

  it('formats Voltage, Current, PF (no trailing space), and kV helper honestly', () => {
    expect(formatIntakeValue(fresh(6433.6), 'incom1_voltage_v')).toBe(
      '6,433.6 V',
    );
    expect(formatIntakeValue(fresh(0), 'incom1_voltage_v')).toBe('0.0 V');
    expect(formatIntakeValue(fresh(18.4), 'incom1_current_a')).toBe('18.4 A');
    expect(formatIntakeValue(fresh(0), 'incom1_current_a')).toBe('0.0 A');
    expect(formatIntakeValue(fresh(0.92), 'incom1_pf')).toBe('0.92');
    expect(formatIntakeValue(fresh(1), 'incom1_pf')).toBe('1.00');
    expect(formatIntakeValue(fresh(0), 'incom1_pf')).toBe('0.00');
    expect(formatIntakeValue(fresh(-0.92), 'incom1_pf')).toBe('-0.92');
    expect(pressureValue(fresh(0.95), '')).toBe('0.95');
    expect(pressureValue(fresh(1), '')).toBe('1.00');

    expect(formatIntakeValue(fresh(6433.6, 'STALE'), 'incom1_voltage_v')).toBe(
      '—',
    );
    expect(
      formatIntakeValue(fresh(null, 'LIVE', 'missing'), 'incom1_current_a'),
    ).toBe('—');
    expect(formatIntakeValue(fresh(-1, 'FAULT', 'bad'), 'incom1_pf')).toBe('—');

    expect(formatVoltageKv(6433.6)).toBe('6.43 kV');
    expect(formatVoltageKv(1000)).toBe('1.00 kV');
    expect(formatVoltageKv(415)).toBeNull();
    expect(formatVoltageKv(0)).toBeNull();
    expect(formatVoltageKv(null)).toBeNull();

    expect(formatSampleAge('2026-12-20T21:00:00Z', NOW)).toBe('15s ago');
    expect(formatSampleAge('2026-12-20T20:58:00Z', NOW)).toBe('2m ago');
    expect(formatSampleAge(null, NOW)).toBeNull();
  });

  it('derives all visual modes strictly from fresh V & A', () => {
    const [inc1] = incomerSlots;
    expect(incomerVisualState(null, inc1)).toMatchObject({
      mode: 'OFFLINE',
      energized: false,
      loaded: false,
    });

    const state = createEmptyIntakeState();
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'PENDING',
      energized: false,
      loaded: false,
    });

    state.signals.incom1_voltage_v = fresh(6433.6);
    state.signals.incom1_current_a = fresh(18.4);
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'LOAD',
      label: 'Energized · Load',
      energized: true,
      loaded: true,
    });
    expect(incomerSummaryText(state, inc1)).toBe('6.43 kV · 18.4 A');

    state.signals.incom1_current_a = fresh(0);
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'NO_LOAD',
      label: 'Energized · No Load',
      energized: true,
      loaded: false,
    });
    expect(incomerSummaryText(state, inc1)).toBe('6.43 kV · 0.0 A');

    // Unavailable current while voltage is live > 0 -> NO_LOAD, never LOAD
    state.signals.incom1_current_a = fresh(12, 'STALE');
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'NO_LOAD',
      energized: true,
      loaded: false,
    });
    expect(incomerSummaryText(state, inc1)).toBe('6.43 kV · —');

    state.signals.incom1_voltage_v = fresh(0);
    state.signals.incom1_current_a = fresh(0);
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'DEENERGIZED',
      label: 'No Supply',
      energized: false,
      loaded: false,
    });
    expect(incomerSummaryText(state, inc1)).toBe('No supply');

    state.signals.incom1_voltage_v = fresh(6433.6, 'STALE');
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'STALE',
      energized: false,
      loaded: false,
    });

    state.signals.incom1_voltage_v = fresh(6433.6, 'OFFLINE');
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'OFFLINE',
      energized: false,
      loaded: false,
    });

    state.signals.incom1_voltage_v = fresh(60000, 'FAULT', 'bad');
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'FAULT',
      energized: false,
      loaded: false,
    });

    expect(incomerMetricStatus(fresh(6433.6, 'DEMO'))).toBe('DEMO');
    expect(incomerMetricStatus(fresh(null, 'LIVE', 'missing'))).toBe('PENDING');
  });

  it('excludes UNMAPPED incomer tags from station live hydraulic status count', () => {
    const state = createEmptyIntakeState();
    const mappedIds = [
      'flow_m3h',
      'totalizer_m3',
      'header_pressure_bar',
      'pt01_bar',
      'pt02_bar',
      'pt03_bar',
      'pt04_bar',
      'p01_run',
      'p02_run',
      'p03_run',
      'p04_run',
    ] as const;
    for (const id of mappedIds) {
      state.signals[id] = fresh(id.endsWith('_run') ? false : 10);
    }
    const summary = getStationStatusSummary(state);
    expect(summary.mappedCount).toBe(11);
    expect(summary.liveCount).toBe(11);
    expect(plantStatus(state, true)).toBe('LIVE');
  });
});

describe('IntakeIncomersPanel', () => {
  it('renders calm honest Pending mapping state when all 6 incomer tags are UNMAPPED', () => {
    const state = createEmptyIntakeState();
    const html = renderToStaticMarkup(
      <IntakeIncomersPanel state={state} now={NOW} onSelect={() => {}} />,
    );
    expect(html).toContain('data-all-pending="true"');
    expect(html).toContain('Pending mapping');
    expect(html).toContain('Awaiting live MQTT tag mapping');
    expect(html).not.toContain('data-bus-pulse=');
    expect(html).not.toContain('6,433.6');
    expect(html).not.toContain('0.0 V');
    expect(html).not.toContain('0.0 A');
    assertCleanClientCopy(html);
  });

  it('renders LOAD, NO_LOAD, and DEENERGIZED accurately with pulse strictly on LOAD', () => {
    const state = createEmptyIntakeState();
    state.signals.incom1_voltage_v = fresh(6433.6);
    state.signals.incom1_current_a = fresh(18.4);
    state.signals.incom1_pf = fresh(0.92);
    state.signals.incom2_voltage_v = fresh(6433.6);
    state.signals.incom2_current_a = fresh(0);
    state.signals.incom2_pf = fresh(1);

    const html = renderToStaticMarkup(
      <IntakeIncomersPanel state={state} now={NOW} onSelect={() => {}} />,
    );
    expect(html).toContain('data-incomer-card="incom1" data-incomer-mode="LOAD"');
    expect(html).toContain(
      'data-incomer-card="incom2" data-incomer-mode="NO_LOAD"',
    );
    expect(html).toContain('data-bus-pulse="incom1"');
    expect(html).not.toContain('data-bus-pulse="incom2"');
    expect(html).toContain('6,433.6 V');
    expect(html).toContain('6.43 kV');
    expect(html).toContain('18.4 A');
    expect(html).toContain('0.92');
    expect(html).toContain('0.0 A');
    expect(html).toContain('1.00');
    expect(html).toContain('15s ago');
    expect(html).toContain('scaleX(0.92)');
    expect(html).toContain('scaleX(1)');
    assertCleanClientCopy(html);

    state.signals.incom1_voltage_v = fresh(0);
    state.signals.incom1_current_a = fresh(0);
    state.signals.incom1_pf = fresh(0);
    state.signals.incom2_voltage_v = fresh(0);
    state.signals.incom2_current_a = fresh(0);
    state.signals.incom2_pf = fresh(0);
    const offHtml = renderToStaticMarkup(
      <IntakeIncomersPanel state={state} now={NOW} onSelect={() => {}} />,
    );
    expect(offHtml).toContain('data-busbar-mode="DEENERGIZED"');
    expect(offHtml).not.toContain('data-bus-pulse=');
    expect(offHtml).toContain('No Supply');
    expect(offHtml).toContain('0.0 V');
    expect(offHtml).toContain('0.00');
    assertCleanClientCopy(offHtml);
  });

  it('renders STALE, OFFLINE, and FAULT with zero pulse and dashed muted bus', () => {
    const state = createEmptyIntakeState();
    state.signals.incom1_voltage_v = fresh(6433.6, 'STALE');
    state.signals.incom1_current_a = fresh(18.4, 'STALE');
    state.signals.incom1_pf = fresh(0.92, 'STALE');
    state.signals.incom2_voltage_v = fresh(90000, 'FAULT', 'bad');
    state.signals.incom2_current_a = fresh(-5, 'FAULT', 'bad');
    state.signals.incom2_pf = fresh(1.5, 'FAULT', 'bad');

    const html = renderToStaticMarkup(
      <IntakeIncomersPanel state={state} now={NOW} onSelect={() => {}} />,
    );
    expect(html).toContain('data-incomer-mode="STALE"');
    expect(html).toContain('data-incomer-mode="FAULT"');
    expect(html).not.toContain('data-bus-pulse=');
    expect(html).not.toContain('6,433.6');
    expect(html).not.toContain('90,000');
    assertCleanClientCopy(html);

    const offlineHtml = renderToStaticMarkup(
      <IntakeIncomersPanel state={null} now={NOW} onSelect={() => {}} />,
    );
    expect(offlineHtml).toContain('data-busbar-mode="OFFLINE"');
    expect(offlineHtml).not.toContain('data-bus-pulse=');
    assertCleanClientCopy(offlineHtml);
  });

  it('supports Both / Incomer 1 / Incomer 2 switcher view states', () => {
    const state = createEmptyIntakeState();
    state.isDemo = true;
    state.signals.incom1_voltage_v = fresh(6433.6, 'DEMO');
    state.signals.incom1_current_a = fresh(18.4, 'DEMO');
    state.signals.incom1_pf = fresh(0.92, 'DEMO');
    state.signals.incom2_voltage_v = fresh(0, 'DEMO');
    state.signals.incom2_current_a = fresh(0, 'DEMO');
    state.signals.incom2_pf = fresh(0, 'DEMO');

    const oneHtml = renderToStaticMarkup(
      <IntakeIncomersPanel
        state={state}
        now={NOW}
        onSelect={() => {}}
        defaultView="incom1"
      />,
    );
    expect(oneHtml).toContain('data-layout="single"');
    expect(oneHtml).toContain('data-incomer-card="incom1"');
    expect(oneHtml).not.toContain('data-incomer-card="incom2"');
    expect(oneHtml).toContain('data-bus-feeder="incom2" data-mode="DEENERGIZED" data-dimmed="true"');
    expect(oneHtml).toContain('aria-pressed="true"');
    expect(oneHtml).toContain('DEMO / SIMULATION');
    assertCleanClientCopy(oneHtml);

    const twoHtml = renderToStaticMarkup(
      <IntakeIncomersPanel
        state={state}
        now={NOW}
        onSelect={() => {}}
        defaultView="incom2"
      />,
    );
    expect(twoHtml).not.toContain('data-incomer-card="incom1"');
    expect(twoHtml).toContain('data-incomer-card="incom2"');
    expect(twoHtml).toContain('data-busbar-mode="DEENERGIZED"');
    expect(twoHtml).not.toContain('data-bus-pulse=');
    assertCleanClientCopy(twoHtml);
  });
});
