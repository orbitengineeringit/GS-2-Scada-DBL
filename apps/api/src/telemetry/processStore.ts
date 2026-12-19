import {
  DEFAULT_MAX_FUTURE_SKEW_MS,
  IntakeObservationSchema,
  isValidTelemetryTimestamp,
  type IntakeRecord,
  type IntakeSignal,
  type ProcessSourceStatus,
  type IntakePacketSchema,
  type WtpPacketSchema,
  type IpsPacketSchema,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';

type ProcessState<Id extends string> = {
  signals: Record<Id, IntakeSignal>;
  isDemo: boolean;
  prototypeBroker: boolean;
  sampledAt: string | null;
  sourceStatus?: ProcessSourceStatus | null;
};
type ProcessObservation<Id extends string> = Pick<
  IntakeRecord,
  'sampledAt' | 'quality' | 'value'
> & { signal: Id };

export interface ProcessIngestOptions {
  publishedMs?: number;
  allowSameSecond?: boolean;
  onStateChange?: () => void;
}

const BAD_LOG_INTERVAL_MS = 60_000;
const MAX_BAD_LOG_KEYS = 512;
const lastBadLogAt = new Map<string, number>();

function logBadSignalRateLimited(
  station: string,
  signal: string,
  rawValue: unknown,
  reason: string,
) {
  const key = `${station}:${signal}:${reason}`;
  const now = Date.now();
  const prev = lastBadLogAt.get(key) ?? 0;
  if (now - prev < BAD_LOG_INTERVAL_MS) return;
  if (lastBadLogAt.size >= MAX_BAD_LOG_KEYS && !lastBadLogAt.has(key)) {
    const oldest = lastBadLogAt.keys().next().value;
    if (oldest !== undefined) lastBadLogAt.delete(oldest);
  }
  lastBadLogAt.set(key, now);
  const valueDesc =
    rawValue === null
      ? 'null'
      : rawValue === undefined
        ? 'undefined'
        : typeof rawValue === 'string'
          ? JSON.stringify(rawValue.slice(0, 64))
          : typeof rawValue === 'number' || typeof rawValue === 'boolean'
            ? String(rawValue)
            : typeof rawValue;
  console.warn(
    `[Telemetry][${station}] Signal rejected as bad: signal=${signal} typeof=${typeof rawValue} value=${valueDesc} reason=${reason}`,
  );
}

/**
 * Clamp tiny negative 4-20 mA zero-drift on physically non-negative analog sensors
 * while leaving genuine out-of-range faults untouched so validation rejects them.
 */
export function clampZeroDrift(id: string, value: number): number {
  if (value >= 0 || !Number.isFinite(value)) return value;
  if (
    id.endsWith('_level_pct') ||
    id === 'level_pct' ||
    id.endsWith('_pct')
  ) {
    return value >= -0.5 ? 0 : value;
  }
  if (
    id.endsWith('_level_m') ||
    id === 'level_m' ||
    id.endsWith('_ntu') ||
    id.endsWith('_mgl') ||
    id.endsWith('_bar') ||
    id.endsWith('_flow_m3h') ||
    id === 'flow_m3h'
  ) {
    return value >= -0.05 ? 0 : value;
  }
  return value;
}

export class ProcessStore<Id extends string, State extends ProcessState<Id>> {
  private boot = '';
  private seq = -1;
  private lastPublishedMs: number | null = null;
  private retiredBoots = new Set<string>();
  private connected = false;
  // A publisher can keep sending heartbeat packets after losing the field device.
  private staleSince: number | null = null;

  constructor(
    readonly state: State,
    readonly mapping: Partial<Record<Id, string>>,
    private ids: readonly Id[],
    private packetSchema:
      | typeof IntakePacketSchema
      | typeof WtpPacketSchema
      | typeof IpsPacketSchema,
    private validValue: (id: Id, value: number | boolean) => boolean,
    readonly demo = false,
    private staleSeconds = env.FRESHNESS_STALE_SECONDS,
    private offlineSeconds = env.FRESHNESS_OFFLINE_SECONDS,
    private stationLabel = 'PROCESS',
  ) {
    this.state.isDemo = demo;
    this.state.prototypeBroker = !/^(mqtts|wss):/.test(env.MQTT_BROKER_URL);
    if (this.state.sourceStatus === undefined) this.state.sourceStatus = null;
    for (const id of this.ids) {
      if (mapping[id]) this.state.signals[id].status = 'UNKNOWN';
    }
  }

  setConnected(value: boolean) {
    this.connected = value;
  }

  refresh(now = Date.now()) {
    let changed = false;
    for (const signal of Object.values<IntakeSignal>(this.state.signals)) {
      if (!signal.sampledAt) continue;
      const age = (now - Date.parse(signal.sampledAt)) / 1000;
      const status =
        age >= this.offlineSeconds
          ? 'OFFLINE'
          : this.staleSince !== null || age >= this.staleSeconds
            ? 'STALE'
            : signal.quality === 'bad' || signal.quality === 'uncertain'
              ? 'FAULT'
              : signal.quality === 'missing' || signal.value === null
                ? 'UNKNOWN'
                : this.demo
                  ? 'DEMO'
                  : 'LIVE';
      if (status !== signal.status) {
        signal.status = status;
        changed = true;
      }
    }
    return changed;
  }

  markSourceStale(ms: number, sourceStatus: ProcessSourceStatus = 'stale') {
    const normalizedStatus: ProcessSourceStatus =
      sourceStatus === 'visu_off' ? 'stale' : sourceStatus;
    const refMs =
      this.lastPublishedMs ??
      (this.state.sampledAt ? Date.parse(this.state.sampledAt) : null);
    if (refMs !== null && ms < refMs) return false;
    if (this.staleSince !== null && ms < this.staleSince) return false;
    if (
      this.staleSince !== null &&
      ms === this.staleSince &&
      this.state.sourceStatus === normalizedStatus
    ) {
      return false;
    }
    let changed = this.state.sourceStatus !== normalizedStatus;
    this.staleSince = ms;
    this.state.sourceStatus = normalizedStatus;
    for (const id of this.ids) {
      if (!this.mapping[id]) continue;
      const signal = this.state.signals[id];
      if (signal.status !== 'OFFLINE' && signal.status !== 'STALE') {
        signal.status = 'STALE';
        changed = true;
      }
    }
    return changed;
  }

  ingest(
    raw: unknown,
    retained = false,
    now = Date.now(),
    omitted?: ReadonlySet<string>,
    opts?: ProcessIngestOptions,
  ): ProcessObservation<Id>[] {
    if (retained || (!this.connected && !this.demo)) return [];
    const packet = this.packetSchema.safeParse(raw);
    if (!packet.success) {
      logBadSignalRateLimited(
        this.stationLabel,
        '<packet>',
        null,
        `invalid_packet_schema:${packet.error.issues[0]?.message ?? 'unknown'}`,
      );
      return [];
    }
    const { ts, boot_id, seq, signals } = packet.data;
    const sampledMs = Date.parse(ts);
    const publishedMs = opts?.publishedMs ?? sampledMs;
    const allowSameSecond = opts?.allowSameSecond === true;
    const stationId =
      'device_id' in packet.data ? String(packet.data.device_id) : this.stationLabel;

    // Compare staleSince on the same timebase (publishedMs when available).
    if (this.staleSince !== null) {
      if (publishedMs <= this.staleSince) return [];
      // Only allow recovery if the reconstructed sample itself is fresh.
      if (now - sampledMs >= this.staleSeconds * 1000) return [];
    }

    if (
      !isValidTelemetryTimestamp(ts, now, DEFAULT_MAX_FUTURE_SKEW_MS) ||
      this.retiredBoots.has(boot_id)
    ) {
      if (!this.retiredBoots.has(boot_id)) {
        logBadSignalRateLimited(
          stationId,
          '<packet>',
          ts,
          `timestamp_skew_max_${DEFAULT_MAX_FUTURE_SKEW_MS}ms`,
        );
      }
      return [];
    }

    const isSameBoot = this.boot === boot_id;
    if (allowSameSecond) {
      // For station envelopes keyed on integer ts_unix: drop only genuinely older
      // published packets, allowing same-second updates and last_rx_age_sec jitter.
      if (isSameBoot && this.lastPublishedMs !== null && publishedMs < this.lastPublishedMs) {
        return [];
      }
    } else {
      if (this.state.sampledAt && sampledMs < Date.parse(this.state.sampledAt)) {
        return [];
      }
      if (isSameBoot && this.seq >= seq) return [];
    }

    const sampledAt = new Date(sampledMs).toISOString();
    const receivedAt = new Date(now).toISOString();
    const records: ProcessObservation<Id>[] = [];
    for (const id of this.ids) {
      const tag = this.mapping[id];
      if (!tag || !Object.hasOwn(signals, tag)) continue;
      // Preserve last known value & timestamp for omitted tags (numeric AND boolean).
      if (omitted?.has(tag)) continue;

      const observation = IntakeObservationSchema.safeParse(signals[tag]);
      let rawValue = observation.success ? observation.data.value : null;
      if (id.endsWith('_run') && (rawValue === 'ON' || rawValue === 'OFF')) {
        rawValue = rawValue === 'ON';
      }
      let value: number | boolean | null =
        typeof rawValue === 'string' ? null : rawValue;
      let quality = observation.success
        ? observation.data.quality
        : ('bad' as const);
      let badReason: string | null = observation.success ? null : 'schema_parse_failed';

      if (typeof rawValue === 'number' && quality === 'good') {
        value = clampZeroDrift(id, rawValue);
      }
      if (typeof rawValue === 'string') {
        quality = 'bad';
        badReason = 'unexpected_string';
      } else if (value !== null && !this.validValue(id, value)) {
        quality = 'bad';
        badReason = 'out_of_range';
      } else if (quality === 'bad' && badReason === null) {
        badReason = 'incoming_bad_quality';
      } else if (quality === 'uncertain' && badReason === null) {
        badReason = 'incoming_uncertain_quality';
      }
      if (quality !== 'good') {
        if (quality !== 'missing') {
          logBadSignalRateLimited(
            stationId,
            id,
            observation.success ? observation.data.value : signals[tag],
            badReason ?? quality,
          );
        }
        value = null;
      }
      if (value === null && quality === 'good') quality = 'missing';

      const previous = this.state.signals[id];
      const prevSampledMs = previous.sampledAt ? Date.parse(previous.sampledAt) : null;
      const sameValueAndQuality =
        previous.value === value && previous.quality === quality;

      // Deduplicate exact replays per signal without dropping value/quality changes
      // that collide on the same reconstructed millisecond.
      if (
        prevSampledMs !== null &&
        previous.sampledAt === sampledAt &&
        sameValueAndQuality
      ) {
        continue;
      }
      // Avoid regressing an unchanged signal's timestamp due to last_rx_age_sec jitter.
      if (
        allowSameSecond &&
        prevSampledMs !== null &&
        sampledMs < prevSampledMs &&
        sameValueAndQuality
      ) {
        continue;
      }

      this.state.signals[id] = {
        value,
        quality,
        sampledAt,
        receivedAt,
        status: 'UNKNOWN',
      };
      records.push({ signal: id, sampledAt, value, quality });
    }
    const sampleIsFresh = now - sampledMs < this.staleSeconds * 1000;
    const wasStaleOrNonLive =
      this.staleSince !== null || this.state.sourceStatus !== 'live';
    const canRecover =
      sampleIsFresh &&
      wasStaleOrNonLive &&
      publishedMs > (this.staleSince ?? -Infinity);

    if (!records.length) {
      if (!canRecover) return [];
      const prevSourceStatus = this.state.sourceStatus;
      this.staleSince = null;
      this.state.sourceStatus = 'live';
      this.lastPublishedMs =
        isSameBoot && this.lastPublishedMs !== null
          ? Math.max(this.lastPublishedMs, publishedMs)
          : publishedMs;
      const refreshed = this.refresh(now);
      if (refreshed || prevSourceStatus !== 'live') {
        opts?.onStateChange?.();
      }
      return [];
    }
    if (this.boot && this.boot !== boot_id) {
      this.retiredBoots.add(this.boot);
      if (this.retiredBoots.size > 128)
        this.retiredBoots.delete(this.retiredBoots.values().next().value!);
    }
    if (sampleIsFresh) {
      this.staleSince = null;
      this.state.sourceStatus = 'live';
    }
    this.boot = boot_id;
    this.seq = Math.max(this.seq, seq);
    if (!isSameBoot) this.seq = seq;
    this.lastPublishedMs =
      isSameBoot && this.lastPublishedMs !== null
        ? Math.max(this.lastPublishedMs, publishedMs)
        : publishedMs;
    if (!this.state.sampledAt || sampledMs >= Date.parse(this.state.sampledAt)) {
      this.state.sampledAt = sampledAt;
    }
    this.refresh(now);
    return records;
  }
}
