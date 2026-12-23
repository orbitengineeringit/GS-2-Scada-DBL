import ExcelJS from 'exceljs';
import Fastify from 'fastify';
import { expect, it } from 'vitest';
import type { WtpRecord } from '@dbl-scada/contracts';
import { wtpRoutes } from '../routes/intakeRoutes.js';
import { wtpStore } from '../telemetry/wtpStore.js';
import { wtpHistory } from './intakeHistory.js';

it.each(['asc', 'desc'] as const)(
  'keeps every All Assets page and CSV/XLSX in %s order with the same valid readings',
  async (order) => {
    const server = Fastify();
    const previous = wtpStore.state.isDemo;
    // Use a separate range for each case. The samples cross IST midnight.
    const start = Date.parse(
      order === 'asc' ? '2026-01-01T18:28:00Z' : '2026-02-01T18:28:00Z',
    );
    const at = (s: number) => new Date(start + s * 1000).toISOString();
    const rows: WtpRecord[] = [];
    const expected: [string, string | number][] = [];
    // Cross the 500-record export boundary. Page 1 ends in a tied timestamp.
    for (let index = 0; index < 251; index++) {
      const second = order === 'asc' ? index : 250 - index;
      const sampledAt = at(second);
      rows.push(
        {
          signal: 'filter01_aiv1_open',
          sampledAt,
          value: second % 2 === 0,
          quality: second === 120 ? 'uncertain' : 'good',
        },
        {
          signal: 'cwr_flow_m3h',
          sampledAt,
          value: second,
          quality: second === 250 ? 'bad' : 'good',
        },
      );
      expected.push(
        [sampledAt, second === 250 ? '—' : second],
        [
          sampledAt,
          second === 120 ? '—' : second % 2 === 0 ? 'OPEN' : 'CLOSED',
        ],
      );
    }
    try {
      wtpStore.state.isDemo = true;
      await server.register(wtpRoutes);
      wtpHistory.append(rows.reverse(), true);
      const params = new URLSearchParams({
        from: at(0),
        to: at(251),
        order,
        limit: '99',
        timeOfDayStart: '23:58',
        timeOfDayEnd: '00:02',
      });
      const records: WtpRecord[] = [];
      do {
        const res = await server.inject('/history?' + params);
        expect(res.statusCode).toBe(200);
        const page = res.json();
        records.push(...page.records);
        expect(records.length).toBeLessThanOrEqual(expected.length);
        if (!page.nextCursor) break;
        params.set('cursor', page.nextCursor);
      } while (true);
      expect(records.map((r) => r.sampledAt)).toEqual(expected.map(([s]) => s));
      expect(records.map((r) => r.signal)).toEqual(
        expected.map((_, i) => (i % 2 ? 'filter01_aiv1_open' : 'cwr_flow_m3h')),
      );
      params.delete('cursor');
      const csv = await server.inject('/export?' + params + '&format=csv');
      expect(csv.statusCode).toBe(200);
      const lines = csv.body.trim().split('\r\n').slice(1);
      const xlsx = await server.inject('/export?' + params + '&format=xlsx');
      expect(xlsx.statusCode).toBe(200);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(new Uint8Array(xlsx.rawPayload).buffer);
      const sheet = book.getWorksheet('Data')!;
      expect(sheet.rowCount).toBe(expected.length + 1);
      expect(lines).toHaveLength(expected.length);
      expected.forEach(([stamp, value], i) => {
        const row = sheet.getRow(i + 2);
        expect(row.getCell(5).value).toBe(stamp);
        expect(row.getCell(3).value).toBe(value);
        expect(lines[i].startsWith(stamp + ',')).toBe(true);
        expect(lines[i]).toContain(',' + value + ',raw,');
      });
    } finally {
      wtpStore.state.isDemo = previous;
      await server.close();
    }
  },
);
