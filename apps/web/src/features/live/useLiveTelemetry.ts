import { create } from 'zustand';
import {
  type OhtId,
  type OhtLiveState,
  type FleetSummary,
  CONFIGURED_OHTS,
  OHT_IDS,
  WsServerMessageSchema,
  safeJsonParse,
} from '@dbl-scada/contracts';

interface LiveTelemetryStore {
  ohts: Record<OhtId, OhtLiveState>;
  summary: FleetSummary;
  brokerConnected: boolean;
  storageHealthy: boolean;
  wsConnected: boolean;
  lastMessageTime: string | null;

  setSnapshot: (snapshot: {
    ohts: Record<OhtId, OhtLiveState>;
    summary: FleetSummary;
    brokerConnected: boolean;
    storageHealthy: boolean;
  }) => void;
  applyDelta: (ohtId: OhtId, delta: OhtLiveState, summary: FleetSummary) => void;
  setWsConnected: (connected: boolean) => void;
  setHeartbeat: (brokerConnected: boolean, storageHealthy: boolean) => void;
}

// Initial fallback states for 12 tanks
function createDefaultOhtState(id: OhtId): OhtLiveState {
  return {
    ohtId: id,
    status: 'OFFLINE',
    metrics: {
      level_pct: null,
      chlorine_mg_l: null,
      flow_m3h: null,
      totalizer_m3: null,
      temperature_c: null,
    },
    quality: {
      level_pct: 'missing',
      chlorine_mg_l: 'missing',
      flow_m3h: 'missing',
      totalizer_m3: 'missing',
      temperature_c: 'missing',
    },
    sampledAt: null,
    receivedAt: null,
    ageSeconds: null,
    seq: null,
    bootId: null,
    isDemo: false,
    activeAlarmsCount: 0,
  };
}

const initialOhts = Object.fromEntries(
  CONFIGURED_OHTS.map((meta) => [meta.id, createDefaultOhtState(meta.id)])
) as Record<OhtId, OhtLiveState>;

const initialSummary: FleetSummary = {
  totalOhts: 12,
  onlineCount: 0,
  validLevelCount: 0,
  fleetAverageLevelPct: null,
  validChlorineCount: 0,
  fleetAverageChlorine: null,
  totalInstantaneousFlow: 0,
  totalAlarmsCount: 0,
  unacknowledgedAlarmsCount: 0,
  highPriorityAlarmsCount: 0,
  lowPriorityAlarmsCount: 0,
  timestamp: new Date().toISOString(),
  isDemoFleet: false,
};

export const useLiveTelemetryStore = create<LiveTelemetryStore>((set) => ({
  ohts: initialOhts,
  summary: initialSummary,
  brokerConnected: false,
  storageHealthy: true,
  wsConnected: false,
  lastMessageTime: null,

  setSnapshot: (snapshot) =>
    set({
      ohts: snapshot.ohts,
      summary: snapshot.summary,
      brokerConnected: snapshot.brokerConnected,
      storageHealthy: snapshot.storageHealthy,
      lastMessageTime: new Date().toISOString(),
    }),

  applyDelta: (ohtId, delta, summary) =>
    set((state) => ({
      ohts: {
        ...state.ohts,
        [ohtId]: delta,
      },
      summary,
      lastMessageTime: new Date().toISOString(),
    })),

  setWsConnected: (connected) => set({ wsConnected: connected }),

  setHeartbeat: (brokerConnected, storageHealthy) =>
    set({ brokerConnected, storageHealthy, lastMessageTime: new Date().toISOString() }),
}));

/**
 * WebSocket Live Manager Hook
 */
const MAX_WS_FRAME_CHARS = 512 * 1024;
const BASE_RECONNECT_MS = 1500;
const MAX_RECONNECT_MS = 30000;
const NON_RETRYABLE_CLOSE_CODES = new Set([4401, 4403, 1008]);

let globalSocket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

export function initLiveWebSocket(): () => void {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/api/v1/live`;
  let isDisposed = false;
  let reconnectAttempt = 0;

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (globalSocket) {
    try {
      globalSocket.close(1000, 'Reinitializing live stream');
    } catch {
      // Ignore close error
    }
    globalSocket = null;
  }

  function scheduleReconnect() {
    if (isDisposed) return;
    if (reconnectTimer) clearTimeout(reconnectTimer);

    const expDelay = Math.min(MAX_RECONNECT_MS, BASE_RECONNECT_MS * Math.pow(2, Math.min(reconnectAttempt, 5)));
    const jitter = Math.floor(Math.random() * 1000);
    reconnectAttempt += 1;

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!isDisposed) {
        connect();
      }
    }, expDelay + jitter);
  }

  function connect() {
    if (isDisposed) return;
    if (globalSocket && (globalSocket.readyState === WebSocket.OPEN || globalSocket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const socket = new WebSocket(wsUrl);
      globalSocket = socket;

      socket.onopen = () => {
        if (isDisposed || globalSocket !== socket) {
          socket.close(1000, 'Stale connection');
          return;
        }
        useLiveTelemetryStore.getState().setWsConnected(true);
      };

      socket.onmessage = (event) => {
        if (isDisposed || globalSocket !== socket) return;
        try {
          if (typeof event.data !== 'string' || event.data.length > MAX_WS_FRAME_CHARS) {
            return;
          }

          const rawParsed = safeJsonParse(event.data);
          const validated = WsServerMessageSchema.safeParse(rawParsed);
          if (!validated.success) {
            console.warn('[WS] Dropped invalid server message frame');
            return;
          }

          reconnectAttempt = 0;
          const msg = validated.data;
          const store = useLiveTelemetryStore.getState();

          if (msg.type === 'snapshot') {
            const safeOhts = Object.fromEntries(
              OHT_IDS.map((id) => [id, msg.ohts[id] ?? createDefaultOhtState(id)])
            ) as Record<OhtId, OhtLiveState>;

            store.setSnapshot({
              ohts: safeOhts,
              summary: msg.summary,
              brokerConnected: msg.brokerConnected,
              storageHealthy: msg.storageHealthy,
            });
          } else if (msg.type === 'telemetry.delta') {
            if (OHT_IDS.includes(msg.ohtId)) {
              store.applyDelta(msg.ohtId, msg.delta, msg.summary);
            }
          } else if (msg.type === 'heartbeat' || msg.type === 'connection.status') {
            store.setHeartbeat(msg.brokerConnected, msg.storageHealthy);
          }
        } catch (err) {
          console.warn('[WS] Parse error:', err);
        }
      };

      socket.onclose = (event) => {
        if (globalSocket === socket) {
          globalSocket = null;
          useLiveTelemetryStore.getState().setWsConnected(false);
        }
        if (isDisposed) return;
        if (NON_RETRYABLE_CLOSE_CODES.has(event.code)) {
          console.warn(`[WS] Connection closed (${event.code}); automatic reconnect paused until re-authentication`);
          return;
        }
        scheduleReconnect();
      };

      socket.onerror = () => {
        if (globalSocket === socket) {
          useLiveTelemetryStore.getState().setWsConnected(false);
        }
      };
    } catch {
      scheduleReconnect();
    }
  }

  connect();

  return () => {
    isDisposed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (globalSocket) {
      try {
        globalSocket.close(1000, 'Client cleanup');
      } catch {
        // Ignore close error
      }
      globalSocket = null;
    }
    useLiveTelemetryStore.getState().setWsConnected(false);
  };
}

/**
 * Hook to select state for a specific OHT
 */
export function useOhtLiveState(ohtId: OhtId): OhtLiveState {
  return useLiveTelemetryStore((state) => state.ohts[ohtId]);
}

/**
 * Hook to select fleet summary
 */
export function useFleetSummary(): FleetSummary {
  return useLiveTelemetryStore((state) => state.summary);
}

/**
 * Hook for connection and health status
 */
export function useConnectionStatus() {
  return useLiveTelemetryStore((state) => ({
    wsConnected: state.wsConnected,
    brokerConnected: state.brokerConnected,
    storageHealthy: state.storageHealthy,
    lastMessageTime: state.lastMessageTime,
  }));
}
