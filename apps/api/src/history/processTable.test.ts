import Fastify from 'fastify';
import ExcelJS from 'exceljs';
import { expect, it } from 'vitest';
import type { IntakeRecord, WtpRecord } from '@dbl-scada/contracts';
import { wtpRoutes } from '../routes/intakeRoutes.js';
import { wtpStore } from '../telemetry/wtpStore.js';
import {
  IntakeHistory,
  intakeQuerySchema,
  resolveIntakeBounds,
  wtpHistory,
} from './intakeHistory.js';

const at = (seconds: number) =>
  new Date(Date.parse('2026-12-23T18:30:00Z') + seconds * 1000).toISOString();

const signals = 'p01_run,flow_m3h';
const range = { from: at(0), to: at(600) };

it('requires explicit, distinct server-validated columns for a wide report', () => {
  for (const args of [
    {},
    { signals: 'flow_m3h,flow_m3h' },
    { signals: 'unknown' },
    { signal: 'flow_m3h', signals },
  ])
    expect(
      intakeQuerySchema.safeParse({ layout: 'wide', ...args }).success,
    ).toBe(false);
  expect(
    intakeQuerySchema.safeParse({ layout: 'wide', signal: 'flow_m3h' }).success,
  ).toBe(true);
});

it.each(['asc', 'desc'] as const)(
  'paginates sparse %s time rows, preserving raw timestamps and old search behavior',
  async (order) => {
    const history = new IntakeHistory();
    const input: IntakeRecord[] = [];
    for (const seconds of [0, 1, 2, 3, 4]) {
      const sampledAt = at(seconds);
      input.push({
        sampledAt,
        signal: 'flow_m3h',
        value: seconds,
        quality: 'good',
      });
      if (seconds % 2 === 0)
        input.push({
          sampledAt,
          signal: 'p01_run',
          value: seconds === 2,
          quality: 'good',
        });
    }
    history.append(input, true);
    const q = resolveIntakeBounds(
      intakeQuerySchema.parse({
        ...range,
        signals,
        limit: 2,
        order,
        layout: 'wide',
      }),
    );
    const first = await history.read(q, true);
    const second = await history.read(
      { ...q, cursor: first.nextCursor! },
      true,
    );
    const last = await history.read({ ...q, cursor: second.nextCursor! }, true);
    expect([first, second, last].map((p) => p.records.length)).toEqual([
      3, 3, 2,
    ]);
    expect(last.nextCursor).toBeNull();
    const times = [0, 0, 1, 2, 2, 3, 4, 4].map(at);
    const records = [first, second, last].flatMap((p) => p.records);
    expect(records.map((r) => r.sampledAt)).toEqual(
      order === 'asc' ? times : times.reverse(),
    );
    const exported = [];
    for await (const r of history.exportRows(q, true, false)) exported.push(r);
    expect(exported).toEqual(records);
    const legacy = await history.read(
      { ...q, layout: undefined, limit: 1 },
      true,
    );
    expect(legacy.records).toHaveLength(1);
    expect(
      (
        await history.read(
          { ...q, layout: undefined, cursor: legacy.nextCursor! },
          true,
        )
      ).records[0].sampledAt,
    ).toBe(legacy.records[0].sampledAt);
  },
);

it('limits wide results to 100 complete timestamps even with a larger requested limit', async () => {
  const history = new IntakeHistory();
  history.append(
    Array.from({ length: 105 }, (_, n) => ({
      sampledAt: at(n),
      signal: 'flow_m3h',
      quality: 'good',
      value: n,
    })),
    true,
  );
  const q = resolveIntakeBounds(
    intakeQuerySchema.parse({
      ...range,
      signal: 'flow_m3h',
      limit: 500,
      layout: 'wide',
    }),
  );
  const first = await history.read(q, true);
  expect(first.records).toHaveLength(100);
  expect(
    (await history.read({ ...q, cursor: first.nextCursor! }, true)).records,
  ).toHaveLength(5);
});

it('serves aligned IST rollups, CSV and XLSX for the same WTP section, filters and ordered columns', async () => {
  const server = Fastify();
  const previous = wtpStore.state.isDemo;
  try {
    wtpStore.state.isDemo = true;
    await server.register(wtpRoutes);
    const reading = (
      seconds: number,
      signal: WtpRecord['signal'],
      value: WtpRecord['value'],
      quality: WtpRecord['quality'] = 'good',
    ): WtpRecord => ({ sampledAt: at(seconds), signal, value, quality });
    wtpHistory.append(
      [
        reading(0, 'cwr_flow_m3h', 12),
        reading(60, 'cwr_flow_m3h', 9),
        reading(61, 'cwr_flow_m3h', 0),
        reading(67, 'filter01_aiv1_open', false),
        reading(69, 'cwr_p01_run', true),
        reading(69, 'cwr_p01_trip', false),
        reading(70, 'filter01_backwash_path', true),
        reading(71, 'cwr_p01_actuator_open', false),
        reading(130, 'cwr_p01_run', false),
        reading(130, 'cwr_flow_m3h', 33, 'bad'),
        reading(131, 'filter01_aiv1_open', true),
        reading(131, 'cwr_p01_trip', null, 'missing'),
        reading(132, 'filter01_backwash_path', false, 'uncertain'),
        reading(180, 'cwr_flow_m3h', 14),
      ],
      true,
    );
    const params = new URLSearchParams({
      ...range,
      layout: 'wide',
      limit: '1',
      order: 'asc',
      resolution: '1m',
      signals:
        'cwr_p01_trip,cwr_p01_run,cwr_flow_m3h,filter01_aiv1_open,filter01_backwash_path,cwr_p01_actuator_open',
      timeOfDayStart: '00:01',
      timeOfDayEnd: '00:02',
    });
    const history = await server.inject('/history?' + params);
    expect(history.statusCode).toBe(200);
    const page = history.json();
    expect(page.records).toHaveLength(6);
    expect(
      page.records.every((r: { sampledAt: string }) => r.sampledAt === at(60)),
    ).toBe(true);
    expect(page.nextCursor).toBeTruthy();
    const csv = await server.inject('/export?' + params + '&format=csv');
    expect(csv.statusCode).toBe(200);
    const lines = csv.body.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('(m³/h)');
    expect(lines[0]).not.toContain('Quality');
    expect(lines[1]).toBe(
      '2026-12-24 00:01:00.000,CLEAR,ON,0,CLOSED,ON,OFF,' +
        at(60) +
        ',1m,WTP,DEMO / SIMULATION',
    );
    expect(lines[2]).toBe(
      '2026-12-24 00:02:00.000,—,OFF,—,OPEN,—,—,' +
        at(120) +
        ',1m,WTP,DEMO / SIMULATION',
    );
    const xlsx = await server.inject('/export?' + params + '&format=xlsx');
    expect(xlsx.statusCode).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(new Uint8Array(xlsx.rawPayload).buffer);
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual([
      'Overview',
      'Data',
      'Definitions',
    ]);
    const sheet = book.getWorksheet('Data')!;
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getCell('D2').value).toBe(0);
    sheet.eachRow((row, i) => {
      expect((row.values as unknown[]).slice(1).join(',')).toBe(lines[i - 1]);
    });
    expect(book.getWorksheet('Definitions')!.getCell('B5').value).toBe(
      'OPEN / CLOSED',
    );
  } finally {
    wtpStore.state.isDemo = previous;
    await server.close();
  }
});
