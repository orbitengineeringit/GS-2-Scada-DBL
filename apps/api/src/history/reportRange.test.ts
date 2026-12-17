import { expect, it, vi } from 'vitest';
import { readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { historyService } from './historyService.js';
import { intakeQuerySchema, resolveIntakeBounds } from './intakeHistory.js';
import { exportWorker } from '../exports/exportWorker.js';

it('counts IST calendar dates with exclusive midnight and protects detailed query sizes', () => {
  for (const [preset, days] of [
    ['today', 1],
    ['yesterday', 1],
    ['7d', 7],
    ['30d', 30],
  ] as const) {
    const b = historyService.getUtcBoundsForPreset(preset);
    expect(Date.parse(b.toUtc) - Date.parse(b.fromUtc)).toBe(days * 86400000);
    expect(b.toIst.endsWith('00:00:00')).toBe(true);
  }
  const from = '2023-12-31T18:30:00.000Z';
  const to = '2026-12-31T18:30:00.000Z';
  expect(
    historyService.getUtcBoundsForPreset('custom', from, to, true).toUtc,
  ).toBe(to);
  expect(
    resolveIntakeBounds(intakeQuerySchema.parse({ from, to, resolution: '1d' }))
      .from,
  ).toBe(from);
  expect(() =>
    resolveIntakeBounds(
      intakeQuerySchema.parse({ from, to, resolution: 'raw' }),
    ),
  ).toThrow();
});

it.each(['csv', 'xlsx'] as const)(
  'exports the final row beyond 10000 in %s without changing filters',
  async (format) => {
    const count = 10003;
    const to = '2026-01-01T18:30:00.000Z';
    const from = '2025-12-01T18:30:00.000Z';
    const spy = vi
      .spyOn(historyService, 'getHistory')
      .mockImplementation(async (q) => {
        const start = Number(q.cursor ?? 0);
        const end = Math.min(count, start + q.limit);
        const records = Array.from({ length: end - start }, (_, offset) => {
          const n = start + offset;
          const bucketAt = new Date(
            Date.parse(to) - (n + 1) * 60000,
          ).toISOString();
          return {
            id: String(n),
            bucketAt,
            bucketAtIst: historyService.formatIst(bucketAt),
            ohtId: 'OHT-01' as const,
            level_pct: 0,
            flow_m3h: null,
            chlorine_mg_l: null,
            totalizer_m3: count - n,
            sampleCount: 1,
            quality: 'good' as const,
            resolution: q.resolution,
          };
        });
        return {
          records,
          nextCursor: end < count ? String(end) : null,
          totalEstimated: count,
          filteredCount: records.length,
          resolution: q.resolution,
          queryBoundsUtc: { from, to },
          queryBoundsIst: {
            from: historyService.formatIst(from),
            to: historyService.formatIst(to),
          },
        };
      });
    try {
      const job = await exportWorker.createExportJob(
        {
          format,
          query: {
            preset: 'custom',
            from,
            to,
            resolution: '1m',
            ohtIds: ['OHT-01'],
          },
        },
        'unit-test',
      );
      await vi.waitFor(() => expect(job.status).toMatch(/COMPLETED|FAILED/), {
        timeout: 25000,
      });
      expect(job.status).toBe('COMPLETED');
      expect(job.processedRows).toBe(count);
      expect(spy.mock.calls[1][0]).toMatchObject({
        from,
        to,
        resolution: '1m',
        ohtIds: ['OHT-01'],
      });
      const path = join(exportWorker.getExportDir(), job.filename);
      try {
        if (format === 'csv') {
          const lines = readFileSync(path, 'utf8').trim().split('\n');
          expect(lines).toHaveLength(count + 1);
          expect(lines[0].trim()).toBe(
            'DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L,Flow_m3h,Totalizer_m3,SampleCount',
          );
          expect(lines.at(-1)?.split(',')).toHaveLength(8);
          expect(lines.at(-1)?.split(',')[6]).toBe('1');
        } else {
          const book = await new ExcelJS.Workbook().xlsx.readFile(path);
          const sheet = book.getWorksheet('Historical Data')!;
          expect(sheet.rowCount).toBe(count + 1);
          expect(sheet.columnCount).toBe(8);
          expect(sheet.getRow(count + 1).getCell(7).value).toBe(1);
        }
      } finally {
        unlinkSync(path);
      }
    } finally {
      spy.mockRestore();
    }
  },
  30000,
);
