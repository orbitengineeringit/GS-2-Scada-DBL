import { WebSocket, type RawData } from 'ws';
import {
  WsClientMessageSchema,
  safeJsonParse,
  type WsSnapshotMessage,
  type WsDeltaMessage,
  type WsAlarmMessage,
  type WsHeartbeatMessage,
  type OhtLiveState,
  type FleetSummary,
  type AlarmEvent,
} from '@dbl-scada/contracts';
import { liveTelemetryStore } from '../telemetry/liveStore.js';
import { intakeStore } from '../telemetry/intakeStore.js';
import { ipsStations } from '../telemetry/ipsStore.js';
import type { IpsLiveState } from '@dbl-scada/contracts';
import { wtpStore } from '../telemetry/wtpStore.js';
import { scadaDb } from '../storage/db.js';

const MAX_WS_CLIENTS = 200;
const MAX_WS_BUFFERED_BYTES = 1024 * 1024; // 1 MiB soft backpressure threshold
const MAX_WS_HARD_BUFFERED_BYTES = 2 * 1024 * 1024; // 2 MiB hard slow-client cutoff
const MAX_CLIENT_MESSAGE_BYTES = 4096; // 4 KB max inbound client frame
const WTP_BROADCAST_INTERVAL_MS = 1000; // Coalesce analog-only full WTP snapshots
const SUMMARY_THROTTLE_MS = 1000; // Recompute/refresh FleetSummary at most 1x/sec during bursts

function getRawDataByteLength(data: RawData): number {
  if (typeof data === 'string') return Buffer.byteLength(data, 'utf8');
  if (Buffer.isBuffer(data)) return data.byteLength;
  if (Array.isArray(data)) return data.reduce((sum, buf) => sum + buf.byteLength, 0);
  if (data instanceof ArrayBuffer) return data.byteLength;
  return 0;
}

function rawDataToUtf8(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return '';
}

class WebSocketManager {
  private clients = new Set<WebSocket>();
  private sessions = new WeakMap<WebSocket, () => boolean>();
  private startTime = Date.now();
  public isBrokerConnected = false;
  private lastWtpBroadcastAt = 0;
  private wtpBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastWtpSignalSignature = new Map<string, string>();
  private lastWtpSourceStatus: string | null | undefined = undefined;
  private lastSummaryBroadcastAt = 0;
  private cachedSummary: FleetSummary | null = null;
  private pendingSummaryTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSummaryOht: OhtLiveState | null = null;
  private pendingSummaryDemo = false;

  private removeClient(ws: WebSocket): void {
    this.clients.delete(ws);
  }

  private safeSend(ws: WebSocket, payload: string, isCritical = false): void {
    if (!this.sessions.get(ws)?.()) {
      this.removeClient(ws);
      ws.close(4401, 'Session expired or revoked');
      return;
    }
    if (ws.readyState !== WebSocket.OPEN) {
      if (ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED) {
        this.removeClient(ws);
      }
      return;
    }

    if (ws.bufferedAmount > MAX_WS_HARD_BUFFERED_BYTES) {
      this.removeClient(ws);
      try {
        ws.close(1008, 'Slow consumer backpressure limit exceeded');
      } catch {
        // Ignore close errors on broken socket
      }
      return;
    }

    if (!isCritical && ws.bufferedAmount > MAX_WS_BUFFERED_BYTES) {
      // Drop non-critical telemetry delta for backed-up slow consumer (PRD §5.2).
      // Heartbeats are sent with isCritical=true so backpressure never starves them.
      return;
    }

    try {
      ws.send(payload);
    } catch {
      this.removeClient(ws);
    }
  }

  addClient(ws: WebSocket, sessionActive: () => boolean): void {
    if (this.clients.size >= MAX_WS_CLIENTS) {
      try {
        ws.close(1013, 'WebSocket connection capacity reached');
      } catch {
        // Ignore close error
      }
      return;
    }

    this.clients.add(ws);
    this.sessions.set(ws, sessionActive);

    // Send initial authoritative snapshot
    const snapshot = this.buildSnapshotMessage();
    this.safeSend(ws, JSON.stringify(snapshot), true);

    ws.on('message', (rawData: RawData) => {
      try {
        const byteLen = getRawDataByteLength(rawData);
        if (byteLen > MAX_CLIENT_MESSAGE_BYTES) {
          this.removeClient(ws);
          ws.close(1009, 'Inbound WebSocket frame too large');
          return;
        }

        const text = rawDataToUtf8(rawData);
        const parsed = safeJsonParse(text);
        const validated = WsClientMessageSchema.safeParse(parsed);

        if (!validated.success) {
          this.removeClient(ws);
          ws.close(1008, 'Unsupported or malformed client WebSocket message');
          return;
        }

        if (validated.data.type === 'ping') {
          const heartbeat: WsHeartbeatMessage = {
            type: 'heartbeat',
            serverSentAt: new Date().toISOString(),
            brokerConnected: this.isBrokerConnected,
            storageHealthy: scadaDb.isHealthy,
            uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
          };
          this.safeSend(ws, JSON.stringify(heartbeat), true);
        }
      } catch {
        this.removeClient(ws);
        try {
          ws.close(1008, 'Invalid WebSocket message');
        } catch {
          // Ignore close error
        }
      }
    });

    ws.on('close', () => {
      this.removeClient(ws);
    });

    ws.on('error', () => {
      this.removeClient(ws);
    });
  }

  buildSnapshotMessage(): WsSnapshotMessage {
    const ohts = liveTelemetryStore.getSnapshot();
    const summary = liveTelemetryStore.getFleetSummary();
    return {
      type: 'snapshot',
      schemaVersion: 1,
      serverSentAt: new Date().toISOString(),
      ohts,
      intake: intakeStore.state,
      ips: Object.values(ipsStations).map(({store}) => store.state),
      wtp: wtpStore.state,
      summary,
      brokerConnected: this.isBrokerConnected,
      storageHealthy: scadaDb.isHealthy,
    };
  }

  private resolveThrottledSummary(
    delta: OhtLiveState,
    provided?: FleetSummary
  ): FleetSummary {
    const now = Date.now();
    const elapsed = now - this.lastSummaryBroadcastAt;
    const isDemo = provided ? provided.isDemoFleet : delta.isDemo;
    const demoFlipped =
      this.cachedSummary !== null && this.cachedSummary.isDemoFleet !== isDemo;
    const fleetSizeChanged =
      this.cachedSummary !== null &&
      this.cachedSummary.totalOhts !== liveTelemetryStore.getOhtCount();

    if (!this.cachedSummary || demoFlipped || fleetSizeChanged || elapsed >= SUMMARY_THROTTLE_MS) {
      const fresh = provided ?? liveTelemetryStore.getFleetSummary(isDemo);
      this.cachedSummary = fresh;
      this.lastSummaryBroadcastAt = now;
      this.pendingSummaryOht = null;
      if (this.pendingSummaryTimer !== null) {
        clearTimeout(this.pendingSummaryTimer);
        this.pendingSummaryTimer = null;
      }
      return fresh;
    }

    // Within throttle window: attach cached summary for full wire compatibility
    // with WsDeltaMessageSchema, and schedule a single trailing-edge summary refresh.
    this.pendingSummaryOht = delta;
    this.pendingSummaryDemo = isDemo;
    if (this.pendingSummaryTimer === null) {
      const delay = Math.max(50, SUMMARY_THROTTLE_MS - elapsed);
      this.pendingSummaryTimer = setTimeout(() => {
        this.pendingSummaryTimer = null;
        const targetDelta = this.pendingSummaryOht;
        this.pendingSummaryOht = null;
        if (!targetDelta || this.clients.size === 0) return;
        const fresh = liveTelemetryStore.getFleetSummary(this.pendingSummaryDemo);
        this.cachedSummary = fresh;
        this.lastSummaryBroadcastAt = Date.now();
        const trailingMessage: WsDeltaMessage = {
          type: 'telemetry.delta',
          schemaVersion: 1,
          serverSentAt: new Date().toISOString(),
          ohtId: targetDelta.ohtId,
          delta: targetDelta,
          summary: fresh,
        };
        const payload = JSON.stringify(trailingMessage);
        for (const ws of Array.from(this.clients)) {
          this.safeSend(ws, payload, false);
        }
      }, delay);
      this.pendingSummaryTimer.unref?.();
    }

    return this.cachedSummary;
  }

  public shouldRefreshSummary(now = Date.now()): boolean {
    return !this.cachedSummary || now - this.lastSummaryBroadcastAt >= SUMMARY_THROTTLE_MS;
  }

  public getSummaryThrottleState(): {
    lastSummaryBroadcastAt: number;
    hasPendingTrailingSummary: boolean;
  } {
    return {
      lastSummaryBroadcastAt: this.lastSummaryBroadcastAt,
      hasPendingTrailingSummary: this.pendingSummaryTimer !== null,
    };
  }

  broadcastDelta(delta: OhtLiveState, summary?: FleetSummary): void {
    if (this.clients.size === 0) return;

    const resolvedSummary = this.resolveThrottledSummary(delta, summary);
    const message: WsDeltaMessage = {
      type: 'telemetry.delta',
      schemaVersion: 1,
      serverSentAt: new Date().toISOString(),
      ohtId: delta.ohtId,
      delta,
      summary: resolvedSummary,
    };

    const payload = JSON.stringify(message);
    for (const ws of Array.from(this.clients)) {
      this.safeSend(ws, payload, false);
    }
  }

  broadcastIntake(): void {
    if (!this.clients.size) return;
    const packet = JSON.stringify({type:'intake.delta',serverSentAt:new Date().toISOString(),intake:intakeStore.state});
    for (const ws of this.clients) this.safeSend(ws,packet);
  }

  broadcastIps(ips: IpsLiveState): void {
    if (!this.clients.size) return;
    const packet = JSON.stringify({ type: 'ips.delta', serverSentAt: new Date().toISOString(), ips });
    for (const ws of this.clients) this.safeSend(ws, packet);
  }

  private hasCriticalWtpChange(): boolean {
    if (this.lastWtpBroadcastAt === 0) return true;
    if ((wtpStore.state.sourceStatus ?? null) !== this.lastWtpSourceStatus) return true;
    for (const [id, signal] of Object.entries(wtpStore.state.signals)) {
      const isDiscrete = typeof signal.value === 'boolean' || id.endsWith('_run') || id.endsWith('_trip');
      const sig = isDiscrete
        ? `${String(signal.value)}|${signal.quality}|${signal.status}`
        : `${signal.quality}|${signal.status}`;
      if (this.lastWtpSignalSignature.get(id) !== sig) return true;
    }
    return false;
  }

  private captureWtpSignature(): void {
    this.lastWtpSourceStatus = wtpStore.state.sourceStatus ?? null;
    this.lastWtpSignalSignature.clear();
    for (const [id, signal] of Object.entries(wtpStore.state.signals)) {
      const isDiscrete = typeof signal.value === 'boolean' || id.endsWith('_run') || id.endsWith('_trip');
      const sig = isDiscrete
        ? `${String(signal.value)}|${signal.quality}|${signal.status}`
        : `${signal.quality}|${signal.status}`;
      this.lastWtpSignalSignature.set(id, sig);
    }
  }

  private emitWtp(): void {
    if (this.wtpBroadcastTimer !== null) {
      clearTimeout(this.wtpBroadcastTimer);
      this.wtpBroadcastTimer = null;
    }
    if (!this.clients.size) return;
    this.lastWtpBroadcastAt = Date.now();
    this.captureWtpSignature();
    const packet = JSON.stringify({ type: 'wtp.delta', serverSentAt: new Date().toISOString(), wtp: wtpStore.state });
    for (const ws of Array.from(this.clients)) this.safeSend(ws, packet);
  }

  broadcastWtp(force = false): void {
    if (!this.clients.size) return;
    const now = Date.now();
    const elapsed = now - this.lastWtpBroadcastAt;
    if (force || elapsed >= WTP_BROADCAST_INTERVAL_MS || this.hasCriticalWtpChange()) {
      this.emitWtp();
      return;
    }
    if (this.wtpBroadcastTimer === null) {
      const delay = Math.max(0, WTP_BROADCAST_INTERVAL_MS - elapsed);
      this.wtpBroadcastTimer = setTimeout(() => {
        this.wtpBroadcastTimer = null;
        this.emitWtp();
      }, delay);
      this.wtpBroadcastTimer.unref?.();
    }
  }

  broadcastAlarm(event: AlarmEvent): void {
    if (this.clients.size === 0) return;

    const message: WsAlarmMessage = {
      type: 'alarm.event',
      schemaVersion: 1,
      serverSentAt: new Date().toISOString(),
      event,
    };

    const payload = JSON.stringify(message);
    for (const ws of Array.from(this.clients)) {
      this.safeSend(ws, payload, true);
    }
  }

  broadcastHeartbeat(): void {
    if (this.clients.size === 0) return;

    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000);
    const message: WsHeartbeatMessage = {
      type: 'heartbeat',
      serverSentAt: new Date().toISOString(),
      brokerConnected: this.isBrokerConnected,
      storageHealthy: scadaDb.isHealthy,
      uptimeSeconds,
    };

    const payload = JSON.stringify(message);
    for (const ws of Array.from(this.clients)) {
      this.safeSend(ws, payload, true);
    }
  }

  getConnectedCount(): number {
    return this.clients.size;
  }
}

export const wsManager = new WebSocketManager();

// Run periodic 5-second heartbeat
setInterval(() => {
  wsManager.broadcastHeartbeat();
}, 5000).unref();
