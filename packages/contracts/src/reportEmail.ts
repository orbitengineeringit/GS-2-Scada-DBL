import { z } from 'zod';
import { OHT_IDS, OhtIdSchema } from './oht.js';
import { IPS_STATION_IDS, IpsStationIdSchema } from './ips.js';

export const REPORT_EMAIL_MODULES = ['intake', 'wtp', 'ips', 'oht'] as const;
export const ReportEmailModuleSchema = z.enum(REPORT_EMAIL_MODULES);
export type ReportEmailModule = z.infer<typeof ReportEmailModuleSchema>;

export const REPORT_EMAIL_WINDOW_PRESETS = ['24h', '7d', '30d', 'peak_hours'] as const;
export const ReportEmailWindowPresetSchema = z.enum(REPORT_EMAIL_WINDOW_PRESETS);
export type ReportEmailWindowPreset = z.infer<typeof ReportEmailWindowPresetSchema>;

export const REPORT_EMAIL_CADENCES = ['daily', 'weekly', 'monthly'] as const;
export const ReportEmailCadenceSchema = z.enum(REPORT_EMAIL_CADENCES);
export type ReportEmailCadence = z.infer<typeof ReportEmailCadenceSchema>;

export const REPORT_EMAIL_FORMATS = ['xlsx', 'csv', 'both'] as const;
export const ReportEmailFormatSchema = z.enum(REPORT_EMAIL_FORMATS);
export type ReportEmailFormat = z.infer<typeof ReportEmailFormatSchema>;

export const REPORT_EMAIL_TRIGGER_TYPES = ['auto', 'manual', 'test'] as const;
export const ReportEmailTriggerTypeSchema = z.enum(REPORT_EMAIL_TRIGGER_TYPES);
export type ReportEmailTriggerType = z.infer<typeof ReportEmailTriggerTypeSchema>;

export const REPORT_EMAIL_DELIVERY_STATUSES = [
  'sent',
  'failed',
  'queued',
  'sending',
  'skipped_empty',
  'skipped_disabled',
  'too_large',
] as const;
export const ReportEmailDeliveryStatusSchema = z.enum(REPORT_EMAIL_DELIVERY_STATUSES);
export type ReportEmailDeliveryStatus = z.infer<typeof ReportEmailDeliveryStatusSchema>;

export const REPORT_EMAIL_MAX_RECIPIENTS = 50;

export const SendTimeIstSchema = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm in 24-hour IST format');

export const PeakHourSchema = z.number().int().min(0).max(23);

/**
 * Deduplicate email addresses case-insensitively after trimming while preserving first-seen order.
 */
export function dedupeEmails(emails: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of emails) {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

/**
 * Mask an email address for locked UI views and audit records (e.g. `r***@domain.com`).
 */
export function maskEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex <= 0 || atIndex === normalized.length - 1) {
    return '***';
  }
  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

export const ReportEmailRecipientSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email('Valid email address required')
  .refine((val) => !/[\r\n\u0000-\u001f\u007f<>]/.test(val), 'Invalid characters in email address');

export const ReportEmailRecipientsSchema = z
  .array(ReportEmailRecipientSchema)
  .min(1, 'At least one recipient email is required')
  .max(REPORT_EMAIL_MAX_RECIPIENTS, `Maximum ${REPORT_EMAIL_MAX_RECIPIENTS} recipients allowed`)
  .transform(dedupeEmails);

export const ReportEmailModulesSchema = z
  .array(ReportEmailModuleSchema)
  .min(1, 'Select at least one plant module')
  .max(REPORT_EMAIL_MODULES.length)
  .transform((mods) => Array.from(new Set(mods)));

export const ReportEmailOhtIdsSchema = z
  .array(OhtIdSchema)
  .min(1, 'Select at least one OHT or use null for all 19 OHTs')
  .max(OHT_IDS.length)
  .transform((ids) => Array.from(new Set(ids)))
  .nullable();

export const ReportEmailIpsIdsSchema = z
  .array(IpsStationIdSchema)
  .min(1, 'Select at least one IPS station or use null for all 10 IPS stations')
  .max(IPS_STATION_IDS.length)
  .transform((ids) => Array.from(new Set(ids)))
  .nullable();

function validatePeakHours(
  data: {
    windowPreset?: ReportEmailWindowPreset;
    peakHourStart?: number | null;
    peakHourEnd?: number | null;
  },
  ctx: z.RefinementCtx,
): void {
  if (data.windowPreset === 'peak_hours') {
    if (data.peakHourStart === null || data.peakHourStart === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['peakHourStart'],
        message: 'peakHourStart (0-23 IST) is required for peak_hours preset',
      });
    }
    if (data.peakHourEnd === null || data.peakHourEnd === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['peakHourEnd'],
        message: 'peakHourEnd (0-23 IST) is required for peak_hours preset',
      });
    }
    if (
      typeof data.peakHourStart === 'number' &&
      typeof data.peakHourEnd === 'number' &&
      data.peakHourStart === data.peakHourEnd
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['peakHourEnd'],
        message: 'peakHourStart and peakHourEnd must differ for peak_hours preset',
      });
    }
  }
}

const ReportEmailScheduleBaseSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  enabled: z.boolean(),
  recipients: ReportEmailRecipientsSchema,
  modules: ReportEmailModulesSchema,
  ohtIds: ReportEmailOhtIdsSchema,
  ipsIds: ReportEmailIpsIdsSchema,
  windowPreset: ReportEmailWindowPresetSchema,
  peakHourStart: PeakHourSchema.nullable(),
  peakHourEnd: PeakHourSchema.nullable(),
  cadence: ReportEmailCadenceSchema,
  sendTimeIst: SendTimeIstSchema,
  sendDayOfWeek: z.number().int().min(0).max(6),
  sendDayOfMonth: z.number().int().min(1).max(28),
  format: ReportEmailFormatSchema,
  lastSentAt: z.string().datetime().nullable(),
  lastStatus: ReportEmailDeliveryStatusSchema.nullable(),
  lastError: z.string().nullable(),
  nextRunAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const ReportEmailScheduleSchema = ReportEmailScheduleBaseSchema.superRefine(validatePeakHours);
export type ReportEmailSchedule = z.infer<typeof ReportEmailScheduleSchema>;

/**
 * View schema for status payloads where `recipients` are masked (`r***@domain.com`) while locked.
 */
export const ReportEmailScheduleViewSchema = ReportEmailScheduleBaseSchema.extend({
  recipients: z.array(z.string().min(1).max(254)).min(1).max(REPORT_EMAIL_MAX_RECIPIENTS),
}).superRefine(validatePeakHours);
export type ReportEmailScheduleView = z.infer<typeof ReportEmailScheduleViewSchema>;

const CreateReportEmailScheduleBaseSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    enabled: z.boolean().default(true),
    recipients: ReportEmailRecipientsSchema,
    modules: ReportEmailModulesSchema,
    ohtIds: ReportEmailOhtIdsSchema.default(null),
    ipsIds: ReportEmailIpsIdsSchema.default(null),
    windowPreset: ReportEmailWindowPresetSchema,
    peakHourStart: PeakHourSchema.nullable().default(null),
    peakHourEnd: PeakHourSchema.nullable().default(null),
    cadence: ReportEmailCadenceSchema.default('daily'),
    sendTimeIst: SendTimeIstSchema.default('08:00'),
    sendDayOfWeek: z.number().int().min(0).max(6).default(1),
    sendDayOfMonth: z.number().int().min(1).max(28).default(1),
    format: ReportEmailFormatSchema.default('xlsx'),
  })
  .strict();

export const CreateReportEmailScheduleSchema = CreateReportEmailScheduleBaseSchema.superRefine(
  validatePeakHours,
);
export type CreateReportEmailSchedule = z.infer<typeof CreateReportEmailScheduleSchema>;

export const UpdateReportEmailScheduleSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    enabled: z.boolean().optional(),
    recipients: ReportEmailRecipientsSchema.optional(),
    modules: ReportEmailModulesSchema.optional(),
    ohtIds: ReportEmailOhtIdsSchema.optional(),
    ipsIds: ReportEmailIpsIdsSchema.optional(),
    windowPreset: ReportEmailWindowPresetSchema.optional(),
    peakHourStart: PeakHourSchema.nullable().optional(),
    peakHourEnd: PeakHourSchema.nullable().optional(),
    cadence: ReportEmailCadenceSchema.optional(),
    sendTimeIst: SendTimeIstSchema.optional(),
    sendDayOfWeek: z.number().int().min(0).max(6).optional(),
    sendDayOfMonth: z.number().int().min(1).max(28).optional(),
    format: ReportEmailFormatSchema.optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, 'At least one field must be provided for update')
  .superRefine((data, ctx) => {
    if (data.windowPreset === 'peak_hours') {
      if (
        typeof data.peakHourStart === 'number' &&
        typeof data.peakHourEnd === 'number' &&
        data.peakHourStart === data.peakHourEnd
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['peakHourEnd'],
          message: 'peakHourStart and peakHourEnd must differ for peak_hours preset',
        });
      }
    }
  });
export type UpdateReportEmailSchedule = z.infer<typeof UpdateReportEmailScheduleSchema>;

export const ReportEmailManualSendSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    recipients: ReportEmailRecipientsSchema,
    modules: ReportEmailModulesSchema,
    ohtIds: ReportEmailOhtIdsSchema.default(null),
    ipsIds: ReportEmailIpsIdsSchema.default(null),
    windowPreset: ReportEmailWindowPresetSchema,
    peakHourStart: PeakHourSchema.nullable().default(null),
    peakHourEnd: PeakHourSchema.nullable().default(null),
    format: ReportEmailFormatSchema.default('xlsx'),
  })
  .strict()
  .superRefine(validatePeakHours);
export type ReportEmailManualSend = z.infer<typeof ReportEmailManualSendSchema>;

export const ReportEmailTestSendSchema = z
  .object({
    recipient: ReportEmailRecipientSchema,
  })
  .strict();
export type ReportEmailTestSend = z.infer<typeof ReportEmailTestSendSchema>;

export const ReportEmailUnlockSchema = z
  .object({
    passcode: z.string().min(4).max(128),
  })
  .strict();
export type ReportEmailUnlock = z.infer<typeof ReportEmailUnlockSchema>;

export const ReportEmailGlobalSettingsSchema = z
  .object({
    autoEnabled: z.boolean(),
  })
  .strict();
export type ReportEmailGlobalSettings = z.infer<typeof ReportEmailGlobalSettingsSchema>;

export const ReportEmailDeliverySchema = z.object({
  id: z.string().uuid(),
  scheduleId: z.string().uuid().nullable(),
  scheduleName: z.string().min(1).max(120),
  triggerType: ReportEmailTriggerTypeSchema,
  windowStart: z.string().datetime(),
  windowEnd: z.string().datetime(),
  modules: z.array(ReportEmailModuleSchema),
  windowPreset: ReportEmailWindowPresetSchema,
  format: ReportEmailFormatSchema,
  recipientCount: z.number().int().nonnegative(),
  recipientsMasked: z.array(z.string()),
  attachmentBytes: z.number().int().nonnegative(),
  status: ReportEmailDeliveryStatusSchema,
  errorMessage: z.string().nullable(),
  smtpMessageId: z.string().nullable(),
  sentAt: z.string().datetime(),
});
export type ReportEmailDelivery = z.infer<typeof ReportEmailDeliverySchema>;

export const ReportEmailStatusResponseSchema = z.object({
  smtpConfigured: z.boolean(),
  senderAddress: z.string().nullable(),
  lockConfigured: z.boolean(),
  unlocked: z.boolean(),
  unlockExpiresAt: z.string().datetime().nullable(),
  autoEnabled: z.boolean(),
  maxAttachmentBytes: z.number().int().positive(),
  schedules: z.array(ReportEmailScheduleViewSchema),
  deliveries: z.array(ReportEmailDeliverySchema),
});
export type ReportEmailStatusResponse = z.infer<typeof ReportEmailStatusResponseSchema>;
