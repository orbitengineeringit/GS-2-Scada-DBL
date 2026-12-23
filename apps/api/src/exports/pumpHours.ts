import type { PumpHoursRecord } from '@dbl-scada/contracts';
import ExcelJS from 'exceljs';
import { PassThrough, Readable } from 'node:stream';
import { sanitizeCsvCell, sanitizeSpreadsheetText } from './exportWorker.js';
import { istTime } from './processTable.js';

export type PumpHoursExportMeta = {
  plant: string;
  isDemo: boolean;
  from: string;
  to: string;
  asOf: string;
  group: 'range' | 'day' | 'month' | 'year';
  timeOfDayStart?: string;
  timeOfDayEnd?: string;
  signal?: string;
};

const headers = [
  'Period start (IST)',
  'Period end (IST exclusive)',
  'Pump',
  'Running',
  'Stopped',
  'Gap',
  'Starts',
  'Signal',
  'Plant',
  'Source',
  'Grouping',
  'Daily filter (IST)',
  'As of (IST)',
];

// Excel stores time as days. Elapsed-hour formatting must not wrap at midnight.
function excelDuration(ms: number | null) {
  return ms === null ? null : ms / 86_400_000;
}

function csvDuration(ms: number | null) {
  if (ms === null) return '';
  const parts = [
    Math.floor(ms / 3_600_000),
    Math.floor(ms / 60_000) % 60,
    Math.floor(ms / 1000) % 60,
  ];
  const fraction = ms % 1000;
  return (
    parts.map((n) => String(n).padStart(2, '0')).join(':') +
    (fraction ? '.' + String(fraction).padStart(3, '0') : '')
  );
}

export function pumpHoursExport(
  format: 'xlsx' | 'csv',
  meta: PumpHoursExportMeta,
  records: AsyncIterable<PumpHoursRecord>,
): Readable {
  const source = meta.isDemo ? 'DEMO / SIMULATION' : 'RUN feedback';
  const hours =
    (meta.timeOfDayStart ?? '00:00') + ' - ' + (meta.timeOfDayEnd ?? '23:59');
  const asOf = istTime(meta.asOf);
  const duration = format === 'xlsx' ? excelDuration : csvDuration;
  function values(row: PumpHoursRecord) {
    return [
      istTime(row.periodStart),
      istTime(row.periodEnd),
      row.label,
      duration(row.runningMs),
      duration(row.stoppedMs),
      duration(row.gapMs),
      row.starts,
      row.signal,
      meta.plant,
      source,
      meta.group,
      hours,
      asOf,
    ];
  }
  async function* csv() {
    yield headers.join(',') + '\r\n';
    for await (const row of records) {
      yield values(row).map(sanitizeCsvCell).join(',') + '\r\n';
    }
  }
  if (format === 'csv') return Readable.from(csv());

  const stream = new PassThrough();
  async function write() {
    const book = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream,
      useStyles: true,
    });
    function sheet(name: string, titles: string[], widths: number[]) {
      const ws = book.addWorksheet(name, {
        views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }],
      });
      ws.columns = titles.map((header, i) => ({ header, width: widths[i] }));
      const row = ws.getRow(1);
      row.height = 22;
      row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF125DC3' },
      };
      row.commit();
      return ws;
    }
    const summary = sheet('Overview', ['Pump Run Hours', 'Selection'], [26, 60]);
    for (const pair of [
      ['Project', 'DBL Gandhisagar WebSCADA'],
      ['Source', source],
      ['Plant', meta.plant],
      ['Signal', meta.signal ?? 'All pumps'],
      ['Grouping', meta.group],
      ['From (IST)', istTime(meta.from)],
      ['To (IST exclusive)', istTime(meta.to)],
      ['Daily filter (IST)', hours],
      ['As of (IST)', asOf],
      ['Generated (IST)', istTime(new Date().toISOString())],
      ['Calculation', 'Calculated from recorded pump RUN feedback.'],
    ]) {
      summary.addRow(pair.map(sanitizeSpreadsheetText)).commit();
    }
    summary.commit();

    // Even 3,660 daily periods for every mapped WTP pump fit on one sheet.
    const data = sheet(
      'Data',
      headers,
      [29, 31, 34, 17, 17, 17, 12, 26, 15, 24, 16, 22, 29],
    );
    let count = 0;
    for await (const record of records) {
      if (stream.destroyed) return;
      const row = data.addRow(
        values(record).map((v) =>
          typeof v === 'string' ? sanitizeSpreadsheetText(v) : v,
        ),
      );
      for (const column of [4, 5, 6]) row.getCell(column).numFmt = '[h]:mm:ss';
      if (++count % 2 === 0) {
        row.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFEEF6FF' },
        };
      }
      row.commit();
    }
    data.autoFilter = 'A1:M' + (count + 1);
    data.commit();
    const definitions = sheet('Definitions', ['Field', 'Meaning'], [22, 88]);
    for (const pair of [
      [
        'Period',
        'IST boundaries. The end is exclusive. The daily filter applies within each period.',
      ],
      [
        'Running / Stopped',
        'Elapsed hours, minutes and seconds with usable ON / OFF feedback.',
      ],
      [
        'Gap',
        'Time without continuous usable feedback. Excluded from both durations.',
      ],
      ['Starts', 'Count of confirmed OFF to ON transitions.'],
      [
        'Blank cells',
        'Insufficient feedback. A recorded zero is shown as zero.',
      ],
    ]) {
      definitions.addRow(pair).commit();
    }
    definitions.commit();
    await book.commit();
  }
  void write().catch((error) => stream.destroy(error));
  return stream;
}
