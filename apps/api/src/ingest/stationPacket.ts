import { z } from 'zod';
import { isValidTelemetryTimestamp } from '@dbl-scada/contracts';
import { env } from '../config/env.js';

const packet = z
  .object({
    station_id: z.string(),
    station_type: z.enum(['intake', 'ips', 'wtp']),
    source: z.enum(['opcua_direct', 'passive_npcap']),
    ts_ist: z.string().datetime({ offset: true }),
    ts_unix: z.number().int().safe(),
    status: z.enum(['live', 'stale', 'offline']),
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
    ) => T[];
    markSourceStale: (ms: number) => boolean;
  },
  id: string,
  raw: unknown,
  retained: boolean,
  onStale: () => void = () => {},
  now = Date.now(),
): T[] {
  if (retained) return [];
  if (!raw || typeof raw !== 'object' || !('station_id' in raw))
    return store.ingest(raw, false, now);
  const parsed = packet.safeParse(raw);
  if (!parsed.success) return [];
  const p = parsed.data;
  const published = p.ts_unix * 1000;
  if (
    p.station_id !== id ||
    p.station_type !== id.split('-')[0].toLowerCase() ||
    p.source !== (id === 'WTP-01' ? 'opcua_direct' : 'passive_npcap') ||
    p.tags_live > p.tags_total ||
    Date.parse(p.ts_ist) !== published ||
    !isValidTelemetryTimestamp(p.ts_ist, now, 1000)
  )
    return [];
  if (
    p.status !== 'live' ||
    p.last_rx_age_sec === null ||
    !p.tags_live ||
    now - published + p.last_rx_age_sec * 1000 >=
      env.FRESHNESS_STALE_SECONDS * 1000
  ) {
    if (store.markSourceStale(published)) onStale();
    return [];
  }
  const signals: Record<string, unknown> = Object.create(null);
  const omitted = new Set<string>();
  for (const tag of Object.values(store.mapping) as string[]) {
    if (!Object.hasOwn(p.data, tag)) omitted.add(tag);
    const value = Object.hasOwn(p.data, tag) ? p.data[tag] : null;
    signals[tag] = { value, quality: value == null ? 'missing' : 'good' };
  }
  return store.ingest(
    {
      device_id: id,
      boot_id: p.source,
      seq: p.ts_unix,
      ts: new Date(
        published - Math.round(p.last_rx_age_sec * 1000),
      ).toISOString(),
      signals,
    },
    false,
    now,
    omitted,
  );
}
