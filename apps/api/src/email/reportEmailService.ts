import crypto from 'node:crypto';
import {
  maskEmail,
  type CreateReportEmailSchedule,
  type IpsStationId,
  type OhtId,
  type ReportEmailDelivery,
  type ReportEmailFormat,
  type ReportEmailManualSend,
  type ReportEmailModule,
  type ReportEmailSchedule,
  type ReportEmailStatusResponse,
  type ReportEmailTriggerType,
  type ReportEmailWindowPreset,
  type UpdateReportEmailSchedule,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { isValidArgon2idHash, verifyPassword } from '../auth/password.js';
import { LoginRateLimiter } from '../auth/rateLimiter.js';
import { getSessionFingerprint } from '../auth/session.js';
import { auditService } from '../auth/audit.js';
import {
  buildEmailReport,
  buildTestEmailContent,
  computeNextRunAt,
  computeReportWindow,
} from './reportEmailBuilder.js';
import { reportEmailStore } from './reportEmailStore.js';
import {
  redactSmtpSecrets,
  sendSmtpMail,
  type SmtpConfig,
  type SmtpMessage,
  type SmtpSendResult,
} from './smtpClient.js';

export class SmtpNotConfiguredError extends Error {
  readonly code = 'SMTP_NOT_CONFIGURED';

  constructor(message = 'SMTP mail server is not configured on this server.') {
    super(message);
    this.name = 'SmtpNotConfiguredError';
  }
}

export type SendMailFn = (config: SmtpConfig, message: SmtpMessage) => Promise<SmtpSendResult>;
export type BuildReportFn = typeof buildEmailReport;

interface EnqueueReportJob {
  deliveryId: string;
  scheduleId: string | null;
  scheduleName: string;
  triggerType: Exclude<ReportEmailTriggerType, 'test'>;
  recipients: string[];
  modules: ReportEmailModule[];
  ohtIds: OhtId[] | null;
  ipsIds: IpsStationId[] | null;
  windowPreset: ReportEmailWindowPreset;
  peakHourStart: number | null;
  peakHourEnd: number | null;
  format: ReportEmailFormat;
  actor: string;
  nowUtc: Date;
}

const SCHEDULER_INTERVAL_MS = 60_000;

function buildUnlockRateLimitKeys(ip: string, userId?: string): { ipKey: string; userKey: string } {
  const safeUser = (userId || 'default').trim().toLowerCase().slice(0, 64) || 'default';
  const userKey = `report-email-lock:${safeUser}`;
  // Scope the IP component to the user as well so one admin's mistype behind a shared NAT IP
  // never locks out another admin session; rotating IPs still trip the username-only limiter.
  return { ipKey: `${(ip || 'unknown').slice(0, 64)}:${userKey}`, userKey };
}

class ReportEmailService {
  private unlocks = new Map<string, number>();
  private unlockRateLimiter = new LoginRateLimiter(5, 15, 15);
  private schedulerTimer: NodeJS.Timeout | null = null;
  private tickRunning = false;
  private queue: EnqueueReportJob[] = [];
  private processingQueue = false;
  private idleWaiters: Array<() => void> = [];
  private sendMailFn: SendMailFn = sendSmtpMail;
  private buildReportFn: BuildReportFn = buildEmailReport;

  setAdaptersForTests(adapters: { sendMail?: SendMailFn; buildReport?: BuildReportFn }): void {
    this.sendMailFn = adapters.sendMail ?? sendSmtpMail;
    this.buildReportFn = adapters.buildReport ?? buildEmailReport;
  }

  resetForTests(): void {
    this.stop();
    this.unlocks.clear();
    this.unlockRateLimiter = new LoginRateLimiter(5, 15, 15);
    this.queue.length = 0;
    this.processingQueue = false;
    this.sendMailFn = sendSmtpMail;
    this.buildReportFn = buildEmailReport;
    reportEmailStore.resetForTests();
  }

  getSenderAddress(): string | null {
    const sender = (env.SMTP_FROM || env.SMTP_USER || '').trim();
    return sender || null;
  }

  isSmtpConfigured(): boolean {
    return Boolean(
      env.SMTP_HOST?.trim() &&
        env.SMTP_PORT >= 1 &&
        env.SMTP_PORT <= 65535 &&
        env.SMTP_USER?.trim() &&
        env.SMTP_PASS &&
        this.getSenderAddress(),
    );
  }

  isLockConfigured(): boolean {
    return Boolean(env.REPORT_EMAIL_LOCK_HASH && isValidArgon2idHash(env.REPORT_EMAIL_LOCK_HASH));
  }

  private getSmtpConfig(): SmtpConfig {
    return {
      host: env.SMTP_HOST.trim(),
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER.trim(),
      pass: env.SMTP_PASS,
      servername: env.SMTP_HOST.trim(),
      rejectUnauthorized: true,
    };
  }

  private getSecretsForRedaction(): string[] {
    const out: string[] = [];
    if (env.SMTP_PASS) {
      out.push(env.SMTP_PASS);
      out.push(Buffer.from(env.SMTP_PASS, 'utf8').toString('base64'));
    }
    if (env.SMTP_USER && env.SMTP_PASS) {
      out.push(Buffer.from(`\0${env.SMTP_USER}\0${env.SMTP_PASS}`, 'utf8').toString('base64'));
    }
    return out;
  }

  private pruneExpiredUnlocks(nowMs = Date.now()): void {
    for (const [key, expiresAtMs] of this.unlocks.entries()) {
      if (expiresAtMs <= nowMs) {
        this.unlocks.delete(key);
      }
    }
  }

  getUnlockExpiresAt(sessionId: string): string | null {
    this.pruneExpiredUnlocks();
    const fp = getSessionFingerprint(sessionId);
    const expiresAtMs = this.unlocks.get(fp);
    if (!expiresAtMs || expiresAtMs <= Date.now()) {
      this.unlocks.delete(fp);
      return null;
    }
    return new Date(expiresAtMs).toISOString();
  }

  isUnlocked(sessionId: string): boolean {
    return this.getUnlockExpiresAt(sessionId) !== null;
  }

  async unlock(
    sessionId: string,
    passcode: string,
    ip: string,
    actor: string,
  ): Promise<
    | { ok: true; unlocked: true; unlockExpiresAt: string }
    | { ok: false; status: 401 | 429 | 503; code: string; message: string }
  > {
    if (!this.isLockConfigured()) {
      return {
        ok: false,
        status: 503,
        code: 'LOCK_NOT_CONFIGURED',
        message: 'Report email lock passcode is not configured on this server.',
      };
    }

    const { ipKey, userKey } = buildUnlockRateLimitKeys(ip, actor);
    const lockState = this.unlockRateLimiter.isLocked(ipKey, userKey);
    if (lockState.locked) {
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMITED',
        message: `Too many invalid passcode attempts. Try again in ${lockState.remainingSeconds} seconds.`,
      };
    }

    const fp = getSessionFingerprint(sessionId);
    const valid = await verifyPassword(passcode, env.REPORT_EMAIL_LOCK_HASH);
    if (!valid) {
      const failure = this.unlockRateLimiter.recordFailedAttempt(ipKey, userKey);
      await auditService.log(actor, 'REPORT_EMAIL_UNLOCK_FAILED', { ip }, fp);
      if (failure.locked) {
        return {
          ok: false,
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Too many invalid passcode attempts. Report email unlock is temporarily locked.',
        };
      }
      return {
        ok: false,
        status: 401,
        code: 'INVALID_PASSCODE',
        message: 'Invalid report email lock passcode.',
      };
    }

    this.unlockRateLimiter.recordSuccessfulLogin(ipKey, userKey);
    const expiresAtMs = Date.now() + env.REPORT_EMAIL_LOCK_TTL_SECONDS * 1000;
    this.unlocks.set(fp, expiresAtMs);
    const unlockExpiresAt = new Date(expiresAtMs).toISOString();
    await auditService.log(actor, 'REPORT_EMAIL_UNLOCKED', { unlockExpiresAt }, fp);
    return { ok: true, unlocked: true, unlockExpiresAt };
  }

  async lock(sessionId: string, actor: string): Promise<void> {
    const fp = getSessionFingerprint(sessionId);
    this.unlocks.delete(fp);
    await auditService.log(actor, 'REPORT_EMAIL_LOCKED', {}, fp);
  }

  async getStatus(sessionId: string): Promise<ReportEmailStatusResponse> {
    const unlockExpiresAt = this.getUnlockExpiresAt(sessionId);
    const unlocked = unlockExpiresAt !== null;
    const [settings, schedules, deliveries] = await Promise.all([
      reportEmailStore.getGlobalSettings(),
      reportEmailStore.listSchedules(),
      reportEmailStore.listDeliveries(50),
    ]);

    return {
      smtpConfigured: this.isSmtpConfigured(),
      senderAddress: this.getSenderAddress(),
      lockConfigured: this.isLockConfigured(),
      unlocked,
      unlockExpiresAt,
      autoEnabled: settings.autoEnabled,
      maxAttachmentBytes: env.REPORT_EMAIL_MAX_ATTACHMENT_BYTES,
      schedules: schedules.map((s) => ({
        ...s,
        recipients: unlocked ? s.recipients : s.recipients.map(maskEmail),
      })),
      deliveries,
    };
  }

  async setGlobalAutoEnabled(autoEnabled: boolean, actor: string, sessionId: string) {
    const updated = await reportEmailStore.setGlobalAutoEnabled(autoEnabled);
    await auditService.log(
      actor,
      'REPORT_EMAIL_GLOBAL_UPDATED',
      { autoEnabled },
      getSessionFingerprint(sessionId),
    );
    return updated;
  }

  async createSchedule(
    input: CreateReportEmailSchedule,
    actor: string,
    sessionId: string,
    nowUtc: Date = new Date(),
  ): Promise<ReportEmailSchedule> {
    const nextRunAt = computeNextRunAt(input, nowUtc);
    const created = await reportEmailStore.createSchedule(
      {
        name: input.name,
        enabled: input.enabled,
        recipients: input.recipients,
        modules: input.modules,
        ohtIds: input.ohtIds,
        ipsIds: input.ipsIds,
        windowPreset: input.windowPreset,
        peakHourStart: input.windowPreset === 'peak_hours' ? input.peakHourStart : null,
        peakHourEnd: input.windowPreset === 'peak_hours' ? input.peakHourEnd : null,
        cadence: input.cadence,
        sendTimeIst: input.sendTimeIst,
        sendDayOfWeek: input.sendDayOfWeek,
        sendDayOfMonth: input.sendDayOfMonth,
        format: input.format,
      },
      nextRunAt,
    );
    await auditService.log(
      actor,
      'REPORT_EMAIL_SCHEDULE_CREATED',
      {
        scheduleId: created.id,
        modules: created.modules,
        windowPreset: created.windowPreset,
        cadence: created.cadence,
        recipientCount: created.recipients.length,
      },
      getSessionFingerprint(sessionId),
    );
    return created;
  }

  async updateSchedule(
    id: string,
    patch: UpdateReportEmailSchedule,
    actor: string,
    sessionId: string,
    nowUtc: Date = new Date(),
  ): Promise<{ ok: true; schedule: ReportEmailSchedule } | { ok: false; status: 400 | 404; message: string }> {
    const existing = await reportEmailStore.getSchedule(id);
    if (!existing) {
      return { ok: false, status: 404, message: 'Report schedule not found.' };
    }

    const windowPreset = patch.windowPreset ?? existing.windowPreset;
    const peakHourStart =
      windowPreset === 'peak_hours'
        ? patch.peakHourStart !== undefined
          ? patch.peakHourStart
          : existing.peakHourStart
        : null;
    const peakHourEnd =
      windowPreset === 'peak_hours'
        ? patch.peakHourEnd !== undefined
          ? patch.peakHourEnd
          : existing.peakHourEnd
        : null;

    if (
      windowPreset === 'peak_hours' &&
      (peakHourStart === null || peakHourEnd === null || peakHourStart === peakHourEnd)
    ) {
      return {
        ok: false,
        status: 400,
        message: 'peak_hours preset requires distinct peakHourStart and peakHourEnd (0-23 IST).',
      };
    }

    const cadence = patch.cadence ?? existing.cadence;
    const sendTimeIst = patch.sendTimeIst ?? existing.sendTimeIst;
    const sendDayOfWeek = patch.sendDayOfWeek ?? existing.sendDayOfWeek;
    const sendDayOfMonth = patch.sendDayOfMonth ?? existing.sendDayOfMonth;
    const enabled = patch.enabled ?? existing.enabled;

    const timingChanged =
      patch.cadence !== undefined ||
      patch.sendTimeIst !== undefined ||
      patch.sendDayOfWeek !== undefined ||
      patch.sendDayOfMonth !== undefined ||
      (patch.enabled === true && !existing.enabled);

    const nextRunAt = timingChanged
      ? computeNextRunAt({ cadence, sendTimeIst, sendDayOfWeek, sendDayOfMonth }, nowUtc).toISOString()
      : existing.nextRunAt;

    const updated = await reportEmailStore.updateSchedule(id, {
      name: patch.name ?? existing.name,
      enabled,
      recipients: patch.recipients ?? existing.recipients,
      modules: patch.modules ?? existing.modules,
      ohtIds: patch.ohtIds !== undefined ? patch.ohtIds : existing.ohtIds,
      ipsIds: patch.ipsIds !== undefined ? patch.ipsIds : existing.ipsIds,
      windowPreset,
      peakHourStart,
      peakHourEnd,
      cadence,
      sendTimeIst,
      sendDayOfWeek,
      sendDayOfMonth,
      format: patch.format ?? existing.format,
      nextRunAt,
    });

    if (!updated) {
      return { ok: false, status: 404, message: 'Report schedule not found.' };
    }

    await auditService.log(
      actor,
      'REPORT_EMAIL_SCHEDULE_UPDATED',
      {
        scheduleId: updated.id,
        enabled: updated.enabled,
        modules: updated.modules,
        recipientCount: updated.recipients.length,
      },
      getSessionFingerprint(sessionId),
    );
    return { ok: true, schedule: updated };
  }

  async deleteSchedule(id: string, actor: string, sessionId: string): Promise<boolean> {
    const deleted = await reportEmailStore.deleteSchedule(id);
    if (deleted) {
      await auditService.log(
        actor,
        'REPORT_EMAIL_SCHEDULE_DELETED',
        { scheduleId: id },
        getSessionFingerprint(sessionId),
      );
    }
    return deleted;
  }

  private buildPrivacyAddressing(sender: string, recipients: readonly string[]): {
    to: string[];
    bcc: string[];
    envelopeTo: string[];
  } {
    if (recipients.length === 1) {
      return { to: [recipients[0]], bcc: [], envelopeTo: [recipients[0]] };
    }
    return { to: [sender], bcc: [...recipients], envelopeTo: [...recipients] };
  }

  async enqueueManualSend(
    input: ReportEmailManualSend,
    actor: string,
    nowUtc: Date = new Date(),
  ): Promise<ReportEmailDelivery> {
    return this.enqueueJob({
      scheduleId: null,
      scheduleName: input.name || 'Manual Report',
      triggerType: 'manual',
      recipients: input.recipients,
      modules: input.modules,
      ohtIds: input.ohtIds,
      ipsIds: input.ipsIds,
      windowPreset: input.windowPreset,
      peakHourStart: input.windowPreset === 'peak_hours' ? input.peakHourStart : null,
      peakHourEnd: input.windowPreset === 'peak_hours' ? input.peakHourEnd : null,
      format: input.format,
      actor,
      nowUtc,
    });
  }

  async enqueueScheduleSend(
    schedule: ReportEmailSchedule,
    triggerType: Exclude<ReportEmailTriggerType, 'test'>,
    actor: string,
    nowUtc: Date = new Date(),
  ): Promise<ReportEmailDelivery> {
    return this.enqueueJob({
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      triggerType,
      recipients: schedule.recipients,
      modules: schedule.modules,
      ohtIds: schedule.ohtIds,
      ipsIds: schedule.ipsIds,
      windowPreset: schedule.windowPreset,
      peakHourStart: schedule.peakHourStart,
      peakHourEnd: schedule.peakHourEnd,
      format: schedule.format,
      actor,
      nowUtc,
    });
  }

  private async enqueueJob(job: Omit<EnqueueReportJob, 'deliveryId'>): Promise<ReportEmailDelivery> {
    const window = computeReportWindow(
      job.windowPreset,
      job.nowUtc,
      job.peakHourStart,
      job.peakHourEnd,
    );
    const deliveryId = crypto.randomUUID();
    const delivery = await reportEmailStore.createDelivery({
      id: deliveryId,
      scheduleId: job.scheduleId,
      scheduleName: job.scheduleName,
      triggerType: job.triggerType,
      windowStart: window.startUtc,
      windowEnd: window.endUtc,
      modules: [...job.modules],
      windowPreset: job.windowPreset,
      format: job.format,
      recipientCount: job.recipients.length,
      recipientsMasked: job.recipients.map(maskEmail),
      attachmentBytes: 0,
      status: 'queued',
      errorMessage: null,
      smtpMessageId: null,
      sentAt: job.nowUtc.toISOString(),
    });

    this.queue.push({ ...job, deliveryId });
    void this.drainQueue();
    return delivery;
  }

  private async drainQueue(): Promise<void> {
    if (this.processingQueue) return;
    this.processingQueue = true;
    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift()!;
        await this.executeJob(next);
      }
    } finally {
      this.processingQueue = false;
      const waiters = this.idleWaiters.splice(0, this.idleWaiters.length);
      for (const resolve of waiters) resolve();
    }
  }

  async waitForIdle(): Promise<void> {
    if (!this.processingQueue && this.queue.length === 0) return;
    await new Promise<void>((resolve) => {
      this.idleWaiters.push(resolve);
    });
  }

  private async executeJob(job: EnqueueReportJob): Promise<void> {
    await reportEmailStore.updateDelivery(job.deliveryId, {
      status: 'sending',
      errorMessage: null,
    });

    const secrets = this.getSecretsForRedaction();
    let cleanup: () => Promise<void> = async () => {};

    try {
      const report = await this.buildReportFn({
        reportName: job.scheduleName,
        modules: job.modules,
        ohtIds: job.ohtIds,
        ipsIds: job.ipsIds,
        windowPreset: job.windowPreset,
        peakHourStart: job.peakHourStart,
        peakHourEnd: job.peakHourEnd,
        format: job.format,
        nowUtc: job.nowUtc,
        maxAttachmentBytes: env.REPORT_EMAIL_MAX_ATTACHMENT_BYTES,
      });
      cleanup = report.cleanup;

      if (report.status === 'too_large') {
        const message = `Report attachment size (${(report.totalBytes / (1024 * 1024)).toFixed(1)} MiB) exceeds the ${(env.REPORT_EMAIL_MAX_ATTACHMENT_BYTES / (1024 * 1024)).toFixed(1)} MiB limit. Choose a shorter window, fewer modules, CSV format, or fewer stations.`;
        await reportEmailStore.updateDelivery(job.deliveryId, {
          status: 'too_large',
          attachmentBytes: report.totalBytes,
          errorMessage: message,
        });
        if (job.scheduleId) {
          await reportEmailStore.updateScheduleRunOutcome(job.scheduleId, {
            lastStatus: 'too_large',
            lastError: message,
          });
        }
        await auditService.log(job.actor, 'REPORT_EMAIL_TOO_LARGE', {
          deliveryId: job.deliveryId,
          scheduleId: job.scheduleId,
          attachmentBytes: report.totalBytes,
        });
        return;
      }

      if (report.status === 'empty' || report.totalRows === 0) {
        const message = 'No telemetry records found for the selected IST window and modules.';
        await reportEmailStore.updateDelivery(job.deliveryId, {
          status: 'skipped_empty',
          attachmentBytes: 0,
          errorMessage: message,
        });
        if (job.scheduleId) {
          await reportEmailStore.updateScheduleRunOutcome(job.scheduleId, {
            lastStatus: 'skipped_empty',
            lastError: message,
          });
        }
        return;
      }

      const sender = this.getSenderAddress();
      if (!this.isSmtpConfigured() || !sender) {
        const message = 'SMTP mail server is not configured on this server.';
        await reportEmailStore.updateDelivery(job.deliveryId, {
          status: 'failed',
          attachmentBytes: report.totalBytes,
          errorMessage: message,
        });
        if (job.scheduleId) {
          await reportEmailStore.updateScheduleRunOutcome(job.scheduleId, {
            lastStatus: 'failed',
            lastError: message,
          });
        }
        return;
      }

      const addressing = this.buildPrivacyAddressing(sender, job.recipients);
      const result = await this.sendMailFn(this.getSmtpConfig(), {
        from: sender,
        fromName: env.SMTP_FROM_NAME,
        ...addressing,
        subject: report.subject,
        text: report.text,
        html: report.html,
        attachments: report.attachments,
      });

      const sentAt = new Date().toISOString();
      await reportEmailStore.updateDelivery(job.deliveryId, {
        status: 'sent',
        attachmentBytes: report.totalBytes,
        smtpMessageId: result.messageId,
        errorMessage: null,
        sentAt,
      });
      if (job.scheduleId) {
        await reportEmailStore.updateScheduleRunOutcome(job.scheduleId, {
          lastSentAt: sentAt,
          lastStatus: 'sent',
          lastError: null,
        });
      }
      await auditService.log(job.actor, 'REPORT_EMAIL_SENT', {
        deliveryId: job.deliveryId,
        scheduleId: job.scheduleId,
        triggerType: job.triggerType,
        modules: job.modules,
        recipientCount: job.recipients.length,
        attachmentBytes: report.totalBytes,
      });
    } catch (err) {
      const safeMsg = redactSmtpSecrets(
        err instanceof Error ? err.message : 'Report email delivery failed',
        secrets,
      ).slice(0, 500);
      await reportEmailStore.updateDelivery(job.deliveryId, {
        status: 'failed',
        errorMessage: safeMsg,
      });
      if (job.scheduleId) {
        await reportEmailStore.updateScheduleRunOutcome(job.scheduleId, {
          lastStatus: 'failed',
          lastError: safeMsg,
        });
      }
      await auditService.log(job.actor, 'REPORT_EMAIL_FAILED', {
        deliveryId: job.deliveryId,
        scheduleId: job.scheduleId,
        triggerType: job.triggerType,
        error: safeMsg,
      });
    } finally {
      await cleanup();
    }
  }

  async sendTestEmail(
    recipient: string,
    actor: string,
    nowUtc: Date = new Date(),
  ): Promise<ReportEmailDelivery> {
    const sender = this.getSenderAddress();
    if (!this.isSmtpConfigured() || !sender) {
      throw new SmtpNotConfiguredError();
    }

    const deliveryId = crypto.randomUUID();
    const content = buildTestEmailContent(sender, nowUtc);
    const secrets = this.getSecretsForRedaction();

    try {
      const result = await this.sendMailFn(this.getSmtpConfig(), {
        from: sender,
        fromName: env.SMTP_FROM_NAME,
        to: [recipient],
        envelopeTo: [recipient],
        subject: content.subject,
        text: content.text,
        html: content.html,
      });

      const record = await reportEmailStore.createDelivery({
        id: deliveryId,
        scheduleId: null,
        scheduleName: 'SMTP Test Email',
        triggerType: 'test',
        windowStart: nowUtc.toISOString(),
        windowEnd: nowUtc.toISOString(),
        modules: ['oht'],
        windowPreset: '24h',
        format: 'xlsx',
        recipientCount: 1,
        recipientsMasked: [maskEmail(recipient)],
        attachmentBytes: 0,
        status: 'sent',
        errorMessage: null,
        smtpMessageId: result.messageId,
        sentAt: new Date().toISOString(),
      });
      await auditService.log(actor, 'REPORT_EMAIL_TEST_SENT', { deliveryId });
      return record;
    } catch (err) {
      const safeMsg = redactSmtpSecrets(
        err instanceof Error ? err.message : 'SMTP test failed',
        secrets,
      ).slice(0, 500);
      const record = await reportEmailStore.createDelivery({
        id: deliveryId,
        scheduleId: null,
        scheduleName: 'SMTP Test Email',
        triggerType: 'test',
        windowStart: nowUtc.toISOString(),
        windowEnd: nowUtc.toISOString(),
        modules: ['oht'],
        windowPreset: '24h',
        format: 'xlsx',
        recipientCount: 1,
        recipientsMasked: [maskEmail(recipient)],
        attachmentBytes: 0,
        status: 'failed',
        errorMessage: safeMsg,
        smtpMessageId: null,
        sentAt: new Date().toISOString(),
      });
      await auditService.log(actor, 'REPORT_EMAIL_TEST_FAILED', { deliveryId, error: safeMsg });
      return record;
    }
  }

  async runSchedulerTick(nowUtc: Date = new Date()): Promise<void> {
    if (this.tickRunning) return;
    this.tickRunning = true;
    try {
      const settings = await reportEmailStore.getGlobalSettings();
      if (!settings.autoEnabled) return;
      if (!this.isSmtpConfigured()) return;

      const claimed = await reportEmailStore.claimDueSchedules(nowUtc);
      for (const { schedule, skippedMissedWindow } of claimed) {
        if (skippedMissedWindow) {
          const message =
            'Missed scheduled window (>6h overdue); advanced to next run without sending backlog.';
          await reportEmailStore.createDelivery({
            id: crypto.randomUUID(),
            scheduleId: schedule.id,
            scheduleName: schedule.name,
            triggerType: 'auto',
            windowStart: nowUtc.toISOString(),
            windowEnd: nowUtc.toISOString(),
            modules: [...schedule.modules],
            windowPreset: schedule.windowPreset,
            format: schedule.format,
            recipientCount: schedule.recipients.length,
            recipientsMasked: schedule.recipients.map(maskEmail),
            attachmentBytes: 0,
            status: 'skipped_disabled',
            errorMessage: message,
            smtpMessageId: null,
            sentAt: nowUtc.toISOString(),
          });
          await reportEmailStore.updateScheduleRunOutcome(schedule.id, {
            lastStatus: 'skipped_disabled',
            lastError: message,
          });
          continue;
        }
        await this.enqueueScheduleSend(schedule, 'auto', 'scheduler', nowUtc);
      }
    } catch (err) {
      console.warn(
        '[ReportEmail] Scheduler tick warning:',
        redactSmtpSecrets(
          err instanceof Error ? err.message : 'Unknown error',
          this.getSecretsForRedaction(),
        ),
      );
    } finally {
      this.tickRunning = false;
    }
  }

  start(): void {
    if (!env.REPORT_EMAIL_SCHEDULER_ENABLED || this.schedulerTimer) return;
    this.schedulerTimer = setInterval(() => {
      void this.runSchedulerTick();
    }, SCHEDULER_INTERVAL_MS);
    this.schedulerTimer.unref();
  }

  stop(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }
}

export const reportEmailService = new ReportEmailService();
