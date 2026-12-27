import {
  CONFIGURED_OHTS,
  OHT_IDS,
  OhtIdSchema,
  ohtHasFlowMeter,
  type OhtId,
  type OhtLiveState,
  type OhtMetadata,
  type FleetSummary,
  type SensorQuality,
  type TelemetryStatus,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { alarmEngine } from '../alarms/alarmEngine.js';

function pickNewerIso(
  current: string | null | undefined,
  candidate: string | null | undefined
): string | null {
  const candidateMs = typeof candidate === 'string' ? Date.parse(candidate) : Number.NaN;
  const currentMs = typeof current === 'string' ? Date.parse(current) : Number.NaN;
  if (!Number.isFinite(candidateMs)) {
    return Number.isFinite(currentMs) && typeof current === 'string' ? current : null;
  }
  if (!Number.isFinite(currentMs) || candidateMs > currentMs) {
    return new Date(candidateMs).toISOString();
  }
  return typeof current === 'string' ? current : null;
}

export class LiveTelemetryStore {
  private states = new Map<OhtId, OhtLiveState>();
  private hasFlowMeterById = new Map<string, { hasFlowMeter: boolean }>();

  constructor() {
    this.initDefaultStates();
  }

  private createDefaultState(id: OhtId): OhtLiveState {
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
      lastDataAt: null,
      receivedAt: null,
      ageSeconds: null,
      seq: null,
      bootId: null,
      isDemo: false,
      activeAlarmsCount: 0,
    };
  }

  private initDefaultStates(): void {
    for (const oht of CONFIGURED_OHTS) {
      this.states.set(oht.id, this.createDefaultState(oht.id));
      this.hasFlowMeterById.set(oht.id, { hasFlowMeter: oht.hasFlowMeter });
    }
    for (const id of OHT_IDS) {
      if (!this.states.has(id)) {
        this.states.set(id, this.createDefaultState(id));
      }
    }
  }

  /**
   * Dynamically register additional OHT IDs (OHT-01..OHT-9999) without disturbing existing live state.
   */
  registerOhts(
    ohts: ReadonlyArray<Pick<OhtMetadata, 'id'> & { hasFlowMeter?: boolean }>
  ): number {
    let added = 0;
    for (const oht of ohts) {
      const parsed = OhtIdSchema.safeParse(oht.id);
      if (!parsed.success) continue;
      const id = parsed.data;
      if (typeof oht.hasFlowMeter === 'boolean') {
        this.hasFlowMeterById.set(id, { hasFlowMeter: oht.hasFlowMeter });
      }
      if (!this.states.has(id)) {
        this.states.set(id, this.createDefaultState(id));
        added++;
      }
    }
    return added;
  }

  getOhtCount(): number {
    return this.states.size;
  }

  getSnapshot(): Record<OhtId, OhtLiveState> {
    const activeByOht = alarmEngine.getActiveCountsByOht();
    const obj: Partial<Record<OhtId, OhtLiveState>> = {};
    for (const [id, state] of this.states.entries()) {
      obj[id] = {
        ...state,
        metrics: { ...state.metrics },
        quality: { ...state.quality },
        activeAlarmsCount: activeByOht.get(id) ?? 0,
      };
    }
    return obj as Record<OhtId, OhtLiveState>;
  }

  getOhtState(id: OhtId): OhtLiveState | null {
    const s = this.states.get(id);
    if (!s) return null;
    return {
      ...s,
      metrics: { ...s.metrics },
      quality: { ...s.quality },
      activeAlarmsCount: alarmEngine.getActiveCountForOht(id),
    };
  }

  /**
   * Hydrate only the last known historical bucket timestamp per OHT on server boot.
   * Never populates live metrics, sampledAt, receivedAt, ageSeconds, or status.
   */
  hydrateLastDataTimes(times: Map<string, string> | Record<string, string>): void {
    const entries: Iterable<[string, string]> =
      times instanceof Map ? times.entries() : Object.entries(times);
    for (const [rawId, rawTs] of entries) {
      const parsedId = OhtIdSchema.safeParse(rawId);
      if (!parsedId.success) continue;
      const state = this.states.get(parsedId.data);
      if (!state) continue;
      const next = pickNewerIso(state.lastDataAt, rawTs);
      if (next !== state.lastDataAt) {
        state.lastDataAt = next;
      }
    }
  }

  /**
   * Ingest verified telemetry update
   */
  updateTelemetry(
    ohtId: OhtId,
    metrics: {
      level_pct?: number | null;
      chlorine_mg_l?: number | null;
      flow_m3h?: number | null;
      totalizer_m3?: number | null;
      temperature_c?: number | null;
    },
    quality: {
      level_pct?: SensorQuality;
      chlorine_mg_l?: SensorQuality;
      flow_m3h?: SensorQuality;
      totalizer_m3?: SensorQuality;
      temperature_c?: SensorQuality;
    },
    sampledAt: string,
    receivedAt: string,
    seq: number,
    bootId: string,
    isDemo: boolean,
    explicitEmptyLevel = false
  ): OhtLiveState {
    const existing = this.states.get(ohtId);
    const now = Date.now();
    const sampledMs = new Date(sampledAt).getTime();
    const validSampledMs = Number.isFinite(sampledMs);
    const ageSeconds = validSampledMs ? Math.max(0, Math.floor((now - sampledMs) / 1000)) : env.FRESHNESS_OFFLINE_SECONDS + 1;

    // Determine status (aligned >= boundary with ProcessStore)
    let status: TelemetryStatus = 'LIVE';
    if (!validSampledMs || ageSeconds >= env.FRESHNESS_OFFLINE_SECONDS) {
      status = 'OFFLINE';
    } else if (isDemo) {
      status = 'DEMO';
    } else if (ageSeconds >= env.FRESHNESS_STALE_SECONDS) {
      status = 'STALE';
    }

    const resolveMetric = (
      incoming: number | null | undefined,
      incomingQuality: SensorQuality | undefined,
      prevVal: number | null | undefined,
      prevQuality: SensorQuality | undefined,
    ): { value: number | null; quality: SensorQuality } => {
      const hasValidIncoming =
        incoming !== null &&
        incoming !== undefined &&
        typeof incoming === 'number' &&
        Number.isFinite(incoming) &&
        incomingQuality !== 'bad' &&
        incomingQuality !== 'missing';

      if (hasValidIncoming) {
        return { value: incoming, quality: incomingQuality ?? 'good' };
      }

      if (prevVal !== null && prevVal !== undefined && Number.isFinite(prevVal)) {
        return { value: prevVal, quality: prevQuality ?? 'good' };
      }

      return {
        value: null,
        quality: incomingQuality ?? prevQuality ?? 'missing',
      };
    };

    const supportsFlowMeter = ohtHasFlowMeter(ohtId, this.hasFlowMeterById);
    const levelResolved = explicitEmptyLevel
      ? { value: null, quality: 'missing' as const }
      : resolveMetric(metrics.level_pct, quality.level_pct, existing?.metrics.level_pct, existing?.quality.level_pct);
    const chlorineResolved = resolveMetric(metrics.chlorine_mg_l, quality.chlorine_mg_l, existing?.metrics.chlorine_mg_l, existing?.quality.chlorine_mg_l);
    const flowResolved = supportsFlowMeter
      ? resolveMetric(metrics.flow_m3h, quality.flow_m3h, existing?.metrics.flow_m3h, existing?.quality.flow_m3h)
      : { value: null, quality: 'missing' as SensorQuality };
    const totalizerResolved = supportsFlowMeter
      ? resolveMetric(metrics.totalizer_m3, quality.totalizer_m3, existing?.metrics.totalizer_m3, existing?.quality.totalizer_m3)
      : { value: null, quality: 'missing' as SensorQuality };
    const tempResolved = resolveMetric(metrics.temperature_c, quality.temperature_c, existing?.metrics.temperature_c, existing?.quality.temperature_c);

    const activeAlarmsCount = alarmEngine.getActiveCountForOht(ohtId);

    const updated: OhtLiveState = {
      ohtId,
      status,
      metrics: {
        level_pct: levelResolved.value,
        chlorine_mg_l: chlorineResolved.value,
        flow_m3h: flowResolved.value,
        totalizer_m3: totalizerResolved.value,
        temperature_c: tempResolved.value,
      },
      quality: {
        level_pct: levelResolved.quality,
        chlorine_mg_l: chlorineResolved.quality,
        flow_m3h: flowResolved.quality,
        totalizer_m3: totalizerResolved.quality,
        temperature_c: tempResolved.quality,
      },
      sampledAt,
      lastDataAt: validSampledMs
        ? pickNewerIso(existing?.lastDataAt, sampledAt)
        : (existing?.lastDataAt ?? null),
      receivedAt,
      ageSeconds,
      seq,
      bootId,
      isDemo,
      activeAlarmsCount,
    };

    this.states.set(ohtId, updated);
    return updated;
  }

  /**
   * Recalculate age and status for all OHTs (called periodically)
   */
  evaluateFreshness(): Array<{ ohtId: OhtId; previousStatus: TelemetryStatus; newStatus: TelemetryStatus; state: OhtLiveState }> {
    const changes: Array<{ ohtId: OhtId; previousStatus: TelemetryStatus; newStatus: TelemetryStatus; state: OhtLiveState }> = [];
    const now = Date.now();

    for (const [id, state] of this.states.entries()) {
      if (!state.sampledAt) continue;

      const sampledMs = new Date(state.sampledAt).getTime();
      if (!Number.isFinite(sampledMs)) continue;
      const ageSeconds = Math.max(0, Math.floor((now - sampledMs) / 1000));
      state.ageSeconds = ageSeconds;

      const prevStatus = state.status;
      let newStatus: TelemetryStatus = state.isDemo ? 'DEMO' : 'LIVE';

      if (ageSeconds >= env.FRESHNESS_OFFLINE_SECONDS) {
        newStatus = 'OFFLINE';
      } else if (ageSeconds >= env.FRESHNESS_STALE_SECONDS) {
        newStatus = 'STALE';
      }

      if (newStatus !== prevStatus) {
        state.status = newStatus;
        changes.push({
          ohtId: id,
          previousStatus: prevStatus,
          newStatus,
          state: { ...state },
        });
      }
    }

    return changes;
  }

  /**
   * Compute fleet KPIs with honest denominators (PRD §3.2, A03)
   */
  getFleetSummary(isDemo = false): FleetSummary {
    let onlineCount = 0;
    let validLevelCount = 0;
    let levelSum = 0;
    let validChlorineCount = 0;
    let chlorineSum = 0;
    let totalFlow = 0;

    for (const state of this.states.values()) {
      const isOnline = state.status === 'LIVE' || state.status === 'DEMO';
      if (isOnline) {
        onlineCount++;

        // Level must be valid finite number and not bad quality
        if (
          typeof state.metrics.level_pct === 'number' &&
          Number.isFinite(state.metrics.level_pct) &&
          state.quality.level_pct !== 'bad' &&
          state.quality.level_pct !== 'missing'
        ) {
          validLevelCount++;
          levelSum += state.metrics.level_pct;
        }

        // Chlorine
        if (
          typeof state.metrics.chlorine_mg_l === 'number' &&
          Number.isFinite(state.metrics.chlorine_mg_l) &&
          state.quality.chlorine_mg_l !== 'bad' &&
          state.quality.chlorine_mg_l !== 'missing'
        ) {
          validChlorineCount++;
          chlorineSum += state.metrics.chlorine_mg_l;
        }

        // Flow
        if (
          ohtHasFlowMeter(state.ohtId, this.hasFlowMeterById) &&
          typeof state.metrics.flow_m3h === 'number' &&
          Number.isFinite(state.metrics.flow_m3h) &&
          state.quality.flow_m3h !== 'bad' &&
          state.quality.flow_m3h !== 'missing'
        ) {
          totalFlow += state.metrics.flow_m3h;
        }
      }
    }

    const fleetAverageLevelPct =
      validLevelCount > 0 ? parseFloat((levelSum / validLevelCount).toFixed(1)) : null;

    const fleetAverageChlorine =
      validChlorineCount > 0 ? parseFloat((chlorineSum / validChlorineCount).toFixed(2)) : null;

    const alarmSummary = alarmEngine.getSummary();

    return {
      totalOhts: this.states.size,
      onlineCount,
      validLevelCount,
      fleetAverageLevelPct,
      validChlorineCount,
      fleetAverageChlorine,
      totalInstantaneousFlow: parseFloat(totalFlow.toFixed(1)),
      totalAlarmsCount: alarmSummary.totalActiveCount,
      unacknowledgedAlarmsCount: alarmSummary.unacknowledgedCount,
      highPriorityAlarmsCount: alarmSummary.highPriorityCount,
      lowPriorityAlarmsCount: alarmSummary.lowPriorityCount,
      timestamp: new Date().toISOString(),
      isDemoFleet: isDemo,
    };
  }
}

export const liveTelemetryStore = new LiveTelemetryStore();
