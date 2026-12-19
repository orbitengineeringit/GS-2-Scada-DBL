import { z } from 'zod';
import {
  DEFAULT_MAX_FUTURE_SKEW_MS,
  isValidTelemetryTimestamp,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';

const WARN_INTERVAL_MS = 60_000;
const MAX_WARN_KEYS = 256;
const lastWarnAt = new Map<string, number>();

export function warnStationDropRateLimited(
  stationId: string,
  reason: string,
  detail: string,
) {
  const key = `${stationId}:${reason}`;
  const now = Date.now();
  const prev = lastWarnAt.get(key) ?? 0;
  if (now - prev < WARN_INTERVAL_MS) return;
  if (lastWarnAt.size >= MAX_WARN_KEYS && !lastWarnAt.has(key)) {
    const oldest = lastWarnAt.keys().next().value;
    if (oldest !== undefined) lastWarnAt.delete(oldest);
  }
  lastWarnAt.set(key, now);
  console.warn(`[MQTT][${stationId}] Dropped packet (${reason}): ${detail}`);
}

const warnRateLimited = warnStationDropRateLimited;

const packet = z
  .object({
    station_id: z.string(),
    station_type: z.enum(['intake', 'ips', 'wtp']),
    source: z.enum(['opcua_direct', 'passive_npcap']),
    ts_ist: z.string().datetime({ offset: true }),
    ts_unix: z.number().int().safe(),
    status: z.string().min(1).max(64).optional(),
    last_rx_age_sec: z.number().finite().nonnegative().nullable(),
    tags_live: z.number().int().nonnegative(),
    tags_total: z.number().int().positive().max(4096),
    data: z.record(z.string().min(1).max(160), z.unknown()),
  })
  .strict();

export function ingestStation<T>(
  store: {
    mapping: object;
    ingest: (
      raw: unknown,
      retained: boolean,
      now: number,
      omitted?: ReadonlySet<string>,
      opts?: {
        publishedMs?: number;
        allowSameSecond?: boolean;
        onStateChange?: () => void;
      },
    ) => T[];
    markSourceStale: (ms: number, sourceStatus?: 'live' | 'stale' | 'offline' | 'visu_off') => boolean;
  },
  id: string,
  raw: unknown,
  retained: boolean,
  onStale: () => void = () => {},
  now = Date.now(),
  onRecover: () => void = () => {},
): T[] {
  if (retained) {
    warnRateLimited(id, 'retained', 'ignored retained station packet');
    return [];
  }
  if (!raw || typeof raw !== 'object' || !('station_id' in raw))
    return store.ingest(raw, false, now);
  const parsed = packet.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    warnRateLimited(
      id,
      'invalid_schema',
      issue ? `${issue.path.join('.') || '<root>'}: ${issue.message}` : 'zod validation failed',
    );
    return [];
  }
  const p = parsed.data;
  const published = p.ts_unix * 1000;
  const expectedType = id.split('-')[0].toLowerCase();
  const expectedSource = id === 'WTP-01' ? 'opcua_direct' : 'passive_npcap';
  if (p.station_id !== id) {
    warnRateLimited(id, 'station_id_mismatch', `got=${p.station_id}`);
    return [];
  }
  if (p.station_type !== expectedType) {
    warnRateLimited(id, 'station_type_mismatch', `got=${p.station_type}`);
    return [];
  }
  if (p.source !== expectedSource) {
    warnRateLimited(id, 'source_mismatch', `got=${p.source}`);
    return [];
  }
  if (p.tags_live > p.tags_total) {
    warnRateLimited(id, 'tags_count_invalid', `live=${p.tags_live} total=${p.tags_total}`);
    return [];
  }
  if (Math.floor(Date.parse(p.ts_ist) / 1000) !== p.ts_unix) {
    warnRateLimited(id, 'ts_mismatch', `ts_ist=${p.ts_ist} ts_unix=${p.ts_unix}`);
    return [];
  }
  if (!isValidTelemetryTimestamp(p.ts_ist, now, DEFAULT_MAX_FUTURE_SKEW_MS)) {
    const skewMs = published - now;
    warnRateLimited(
      id,
      'timestamp_skew',
      `ts_ist=${p.ts_ist} skewMs=${skewMs} maxFutureSkewMs=${DEFAULT_MAX_FUTURE_SKEW_MS}`,
    );
    return [];
  }
  const sampledMs =
    p.last_rx_age_sec !== null
      ? published - Math.round(p.last_rx_age_sec * 1000)
      : published;
  if (
    p.last_rx_age_sec !== null &&
    now - sampledMs >= env.FRESHNESS_STALE_SECONDS * 1000
  ) {
    if (store.markSourceStale(published, 'stale')) onStale();
    return [];
  }
  const signals: Record<string, unknown> = Object.create(null);
  for (const tag of Object.values(store.mapping) as string[]) {
    // Do NOT inject synthetic { value: null, quality: 'missing' } rows for tags
    // omitted from a partial packet. Explicit nulls in p.data are preserved honestly.
    if (!Object.hasOwn(p.data, tag)) continue;
    const value = p.data[tag];
    signals[tag] = { value, quality: value == null ? 'missing' : 'good' };
  }
  return store.ingest(
    {
      device_id: id,
      boot_id: p.source,
      seq: p.ts_unix,
      ts: new Date(sampledMs).toISOString(),
      signals,
    },
    false,
    now,
    undefined,
    { publishedMs: published, allowSameSecond: true, onStateChange: onRecover },
  );
}
