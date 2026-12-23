import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { PumpHoursReport } from '@dbl-scada/contracts';
import { PumpHoursTable } from './PumpHours.js';

const pump = { signal: 'p01_run', label: 'Pump 01' };
const report: PumpHoursReport = {
  isDemo: true,
  asOf: '2026-01-05T07:00:00Z',
  pumps: [pump],
  nextCursor: null,
  records: [
    {
      ...pump,
      periodStart: '2025-12-31T18:30:00Z',
      periodEnd: '2026-01-02T18:30:00Z',
      runningMs: 97_322_900,
      stoppedMs: 0,
      starts: 0,
      gapMs: 75_477_100,
    },
  ],
};

it('displays elapsed hours beyond 24 and preserves zero starts and stopped time', () => {
  const html = renderToStaticMarkup(
    <PumpHoursTable report={report} group="range" title="Pump Run Hours" />,
  );
  expect(html).toContain('As of 05 Jan 2026, 12:30:00 PM IST');
  expect(html).toContain('Calculated from RUN feedback');
  expect(
    Array.from(html.matchAll(/<td[^>]*>(.*?)<\/td>/g), (match) => match[1]),
  ).toEqual(['27:02:03', '00:00:00', '0', '20:57:57']);
});

it('labels the IST day and shows a full feedback gap without reporting a stopped pump', () => {
  const html = renderToStaticMarkup(
    <PumpHoursTable
      report={{
        ...report,
        records: [
          {
            ...report.records[0],
            periodEnd: '2026-01-01T18:30:00Z',
            runningMs: null,
            stoppedMs: null,
            starts: null,
            gapMs: 86_400_000,
          },
        ],
      }}
      group="day"
      title="Pump Run Hours"
    />,
  );
  expect(html).toContain('01 Jan 2026');
  expect(
    Array.from(html.matchAll(/<td[^>]*>(.*?)<\/td>/g), (match) => match[1]),
  ).toEqual(['—', '—', '—', '24:00:00']);
});
