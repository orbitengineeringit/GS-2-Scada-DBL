import ExcelJS from 'exceljs';
import { PassThrough } from 'node:stream';
import {
  formatProcessDisplayValue,
  formatProcessSignalLabel,
  processSignalUnit,
  type IntakeRecord,
} from '@dbl-scada/contracts';
import { sanitizeSpreadsheetText } from './exportWorker.js';

export function processWorkbook(
  rows: AsyncIterable<Omit<IntakeRecord, 'signal'> & { signal: string }>,
  filters: Record<string, string>,
) {
  const stream = new PassThrough();
  const plant = filters.plant ?? '';
  async function write() {
    const book = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream,
      useStyles: true,
    });
    function sheet(name: string, columns: string[], widths: number[]) {
      const ws = book.addWorksheet(name, {
        views: [{ state: 'frozen', ySplit: 1 }],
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
    const summary = sheet('Summary', ['Filter', 'Selection'], [22, 75]);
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
          : 'Last sample per signal per bucket',
      ])
      .commit();
    summary.commit();
    const signals = new Set<string>();
    let index = 1,
      count = 0;
    const newData = () =>
      sheet(
        index === 1 ? 'Data' : 'Data ' + index,
        [
          'Time (IST)',
          'Signal',
          'Value',
          'Unit',
          'Time (UTC)',
          'Plant',
          'Source',
        ],
        [29, 40, 20, 14, 30, 16, 24],
      );
    let data = newData();
    for await (const r of rows) {
      if (stream.destroyed) return;
      if (count === 1000000) {
        data.commit();
        index++;
        count = 0;
        data = newData();
      }
      signals.add(r.signal);
      const cellValue =
        typeof r.value === 'boolean' || r.value === 'ON' || r.value === 'OFF'
          ? formatProcessDisplayValue(r.value, '', r.signal)
          : typeof r.value === 'number' && Number.isFinite(r.value)
            ? r.value
            : '—';
      data
        .addRow([
          new Date(Date.parse(r.sampledAt) + 19800000)
            .toISOString()
            .slice(0, -1)
            .replace('T', ' '),
          sanitizeSpreadsheetText(formatProcessSignalLabel(plant, r.signal)),
          cellValue,
          processSignalUnit(r.signal),
          r.sampledAt,
          sanitizeSpreadsheetText(filters.plant),
          sanitizeSpreadsheetText(filters.source),
        ])
        .commit();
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
          processSignalUnit(id) ||
            (id.endsWith('_trip')
              ? 'TRIP / CLEAR'
              : id.endsWith('_run')
                ? 'ON / OFF'
                : 'Unitless'),
        ])
        .commit();
    definitions.commit();
    await book.commit();
  }
  void write().catch((err) => stream.destroy(err));
  return stream;
}
