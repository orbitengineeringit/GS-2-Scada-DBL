import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  IPS_SIGNAL_IDS,
  createEmptyIntakeState,
  createEmptyWtpState,
  type IntakeSignal,
  type IpsLiveState,
  type IpsSignalId,
  type IpsStationId,
} from '@dbl-scada/contracts';
import { intakeSource } from '../intake/IntakeRecords.js';
import { ipsSource } from '../ips/ipsSource.js';
import { wtpSource } from '../wtp/wtpSource.js';
import {
  ProcessReport,
  filterReportSections,
  isLevelPctSignal,
} from './ProcessReport.js';
import { ProcessTable } from './ProcessTable.js';
import { reportSections } from './reportSections.js';

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});

function unmappedSignal(): IntakeSignal {
  return {
    value: null,
    quality: 'missing',
    sampledAt: null,
    receivedAt: null,
    status: 'UNMAPPED',
  };
}

function liveSignal(value: number): IntakeSignal {
  return {
    value,
    quality: 'good',
    sampledAt: '2026-12-23T19:25:00.000Z',
    receivedAt: '2026-12-23T19:25:00.000Z',
    status: 'LIVE',
  };
}

function makeEmptyIpsState(stationId: IpsStationId): IpsLiveState {
  return {
    stationId,
    signals: Object.fromEntries(
      IPS_SIGNAL_IDS.map((id) => [
        id,
        {
          value: null,
          quality: 'missing' as const,
          sampledAt: null,
          receivedAt: null,
          status: 'UNKNOWN' as const,
        },
      ]),
    ) as Record<IpsSignalId, IntakeSignal>,
    sampledAt: null,
    isDemo: false,
    prototypeBroker: false,
  };
}

describe('ProcessReport unmapped level % filtering', () => {
  it('identifies only process level % signal ids', () => {
    expect(isLevelPctSignal('level_pct')).toBe(true);
    expect(isLevelPctSignal('well_level_pct')).toBe(true);
    expect(isLevelPctSignal('cwr_level_pct')).toBe(true);
    expect(isLevelPctSignal('filter01_inlet_level_pct')).toBe(true);
    expect(isLevelPctSignal('level_m')).toBe(false);
    expect(isLevelPctSignal('filter01_inlet_level_m')).toBe(false);
  });

  it('hides unmapped Tank level % on IPS-01 while keeping Level m and excludes it from table headers and signal picker', () => {
    const source = ipsSource('IPS-01');
    const state = makeEmptyIpsState('IPS-01');
    state.signals.level_m = liveSignal(0.49);
    state.signals.flow_m3h = liveSignal(42.5);
    state.signals.level_pct = unmappedSignal();

    const filtered = filterReportSections(reportSections(source), state);
    const flowSection = filtered.find((s) => s.id === 'flow')!;
    const flowIds = flowSection.columns.map((c) => c.id);

    expect(flowIds).toContain('level_m');
    expect(flowIds).not.toContain('level_pct');

    const tableHtml = renderToStaticMarkup(
      <ProcessTable
        source={source}
        title="Flow, level & pressure"
        raw={false}
        columns={flowSection.columns}
        records={[
          {
            sampledAt: '2026-12-23T19:25:00.000Z',
            signal: 'level_m' as IpsSignalId,
            quality: 'good',
            value: 0.49,
          },
        ]}
      />,
    );
    expect(tableHtml).toContain('Level<small>m</small>');
    expect(tableHtml).not.toContain('Tank level');

    const queryClient = new QueryClient();
    const reportHtml = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <ProcessReport source={source} state={state} />
      </QueryClientProvider>,
    );
    expect(reportHtml).not.toContain('value="level_pct"');
    expect(reportHtml).not.toContain('Tank level');
    expect(reportHtml).toContain('value="level_m"');

    // Also confirm the query URL params (shared verbatim by CSV/XLSX export) exclude level_pct.
    const serialized = JSON.stringify(
      queryClient.getQueryCache().getAll().map((q) => q.queryKey),
    );
    expect(serialized).not.toContain('level_pct');
    expect(serialized).toContain('level_m');
  });

  it('keeps level_pct when mapped live or demo, or when state is null', () => {
    const source = ipsSource('IPS-01');
    const raw = reportSections(source);

    expect(
      filterReportSections(raw, null)
        .find((s) => s.id === 'flow')!
        .columns.map((c) => c.id),
    ).toContain('level_pct');

    const liveState = makeEmptyIpsState('IPS-01');
    liveState.signals.level_pct = liveSignal(55);
    expect(
      filterReportSections(raw, liveState)
        .find((s) => s.id === 'flow')!
        .columns.map((c) => c.id),
    ).toContain('level_pct');
  });

  it('hides unmapped Intake well_level_pct and WTP *_level_pct sections while preserving level_m', () => {
    const intakeState = createEmptyIntakeState();
    intakeState.signals.flow_m3h = liveSignal(120);
    intakeState.signals.well_level_pct = unmappedSignal();
    const intakeFlow = filterReportSections(
      reportSections(intakeSource),
      intakeState,
    ).find((s) => s.id === 'flow')!;
    expect(intakeFlow.columns.map((c) => c.id)).toContain('flow_m3h');
    expect(intakeFlow.columns.map((c) => c.id)).not.toContain('well_level_pct');

    const wtpState = createEmptyWtpState();
    for (const id of Object.keys(wtpState.signals) as (keyof typeof wtpState.signals)[]) {
      if (id.endsWith('_level_pct')) {
        wtpState.signals[id] = unmappedSignal();
      }
      if (id.endsWith('_level_m')) {
        wtpState.signals[id] = liveSignal(1.2);
      }
    }
    const wtpSections = filterReportSections(reportSections(wtpSource), wtpState);
    const wtpIds = wtpSections.flatMap((s) => s.columns.map((c) => c.id));
    expect(wtpIds.some((id) => id.endsWith('_level_pct'))).toBe(false);
    expect(wtpIds).toContain('cwr_level_m');
    expect(wtpIds).toContain('filter01_inlet_level_m');
    expect(wtpSections.map((s) => s.id)).not.toContain('filter-level-pct');
    expect(wtpSections.map((s) => s.id)).not.toContain('filter-outlet-pct');
  });

  it('hides unmapped pump/trip/wash/clf columns and dead or miswired WTP MFM kVA/kVAr/incom2 phase-neutral V while keeping live PF and voltages', () => {
    const ipsState = makeEmptyIpsState('IPS-01');
    ipsState.signals.level_m = liveSignal(0.5);
    ipsState.signals.level_pct = unmappedSignal();
    ipsState.signals.p01_run = liveSignal(1);
    ipsState.signals.p01_trip = unmappedSignal();
    ipsState.signals.p01_flow_m3h = unmappedSignal();
    const ipsPump1 = filterReportSections(
      reportSections(ipsSource('IPS-01')),
      ipsState,
    )
      .find((s) => s.id === 'pump1')!
      .columns.map((c) => c.id);
    expect(ipsPump1).toContain('p01_run');
    expect(ipsPump1).not.toContain('p01_trip');
    expect(ipsPump1).not.toContain('p01_flow_m3h');

    const wtpSections = filterReportSections(reportSections(wtpSource), null);
    const wtpIds = wtpSections.flatMap((s) => s.columns.map((c) => c.id));
    expect(wtpIds).not.toContain('cwr_mfm_incom1_apparent_kva');
    expect(wtpIds).not.toContain('cwr_mfm_incom1_reactive_kvar');
    expect(wtpIds).not.toContain('cwr_mfm_pump3_reactive_kvar');
    expect(wtpIds).not.toContain('cwr_mfm_pump4_reactive_kvar');
    expect(wtpIds).not.toContain('cwr_mfm_incom2_voltage_rn_v');
    expect(wtpIds).not.toContain('cwr_mfm_incom2_voltage_yn_v');
    expect(wtpIds).not.toContain('cwr_mfm_incom2_voltage_bn_v');
    expect(wtpIds).toContain('cwr_mfm_incom1_pf');
    expect(wtpIds).toContain('cwr_mfm_incom1_voltage_rn_v');
    expect(wtpIds).toContain('cwr_mfm_incom2_voltage_avg_v');
    expect(wtpIds).toContain('cwr_mfm_pump1_pf');
  });
});
