import { randomUUID } from 'node:crypto';
import {
  type TripEvent,
  type IntakeRecord,
  TripEventSchema,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { scadaDb } from '../storage/db.js';

type Review = { actor: string; fingerprint: string; note: string };
class MemoryJournal {
  events: TripEvent[] = [];
  audit = new Map<string, Review>();
  private last = new Map<string, string>();
  append(
    records: readonly (Omit<IntakeRecord, 'signal'> & { signal: string })[],
  ) {
    for (const r of records) {
      if (
        !r.signal.endsWith('_trip') ||
        r.quality !== 'good' ||
        typeof r.value !== 'boolean' ||
        r.sampledAt <= (this.last.get(r.signal) ?? '')
      )
        continue;
      this.last.set(r.signal, r.sampledAt);
      const open = this.events.find(
        (event) => event.signal === r.signal && !event.clearedAt,
      );
      if (open) {
        if (!r.value) open.clearedAt = r.sampledAt;
      } else if (r.value) {
        this.events.unshift({
          id: randomUUID(),
          signal: r.signal,
          raisedAt: r.sampledAt,
          clearedAt: null,
          acknowledgedBy: null,
          acknowledgedAt: null,
        });
        if (this.events.length > 2000) {
          let old = this.events.length - 1;
          while (old >= 0 && !this.events[old].clearedAt) old--;
          if (old >= 0) this.audit.delete(this.events.splice(old, 1)[0].id);
        }
      }
    }
  }
}
export class ProcessTrips {
  private demo = new MemoryJournal();
  private real = new MemoryJournal();
  constructor(private readonly plant: string) {}
  append(
    records: readonly (Omit<IntakeRecord, 'signal'> & { signal: string })[],
    demo: boolean,
  ) {
    if (demo || env.STORAGE_MODE === 'memory')
      (demo ? this.demo : this.real).append(records);
  }
  async read(
    signals: string[],
    demo: boolean,
    state: 'ALL' | 'ACTIVE' | 'CLEARED' | 'ACK' | 'UNACK' = 'ALL',
  ) {
    const today = new Date(
      Math.floor((Date.now() + 19800000) / 86400000) * 86400000 - 19800000,
    ).toISOString();
    const summary = {
      todayCount: 0,
      unacknowledgedCount: 0,
      totalActiveCount: 0,
      highPriorityCount: 0,
      lowPriorityCount: 0,
    };
    let events: TripEvent[] = [];
    if (signals.length) {
      if (demo || env.STORAGE_MODE === 'memory') {
        const all = (demo ? this.demo : this.real).events.filter((e) =>
          signals.includes(e.signal),
        );
        for (const e of all) {
          if (!e.acknowledgedAt) summary.unacknowledgedCount++;
          if (!e.clearedAt) summary.totalActiveCount++;
          if (e.raisedAt >= today) summary.todayCount++;
        }
        events = all
          .filter(
            (e) =>
              state === 'ALL' ||
              (state === 'ACTIVE' && !e.clearedAt) ||
              (state === 'CLEARED' && e.clearedAt) ||
              (state === 'ACK' && e.acknowledgedAt) ||
              (state === 'UNACK' && !e.acknowledgedAt),
          )
          .sort(
            (a, b) =>
              Number(!!a.clearedAt) - Number(!!b.clearedAt) ||
              b.raisedAt.localeCompare(a.raisedAt),
          )
          .slice(0, 200);
      } else {
        const result = await scadaDb.getIntakePool().query(
          `
      WITH scoped AS (SELECT * FROM process_trip_events WHERE plant=$1 AND signal=ANY($2::text[])),
      totals AS (SELECT (count(*) FILTER (WHERE raised_at>=$3))::int AS today,
        (count(*) FILTER (WHERE cleared_at IS NULL))::int AS active,
        (count(*) FILTER (WHERE acknowledged_at IS NULL))::int AS unack FROM scoped),
      recent AS (SELECT id,signal,raised_at AS "raisedAt",cleared_at AS "clearedAt",acknowledged_at AS "acknowledgedAt",acknowledged_by AS "acknowledgedBy"
        FROM scoped WHERE $4='ALL' OR ($4='ACTIVE' AND cleared_at IS NULL) OR ($4='CLEARED' AND cleared_at IS NOT NULL)
        OR ($4='UNACK' AND acknowledged_at IS NULL) OR ($4='ACK' AND acknowledged_at IS NOT NULL)
        ORDER BY (cleared_at IS NULL) DESC,raised_at DESC,id LIMIT 200)
      SELECT * FROM totals LEFT JOIN recent ON true`,
          [this.plant, signals, today, state],
        );
        const first = result.rows[0];
        if (first) {
          summary.todayCount = first.today;
          summary.unacknowledgedCount = first.unack;
          summary.totalActiveCount = first.active;
          events = result.rows
            .filter((r) => r.id)
            .map((r) =>
              TripEventSchema.parse({
                ...r,
                raisedAt: r.raisedAt.toISOString(),
                clearedAt: r.clearedAt?.toISOString() ?? null,
                acknowledgedAt: r.acknowledgedAt?.toISOString() ?? null,
              }),
            );
        }
      }
    }
    return { isDemo: demo, configured: signals.length > 0, summary, events };
  }
  async acknowledge(
    ids: string[],
    signals: string[],
    demo: boolean,
    review: Review,
  ) {
    if (demo || env.STORAGE_MODE === 'memory') {
      const journal = demo ? this.demo : this.real;
      const selected = journal.events.filter(
        (e) => ids.includes(e.id) && signals.includes(e.signal),
      );
      if (selected.length !== ids.length) return false;
      for (const e of selected) {
        if (e.acknowledgedAt) continue;
        e.acknowledgedAt = new Date().toISOString();
        e.acknowledgedBy = review.actor;
        journal.audit.set(e.id, review);
      }
      return true;
    }
    const result = await scadaDb.getIntakePool().query(
      `
   WITH selected AS (
     SELECT id FROM process_trip_events WHERE plant=$1 AND signal=ANY($2::text[]) AND id=ANY($3::uuid[])
   ), updated AS (
     UPDATE process_trip_events SET acknowledged_at=now(),acknowledged_by=$4
     WHERE id IN (SELECT id FROM selected) AND acknowledged_at IS NULL
       AND (SELECT count(*) FROM selected)=cardinality($3::uuid[])
     RETURNING id,signal
   ), logged AS (
     INSERT INTO audit_log(id,actor,session_id,action,context_json)
       SELECT gen_random_uuid()::text,$4,$5,'PROCESS_TRIP_ACK',
       jsonb_build_object('event',id,'plant',$1::text,'signal',signal,'note',$6::text) FROM updated
   ) SELECT count(*)::int AS matched FROM selected`,
      [this.plant, signals, ids, review.actor, review.fingerprint, review.note],
    );
    return result.rows[0].matched === ids.length;
  }
}
