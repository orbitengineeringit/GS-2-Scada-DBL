import type { PumpHoursRecord } from '@dbl-scada/contracts';
import ExcelJS from 'exceljs';
import { arrayBuffer, text } from 'node:stream/consumers';
import { expect, it } from 'vitest';
import { pumpHoursExport, type PumpHoursExportMeta } from './pumpHours.js';

const meta: PumpHoursExportMeta = {
  plant: 'WTP',
  isDemo: true,
  from: '2026-12-20T18:30:00.000Z',
  to: '2026-12-23T18:30:00.000Z',
  asOf: '2026-12-24T06:00:00.000Z',
  timeOfDayStart: '07:15',
  timeOfDayEnd: '19:14',
  group: 'range',
};
const record: PumpHoursRecord = {
  signal: 'cwr_p01_run',
  label: 'CWR 275 kW P1',
  periodStart: meta.from,
  periodEnd: meta.to,
  runningMs: 90_061_125,
  stoppedMs: 0,
  gapMs: 39_538_875,
  starts: 0,
};

async function* rows() {
  yield record;
  yield {
    ...record,
    signal: 'cwr_p02_run',
    label: 'CWR 500 kW P1',
    runningMs: null,
    stoppedMs: null,
    gapMs: 129_600_000,
    starts: null,
  };
}

it('streams one CSV row per pump with exact durations, IST bounds and source', async () => {
  const lines = (await text(pumpHoursExport('csv', meta, rows())))
    .trim()
    .split('\r\n');
  expect(lines).toHaveLength(3);
  expect(lines[1]).toBe(
    '2026-12-21 00:00:00.000,2026-12-24 00:00:00.000,CWR 275 kW P1,' +
      '25:01:01.125,00:00:00,10:58:58.875,0,cwr_p01_run,WTP,' +
      'DEMO / SIMULATION,range,07:15 - 19:14,2026-12-24 11:30:00.000',
  );
  expect(lines[2]).toContain('CWR 500 kW P1,,,36:00:00,,cwr_p02_run');
  expect(lines[1].split(',')).toHaveLength(lines[0].split(',').length);
});

it('writes Excel elapsed-time cells, zero starts, missing readings and filtered metadata', async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(
    await arrayBuffer(pumpHoursExport('xlsx', meta, rows())),
  );
  expect(book.worksheets.map((s) => s.name)).toEqual([
    'Overview',
    'Data',
    'Definitions',
  ]);
  const data = book.getWorksheet('Data')!;
  expect(data.rowCount).toBe(3);
  expect(data.autoFilter).toBe('A1:M3');
  expect(data.getCell('A2').value).toBe('2026-12-21 00:00:00.000');
  expect(data.getCell('J2').value).toBe('DEMO / SIMULATION');
  expect(data.getCell('L2').value).toBe('07:15 - 19:14');
  expect(data.getCell('G2').value).toBe(0);
  for (const key of ['D3', 'E3', 'G3'])
    expect(data.getCell(key).value).toBeNull();
  for (const [key, expected] of [
    ['D2', record.runningMs],
    ['E2', 0],
    ['F2', record.gapMs],
    ['F3', 129_600_000],
  ] as const) {
    const cell = data.getCell(key);
    expect(cell.numFmt).toBe('[h]:mm:ss');
    // ExcelJS may parse durations as dates relative to the Excel epoch.
    const ms =
      cell.value instanceof Date
        ? cell.value.getTime() - Date.UTC(1899, 11, 30)
        : Math.round(Number(cell.value) * 86_400_000);
    expect(ms).toBe(expected);
  }
});

it('escapes CSV formula triggers and quotes in text fields', async () => {
  async function* one() {
    yield { ...record, label: '=A1,"pump"' };
  }
  const csv = await text(
    pumpHoursExport('csv', { ...meta, isDemo: false }, one()),
  );
  expect(csv).toContain(`"'=A1,""pump"""`);
  expect(csv).toContain('RUN feedback');
  expect(csv).not.toContain('DEMO');
});

it.each(['csv', 'xlsx'] as const)(
  'propagates %s source failures',
  async (format) => {
    async function* broken() {
      yield record;
      throw new Error('Reader unavailable');
    }
    await expect(
      arrayBuffer(pumpHoursExport(format, meta, broken())),
    ).rejects.toThrow('Reader unavailable');
  },
);

it.each(['csv', 'xlsx'] as const)(
  'closes the %s source on cancellation',
  async (format) => {
    let released = false;
    let resume!: () => void;
    let started!: () => void;
    const ready = new Promise<void>((resolve) => (started = resolve));
    const pause = new Promise<void>((resolve) => (resume = resolve));
    async function* cancellable() {
      try {
        yield record;
        started();
        await pause;
        yield record;
        throw new Error('Should have stopped reading');
      } finally {
        released = true;
      }
    }
    const output = pumpHoursExport(format, meta, cancellable());
    output.resume();
    await ready;
    output.destroy();
    resume();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(released).toBe(true);
  },
);
