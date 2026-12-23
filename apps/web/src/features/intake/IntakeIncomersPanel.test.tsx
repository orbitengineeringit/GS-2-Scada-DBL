import { createEmptyIntakeState } from '@dbl-scada/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  IntakeIncomersPanel,
  PumpElectricalGrid,
} from './IntakeIncomersPanel.js';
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
  status: 'LIVE' | 'DEMO' | 'STALE' | 'OFFLINE' | 'FAULT' | 'UNKNOWN' = 'LIVE',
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

    for (const n of ['1', '2', '3', '4'] as const) {
      const group = `Pump 0${n}`;
      expect(signalLabel(`pump${n}_voltage_v`)).toBe(`${group} Voltage`);
      expect(signalLabel(`pump${n}_current_a`)).toBe(`${group} Current`);
      expect(signalLabel(`pump${n}_pf`)).toBe(`${group} Power Factor`);
      expect(signalLabel(`pump${n}_voltage_v`)).not.toMatch(/feedback/i);
      expect(signalUnit(`pump${n}_voltage_v`)).toBe('V');
      expect(signalUnit(`pump${n}_current_a`)).toBe('A');
      expect(signalUnit(`pump${n}_pf`)).toBe('');
      expect(intakeSource.group?.(`pump${n}_voltage_v`)).toBe(group);
      expect(intakeSource.group?.(`pump${n}_current_a`)).toBe(group);
      expect(intakeSource.group?.(`pump${n}_pf`)).toBe(group);
    }
  });

  it('formats Voltage, Current, PF (no trailing space), and kV helper honestly', () => {
    expect(formatIntakeValue(fresh(6433.6), 'incom1_voltage_v')).toBe(
      '6,433.6 V',
    );
    expect(formatIntakeValue(fresh(6399.7173), 'pump1_voltage_v')).toBe(
      '6,399.7 V',
    );
    expect(formatVoltageKv(6399.7173)).toBe('6.40 kV');
    expect(formatIntakeValue(fresh(0), 'pump1_current_a')).toBe('0.0 A');
    expect(formatIntakeValue(fresh(null, 'UNKNOWN', 'missing'), 'pump1_pf')).toBe(
      '—',
    );
    expect(formatIntakeValue(fresh(0.92), 'pump1_pf')).toBe('0.92');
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
      label: 'Pending mapping',
      energized: false,
      loaded: false,
    });
    expect(incomerMetricStatus(state.signals.incom1_voltage_v)).toBe('PENDING');
    expect(incomerSummaryText(state, inc1)).toBe('Pending');

    state.signals.incom1_voltage_v = fresh(null, 'UNKNOWN', 'missing');
    state.signals.incom1_current_a = fresh(null, 'UNKNOWN', 'missing');
    state.signals.incom1_pf = fresh(null, 'UNKNOWN', 'missing');
    expect(incomerVisualState(state, inc1)).toMatchObject({
      mode: 'AWAITING_POLL',
      label: 'Awaiting poll',
      energized: false,
      loaded: false,
    });
    expect(incomerMetricStatus(state.signals.incom1_voltage_v)).toBe(
      'Awaiting poll',
    );
    expect(incomerSummaryText(state, inc1)).toBe('Awaiting poll');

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
      mode: 'OFFLINE',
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

  it('keeps INTAKE-01 LIVE with 6 null incomers and 4 null OFF-pump PFs, while still degrading on real faults/outages', () => {
    const baseState = () => {
      const state = createEmptyIntakeState();
      const coreIds = [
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
        'pump1_voltage_v',
        'pump1_current_a',
        'pump2_voltage_v',
        'pump2_current_a',
        'pump3_voltage_v',
        'pump3_current_a',
        'pump4_voltage_v',
        'pump4_current_a',
      ] as const;
      for (const id of coreIds) {
        state.signals[id] = fresh(
          id.endsWith('_run') ? false : id.endsWith('_voltage_v') ? 6399.7173 : id.endsWith('_current_a') ? 0 : 10,
        );
      }
      const optionalNullIds = [
        'incom1_voltage_v',
        'incom1_current_a',
        'incom1_pf',
        'incom2_voltage_v',
        'incom2_current_a',
        'incom2_pf',
        'pump1_pf',
        'pump2_pf',
        'pump3_pf',
        'pump4_pf',
      ] as const;
      for (const id of optionalNullIds) {
        state.signals[id] = fresh(null, 'UNKNOWN', 'missing');
      }
      return state;
    };

    const live29 = baseState();
    expect(getStationStatusSummary(live29)).toMatchObject({
      mappedCount: 19,
      liveCount: 19,
      staleCount: 0,
      offlineCount: 0,
      faultCount: 0,
      unavailableCount: 0,
    });
    expect(plantStatus(live29, true)).toBe('LIVE');

    // Aged STALE signals stay treated as LIVE (no STALE UI state); OFFLINE/FAULT/bad UNKNOWN still degrade status
    const staleInc = baseState();
    staleInc.signals.incom1_voltage_v = fresh(6433.6, 'STALE', 'good');
    expect(getStationStatusSummary(staleInc)).toMatchObject({
      mappedCount: 20,
      liveCount: 19,
      staleCount: 1,
    });
    expect(plantStatus(staleInc, true)).toBe('LIVE');

    const offlinePf = baseState();
    offlinePf.signals.pump2_pf = fresh(null, 'OFFLINE', 'missing');
    expect(getStationStatusSummary(offlinePf)).toMatchObject({
      mappedCount: 20,
      liveCount: 19,
      offlineCount: 1,
    });
    expect(plantStatus(offlinePf, true)).toBe('PARTIAL');

    const faultInc = baseState();
    faultInc.signals.incom2_current_a = fresh(-5, 'FAULT', 'bad');
    expect(getStationStatusSummary(faultInc)).toMatchObject({
      mappedCount: 20,
      liveCount: 19,
      faultCount: 1,
    });
    expect(plantStatus(faultInc, true)).toBe('PARTIAL');

    const badUnknownPf = baseState();
    badUnknownPf.signals.pump1_pf = fresh(null, 'UNKNOWN', 'bad');
    expect(getStationStatusSummary(badUnknownPf)).toMatchObject({
      mappedCount: 20,
      liveCount: 19,
      unavailableCount: 1,
    });
    expect(plantStatus(badUnknownPf, true)).toBe('PARTIAL');

    // Core hydraulic/electrical UNKNOWN tags must still degrade status
    for (const coreId of [
      'pt03_bar',
      'p01_run',
      'pump1_voltage_v',
      'pump1_current_a',
      'flow_m3h',
    ] as const) {
      const degraded = baseState();
      degraded.signals[coreId] = fresh(null, 'UNKNOWN', 'missing');
      expect(getStationStatusSummary(degraded)).toMatchObject({
        mappedCount: 19,
        liveCount: 18,
        unavailableCount: 1,
      });
      expect(plantStatus(degraded, true)).toBe('PARTIAL');
    }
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
    expect(html).toContain('data-incomer-mode="OFFLINE"');
    expect(html).toContain('data-incomer-mode="FAULT"');
    expect(html).not.toContain('STALE');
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

  it('renders Awaiting poll (not Pending mapping or FAULT) when mapped incomers are null', () => {
    const state = createEmptyIntakeState();
    for (const id of [
      'incom1_voltage_v',
      'incom1_current_a',
      'incom1_pf',
      'incom2_voltage_v',
      'incom2_current_a',
      'incom2_pf',
    ] as const) {
      state.signals[id] = fresh(null, 'UNKNOWN', 'missing');
    }

    const html = renderToStaticMarkup(
      <IntakeIncomersPanel state={state} now={NOW} onSelect={() => {}} />,
    );
    expect(html).not.toContain('data-all-pending="true"');
    expect(html).toContain('data-awaiting-poll="true"');
    expect(html).toContain('data-busbar-mode="AWAITING_POLL"');
    expect(html).toContain('data-incomer-card="incom1" data-incomer-mode="AWAITING_POLL"');
    expect(html).toContain('Awaiting poll');
    expect(html).toContain(
      'Values populate when local Incomer popup is polled',
    );
    expect(html).not.toContain('Pending mapping');
    expect(html).not.toContain('Awaiting live MQTT tag mapping');
    expect(html).not.toContain('FAULT');
    expect(html).not.toContain('data-bus-pulse=');
    expect(html).not.toContain('15s ago');
    expect(html).not.toContain('0.0 V');
    expect(html).not.toContain('0.0 A');
    assertCleanClientCopy(html);

    // Mixed: Incomer 1 mapped-but-null, Incomer 2 unmapped
    const mixed = createEmptyIntakeState();
    mixed.signals.incom1_voltage_v = fresh(null, 'UNKNOWN', 'missing');
    mixed.signals.incom1_current_a = fresh(null, 'UNKNOWN', 'missing');
    mixed.signals.incom1_pf = fresh(null, 'UNKNOWN', 'missing');
    const mixedHtml = renderToStaticMarkup(
      <IntakeIncomersPanel state={mixed} now={NOW} onSelect={() => {}} />,
    );
    expect(mixedHtml).toContain('data-incomer-card="incom1" data-incomer-mode="AWAITING_POLL"');
    expect(mixedHtml).toContain('data-incomer-card="incom2" data-incomer-mode="PENDING"');
    expect(mixedHtml).toContain('Awaiting poll');
    expect(mixedHtml).toContain('Pending mapping');
    assertCleanClientCopy(mixedHtml);
  });
});

describe('PumpElectricalGrid', () => {
  it('stays hidden when all pump electrical tags are UNMAPPED and renders OFFLINE when state is null', () => {
    const unmapped = createEmptyIntakeState();
    expect(
      renderToStaticMarkup(
        <PumpElectricalGrid state={unmapped} onSelect={() => {}} />,
      ),
    ).toBe('');

    const offlineHtml = renderToStaticMarkup(
      <PumpElectricalGrid state={null} onSelect={() => {}} />,
    );
    expect(offlineHtml).toContain('data-testid="intake-pump-elec-grid"');
    expect(offlineHtml).toContain('Pump 01');
    expect(offlineHtml).toContain('Pump 04');
    expect(offlineHtml).toContain('OFFLINE');
    expect(offlineHtml).not.toContain('FAULT');
    assertCleanClientCopy(offlineHtml);
  });

  it('renders 4-card pump electrical grid with live V/A, null PF as Idle/Awaiting poll (never FAULT or 0), and surfaces real faults', () => {
    const state = createEmptyIntakeState();
    state.signals.p01_run = fresh(false);
    state.signals.pump1_voltage_v = fresh(6399.7173);
    state.signals.pump1_current_a = fresh(0);
    state.signals.pump1_pf = fresh(null, 'UNKNOWN', 'missing');

    state.signals.p02_run = fresh(true);
    state.signals.pump2_voltage_v = fresh(6400.75);
    state.signals.pump2_current_a = fresh(18.5);
    state.signals.pump2_pf = fresh(null, 'UNKNOWN', 'missing');

    state.signals.p03_run = fresh(null, 'UNKNOWN', 'missing');
    state.signals.pump3_voltage_v = fresh(6405.3223);
    state.signals.pump3_current_a = fresh(0);
    state.signals.pump3_pf = fresh(null, 'UNKNOWN', 'missing');

    state.signals.p04_run = fresh(true);
    state.signals.pump4_voltage_v = fresh(6400.6016);
    state.signals.pump4_current_a = fresh(21.2);
    state.signals.pump4_pf = fresh(0.92);

    const html = renderToStaticMarkup(
      <PumpElectricalGrid state={state} onSelect={() => {}} />,
    );
    expect(html).toContain('data-pump-elec-card="P-01"');
    expect(html).toContain('data-pump-elec-card="P-02"');
    expect(html).toContain('data-pump-elec-card="P-03"');
    expect(html).toContain('data-pump-elec-card="P-04"');
    expect(html).toContain('6,399.7 V');
    expect(html).toContain('6.40 kV');
    expect(html).toContain('0.0 A');
    expect(html).toContain('18.5 A');
    expect(html).toContain('21.2 A');
    expect(html).toContain('0.92');
    expect(html).toContain('data-status="IDLE">Idle');
    expect(html).toContain('data-status="AWAITING_POLL">Awaiting poll');
    expect(html).not.toContain('0.00');
    expect(html).not.toContain('FAULT');
    assertCleanClientCopy(html);

    state.signals.pump4_pf = fresh(null, 'FAULT', 'bad');
    state.signals.pump2_voltage_v = fresh(6400.75, 'STALE', 'good');
    const faultHtml = renderToStaticMarkup(
      <PumpElectricalGrid state={state} onSelect={() => {}} />,
    );
    expect(faultHtml).toContain('data-status="FAULT">FAULT');
    expect(faultHtml).not.toContain('STALE');
    assertCleanClientCopy(faultHtml);
  });
});
