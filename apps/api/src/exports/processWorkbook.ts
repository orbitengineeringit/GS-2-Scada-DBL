import ExcelJS from 'exceljs';
import { PassThrough } from 'node:stream';
import {
  formatProcessSignalLabel,
  processSignalUnit,
} from '@dbl-scada/contracts';
import { sanitizeSpreadsheetText } from './exportWorker.js';
import {
  describeColumn,
  displayReading,
  istTime,
  processTable,
  type Observation,
  type TableInfo,
} from './processTable.js';

export function processWorkbook(
  rows: AsyncIterable<Observation>,
  filters: Record<string, string> & TableInfo,
  wideSignals?: readonly string[],
) {
  const stream = new PassThrough();
  const plant = filters.plant ?? '';
  async function write() {
    const book = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream,
      useStyles: true,
    });
    function sheet(
      name: string,
      columns: string[],
      widths: number[],
      freezeTime = false,
    ) {
      const ws = book.addWorksheet(name, {
        views: [{ state: 'frozen', ySplit: 1, xSplit: freezeTime ? 1 : 0 }],
      });
      ws.columns = columns.map((header, i) => ({ header, width: widths[i] }));
      const row = ws.getRow(1);
      row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF125DC3' },
      };
      row.height = 22;
      row.commit();
      return ws;
    }
    const summary = sheet('Overview', ['Filter', 'Selection'], [22, 75]);
    if (wideSignals) {
      summary.addRow(['Project', 'DBL Gandhisagar WebSCADA']).commit();
      summary
        .addRow(['Generated (IST)', istTime(new Date().toISOString())])
        .commit();
      summary
        .addRow(['Readings', '— indicates a missing or unavailable reading.'])
        .commit();
    }
    for (const [key, value] of Object.entries(filters)) {
      if (key.toLowerCase() === 'quality') continue;
      summary.addRow([key, sanitizeSpreadsheetText(value)]).commit();
    }
    summary
      .addRow(['Window', 'UTC bounds, exclusive end. Hour filters use IST.'])
      .commit();
    summary
      .addRow([
        'Aggregation',
        filters.resolution === 'raw'
          ? 'Raw readings'
          : 'Last reading per signal per bucket',
      ])
      .commit();
    summary.commit();
    const signals = new Set<string>(wideSignals);
    const table = wideSignals && processTable(rows, wideSignals, filters);
    let index = 1,
      count = 0;
    const newData = () =>
      sheet(
        index === 1 ? 'Data' : 'Data ' + index,
        table
          ? table.headers.map(sanitizeSpreadsheetText)
          : [
              'Time (IST)',
              'Signal',
              'Value',
              'Unit',
              'Time (UTC)',
              'Plant',
              'Source',
            ],
        table
          ? table.headers.map((label, i) =>
              i === 0 || label === 'Time (UTC)'
                ? 29
                : Math.max(20, label.length + 4),
            )
          : [29, 40, 20, 14, 30, 16, 24],
        !!table,
      );
    const plantSafe = sanitizeSpreadsheetText(filters.plant);
    const sourceSafe = sanitizeSpreadsheetText(filters.source);
    async function* longRows() {
      for await (const r of rows) {
        signals.add(r.signal);
        yield [
          istTime(r.sampledAt),
          formatProcessSignalLabel(plant, r.signal),
          displayReading(r),
          processSignalUnit(r.signal),
          r.sampledAt,
          plantSafe,
          sourceSafe,
        ];
      }
    }
    let data = newData();
    for await (const values of table?.rows ?? longRows()) {
      if (stream.destroyed) return;
      if (count === 1000000) {
        data.commit();
        index++;
        count = 0;
        data = newData();
      }
      const row = data.addRow(
        table
          ? values.map((v) =>
              typeof v === 'string' ? sanitizeSpreadsheetText(v) : v,
            )
          : [
              values[0],
              sanitizeSpreadsheetText(values[1]),
              typeof values[2] === 'string'
                ? sanitizeSpreadsheetText(values[2])
                : values[2],
              sanitizeSpreadsheetText(values[3]),
              values[4],
              values[5],
              values[6],
            ],
      );
      if (table && count % 2) {
        row.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFEEF6FF' },
        };
      }
      row.commit();
      count++;
    }
    data.commit();
    const definitions = sheet(
      'Definitions',
      ['Signal', 'Unit or state'],
      [48, 36],
    );
    for (const id of signals)
      definitions
        .addRow([
          sanitizeSpreadsheetText(formatProcessSignalLabel(plant, id)),
          describeColumn(plant, id).unit,
        ])
        .commit();
    definitions.commit();
    await book.commit();
  }
  void write().catch((err) => stream.destroy(err));
  return stream;
}
