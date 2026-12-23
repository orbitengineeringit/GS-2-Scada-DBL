import crypto from 'node:crypto';
import type {
  IpsStationId,
  OhtId,
  ReportEmailCadence,
  ReportEmailDelivery,
  ReportEmailDeliveryStatus,
  ReportEmailFormat,
  ReportEmailModule,
  ReportEmailSchedule,
  ReportEmailTriggerType,
  ReportEmailWindowPreset,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { scadaDb } from '../storage/db.js';
import { computeNextRunAt } from './reportEmailBuilder.js';

export const DEFAULT_MISSED_WINDOW_GRACE_MS = 6 * 60 * 60 * 1000;
const MAX_MEMORY_DELIVERIES = 500;

export interface GlobalEmailSettings {
  autoEnabled: boolean;
  updatedAt: string;
}

export interface ClaimedDueSchedule {
  schedule: ReportEmailSchedule;
  skippedMissedWindow: boolean;
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

function toIsoOrNull(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return null;
}

function mapScheduleRow(row: Record<string, unknown>): ReportEmailSchedule {
  return {
    id: String(row.id),
    name: String(row.name),
    enabled: Boolean(row.enabled),
    recipients: Array.isArray(row.recipients) ? row.recipients.map(String) : [],
    modules: Array.isArray(row.modules) ? (row.modules.map(String) as ReportEmailModule[]) : [],
    ohtIds: Array.isArray(row.oht_ids) ? (row.oht_ids.map(String) as OhtId[]) : null,
    ipsIds: Array.isArray(row.ips_ids) ? (row.ips_ids.map(String) as IpsStationId[]) : null,
    windowPreset: String(row.window_preset) as ReportEmailWindowPreset,
    peakHourStart: row.peak_hour_start === null || row.peak_hour_start === undefined ? null : Number(row.peak_hour_start),
    peakHourEnd: row.peak_hour_end === null || row.peak_hour_end === undefined ? null : Number(row.peak_hour_end),
    cadence: String(row.cadence) as ReportEmailCadence,
    sendTimeIst: String(row.send_time_ist),
    sendDayOfWeek: Number(row.send_day_of_week),
    sendDayOfMonth: Number(row.send_day_of_month),
    format: String(row.format) as ReportEmailFormat,
    lastSentAt: toIsoOrNull(row.last_sent_at),
    lastStatus: (row.last_status as ReportEmailDeliveryStatus | null) ?? null,
    lastError: row.last_error === null || row.last_error === undefined ? null : String(row.last_error),
    nextRunAt: toIso(row.next_run_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapDeliveryRow(row: Record<string, unknown>): ReportEmailDelivery {
  return {
    id: String(row.id),
    scheduleId: row.schedule_id === null || row.schedule_id === undefined ? null : String(row.schedule_id),
    scheduleName: String(row.schedule_name),
    triggerType: String(row.trigger_type) as ReportEmailTriggerType,
    windowStart: toIso(row.window_start),
    windowEnd: toIso(row.window_end),
    modules: Array.isArray(row.modules) ? (row.modules.map(String) as ReportEmailModule[]) : [],
    windowPreset: String(row.window_preset) as ReportEmailWindowPreset,
    format: String(row.format) as ReportEmailFormat,
    recipientCount: Number(row.recipient_count),
    recipientsMasked: Array.isArray(row.recipients_masked) ? row.recipients_masked.map(String) : [],
    attachmentBytes: Number(row.attachment_bytes),
    status: String(row.status) as ReportEmailDeliveryStatus,
    errorMessage: row.error_message === null || row.error_message === undefined ? null : String(row.error_message),
    smtpMessageId: row.smtp_message_id === null || row.smtp_message_id === undefined ? null : String(row.smtp_message_id),
    sentAt: toIso(row.sent_at),
  };
}

class ReportEmailStore {
  private memorySettings: GlobalEmailSettings = {
    autoEnabled: false,
    updatedAt: new Date().toISOString(),
  };
  private memorySchedules = new Map<string, ReportEmailSchedule>();
  private memoryDeliveries: ReportEmailDelivery[] = [];

  resetForTests(): void {
    this.memorySettings = { autoEnabled: false, updatedAt: new Date().toISOString() };
    this.memorySchedules.clear();
    this.memoryDeliveries = [];
  }

  async getGlobalSettings(): Promise<GlobalEmailSettings> {
    if (env.STORAGE_MODE !== 'postgres') {
      return { ...this.memorySettings };
    }
    const pool = scadaDb.getReadPool();
    const res = await pool.query(
      'SELECT auto_enabled, updated_at FROM report_email_settings WHERE id = 1',
    );
    if (res.rows.length === 0) {
      return { autoEnabled: false, updatedAt: new Date().toISOString() };
    }
    return {
      autoEnabled: Boolean(res.rows[0].auto_enabled),
      updatedAt: toIso(res.rows[0].updated_at),
    };
  }

  async setGlobalAutoEnabled(autoEnabled: boolean): Promise<GlobalEmailSettings> {
    if (env.STORAGE_MODE !== 'postgres') {
      this.memorySettings = {
        autoEnabled,
        updatedAt: new Date().toISOString(),
      };
      return { ...this.memorySettings };
    }
    const pool = scadaDb.getIntakePool();
    const res = await pool.query(
      `INSERT INTO report_email_settings (id, auto_enabled, updated_at)
       VALUES (1, $1, now())
       ON CONFLICT (id) DO UPDATE SET auto_enabled = EXCLUDED.auto_enabled, updated_at = now()
       RETURNING auto_enabled, updated_at`,
      [autoEnabled],
    );
    return {
      autoEnabled: Boolean(res.rows[0].auto_enabled),
      updatedAt: toIso(res.rows[0].updated_at),
    };
  }

  async listSchedules(): Promise<ReportEmailSchedule[]> {
    if (env.STORAGE_MODE !== 'postgres') {
      return Array.from(this.memorySchedules.values())
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((s) => ({ ...s, recipients: [...s.recipients], modules: [...s.modules] }));
    }
    const pool = scadaDb.getReadPool();
    const res = await pool.query(
      `SELECT id, name, enabled, recipients, modules, oht_ids, ips_ids,
              window_preset, peak_hour_start, peak_hour_end,
              cadence, send_time_ist, send_day_of_week, send_day_of_month,
              format, last_sent_at, last_status, last_error, next_run_at,
              created_at, updated_at
       FROM report_email_schedules
       ORDER BY created_at ASC`,
    );
    return res.rows.map((row) => mapScheduleRow(row));
  }

  async getSchedule(id: string): Promise<ReportEmailSchedule | null> {
    if (env.STORAGE_MODE !== 'postgres') {
      const found = this.memorySchedules.get(id);
      return found ? { ...found, recipients: [...found.recipients], modules: [...found.modules] } : null;
    }
    const pool = scadaDb.getReadPool();
    const res = await pool.query(
      `SELECT id, name, enabled, recipients, modules, oht_ids, ips_ids,
              window_preset, peak_hour_start, peak_hour_end,
              cadence, send_time_ist, send_day_of_week, send_day_of_month,
              format, last_sent_at, last_status, last_error, next_run_at,
              created_at, updated_at
       FROM report_email_schedules
       WHERE id = $1`,
      [id],
    );
    return res.rows[0] ? mapScheduleRow(res.rows[0]) : null;
  }

  async createSchedule(
    input: Omit<ReportEmailSchedule, 'id' | 'lastSentAt' | 'lastStatus' | 'lastError' | 'nextRunAt' | 'createdAt' | 'updatedAt'>,
    nextRunAt: Date,
  ): Promise<ReportEmailSchedule> {
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const nextRunIso = nextRunAt.toISOString();

    if (env.STORAGE_MODE !== 'postgres') {
      const record: ReportEmailSchedule = {
        id,
        ...input,
        lastSentAt: null,
        lastStatus: null,
        lastError: null,
        nextRunAt: nextRunIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.memorySchedules.set(id, record);
      return { ...record, recipients: [...record.recipients], modules: [...record.modules] };
    }

    const pool = scadaDb.getIntakePool();
    const res = await pool.query(
      `INSERT INTO report_email_schedules (
         id, name, enabled, recipients, modules, oht_ids, ips_ids,
         window_preset, peak_hour_start, peak_hour_end,
         cadence, send_time_ist, send_day_of_week, send_day_of_month,
         format, next_run_at, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4::text[], $5::text[], $6::text[], $7::text[],
         $8, $9, $10,
         $11, $12, $13, $14,
         $15, $16, now(), now()
       )
       RETURNING *`,
      [
        id,
        input.name,
        input.enabled,
        input.recipients,
        input.modules,
        input.ohtIds,
        input.ipsIds,
        input.windowPreset,
        input.peakHourStart,
        input.peakHourEnd,
        input.cadence,
        input.sendTimeIst,
        input.sendDayOfWeek,
        input.sendDayOfMonth,
        input.format,
        nextRunIso,
      ],
    );
    return mapScheduleRow(res.rows[0]);
  }

  async updateSchedule(
    id: string,
    merged: Omit<ReportEmailSchedule, 'id' | 'lastSentAt' | 'lastStatus' | 'lastError' | 'createdAt' | 'updatedAt'>,
  ): Promise<ReportEmailSchedule | null> {
    if (env.STORAGE_MODE !== 'postgres') {
      const existing = this.memorySchedules.get(id);
      if (!existing) return null;
      const updated: ReportEmailSchedule = {
        ...existing,
        ...merged,
        updatedAt: new Date().toISOString(),
      };
      this.memorySchedules.set(id, updated);
      return { ...updated, recipients: [...updated.recipients], modules: [...updated.modules] };
    }

    const pool = scadaDb.getIntakePool();
    const res = await pool.query(
      `UPDATE report_email_schedules
       SET name = $2,
           enabled = $3,
           recipients = $4::text[],
           modules = $5::text[],
           oht_ids = $6::text[],
           ips_ids = $7::text[],
           window_preset = $8,
           peak_hour_start = $9,
           peak_hour_end = $10,
           cadence = $11,
           send_time_ist = $12,
           send_day_of_week = $13,
           send_day_of_month = $14,
           format = $15,
           next_run_at = $16,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        merged.name,
        merged.enabled,
        merged.recipients,
        merged.modules,
        merged.ohtIds,
        merged.ipsIds,
        merged.windowPreset,
        merged.peakHourStart,
        merged.peakHourEnd,
        merged.cadence,
        merged.sendTimeIst,
        merged.sendDayOfWeek,
        merged.sendDayOfMonth,
        merged.format,
        merged.nextRunAt,
      ],
    );
    return res.rows[0] ? mapScheduleRow(res.rows[0]) : null;
  }

  async deleteSchedule(id: string): Promise<boolean> {
    if (env.STORAGE_MODE !== 'postgres') {
      return this.memorySchedules.delete(id);
    }
    const pool = scadaDb.getIntakePool();
    const res = await pool.query('DELETE FROM report_email_schedules WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async updateScheduleRunOutcome(
    id: string,
    outcome: { lastSentAt?: string; lastStatus: ReportEmailDeliveryStatus; lastError: string | null },
  ): Promise<void> {
    if (env.STORAGE_MODE !== 'postgres') {
      const existing = this.memorySchedules.get(id);
      if (!existing) return;
      if (outcome.lastSentAt) existing.lastSentAt = outcome.lastSentAt;
      existing.lastStatus = outcome.lastStatus;
      existing.lastError = outcome.lastError;
      existing.updatedAt = new Date().toISOString();
      return;
    }

    const pool = scadaDb.getIntakePool();
    if (outcome.lastSentAt) {
      await pool.query(
        `UPDATE report_email_schedules
         SET last_sent_at = $2, last_status = $3, last_error = $4, updated_at = now()
         WHERE id = $1`,
        [id, outcome.lastSentAt, outcome.lastStatus, outcome.lastError],
      );
    } else {
      await pool.query(
        `UPDATE report_email_schedules
         SET last_status = $2, last_error = $3, updated_at = now()
         WHERE id = $1`,
        [id, outcome.lastStatus, outcome.lastError],
      );
    }
  }

  /**
   * Atomically claim all enabled due schedules and advance `next_run_at` before sending
   * so process restarts or overlapping ticks never double-send. Schedules overdue by more
   * than `graceMs` (default 6h) fast-forward without triggering an email backlog storm.
   */
  async claimDueSchedules(
    nowUtc: Date,
    graceMs: number = DEFAULT_MISSED_WINDOW_GRACE_MS,
  ): Promise<ClaimedDueSchedule[]> {
    const nowMs = nowUtc.getTime();
    const nowIso = nowUtc.toISOString();

    if (env.STORAGE_MODE !== 'postgres') {
      const claimed: ClaimedDueSchedule[] = [];
      for (const sched of this.memorySchedules.values()) {
        if (!sched.enabled) continue;
        const dueMs = Date.parse(sched.nextRunAt);
        if (!Number.isFinite(dueMs) || dueMs > nowMs) continue;
        const skippedMissedWindow = nowMs - dueMs > graceMs;
        const nextRun = computeNextRunAt(sched, nowUtc);
        const snapshot = { ...sched, recipients: [...sched.recipients], modules: [...sched.modules] };
        sched.nextRunAt = nextRun.toISOString();
        sched.updatedAt = nowIso;
        claimed.push({ schedule: snapshot, skippedMissedWindow });
      }
      return claimed;
    }

    const pool = scadaDb.getIntakePool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        `SELECT * FROM report_email_schedules
         WHERE enabled = true AND next_run_at <= $1
         ORDER BY next_run_at ASC
         FOR UPDATE SKIP LOCKED`,
        [nowIso],
      );

      const claimed: ClaimedDueSchedule[] = [];
      for (const row of res.rows) {
        const schedule = mapScheduleRow(row);
        const dueMs = Date.parse(schedule.nextRunAt);
        const skippedMissedWindow = Number.isFinite(dueMs) && nowMs - dueMs > graceMs;
        const nextRun = computeNextRunAt(schedule, nowUtc);
        await client.query(
          `UPDATE report_email_schedules
           SET next_run_at = $2, updated_at = now()
           WHERE id = $1`,
          [schedule.id, nextRun.toISOString()],
        );
        claimed.push({ schedule, skippedMissedWindow });
      }

      await client.query('COMMIT');
      return claimed;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async createDelivery(record: ReportEmailDelivery): Promise<ReportEmailDelivery> {
    if (env.STORAGE_MODE !== 'postgres') {
      this.memoryDeliveries.unshift({
        ...record,
        modules: [...record.modules],
        recipientsMasked: [...record.recipientsMasked],
      });
      if (this.memoryDeliveries.length > MAX_MEMORY_DELIVERIES) {
        this.memoryDeliveries.length = MAX_MEMORY_DELIVERIES;
      }
      return record;
    }

    const pool = scadaDb.getIntakePool();
    const res = await pool.query(
      `INSERT INTO report_email_deliveries (
         id, schedule_id, schedule_name, trigger_type, window_start, window_end,
         modules, window_preset, format, recipient_count, recipients_masked,
         attachment_bytes, status, error_message, smtp_message_id, sent_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7::text[], $8, $9, $10, $11::text[],
         $12, $13, $14, $15, $16
       )
       RETURNING *`,
      [
        record.id,
        record.scheduleId,
        record.scheduleName,
        record.triggerType,
        record.windowStart,
        record.windowEnd,
        record.modules,
        record.windowPreset,
        record.format,
        record.recipientCount,
        record.recipientsMasked,
        record.attachmentBytes,
        record.status,
        record.errorMessage,
        record.smtpMessageId,
        record.sentAt,
      ],
    );
    return mapDeliveryRow(res.rows[0]);
  }

  async updateDelivery(
    id: string,
    patch: Partial<
      Pick<
        ReportEmailDelivery,
        'status' | 'attachmentBytes' | 'errorMessage' | 'smtpMessageId' | 'sentAt'
      >
    >,
  ): Promise<ReportEmailDelivery | null> {
    if (env.STORAGE_MODE !== 'postgres') {
      const target = this.memoryDeliveries.find((d) => d.id === id);
      if (!target) return null;
      if (patch.status !== undefined) target.status = patch.status;
      if (patch.attachmentBytes !== undefined) target.attachmentBytes = patch.attachmentBytes;
      if (patch.errorMessage !== undefined) target.errorMessage = patch.errorMessage;
      if (patch.smtpMessageId !== undefined) target.smtpMessageId = patch.smtpMessageId;
      if (patch.sentAt !== undefined) target.sentAt = patch.sentAt;
      return {
        ...target,
        modules: [...target.modules],
        recipientsMasked: [...target.recipientsMasked],
      };
    }

    const pool = scadaDb.getIntakePool();
    const res = await pool.query(
      `UPDATE report_email_deliveries
       SET status = COALESCE($2, status),
           attachment_bytes = COALESCE($3, attachment_bytes),
           error_message = $4,
           smtp_message_id = COALESCE($5, smtp_message_id),
           sent_at = COALESCE($6, sent_at)
       WHERE id = $1
       RETURNING *`,
      [
        id,
        patch.status ?? null,
        patch.attachmentBytes ?? null,
        patch.errorMessage === undefined ? null : patch.errorMessage,
        patch.smtpMessageId ?? null,
        patch.sentAt ?? null,
      ],
    );
    return res.rows[0] ? mapDeliveryRow(res.rows[0]) : null;
  }

  async listDeliveries(limit = 50): Promise<ReportEmailDelivery[]> {
    const safeLimit = Math.min(200, Math.max(1, Math.trunc(limit)));
    if (env.STORAGE_MODE !== 'postgres') {
      return this.memoryDeliveries.slice(0, safeLimit).map((d) => ({
        ...d,
        modules: [...d.modules],
        recipientsMasked: [...d.recipientsMasked],
      }));
    }
    const pool = scadaDb.getReadPool();
    const res = await pool.query(
      `SELECT * FROM report_email_deliveries
       ORDER BY sent_at DESC
       LIMIT $1`,
      [safeLimit],
    );
    return res.rows.map((row) => mapDeliveryRow(row));
  }

  async getDelivery(id: string): Promise<ReportEmailDelivery | null> {
    if (env.STORAGE_MODE !== 'postgres') {
      const found = this.memoryDeliveries.find((d) => d.id === id);
      return found
        ? { ...found, modules: [...found.modules], recipientsMasked: [...found.recipientsMasked] }
        : null;
    }
    const pool = scadaDb.getReadPool();
    const res = await pool.query('SELECT * FROM report_email_deliveries WHERE id = $1', [id]);
    return res.rows[0] ? mapDeliveryRow(res.rows[0]) : null;
  }
}

export const reportEmailStore = new ReportEmailStore();
