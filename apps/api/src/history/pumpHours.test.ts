import { expect, it } from 'vitest';
import Fastify from 'fastify';
import ExcelJS from 'exceljs';
import {
  IPS_STATION_IDS,
  ipsStationSignals,
  type IntakeSignal,
  type PumpHoursRecord,
  PumpHoursReportSchema,
} from '@dbl-scada/contracts';
import { siteTags } from '../config/siteTags.js';
import { intakeStore } from '../telemetry/intakeStore.js';
import { intakeRoutes } from '../routes/intakeRoutes.js';
import { intakeHistory } from './intakeHistory.js';
import { mappedPumps, pumpHoursPlan, pumpHoursQuery } from './pumpHours.js';
import { memoryPumpEdges, type FeedbackRow } from './pumpFeedback.js';

const day = 86400;
const origin = Date.parse('2024-01-01T00:00:00+05:30');
const at = (s: number) => new Date(origin + s * 1000).toISOString();
const p1 = { signal: 'p01_run', label: 'Pump 01' };
const p2 = { signal: 'p02_run', label: 'Pump 02' };
const reading = (
  s: number,
  value: unknown,
  quality = 'good',
  signal = 'p01_run',
): FeedbackRow => ({ sampledAt: at(s), value, quality, signal });
function plan(
  data: FeedbackRow[],
  filter: Record<string, unknown> = {},
  live?: IntakeSignal,
  pumps = [p1],
  now = 1000,
) {
  return pumpHoursPlan(
    pumpHoursQuery.parse({ from: at(0), to: at(60), ...filter }),
    pumps,
    {
      read: (q) => memoryPumpEdges(data, q),
      live: { p01_run: live },
      persistedEveryMs: 60_000,
      aborted: () => false,
    },
    origin + now * 1000,
  );
}
async function collect(report: ReturnType<typeof plan>, all = false) {
  const records: PumpHoursRecord[] = [];
  for await (const row of report.records(all)) records.push(row);
  return records;
}
it('counts valid transitions by timestamp, including a start at the left boundary only', async () => {
  const data = [
    reading(40, true),
    reading(-1, 'OFF'),
    reading(0, 'ON'),
    reading(0, 'OFF'),
    reading(10, true),
    reading(20, false),
    reading(50, 'OFF'),
    reading(60, true),
  ];
  expect((await collect(plan(data)))[0]).toMatchObject({
    runningMs: 30000,
    stoppedMs: 30000,
    starts: 2,
    gapMs: 0,
  });
  expect(
    (await collect(plan(data, { from: at(1.2), to: at(19.6) })))[0],
  ).toMatchObject({ runningMs: 18400, stoppedMs: 0, starts: 0, gapMs: 0 });
});
it('keeps faults, missing coverage, invalid states and outages out of stopped and running totals', async () => {
  const data = [
    reading(0, false),
    reading(5, null, 'bad'),
    reading(6, true, 'uncertain'),
    reading(8, true),
    reading(10, null, 'missing'),
    reading(12, 1),
    reading(15, false),
    reading(91, true),
    reading(100, true),
  ];
  expect((await collect(plan(data, { to: at(120) })))[0]).toMatchObject({
    runningMs: 11000,
    stoppedMs: 5000,
    starts: 0,
    gapMs: 104000,
  });
  expect((await collect(plan([])))[0]).toMatchObject({
    runningMs: null,
    stoppedMs: null,
    starts: null,
    gapMs: 60000,
  });
});
it('handles 3 runs totalling 07:45:00 from saved minute heartbeats and transitions', async () => {
  const data = Array.from({ length: 24 * 60 + 1 }, (_, m) =>
    reading(
      m * 60,
      (m >= 480 && m < 630) || (m >= 675 && m < 780) || (m >= 900 && m < 1110),
    ),
  );
  expect(
    (await collect(plan(data, { to: at(day) }, undefined, [p1], day + 1)))[0],
  ).toMatchObject({
    runningMs: 27900000,
    stoppedMs: 58500000,
    starts: 3,
    gapMs: 0,
  });
});
it.each(['day', 'month', 'year'])(
  'splits at IST midnight across the %s boundary without a synthetic start',
  async (group) => {
    const data = [
      reading(-80, true),
      reading(-20, true),
      reading(10, false),
      reading(70, true),
    ];
    const rows = await collect(
      plan(data, { from: at(-30), to: at(45), group, order: 'asc' }),
    );
    expect(rows).toMatchObject([
      { periodEnd: at(0), runningMs: 30000, stoppedMs: 0, starts: 0, gapMs: 0 },
      {
        periodStart: at(0),
        runningMs: 10000,
        stoppedMs: 35000,
        starts: 0,
        gapMs: 0,
      },
    ]);
  },
);
it('attributes midnight starts once and honors an overnight daily filter with inclusive end minute', async () => {
  const data = [
    reading(-120, true),
    reading(-60, false),
    reading(0, true),
    reading(60, false),
    reading(61, true),
    reading(120, true),
  ];
  const filter = {
    from: at(-120),
    to: at(120),
    timeOfDayStart: '23:59',
    timeOfDayEnd: '00:00',
  };
  expect(await collect(plan(data, { ...filter, group: 'day' }))).toMatchObject([
    { starts: 1, runningMs: 60000, stoppedMs: 0, gapMs: 0 },
    { starts: 0, runningMs: 0, stoppedMs: 60000, gapMs: 0 },
  ]);
  expect(await collect(plan(data, filter))).toMatchObject([
    { starts: 1, runningMs: 60000, stoppedMs: 60000, gapMs: 0 },
  ]);
});
it('only extends an ongoing interval with fresh matching pump feedback and clips future dates', async () => {
  const live: IntakeSignal = {
    value: true,
    quality: 'good',
    sampledAt: at(54),
    receivedAt: at(54),
    status: 'LIVE',
  };
  const data = [reading(0, true), reading(10, true)];
  async function row(signal: IntakeSignal, asOf = 55) {
    return (await collect(plan(data, { asOf: at(asOf) }, signal, [p1], 55)))[0];
  }
  expect(await row(live, 90)).toMatchObject({
    periodEnd: at(55),
    runningMs: 55000,
    gapMs: 0,
  });
  expect(await row(live, 40)).toMatchObject({
    periodEnd: at(40),
    runningMs: 40000,
    gapMs: 0,
  });
  for (const change of [
    { status: 'STALE' as const },
    { status: 'OFFLINE' as const },
    { sampledAt: at(10) },
    { value: false },
  ]) {
    expect(await row({ ...live, ...change })).toMatchObject({
      runningMs: 10000,
      gapMs: 45000,
    });
  }
  expect(await collect(plan(data, { from: at(56) }, live, [p1], 55))).toEqual(
    [],
  );
});
it('does not bridge a persistence outage with a fresh live sample when asOf is stale', async () => {
  const data = [reading(0, true), reading(10, true)];
  const sample = (s: number): IntakeSignal => ({
    value: true,
    quality: 'good',
    sampledAt: at(s),
    receivedAt: at(s),
    status: 'LIVE',
  });
  // maxGap = persistedEveryMs (60s) + JITTER (15s) = 75s; prev.at = 10s
  expect(
    (await collect(plan(data, { asOf: at(60) }, sample(195), [p1], 200)))[0],
  ).toMatchObject({ runningMs: 10000, gapMs: 50000 });
  expect(
    (await collect(plan(data, { asOf: at(60) }, sample(86), [p1], 91)))[0],
  ).toMatchObject({ runningMs: 10000, gapMs: 50000 });
  expect(
    (await collect(plan(data, { asOf: at(60) }, sample(85), [p1], 90)))[0],
  ).toMatchObject({ runningMs: 60000, gapMs: 0 });
});
it.each(['asc', 'desc'])(
  'pages the same ordered pump and period rows as the export in %s order',
  async (order) => {
    const data = [
      reading(0, false),
      reading(45, true),
      reading(0, true, 'good', p2.signal),
      reading(45, true, 'good', p2.signal),
    ];
    const filter = {
      from: at(-day * 95),
      to: at(60),
      group: 'day',
      order,
      limit: 51,
    };
    const page = (cursor?: string) =>
      plan(data, { ...filter, cursor }, undefined, [p1, p2]);
    const rows = [];
    let p = page();
    for (;;) {
      rows.push(...(await collect(p)));
      if (!p.nextCursor) break;
      p = page(p.nextCursor);
    }
    expect(rows).toHaveLength(192);
    expect(rows).toEqual(await collect(page(), true));
    expect(
      rows.find((r) => r.signal === p2.signal && r.periodStart === at(0)),
    ).toMatchObject({ runningMs: 45000, gapMs: 15000 });
  },
);
it('uses the station mapping for every IPS and only physical pumps in WTP and Intake', () => {
  for (const id of IPS_STATION_IDS) {
    const signals = ipsStationSignals(id);
    expect(
      mappedPumps(id, siteTags[id], new Set(signals)).map((p) => p.signal),
    ).toEqual(signals.filter((s) => s.endsWith('_run')));
  }
  expect(mappedPumps('intake', siteTags['INTAKE-01'], null)).toHaveLength(4);
  const wtp = mappedPumps('wtp', siteTags['WTP-01'], null);
  expect(wtp).toHaveLength(21);
  expect(wtp.find((p) => p.signal === 'cwr_p03_run')?.label).toBe(
    'CWR 500 kW P2',
  );
  for (const id of [
    'alum02_pump_run',
    'wash_p02_run',
    'booster_p01_run',
    'sludge_p01_run',
    'recirc_p01_run',
  ])
    expect(wtp.some((p) => p.signal === id)).toBe(true);
  expect(wtp.some((p) => /mixer|blower|clf|trip/.test(p.signal))).toBe(false);
});

it('serves the same totals on the report, CSV and Excel routes and rejects other signals', async () => {
  const server = Fastify();
  const demo = intakeStore.state.isDemo;
  const mapping = intakeStore.mapping.p01_run;
  try {
    intakeStore.state.isDemo = true;
    intakeStore.mapping.p01_run = 'TEST_ONLY';
    await server.register(intakeRoutes);
    intakeHistory.append(
      [false, true, true, false, false].map((value, i) => ({
        sampledAt: at(i * 5),
        value,
        signal: 'p01_run',
        quality: 'good',
      })),
      true,
    );
    const q = new URLSearchParams({
      from: at(0),
      to: at(20),
      signal: 'p01_run',
      group: 'day',
      limit: '1',
    });
    const report = await server.inject('/pump-hours?' + q);
    expect(report.statusCode).toBe(200);
    const parsed = PumpHoursReportSchema.parse(report.json());
    expect(parsed.records).toMatchObject([
      { runningMs: 10000, stoppedMs: 10000, starts: 1, gapMs: 0 },
    ]);
    q.set('asOf', parsed.asOf);
    const csv = await server.inject('/pump-hours/export?' + q + '&format=csv');
    expect(csv.body).toContain(
      'Pump 01,00:00:10,00:00:10,00:00:00,1,p01_run,INTAKE,DEMO / SIMULATION',
    );
    const file = await server.inject(
      '/pump-hours/export?' + q + '&format=xlsx',
    );
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(new Uint8Array(file.rawPayload).buffer);
    const data = book.getWorksheet('Data')!;
    // ExcelJS decodes elapsed times relative to Excel's epoch.
    expect(data.getCell('D2').numFmt).toBe('[h]:mm:ss');
    expect(data.getCell('D2').value).toEqual(
      new Date(Date.UTC(1899, 11, 30, 0, 0, 10)),
    );
    expect(data.getCell('G2').value).toBe(1);
    for (const params of [
      { signal: 'p01_trip' },
      { signal: 'p05_run' },
      { group: 'raw' },
      { limit: 101 },
      { to: at(3661 * day) },
      { cursor: '-1' },
      { timeOfDayStart: '24:00' },
    ]) {
      const bad = new URLSearchParams(q);
      for (const [name, value] of Object.entries(params))
        bad.set(name, String(value));
      expect((await server.inject('/pump-hours?' + bad)).statusCode).toBe(400);
    }
  } finally {
    intakeStore.state.isDemo = demo;
    if (mapping) intakeStore.mapping.p01_run = mapping;
    else delete intakeStore.mapping.p01_run;
    await server.close();
  }
});
