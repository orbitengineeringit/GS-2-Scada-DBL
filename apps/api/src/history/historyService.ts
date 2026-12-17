import {
  type HistoryQuery,
  type HistoryResponse,
  type HistoryRecord,
  type TrendsQuery,
  type TrendsResponse,
  type TankTrendSeries,
  type TrendPoint,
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

  async getHistory(query: HistoryQuery & { limit?: number }): Promise<HistoryResponse> {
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

  async getTrends(query: TrendsQuery): Promise<TrendsResponse> {
    const now = Date.now();
    let durationMs = 60 * 60 * 1000; // default 1 hour

    if (query.range === '15m') durationMs = 15 * 60 * 1000;
    else if (query.range === '1h') durationMs = 60 * 60 * 1000;
    else if (query.range === '6h') durationMs = 6 * 60 * 60 * 1000;
    else if (query.range === '12h') durationMs = 12 * 60 * 60 * 1000;
    else if (query.range === '24h') durationMs = 24 * 60 * 60 * 1000;
    else if (query.range === '7d') durationMs = 7 * 24 * 60 * 60 * 1000;

    const fromMs = query.from ? Date.parse(query.from) : now - durationMs;
    const toMs = query.to ? Date.parse(query.to) : now;
    if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
      throw new Error('Invalid trends query date range');
    }
    if (toMs - fromMs > MAX_HISTORY_RANGE_MS) {
      throw new Error('Requested trends range exceeds maximum allowed 366-day window');
    }

    const fromUtc = new Date(fromMs).toISOString();
    const toUtc = new Date(toMs).toISOString();
    const resolution = query.resolution ?? '5m';

    const { records, nextCursor } = await scadaDb.queryHistory({
      ohtIds: query.ohtIds,
      fromUtc,
      toUtc,
      resolution,
      limit: 10000,
    });

    if (nextCursor) throw new Error('Too many trend points. Choose a shorter range or coarser interval.');
    const series: TankTrendSeries[] = [];

    for (const ohtId of query.ohtIds) {
      const ohtRecords = records
        .filter((r) => r.oht_id === ohtId)
        .sort((a, b) => new Date(a.bucket_at).getTime() - new Date(b.bucket_at).getTime());

      const points: TrendPoint[] = ohtRecords.map((r) => {
        let val: number | null = null;
        if (query.metric === 'level_pct') val = r.level_pct_avg;
        if (query.metric === 'chlorine_mg_l') val = r.chlorine_mg_l_avg;
        if (query.metric === 'flow_m3h') val = r.flow_m3h_avg;
        if (query.metric === 'totalizer_m3') val = r.last_totalizer_m3;

        return {
          timestamp: r.bucket_at,
          timestampIst: this.formatIst(r.bucket_at),
          value: val,
          quality: r.quality_coverage,
        };
      });

      const validValues = points.map((p) => p.value).filter((v): v is number => v !== null);
      const min = validValues.length > 0 ? Math.min(...validValues) : null;
      const max = validValues.length > 0 ? Math.max(...validValues) : null;
      const avg =
        validValues.length > 0
          ? parseFloat((validValues.reduce((a, b) => a + b, 0) / validValues.length).toFixed(2))
          : null;
      const current = points.length > 0 ? points[points.length - 1].value : null;

      // Rate of change per hour
      let rateOfChangePerHour: number | null = null;
      if (points.length >= 2) {
        const first = points[0];
        const last = points[points.length - 1];
        if (first.value !== null && last.value !== null) {
          const deltaHours =
            (new Date(last.timestamp).getTime() - new Date(first.timestamp).getTime()) / (3600 * 1000);
          if (deltaHours > 0) {
            rateOfChangePerHour = parseFloat(((last.value - first.value) / deltaHours).toFixed(2));
          }
        }
      }

      series.push({
        ohtId,
        points,
        min,
        max,
        avg,
        current,
        rateOfChangePerHour,
      });
    }

    return {
      metric: query.metric,
      series,
      range: query.range,
      resolution,
    };
  }
}

export const historyService = new HistoryService();
