import {
  IntakeObservationSchema,
  isValidTelemetryTimestamp,
  type IntakeRecord,
  type IntakeSignal,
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
};
type ProcessObservation<Id extends string> = Pick<
  IntakeRecord,
  'sampledAt' | 'quality' | 'value'
> & { signal: Id };

export class ProcessStore<Id extends string, State extends ProcessState<Id>> {
  // Three nominal 5 s publish periods. Omitted numeric channels keep their
  // original timestamp only in live state. Never carry a drive or trip bit.
  private readonly omittedUntil = new Map<Id, number>();
  private boot = '';
  private seq = -1;
  private retiredBoots = new Set<string>();
  private connected = false;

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
  ) {
    this.state.isDemo = demo;

    this.state.prototypeBroker = !/^(mqtts|wss):/.test(env.MQTT_BROKER_URL);
    for (const id of this.ids) {
      if (mapping[id]) this.state.signals[id].status = 'UNKNOWN';
    }
  }

  setConnected(value: boolean) {
    this.connected = value;
    if (!value && !this.demo) {
      for (const signal of Object.values<IntakeSignal>(this.state.signals)) {
        if (signal.sampledAt) signal.status = 'OFFLINE';
      }
    }
  }

  refresh(now = Date.now()) {
    let changed = false;
    for (const [id, deadline] of this.omittedUntil) {
      const signal = this.state.signals[id];
      if (signal.status === 'OFFLINE' || signal.status === 'STALE') {
        this.omittedUntil.delete(id);
      } else if (now >= deadline) {
        this.omittedUntil.delete(id);
        this.state.signals[id] = {
          ...signal,
          value: null,
          quality: 'missing',
          status: 'UNKNOWN',
        };
        changed = true;
      }
    }
    for (const signal of Object.values<IntakeSignal>(this.state.signals)) {
      if (!signal.sampledAt || signal.status === 'OFFLINE') continue;
      const age = (now - Date.parse(signal.sampledAt)) / 1000;
      const status =
        (!this.demo && !this.connected) || age >= this.offlineSeconds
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

  // A publisher can keep sending heartbeat packets after losing the field device.
  private staleSince: number | null = null;
  markSourceStale(ms: number) {
    if (this.state.sampledAt && ms < Date.parse(this.state.sampledAt))
      return false;
    if (this.staleSince !== null && ms <= this.staleSince) return false;
    this.staleSince = ms;
    for (const id of this.ids) {
      if (!this.mapping[id]) continue;
      const signal = this.state.signals[id];
      if (signal.status !== 'OFFLINE') signal.status = 'STALE';
    }
    return true;
  }

  ingest(
    raw: unknown,
    retained = false,
    now = Date.now(),
    omitted?: ReadonlySet<string>,
  ): ProcessObservation<Id>[] {
    if (retained || (!this.connected && !this.demo)) return [];
    const packet = this.packetSchema.safeParse(raw);
    if (!packet.success) return [];
    const { ts, boot_id, seq, signals } = packet.data;
    const sampledMs = Date.parse(ts);
    if (this.staleSince !== null && sampledMs <= this.staleSince) return [];
    // RTU and gateway millisecond clocks may straddle the same second.
    if (
      !isValidTelemetryTimestamp(ts, now, 1000) ||
      this.retiredBoots.has(boot_id)
    )
      return [];
    if (this.state.sampledAt && sampledMs < Date.parse(this.state.sampledAt))
      return [];
    if (this.boot === boot_id && this.seq >= seq) return [];
    const sampledAt = new Date(sampledMs).toISOString();
    const receivedAt = new Date(now).toISOString();
    const records: ProcessObservation<Id>[] = [];
    for (const id of this.ids) {
      const tag = this.mapping[id];
      if (!tag || !Object.hasOwn(signals, tag)) continue;
      if (this.state.signals[id].sampledAt === sampledAt) continue;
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
      if (typeof rawValue === 'string' || (value !== null && !this.validValue(id, value))) {
        quality = 'bad';
      }
      if (quality !== 'good') value = null;
      if (value === null && quality === 'good') quality = 'missing';
      const previous = this.state.signals[id];
      const deadline = previous.sampledAt
        ? Date.parse(previous.sampledAt) + 15_000
        : 0;
      if (
        omitted?.has(tag) &&
        previous.status === 'LIVE' &&
        previous.quality === 'good' &&
        typeof previous.value === 'number' &&
        boot_id === this.boot &&
        now < deadline
      ) {
        this.omittedUntil.set(id, deadline);
        records.push({
          signal: id,
          sampledAt,
          value: null,
          quality: 'missing',
        });
        continue;
      }
      this.omittedUntil.delete(id);
      this.state.signals[id] = {
        value,
        quality,
        sampledAt,
        receivedAt,
        status: 'UNKNOWN',
      };
      records.push({ signal: id, sampledAt, value, quality });
    }
    if (!records.length) return [];
    if (this.boot && this.boot !== boot_id) {
      this.retiredBoots.add(this.boot);
      if (this.retiredBoots.size > 128)
        this.retiredBoots.delete(this.retiredBoots.values().next().value!);
    }
    this.staleSince = null;
    this.boot = boot_id;
    this.seq = seq;
    this.state.sampledAt = sampledAt;
    this.refresh(now);
    return records;
  }
}
