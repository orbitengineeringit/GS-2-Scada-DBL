import { scadaDb } from '../storage/db.js';

export type FeedbackRow = {
  signal: string;
  sampledAt: string;
  value: unknown;
  quality: string;
};
export type PumpEdge = {
  signal: string;
  at: number;
  on: boolean | null;
  // With SQL compaction this describes continuity with the previous raw
  // heartbeat, even when hours of identical samples have been elided.
  continuous?: boolean;
};
export type FeedbackRequest = {
  ids: string[];
  from: number;
  through: number;
  maxGap: number;
  aborted: () => boolean;
};

export function pumpState(row: Pick<FeedbackRow, 'value' | 'quality'>) {
  if (row.quality !== 'good') return null;
  if (row.value === 'ON' || row.value === true) return true;
  if (row.value === 'OFF' || row.value === false) return false;
  return null;
}

export function memoryPumpEdges(rows: FeedbackRow[], request: FeedbackRequest) {
  const ids = new Set(request.ids);
  const unique = new Map<string, PumpEdge>();
  for (const row of rows) {
    if (!ids.has(row.signal)) continue;
    const at = Date.parse(row.sampledAt);
    if (!Number.isFinite(at) || at < request.from || at > request.through)
      continue;
    const key = row.signal + '|' + at;
    // The observation table uses ON CONFLICT DO NOTHING for the same key.
    if (!unique.has(key))
      unique.set(key, { signal: row.signal, at, on: pumpState(row) });
  }
  return [...unique.values()].sort((a, b) => a.at - b.at);
}

// Read a bounded time slice at a time so the partition key stays usable even
// for a multi-year report. Never use the "last value per bucket" history view.
// The table prefix is the private, fixed ProcessHistory identifier.
export async function* postgresPumpEdges(
  process: string,
  { ids, from, through, maxGap, aborted }: FeedbackRequest,
): AsyncGenerator<PumpEdge> {
  if (!/^(?:wtp|intake|ips[0-9]{2,3})$/.test(process))
    throw Error('Unknown process');
  const sql = `
    WITH samples AS (
      SELECT signal, sampled_at,
        CASE WHEN quality = 'good' THEN
          CASE WHEN value IN ('true'::jsonb, '"ON"'::jsonb) THEN true
               WHEN value IN ('false'::jsonb, '"OFF"'::jsonb) THEN false END
        END AS on_state
      FROM ${process}_observations
      WHERE signal = ANY($1::text[]) AND sampled_at >= $2 AND sampled_at < $3
    ), edges AS (
      SELECT *, lag(on_state) OVER w AS prev_state,
        sampled_at - lag(sampled_at) OVER w AS prev_gap,
        lead(sampled_at) OVER w - sampled_at AS next_gap
      FROM samples WINDOW w AS (PARTITION BY signal ORDER BY sampled_at)
    )
    SELECT signal, sampled_at, on_state, prev_gap <= $4::interval AS continuous
    FROM edges
    WHERE prev_gap IS NULL OR next_gap IS NULL OR on_state IS DISTINCT FROM prev_state
      OR prev_gap > $4::interval OR next_gap > $4::interval
    ORDER BY signal, sampled_at`;
  const client = await scadaDb.getReadPool().connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout = '30000'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '60s'");
    const slice = 31 * 86_400_000;
    for (let start = from; start <= through; start += slice) {
      if (aborted()) throw Error('Request closed');
      await client.query('DECLARE pump_rows NO SCROLL CURSOR FOR ' + sql, [
        ids,
        new Date(start),
        new Date(Math.min(through + 1, start + slice)),
        maxGap + ' milliseconds',
      ]);
      while (true) {
        if (aborted()) throw Error('Request closed');
        const result = await client.query('FETCH FORWARD 2000 FROM pump_rows');
        for (const row of result.rows) {
          yield {
            signal: row.signal,
            at: new Date(row.sampled_at).getTime(),
            on: row.on_state,
            continuous: row.continuous ?? undefined,
          };
        }
        if (result.rows.length < 2000) break;
      }
      await client.query('CLOSE pump_rows');
    }
  } finally {
    let discard = false;
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    client.release(discard);
  }
}
