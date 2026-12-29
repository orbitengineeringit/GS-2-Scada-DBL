import {
  type HistoryQuery,
  type HistoryResponse,
  type HistoryRecord,
  type OhtId,
} from '@dbl-scada/contracts';
import { scadaDb } from '../storage/db.js';

const MAX_HISTORY_RANGE_MS = 366 * 24 * 60 * 60 * 1000; // 1 year upper bound

export class HistoryService {
  /**
   * Convert IST preset / date bounds into UTC query envelope
   */
  getUtcBoundsForPreset(
    preset: string,
    customFrom?: string,
    customTo?: string,
    daily = false
  ): { fromUtc: string; toUtc: string; fromIst: string; toIst: string } {
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const nowUtc = Date.now();
    const nowIst = new Date(nowUtc + IST_OFFSET_MS);

    const startIst = new Date(nowIst);
    const endIst = new Date(nowIst);

    if (preset === 'today') {
      startIst.setUTCHours(0, 0, 0, 0);
      endIst.setUTCHours(24, 0, 0, 0);
    } else if (preset === 'yesterday') {
      startIst.setUTCDate(startIst.getUTCDate() - 1);
      startIst.setUTCHours(0, 0, 0, 0);
      endIst.setUTCDate(endIst.getUTCDate() - 1);
      endIst.setUTCHours(24, 0, 0, 0);
    } else if (preset === '7d') {
      startIst.setUTCDate(startIst.getUTCDate() - 6);
      startIst.setUTCHours(0, 0, 0, 0);
      endIst.setUTCHours(24, 0, 0, 0);
    } else if (preset === '30d') {
      startIst.setUTCDate(startIst.getUTCDate() - 29);
      startIst.setUTCHours(0, 0, 0, 0);
      endIst.setUTCHours(24, 0, 0, 0);
    } else if (preset === 'custom') {
      if (!customFrom || !customTo) {
        throw new Error('Custom preset requires both from and to timestamps');
      }
      const fromMs = Date.parse(customFrom);
      const toMs = Date.parse(customTo);
      if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
        throw new Error('Invalid custom date range');
      }
      if (toMs - fromMs > MAX_HISTORY_RANGE_MS * (daily ? 10 : 1)) {
        throw new Error('Use daily resolution above 366 days (maximum 3660 days)');
      }
      return {
        fromUtc: new Date(fromMs).toISOString(),
        toUtc: new Date(toMs).toISOString(),
        fromIst: new Date(fromMs + IST_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 19),
        toIst: new Date(toMs + IST_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 19),
      };
    }

    // Convert IST Date back to UTC timestamp
    const fromUtcTime = startIst.getTime() - IST_OFFSET_MS;
    const toUtcTime = endIst.getTime() - IST_OFFSET_MS;

    return {
      fromUtc: new Date(fromUtcTime).toISOString(),
      toUtc: new Date(toUtcTime).toISOString(),
      fromIst: startIst.toISOString().replace('T', ' ').slice(0, 19),
      toIst: endIst.toISOString().replace('T', ' ').slice(0, 19),
    };
  }

  formatIst(utcString: string): string {
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const ms = Date.parse(utcString);
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms + IST_OFFSET_MS);
    return d.toISOString().replace('T', ' ').slice(0, 19);
  }

  async getHistory(
    query: HistoryQuery & { limit?: number; includeTotal?: boolean }
  ): Promise<HistoryResponse> {
    const bounds = this.getUtcBoundsForPreset(query.preset, query.from, query.to, query.resolution === '1d');
    const resolution = query.resolution ?? '5m';

    const { records, nextCursor, total } = await scadaDb.queryHistory({
      ohtIds: query.ohtIds,
      fromUtc: bounds.fromUtc,
      toUtc: bounds.toUtc,
      quality: query.quality,
      timeOfDayStart: query.timeOfDayStart,
      timeOfDayEnd: query.timeOfDayEnd,
      resolution,
      limit: query.limit ?? 100,
      cursor: query.cursor,
      sortField: query.sortField,
      sortDir: query.sortDir,
      includeTotal: query.includeTotal,
    });

    const mappedRecords: HistoryRecord[] = records.map((r) => ({
      id: `${r.oht_id}-${r.bucket_at}`,
      bucketAt: r.bucket_at,
      bucketAtIst: this.formatIst(r.bucket_at),
      ohtId: r.oht_id as OhtId,
      level_pct: r.level_pct_avg,
      chlorine_mg_l: r.chlorine_mg_l_avg,
      flow_m3h: r.flow_m3h_avg,
      totalizer_m3: r.last_totalizer_m3,
      sampleCount: r.sample_count,
      quality: r.quality_coverage,
      resolution,
    }));

    return {
      records: mappedRecords,
      nextCursor,
      totalEstimated: total,
      queryBoundsUtc: { from: bounds.fromUtc, to: bounds.toUtc },
      queryBoundsIst: { from: bounds.fromIst, to: bounds.toIst },
      resolution,
      filteredCount: mappedRecords.length,
    };
  }
}

export const historyService = new HistoryService();
