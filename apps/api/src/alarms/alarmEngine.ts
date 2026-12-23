import crypto from 'crypto';
import {
  ohtHasFlowMeter,
  type AlarmRule,
  type AlarmEvent,
  type AlarmSummary,
  type OhtId,
  type AlarmPriority,
} from '@dbl-scada/contracts';
import { auditService } from '../auth/audit.js';
import { scadaDb } from '../storage/db.js';

const MAX_ALARM_EVENTS = 2000;

class AlarmEngine {
  public rules: Map<string, AlarmRule> = new Map();
  public events: AlarmEvent[] = [];

  constructor() {
    this.seedDefaultRules();
  }

  /**
   * PRD §14: Default alarm templates are defined but DISABLED by default
   * until site engineers calibrate and sign off.
   */
  private seedDefaultRules(): void {
    const defaultRules: AlarmRule[] = [
      {
        id: 'rule-low-level-critical',
        ohtId: null,
        metric: 'level_pct',
        comparator: 'LT',
        threshold: 15.0,
        hysteresis: 2.0,
        dwellSeconds: 5,
        severity: 'CRITICAL',
        messageTemplate: 'Critical Low Water Level (<15%)',
        enabled: false, // Disabled until site signoff
        version: 1,
      },
      {
        id: 'rule-low-level-warning',
        ohtId: null,
        metric: 'level_pct',
        comparator: 'LT',
        threshold: 25.0,
        hysteresis: 2.0,
        dwellSeconds: 5,
        severity: 'LOW',
        messageTemplate: 'Low Water Level Advisory (<25%)',
        enabled: false,
        version: 1,
      },
      {
        id: 'rule-high-level-warning',
        ohtId: null,
        metric: 'level_pct',
        comparator: 'GT',
        threshold: 95.0,
        hysteresis: 2.0,
        dwellSeconds: 5,
        severity: 'HIGH',
        messageTemplate: 'High Tank Water Level Warning (>95%)',
        enabled: false,
        version: 1,
      },
      {
        id: 'rule-low-chlorine',
        ohtId: null,
        metric: 'chlorine_mg_l',
        comparator: 'LT',
        threshold: 0.2,
        hysteresis: 0.05,
        dwellSeconds: 10,
        severity: 'HIGH',
        messageTemplate: 'Residual Chlorine Below Safe Potable Level (<0.20 mg/L)',
        enabled: false,
        version: 1,
      },
    ];

    for (const rule of defaultRules) {
      this.rules.set(rule.id, rule);
    }
  }

  evaluateMetrics(
    ohtId: OhtId,
    metrics: { level_pct?: number | null; chlorine_mg_l?: number | null; flow_m3h?: number | null }
  ): AlarmEvent[] {
    const newEvents: AlarmEvent[] = [];

    for (const rule of this.rules.values()) {
      if (!rule.enabled) continue;
      if (rule.ohtId && rule.ohtId !== ohtId) continue;

      let value: number | null = null;
      let unit = '';
      if (rule.metric === 'level_pct') {
        value = metrics.level_pct ?? null;
        unit = '%';
      } else if (rule.metric === 'chlorine_mg_l') {
        value = metrics.chlorine_mg_l ?? null;
        unit = 'mg/L';
      } else if (rule.metric === 'flow_m3h') {
        if (!ohtHasFlowMeter(ohtId)) continue;
        value = metrics.flow_m3h ?? null;
        unit = 'm³/h';
      }

      if (
        value === null ||
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        rule.threshold === null ||
        !Number.isFinite(rule.threshold)
      ) {
        continue;
      }

      let isTriggered = false;
      let isCleared = false;

      if (rule.comparator === 'LT') {
        isTriggered = value < rule.threshold;
        isCleared = value >= rule.threshold + rule.hysteresis;
      } else if (rule.comparator === 'GT') {
        isTriggered = value > rule.threshold;
        isCleared = value <= rule.threshold - rule.hysteresis;
      }

      // Check existing event for this ohtId and ruleId
      const existing = this.events.find(
        (e) => e.ohtId === ohtId && e.ruleId === rule.id && (e.state === 'ACTIVE_UNACK' || e.state === 'ACTIVE_ACK')
      );

      if (isTriggered && !existing) {
        // Raise new alarm
        const event: AlarmEvent = {
          id: crypto.randomUUID(),
          ohtId,
          ruleId: rule.id,
          severity: rule.severity,
          state: 'ACTIVE_UNACK',
          message: `${rule.messageTemplate} on ${ohtId}`,
          metric: rule.metric,
          measuredValue: value,
          unit,
          source: 'RTU-Telemetry',
          raisedAt: new Date().toISOString(),
          clearedAt: null,
          acknowledgedAt: null,
          acknowledgedBy: null,
        };
        this.events.unshift(event);
        this.pruneEvents();
        newEvents.push(event);
        scadaDb.recordAlarmEvent({ ...event }).catch((err) => {
          console.warn('[Alarms] Failed to persist raised alarm event:', (err as Error).message);
        });
      } else if (isCleared && existing) {
        // Condition cleared, but preserve acknowledge status
        existing.clearedAt = new Date().toISOString();
        existing.state = existing.state === 'ACTIVE_ACK' ? 'CLEARED_ACK' : 'CLEARED_UNACK';
        scadaDb.recordAlarmEvent({ ...existing }).catch((err) => {
          console.warn('[Alarms] Failed to persist cleared alarm event:', (err as Error).message);
        });
      }
    }

    return newEvents;
  }

  private pruneEvents(): void {
    while (this.events.length > MAX_ALARM_EVENTS) {
      let evictIdx = -1;
      for (let i = this.events.length - 1; i >= 0; i--) {
        if (this.events[i].state === 'CLEARED_ACK') {
          evictIdx = i;
          break;
        }
      }
      if (evictIdx < 0) {
        for (let i = this.events.length - 1; i >= 0; i--) {
          if (this.events[i].state === 'CLEARED_UNACK') {
            evictIdx = i;
            break;
          }
        }
      }
      if (evictIdx < 0) {
        evictIdx = this.events.length - 1;
      }
      this.events.splice(evictIdx, 1);
    }
  }

  acknowledgeAlarm(eventId: string, actor: string, note?: string): AlarmEvent | null {
    const event = this.events.find((e) => e.id === eventId);
    if (!event) return null;

    if (event.state === 'ACTIVE_UNACK') {
      event.state = 'ACTIVE_ACK';
    } else if (event.state === 'CLEARED_UNACK') {
      event.state = 'CLEARED_ACK';
    }

    event.acknowledgedAt = new Date().toISOString();
    event.acknowledgedBy = actor;

    scadaDb.recordAlarmEvent({ ...event }).catch((err) => {
      console.warn('[Alarms] Failed to persist acknowledged alarm event:', (err as Error).message);
    });

    const safeNote = typeof note === 'string' ? note.slice(0, 500) : undefined;
    auditService
      .log(actor, 'ALARM_ACKNOWLEDGE', {
        eventId: event.id,
        ohtId: event.ohtId,
        severity: event.severity,
        note: safeNote,
      })
      .catch(() => {});

    return { ...event };
  }

  bulkAcknowledge(actor: string, filter?: { ohtId?: OhtId; severity?: AlarmPriority }): number {
    let count = 0;
    const now = new Date().toISOString();

    for (const event of this.events) {
      if (event.state === 'ACTIVE_UNACK' || event.state === 'CLEARED_UNACK') {
        if (filter?.ohtId && event.ohtId !== filter.ohtId) continue;
        if (filter?.severity && event.severity !== filter.severity) continue;

        event.state = event.state === 'ACTIVE_UNACK' ? 'ACTIVE_ACK' : 'CLEARED_ACK';
        event.acknowledgedAt = now;
        event.acknowledgedBy = actor;
        count++;
        scadaDb.recordAlarmEvent({ ...event }).catch((err) => {
          console.warn('[Alarms] Failed to persist bulk-acknowledged alarm event:', (err as Error).message);
        });
      }
    }

    if (count > 0) {
      auditService.log(actor, 'ALARM_BULK_ACKNOWLEDGE', { count, filter }).catch(() => {});
    }

    return count;
  }

  getSummary(ohtId?: OhtId): AlarmSummary {
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(Date.now() + IST_OFFSET_MS);
    nowIst.setUTCHours(0, 0, 0, 0);
    const todayMs = nowIst.getTime() - IST_OFFSET_MS;

    let todayCount = 0;
    let unacknowledgedCount = 0;
    let highPriorityCount = 0;
    let lowPriorityCount = 0;
    let totalActiveCount = 0;

    for (const event of this.events) {
      if (ohtId && event.ohtId !== ohtId) continue;
      const raisedMs = new Date(event.raisedAt).getTime();
      if (raisedMs >= todayMs) {
        todayCount++;
      }

      if (event.state === 'ACTIVE_UNACK' || event.state === 'CLEARED_UNACK') {
        unacknowledgedCount++;
      }

      if (event.state === 'ACTIVE_UNACK' || event.state === 'ACTIVE_ACK') {
        totalActiveCount++;
        if (event.severity === 'CRITICAL' || event.severity === 'HIGH') {
          highPriorityCount++;
        } else {
          lowPriorityCount++;
        }
      }
    }

    return {
      todayCount,
      unacknowledgedCount,
      highPriorityCount,
      lowPriorityCount,
      totalActiveCount,
    };
  }

  getAlarms(filter?: {
    ohtId?: OhtId;
    severity?: AlarmPriority;
    state?: 'ALL' | 'ACTIVE' | 'UNACK' | 'ACK' | 'CLEARED';
    from?: string;
    to?: string;
    limit?: number;
  }): AlarmEvent[] {
    let list = this.events;

    if (filter?.from || filter?.to) {
      const start = filter.from ? Date.parse(filter.from) : -Infinity;
      const end = filter.to ? Date.parse(filter.to) : Infinity;
      list = list.filter((event) => {
        const raised = Date.parse(event.raisedAt);
        return raised >= start && raised < end;
      });
    }
    if (filter?.ohtId) {
      list = list.filter((e) => e.ohtId === filter.ohtId);
    }
    if (filter?.severity) {
      list = list.filter((e) => e.severity === filter.severity);
    }
    if (filter?.state && filter.state !== 'ALL') {
      if (filter.state === 'ACTIVE') {
        list = list.filter((e) => e.state === 'ACTIVE_UNACK' || e.state === 'ACTIVE_ACK');
      } else if (filter.state === 'UNACK') {
        list = list.filter((e) => e.state === 'ACTIVE_UNACK' || e.state === 'CLEARED_UNACK');
      } else if (filter.state === 'ACK') {
        list = list.filter((e) => e.state === 'ACTIVE_ACK' || e.state === 'CLEARED_ACK');
      } else if (filter.state === 'CLEARED') {
        list = list.filter((e) => e.state === 'CLEARED_UNACK' || e.state === 'CLEARED_ACK');
      }
    }

    return list.slice(0, filter?.limit ?? 50);
  }

  async hydrateFromDb(limit = 500): Promise<number> {
    const persisted = await scadaDb.loadRecentAlarmEvents(limit);
    if (persisted.length === 0) return 0;

    const existingIds = new Set(this.events.map((e) => e.id));
    let added = 0;
    for (const evt of persisted) {
      if (existingIds.has(evt.id)) continue;
      this.events.push(evt);
      existingIds.add(evt.id);
      added++;
    }

    if (added > 0) {
      this.events.sort((a, b) => Date.parse(b.raisedAt) - Date.parse(a.raisedAt));
      this.pruneEvents();
    }
    return added;
  }
}

export const alarmEngine = new AlarmEngine();
