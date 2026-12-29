import { create } from 'zustand';
import { useMemo } from 'react';
import {
  type OhtId,
  type IntakeLiveState,
  type WtpLiveState,
  type IpsLiveState,
  type IpsStationId,
  type OhtLiveState,
  type FleetSummary,
  CONFIGURED_OHTS,
  OHT_IDS,
  WsServerMessageSchema,
  safeJsonParse,
} from '@dbl-scada/contracts';
import { SCADA_UNAUTHORIZED_EVENT } from '../../lib/apiFetch.js';

export const MIN_CONTRADICTION_ELAPSED_SECONDS = 240;
export const MIN_CONTRADICTION_VOLUME_M3 = 2.0;

export interface OhtPipeFlowState {
  lastSampleKey: string | null;
  lastSampleTimeMs: number | null;
  lastFlowM3h: number | null;
  lastValidTotalizer: number | null;
  totalizerUnchangedSinceMs: number | null;
  accumulatedExpectedVolumeM3: number;
  totalizerUnchangedElapsedSeconds: number;
  lastValidLevel: number | null;
  isLevelDecreasing: boolean;
}

export interface PipeAnimationState {
  isFlowMeterValid: boolean;
  isFlowActive: boolean;
  isTotalizerContradicted: boolean;
  isInletFlowing: boolean;
  isOutletFlowing: boolean;
  isAnyPipeFlowing: boolean;
}

export function createDefaultPipeFlowState(): OhtPipeFlowState {
  return {
    lastSampleKey: null,
    lastSampleTimeMs: null,
    lastFlowM3h: null,
    lastValidTotalizer: null,
    totalizerUnchangedSinceMs: null,
    accumulatedExpectedVolumeM3: 0,
    totalizerUnchangedElapsedSeconds: 0,
    lastValidLevel: null,
    isLevelDecreasing: false,
  };
}

function getSampleKey(oht: OhtLiveState): string {
  if (oht.sampledAt || oht.seq !== null) {
    return `${oht.bootId ?? ''}|${oht.seq ?? ''}|${oht.sampledAt ?? ''}`;
  }
  return `vals|${oht.metrics.level_pct ?? 'null'}|${oht.metrics.flow_m3h ?? 'null'}|${oht.metrics.totalizer_m3 ?? 'null'}`;
}

function getSampleTimestampMs(oht: OhtLiveState): number | null {
  const raw = oht.sampledAt ?? oht.receivedAt;
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function updatePipeFlowState(
  prev: OhtPipeFlowState | undefined,
  next: OhtLiveState
): OhtPipeFlowState {
  const prevState = prev ?? createDefaultPipeFlowState();
  const isActiveMode = next.status === 'LIVE' || next.status === 'DEMO';

  if (!isActiveMode) {
    return {
      ...prevState,
      lastSampleTimeMs: null,
      lastFlowM3h: null,
      totalizerUnchangedSinceMs: null,
      accumulatedExpectedVolumeM3: 0,
      totalizerUnchangedElapsedSeconds: 0,
      isLevelDecreasing: false,
    };
  }

  const sampleKey = getSampleKey(next);
  if (prevState.lastSampleKey === sampleKey) {
    return prevState;
  }

  const levelValid =
    typeof next.metrics.level_pct === 'number' &&
    Number.isFinite(next.metrics.level_pct) &&
    next.quality?.level_pct !== 'bad' &&
    next.quality?.level_pct !== 'missing';

  let nextLevel = prevState.lastValidLevel;
  let isLevelDecreasing = false;
  if (levelValid) {
    const currLevel = next.metrics.level_pct!;
    if (prevState.lastValidLevel !== null && currLevel < prevState.lastValidLevel - 0.001) {
      isLevelDecreasing = true;
    }
    nextLevel = currLevel;
  }

  const currTimeMs = getSampleTimestampMs(next);
  const flowValid =
    typeof next.metrics.flow_m3h === 'number' &&
    Number.isFinite(next.metrics.flow_m3h) &&
    next.quality?.flow_m3h !== 'bad' &&
    next.quality?.flow_m3h !== 'missing';
  const currFlowM3h = flowValid ? next.metrics.flow_m3h! : null;
  const flowActive = currFlowM3h !== null && currFlowM3h > 0.1;

  const totValid =
    typeof next.metrics.totalizer_m3 === 'number' &&
    Number.isFinite(next.metrics.totalizer_m3) &&
    next.quality?.totalizer_m3 !== 'bad' &&
    next.quality?.totalizer_m3 !== 'missing';

  let nextTotalizer = prevState.lastValidTotalizer;
  let nextUnchangedSinceMs: number | null = null;
  let nextExpectedVolumeM3 = 0;
  let nextElapsedSeconds = 0;

  if (totValid) {
    const currTotalizer = next.metrics.totalizer_m3!;
    nextTotalizer = currTotalizer;

    const isFirstTotalizer = prevState.lastValidTotalizer === null;
    const didAdvance = !isFirstTotalizer && currTotalizer > prevState.lastValidTotalizer!;
    const didRollover = !isFirstTotalizer && currTotalizer < prevState.lastValidTotalizer!;

    if (!flowActive || isFirstTotalizer || didAdvance || didRollover) {
      // Reset unchanged timer & expected volume whenever flow stops, totalizer increments, or totalizer resets.
      nextUnchangedSinceMs = flowActive ? currTimeMs : null;
      nextExpectedVolumeM3 = 0;
      nextElapsedSeconds = 0;
    } else if (prevState.totalizerUnchangedSinceMs === null) {
      nextUnchangedSinceMs = currTimeMs;
      nextExpectedVolumeM3 = 0;
      nextElapsedSeconds = 0;
    } else {
      nextUnchangedSinceMs = prevState.totalizerUnchangedSinceMs;
      const deltaSeconds =
        prevState.lastSampleTimeMs !== null && currTimeMs !== null
          ? Math.max(0, (currTimeMs - prevState.lastSampleTimeMs) / 1000)
          : 0;
      const avgFlowM3h =
        prevState.lastFlowM3h !== null && currFlowM3h !== null
          ? (prevState.lastFlowM3h + currFlowM3h) / 2
          : (currFlowM3h ?? 0);
      nextExpectedVolumeM3 =
        prevState.accumulatedExpectedVolumeM3 + (avgFlowM3h / 3600) * deltaSeconds;
      nextElapsedSeconds =
        currTimeMs !== null ? Math.max(0, (currTimeMs - nextUnchangedSinceMs) / 1000) : 0;
    }
  }

  return {
    lastSampleKey: sampleKey,
    lastSampleTimeMs: currTimeMs,
    lastFlowM3h: flowActive ? currFlowM3h : null,
    lastValidTotalizer: nextTotalizer,
    totalizerUnchangedSinceMs: nextUnchangedSinceMs,
    accumulatedExpectedVolumeM3: nextExpectedVolumeM3,
    totalizerUnchangedElapsedSeconds: nextElapsedSeconds,
    lastValidLevel: nextLevel,
    isLevelDecreasing,
  };
}

export function computePipeAnimationState(
  liveState: OhtLiveState,
  pipeFlow?: OhtPipeFlowState
): PipeAnimationState {
  const isActiveMode = liveState.status === 'LIVE' || liveState.status === 'DEMO';
  const flowVal =
    typeof liveState.metrics.flow_m3h === 'number' && Number.isFinite(liveState.metrics.flow_m3h)
      ? liveState.metrics.flow_m3h
      : null;

  const isFlowMeterValid =
    liveState.quality?.flow_m3h !== 'bad' &&
    liveState.quality?.flow_m3h !== 'missing' &&
    flowVal !== null;

  const isFlowActive = isActiveMode && isFlowMeterValid && flowVal! > 0.1;
  const isTotalizerContradicted =
    isFlowActive &&
    (pipeFlow?.totalizerUnchangedElapsedSeconds ?? 0) >= MIN_CONTRADICTION_ELAPSED_SECONDS &&
    (pipeFlow?.accumulatedExpectedVolumeM3 ?? 0) >= MIN_CONTRADICTION_VOLUME_M3;
  const isInletFlowing = isFlowActive && !isTotalizerContradicted;

  const levelValid =
    typeof liveState.metrics.level_pct === 'number' &&
    Number.isFinite(liveState.metrics.level_pct) &&
    liveState.quality?.level_pct !== 'bad' &&
    liveState.quality?.level_pct !== 'missing';

  const isOutletFlowing = isActiveMode && levelValid && Boolean(pipeFlow?.isLevelDecreasing);

  return {
    isFlowMeterValid,
    isFlowActive,
    isTotalizerContradicted,
    isInletFlowing,
    isOutletFlowing,
    isAnyPipeFlowing: isInletFlowing || isOutletFlowing,
  };
}

interface LiveTelemetryStore {
  ips: Partial<Record<IpsStationId, IpsLiveState>>;
  wtp: WtpLiveState | null;
  intake: IntakeLiveState | null;
  ohts: Record<OhtId, OhtLiveState>;
  pipeFlow: Record<OhtId, OhtPipeFlowState>;
  summary: FleetSummary;
  brokerConnected: boolean;
  storageHealthy: boolean;
  wsConnected: boolean;
  lastMessageTime: string | null;

  setSnapshot: (snapshot: {
    ips?: IpsLiveState[];
    wtp?: WtpLiveState;
    intake?: IntakeLiveState;
    ohts: Record<OhtId, OhtLiveState>;
    summary: FleetSummary;
    brokerConnected: boolean;
    storageHealthy: boolean;
  }) => void;
  applyDelta: (ohtId: OhtId, delta: OhtLiveState, summary?: FleetSummary) => void;
  setWsConnected: (connected: boolean, retainState?: boolean) => void;
  setHeartbeat: (brokerConnected: boolean, storageHealthy: boolean) => void;
}

// Initial fallback states for configured tanks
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

const initialPipeFlow = Object.fromEntries(
  CONFIGURED_OHTS.map((meta) => [meta.id, createDefaultPipeFlowState()])
) as Record<OhtId, OhtPipeFlowState>;

const initialSummary: FleetSummary = {
  totalOhts: OHT_IDS.length,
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
  ips: {},
  wtp: null,
  intake: null,
  ohts: initialOhts,
  pipeFlow: initialPipeFlow,
  summary: initialSummary,
  brokerConnected: false,
  storageHealthy: true,
  wsConnected: false,
  lastMessageTime: null,

  setSnapshot: (snapshot) =>
    set((state) => {
      const nextPipeFlow = { ...state.pipeFlow };
      for (const id of Object.keys(snapshot.ohts) as OhtId[]) {
        const entry = snapshot.ohts[id];
        if (entry) {
          nextPipeFlow[id] = updatePipeFlowState(state.pipeFlow[id], entry);
        }
      }
      return {
        ohts: snapshot.ohts,
        intake: snapshot.intake ?? null,
        ips: Object.fromEntries((snapshot.ips ?? []).map(station => [station.stationId, station])),
        wtp: snapshot.wtp ?? null,
        pipeFlow: nextPipeFlow,
        summary: snapshot.summary,
        brokerConnected: snapshot.brokerConnected,
        storageHealthy: snapshot.storageHealthy,
        lastMessageTime: new Date().toISOString(),
      };
    }),

  applyDelta: (ohtId, delta, summary) =>
    set((state) => ({
      ohts: {
        ...state.ohts,
        [ohtId]: delta,
      },
      pipeFlow: {
        ...state.pipeFlow,
        [ohtId]: updatePipeFlowState(state.pipeFlow[ohtId], delta),
      },
      summary: summary !== undefined ? summary : state.summary,
      lastMessageTime: new Date().toISOString(),
    })),

  setWsConnected: (connected, retainState = false) =>
    set((state) => {
      if (connected) return { wsConnected: true };
      if (retainState) return { wsConnected: false };
      return { wsConnected: false, ips: {}, intake: null, wtp: null };
    }),

  setHeartbeat: (brokerConnected, storageHealthy) =>
    set({ brokerConnected, storageHealthy, lastMessageTime: new Date().toISOString() }),
}));

/**
 * WebSocket Live Manager Hook
 */
const MAX_WS_FRAME_CHARS = 512 * 1024;
const BASE_RECONNECT_MS = 1500;
const MAX_RECONNECT_MS = 30000;
// Gateway heartbeats arrive every five seconds. Discard an apparently open
// stream after six missed heartbeats so transient delays do not flap live UI.
export const STREAM_TIMEOUT_MS = 30000;
export const RESUME_REFRESH_HIDDEN_MS = 15000;
const NON_RETRYABLE_CLOSE_CODES = new Set([4401, 4403, 1008]);

export type ResumeReconnectAction = 'none' | 'connect' | 'reconnect';

export function shouldForceResumeReconnect(params: {
  readyState: number | null;
  authPaused: boolean;
  hiddenDurationMs: number;
  persisted: boolean;
  msSinceLastFrame: number;
  isOnline?: boolean;
  streamTimeoutMs?: number;
}): ResumeReconnectAction {
  if (params.authPaused) return 'none';
  if (params.readyState === null || params.readyState === 3) {
    return 'connect';
  }
  if (params.readyState === 1) {
    const timeoutMs = params.streamTimeoutMs ?? STREAM_TIMEOUT_MS;
    if (
      params.persisted ||
      params.isOnline ||
      params.hiddenDurationMs >= RESUME_REFRESH_HIDDEN_MS ||
      params.msSinceLastFrame >= timeoutMs
    ) {
      return 'reconnect';
    }
  }
  return 'none';
}

export interface InitLiveWebSocketOptions {
  onResumeRefresh?: () => void;
}

let globalSocket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

export function initLiveWebSocket(options?: InitLiveWebSocketOptions): () => void {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/api/v1/live`;
  let isDisposed = false;
  let authPaused = false;
  let reconnectAttempt = 0;
  let lastFrameMs = Date.now();
  let lastHiddenAtMs: number | null =
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
      ? Date.now()
      : null;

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
      let snapshotReceived = false;
      globalSocket = socket;

      socket.onopen = () => {
        if (isDisposed || globalSocket !== socket) {
          socket.close(1000, 'Stale connection');
          return;
        }
        lastFrameMs = Date.now();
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
          lastFrameMs = Date.now();
          const msg = validated.data;
          const store = useLiveTelemetryStore.getState();

          if (msg.type === 'snapshot') {
            const safeOhts = { ...msg.ohts } as Record<OhtId, OhtLiveState>;
            for (const id of OHT_IDS) {
              if (!safeOhts[id]) {
                safeOhts[id] = createDefaultOhtState(id);
              }
            }

            store.setSnapshot({
              intake: msg.intake,
              ips: msg.ips,
              wtp: msg.wtp,
              ohts: safeOhts,
              summary: msg.summary,
              brokerConnected: msg.brokerConnected,
              storageHealthy: msg.storageHealthy,
            });
            snapshotReceived = true;
            store.setWsConnected(true);
          } else if (!snapshotReceived) {
            return;
          } else if (msg.type === 'ips.delta') {
            useLiveTelemetryStore.setState(state => ({ ips: { ...state.ips, [msg.ips.stationId]: msg.ips } }));
          } else if (msg.type === 'wtp.delta') {
            useLiveTelemetryStore.setState({ wtp: msg.wtp });
          } else if (msg.type === 'intake.delta') {
            useLiveTelemetryStore.setState({ intake: msg.intake });
          } else if (msg.type === 'telemetry.delta') {
            store.applyDelta(msg.ohtId, msg.delta, msg.summary);
          } else if (msg.type === 'heartbeat' || msg.type === 'connection.status') {
            store.setHeartbeat(msg.brokerConnected, msg.storageHealthy);
          }
        } catch (err) {
          console.warn('[WS] Parse error:', err);
        }
      };

      socket.onclose = (event) => {
        const isCurrentSocket = globalSocket === socket;
        const isAuthFailure = NON_RETRYABLE_CLOSE_CODES.has(event.code);
        if (isCurrentSocket) {
          globalSocket = null;
          useLiveTelemetryStore.getState().setWsConnected(false, !isAuthFailure);
        }
        if (isDisposed || !isCurrentSocket) return;
        if (isAuthFailure) {
          authPaused = true;
          console.warn(`[WS] Connection closed (${event.code}); automatic reconnect paused until re-authentication`);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event(SCADA_UNAUTHORIZED_EVENT));
          }
          return;
        }
        scheduleReconnect();
      };

      socket.onerror = () => {
        if (globalSocket === socket) {
          useLiveTelemetryStore.getState().setWsConnected(false, true);
        }
      };
    } catch {
      scheduleReconnect();
    }
  }

  function verifyStream() {
    const socket = globalSocket;
    if (socket?.readyState === WebSocket.OPEN && Date.now() - lastFrameMs >= STREAM_TIMEOUT_MS) {
      useLiveTelemetryStore.getState().setWsConnected(false, true);
      socket.close(4000, 'Gateway heartbeat timed out');
    }
  }

  function clearPendingReconnect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    reconnectAttempt = 0;
  }

  function handleResume(persisted: boolean, isOnline: boolean) {
    if (isDisposed) return;
    const now = Date.now();
    const hiddenDurationMs = lastHiddenAtMs !== null ? Math.max(0, now - lastHiddenAtMs) : 0;
    lastHiddenAtMs = null;

    const socket = globalSocket;
    const action = shouldForceResumeReconnect({
      readyState: socket ? socket.readyState : null,
      authPaused,
      hiddenDurationMs,
      persisted,
      msSinceLastFrame: now - lastFrameMs,
      isOnline,
    });

    if (action === 'connect') {
      clearPendingReconnect();
      lastFrameMs = now;
      connect();
    } else if (action === 'reconnect' && socket) {
      clearPendingReconnect();
      useLiveTelemetryStore.getState().setWsConnected(false, true);
      globalSocket = null;
      try {
        socket.close(4001, 'Refreshing live snapshot on resume');
      } catch {
        // Ignore close error
      }
      lastFrameMs = now;
      connect();
    }

    if (
      action !== 'none' ||
      persisted ||
      isOnline ||
      hiddenDurationMs >= RESUME_REFRESH_HIDDEN_MS
    ) {
      options?.onResumeRefresh?.();
    }
  }

  function handleVisibilityChange() {
    if (isDisposed) return;
    if (document.visibilityState === 'hidden') {
      lastHiddenAtMs = Date.now();
      return;
    }
    handleResume(false, false);
  }

  function handlePageShow(event: Event) {
    if (isDisposed) return;
    const persisted = Boolean((event as PageTransitionEvent | undefined)?.persisted);
    handleResume(persisted, false);
  }

  function handleOnline() {
    if (isDisposed) return;
    handleResume(false, true);
  }

  const watchdog = window.setInterval(verifyStream, 5000);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pageshow', handlePageShow);
  window.addEventListener('online', handleOnline);
  connect();

  return () => {
    isDisposed = true;
    window.clearInterval(watchdog);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pageshow', handlePageShow);
    window.removeEventListener('online', handleOnline);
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
    useLiveTelemetryStore.getState().setWsConnected(false, true);
  };
}

/**
 * Hook to select state for a specific OHT
 */
export function useOhtLiveState(ohtId: OhtId): OhtLiveState {
  return useLiveTelemetryStore((state) => state.ohts[ohtId]);
}

/**
 * Hook to select per-OHT pipe flow & level delta tracking state
 */
export function useOhtPipeFlowState(ohtId: OhtId): OhtPipeFlowState {
  return useLiveTelemetryStore((state) => state.pipeFlow[ohtId]);
}

/**
 * Hook to select fleet summary
 */
export function useFleetSummary(): FleetSummary {
  const summary = useLiveTelemetryStore((state) => state.summary);
  const ohts = useLiveTelemetryStore((state) => state.ohts);
  // The initial snapshot can omit the fleet demo flag even when individual
  // tanks are simulated. Keep the distinction on screen before the first delta.
  return useMemo(() => {
    if (summary.isDemoFleet) return summary;
    const simulated = (Object.values(ohts) as (OhtLiveState | undefined)[]).some(
      (tank) => tank?.isDemo || tank?.status === 'DEMO'
    );
    return simulated ? { ...summary, isDemoFleet: true } : summary;
  }, [summary, ohts]);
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
