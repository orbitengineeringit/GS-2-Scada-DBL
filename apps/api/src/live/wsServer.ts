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
import { scadaDb } from '../storage/db.js';

const MAX_WS_CLIENTS = 200;
const MAX_WS_BUFFERED_BYTES = 256 * 1024; // 256 KB soft backpressure threshold
const MAX_WS_HARD_BUFFERED_BYTES = 1024 * 1024; // 1 MB hard slow-client cutoff
const MAX_CLIENT_MESSAGE_BYTES = 4096; // 4 KB max inbound client frame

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
  private startTime = Date.now();
  public isBrokerConnected = false;

  private removeClient(ws: WebSocket): void {
    this.clients.delete(ws);
  }

  private safeSend(ws: WebSocket, payload: string, isCritical = false): void {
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
      // Drop non-critical delta/heartbeat for backed-up slow consumer (PRD §5.2)
      return;
    }

    try {
      ws.send(payload);
    } catch {
      this.removeClient(ws);
    }
  }

  addClient(ws: WebSocket): void {
    if (this.clients.size >= MAX_WS_CLIENTS) {
      try {
        ws.close(1013, 'WebSocket connection capacity reached');
      } catch {
        // Ignore close error
      }
      return;
    }

    this.clients.add(ws);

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
          this.safeSend(ws, JSON.stringify(heartbeat), false);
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
      summary,
      brokerConnected: this.isBrokerConnected,
      storageHealthy: scadaDb.isHealthy,
    };
  }

  broadcastDelta(delta: OhtLiveState, summary: FleetSummary): void {
    if (this.clients.size === 0) return;

    const message: WsDeltaMessage = {
      type: 'telemetry.delta',
      schemaVersion: 1,
      serverSentAt: new Date().toISOString(),
      ohtId: delta.ohtId,
      delta,
      summary,
    };

    const payload = JSON.stringify(message);
    for (const ws of Array.from(this.clients)) {
      this.safeSend(ws, payload, false);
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
      this.safeSend(ws, payload, false);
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
