import { renderToStaticMarkup } from 'react-dom/server';
import { it, expect } from 'vitest';
import { ProcessTable, formatReading } from './ProcessTable.js';
import { wtpSource } from '../wtp/wtpSource.js';
import { reportSections } from './reportSections.js';

it('places sparse observations at the right IST instant without filling missing or invalid cells', () => {
  const first = '2026-12-23T18:30:00.001Z';
  const second = '2026-12-23T18:30:00.002Z';
  const html = renderToStaticMarkup(
    <ProcessTable
      source={wtpSource}
      title="Levels"
      raw
      columns={reportSections(wtpSource)
        .find((s) => s.id === 'filter-level')!
        .columns.slice(0, 3)}
      records={[
        {
          sampledAt: first,
          signal: 'filter02_inlet_level_m',
          quality: 'good',
          value: 0,
        },
        {
          sampledAt: first,
          signal: 'filter01_inlet_level_m',
          quality: 'good',
          value: 2.365,
        },
        {
          sampledAt: second,
          signal: 'filter03_inlet_level_m',
          quality: 'good',
          value: 1.7,
        },
        {
          sampledAt: second,
          signal: 'filter02_inlet_level_m',
          quality: 'bad',
          value: 99,
        },
      ]}
    />,
  );
  expect(html.match(/scope="row"/g)).toHaveLength(2);
  expect(html).toContain('24 Dec 2026');
  expect(html).toContain('12:00:00.001 AM');
  expect(html).toContain('12:00:00.002 AM');
  expect(
    Array.from(html.matchAll(/<td[^>]*>(.*?)<\/td>/g), (m) => m[1]),
  ).toEqual(['2.365', '0', '—', '—', '—', '1.7']);
});

it('formats non-raw IST timestamps in 12-hour uppercase AM/PM with Sep abbreviation', () => {
  const html = renderToStaticMarkup(
    <ProcessTable
      source={wtpSource}
      title="Levels"
      raw={false}
      columns={reportSections(wtpSource)
        .find((s) => s.id === 'filter-level')!
        .columns.slice(0, 1)}
      records={[
        {
          sampledAt: '2026-12-23T19:25:00.000Z',
          signal: 'filter01_inlet_level_m',
          quality: 'good',
          value: 1.5,
        },
        {
          sampledAt: '2026-09-05T06:30:00.000Z',
          signal: 'filter01_inlet_level_m',
          quality: 'good',
          value: 2.0,
        },
      ]}
    />,
  );
  expect(html).toContain('<span>24 Dec 2026</span> 12:55:00 AM');
  expect(html).toContain('<span>05 Sep 2026</span> 12:00:00 PM');
  expect(html).not.toContain('Sept');
});

it('uses the same discrete states as the exported report', () => {
  expect(formatReading(false, '', 'filter01_aiv1_open')).toBe('CLOSED');
  expect(formatReading(false, '', 'cwr_p01_actuator_open')).toBe('OFF');
  expect(formatReading(true, '', 'cwr_p01_trip')).toBe('TRIP');
  expect(formatReading(false, '', 'cwr_p01_trip')).toBe('CLEAR');
  expect(formatReading(null, '', 'cwr_p01_run')).toBe('—');
});
