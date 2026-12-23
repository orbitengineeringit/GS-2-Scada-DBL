import { expect, it } from 'vitest';
import {
  CWR_FEEDERS,
  IPS_STATION_IDS,
  WTP_FILTERS,
} from '@dbl-scada/contracts';
import { intakeSource } from '../intake/IntakeRecords.js';
import { ipsSource } from '../ips/ipsSource.js';
import { wtpSource } from '../wtp/wtpSource.js';
import type { ProcessSource } from './ProcessRecords.js';
import { reportSections } from './reportSections.js';

function verifyCoverage<Id extends string>(source: ProcessSource<Id>) {
  const sections = reportSections(source);
  expect(sections[0].id).toBe('flow');
  expect(sections.map((section) => section.id)).not.toContain('other');
  expect(new Set(sections.map(({ id }) => id)).size).toEqual(sections.length);
  const columns = sections.flatMap(({ columns }) => columns);
  expect(columns.map(({ id }) => id).sort()).toEqual(
    [...source.signals].sort(),
  );
  for (const section of sections) {
    expect(section.title).not.toMatch(/feedback|run hours/i);
    expect(section.columns.length).toBeGreaterThan(0);
    expect(section.columns.length).toBeLessThanOrEqual(16);
    const headers = section.columns.map(({ id, label, unit }) => {
      expect(label.trim()).toBeTruthy();
      expect(unit).toBe(source.unit(id));
      return label + ' ' + unit;
    });
    expect(new Set(headers).size, section.id).toBe(headers.length);
  }
}

it('covers each station signal exactly once with its original unit', () => {
  verifyCoverage(wtpSource);
  verifyCoverage(intakeSource);
  for (const station of IPS_STATION_IDS) verifyCoverage(ipsSource(station));
});

it('keeps the inlet, two outlets and final analyzers on one sheet and leads with the four chemical levels', () => {
  const sheets = reportSections(wtpSource);
  expect(sheets[0].columns.map((c) => c.id)).toEqual([
    'inlet_flow_m3h',
    'inlet_totalizer_m3',
    'aeration_ph',
    'aeration_turbidity_ntu',
    'cwr_flow_m3h',
    'cwr_totalizer_m3',
    'booster_flow_m3h',
    'booster_totalizer_m3',
    'cwr_chlorine_mgl',
    'cwr_ph',
    'cwr_turbidity_ntu',
  ]);
  expect(
    sheets
      .find((s) => s.id === 'chemical')!
      .columns.slice(0, 4)
      .map((c) => c.id),
  ).toEqual([
    'alum01_level_m',
    'alum02_level_m',
    'lime01_level_m',
    'lime02_level_m',
  ]);
});

it('groups the WTP CWR meters in panel order with the local phase order', () => {
  const sections = reportSections(wtpSource);
  expect(sections.slice(1, 7).map(({ id }) => id)).toEqual(CWR_FEEDERS);
  for (const [index, feeder] of CWR_FEEDERS.entries()) {
    const columns = sections[index + 1].columns;
    expect(columns).toHaveLength(16);
    expect(columns[0].id).toBe('cwr_mfm_' + feeder + '_frequency_hz');
    expect(columns.at(-1)?.id).toBe('cwr_mfm_' + feeder + '_current_r_a');
  }
});

it('keeps all available beds in order without merging level units or inlet and outlet', () => {
  const sections = reportSections(wtpSource);
  for (const [id, suffix] of [
    ['filter-level', 'inlet_level_m'],
    ['filter-flow', 'flow_m3h'],
    ['filter-level-pct', 'inlet_level_pct'],
    ['filter-outlet', 'outlet_level_m'],
    ['filter-outlet-pct', 'outlet_level_pct'],
  ]) {
    const columns = sections.find((section) => section.id === id)!.columns;
    const beds = suffix.startsWith('outlet_')
      ? WTP_FILTERS.slice(0, 8)
      : WTP_FILTERS;
    expect(columns.map(({ label }) => label)).toEqual(
      beds.map((n) => 'Bed ' + n),
    );
    expect(columns.map((column) => column.id)).toEqual(
      beds.map((n) => 'filter' + n + '_' + suffix),
    );
  }
});

it('uses measured pump feedback and preserves CWR and booster pump identities', () => {
  const sections = reportSections({
    ...wtpSource,
    signals: [
      'cwr_p01_run',
      'cwr_p02_run',
      'cwr_p03_run',
      'cwr_p04_run',
      'booster_p01_run',
      'booster_p02_run',
    ] as const,
  });
  expect(sections).toHaveLength(1);
  expect(sections[0].id).toBe('pump-status');
  expect(sections[0].columns.map(({ label }) => label)).toEqual([
    '275 kW P1',
    '500 kW P1',
    '500 kW P2',
    '275 kW P2',
    '22 kW P1',
    '22 kW P2',
  ]);
});

it('shows only the station-specific pumps and header instruments', () => {
  const small = reportSections(ipsSource('IPS-07.1'));
  expect(small.map(({ id }) => id)).toEqual(['flow', 'pump1', 'pump2']);
  const large = reportSections(ipsSource('IPS-04'));
  expect(large[0].columns.map(({ id }) => id)).toContain(
    'header2_pressure_bar',
  );
  expect(large[5].columns.map(({ id }) => id)).toContain('pt05_bar');
});
