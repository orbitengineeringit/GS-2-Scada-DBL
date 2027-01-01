import { describe, it, expect } from 'vitest';
import {
  CreateReportEmailScheduleSchema,
  UpdateReportEmailScheduleSchema,
  ReportEmailManualSendSchema,
  ReportEmailStatusResponseSchema,
  ReportEmailUnlockSchema,
  dedupeEmails,
  maskEmail,
  REPORT_EMAIL_MODULES,
} from './reportEmail.js';

describe('Report Email Contracts', () => {
  it('masks email addresses safely for locked views', () => {
    expect(maskEmail('rahul.sharma@example.com')).toBe('r***@example.com');
    expect(maskEmail('  A@Domain.IN  ')).toBe('a***@domain.in');
    expect(maskEmail('invalid-email')).toBe('***');
    expect(maskEmail('@domain.com')).toBe('***');
  });

  it('deduplicates emails case-insensitively while preserving order', () => {
    expect(
      dedupeEmails([' Ops@Example.com ', 'admin@orbit.in', 'ops@example.com', 'ADMIN@orbit.in']),
    ).toEqual(['ops@example.com', 'admin@orbit.in']);
  });

  it('validates schedule creation across 1..4 modules and peak_hours constraints', () => {
    const singleMod = CreateReportEmailScheduleSchema.parse({
      name: 'Daily OHT Summary',
      recipients: ['Ops@Example.com', 'ops@example.com', 'lead@example.com'],
      modules: ['oht', 'oht'],
      windowPreset: '24h',
    });
    expect(singleMod.recipients).toEqual(['ops@example.com', 'lead@example.com']);
    expect(singleMod.modules).toEqual(['oht']);
    expect(singleMod.ohtIds).toBeNull();
    expect(singleMod.ipsIds).toBeNull();
    expect(singleMod.cadence).toBe('daily');
    expect(singleMod.sendTimeIst).toBe('08:00');
    expect(singleMod.sendDayOfWeek).toBe(1);
    expect(singleMod.sendDayOfMonth).toBe(1);
    expect(singleMod.format).toBe('xlsx');

    const allMods = CreateReportEmailScheduleSchema.parse({
      name: 'Overnight Peak Bundle',
      recipients: ['mgr@example.com'],
      modules: [...REPORT_EMAIL_MODULES],
      ohtIds: ['OHT-01', 'OHT-15', 'OHT-19', 'OHT-23', 'OHT-24', 'OHT-25', 'OHT-26', 'OHT-27', 'OHT-28', 'OHT-29', 'OHT-30', 'OHT-31', 'OHT-32', 'OHT-33', 'OHT-34', 'OHT-35', 'OHT-36', 'OHT-37'],
      ipsIds: ['IPS-01', 'IPS-07.1'],
      windowPreset: 'peak_hours',
      peakHourStart: 22,
      peakHourEnd: 4,
      cadence: 'weekly',
      sendTimeIst: '06:30',
      sendDayOfWeek: 0,
      format: 'both',
    });
    expect(allMods.modules).toHaveLength(4);
    expect(allMods.peakHourStart).toBe(22);
    expect(allMods.peakHourEnd).toBe(4);

    // Same start/end hour rejected
    expect(() =>
      CreateReportEmailScheduleSchema.parse({
        name: 'Bad Peak',
        recipients: ['a@example.com'],
        modules: ['intake'],
        windowPreset: 'peak_hours',
        peakHourStart: 6,
        peakHourEnd: 6,
      }),
    ).toThrow();

    // Missing peak hours rejected
    expect(() =>
      CreateReportEmailScheduleSchema.parse({
        name: 'Missing Peak',
        recipients: ['a@example.com'],
        modules: ['wtp'],
        windowPreset: 'peak_hours',
      }),
    ).toThrow();

    // Day of month 29 rejected (safe Feb ceiling is 28)
    expect(() =>
      CreateReportEmailScheduleSchema.parse({
        name: 'Bad Monthly',
        recipients: ['a@example.com'],
        modules: ['oht'],
        windowPreset: '30d',
        cadence: 'monthly',
        sendDayOfMonth: 29,
      }),
    ).toThrow();

    // Dynamic OHT-38 / OHT-318 accepted; malformed OHT IDs rejected
    expect(
      CreateReportEmailScheduleSchema.parse({
        name: 'Dynamic OHTs',
        recipients: ['a@example.com'],
        modules: ['oht'],
        ohtIds: ['OHT-38', 'OHT-318'],
        windowPreset: '24h',
      }).ohtIds,
    ).toEqual(['OHT-38', 'OHT-318']);

    expect(() =>
      CreateReportEmailScheduleSchema.parse({
        name: 'Bad OHT',
        recipients: ['a@example.com'],
        modules: ['oht'],
        ohtIds: ['OHT-00'],
        windowPreset: '24h',
      }),
    ).toThrow();
    expect(() =>
      CreateReportEmailScheduleSchema.parse({
        name: 'Bad OHT Alpha',
        recipients: ['a@example.com'],
        modules: ['oht'],
        ohtIds: ['OHT-XYZ'],
        windowPreset: '24h',
      }),
    ).toThrow();

    // CRLF injection in email rejected
    expect(() =>
      CreateReportEmailScheduleSchema.parse({
        name: 'Inject',
        recipients: ['a@example.com\r\nBcc:evil@example.com'],
        modules: ['oht'],
        windowPreset: '24h',
      }),
    ).toThrow();
  });

  it('validates partial updates, manual send, unlock, and masked status view', () => {
    expect(() => UpdateReportEmailScheduleSchema.parse({})).toThrow();
    expect(UpdateReportEmailScheduleSchema.parse({ enabled: false })).toEqual({ enabled: false });

    const manual = ReportEmailManualSendSchema.parse({
      recipients: ['client@example.com'],
      modules: ['intake', 'ips'],
      ipsIds: ['IPS-04'],
      windowPreset: '7d',
      format: 'csv',
    });
    expect(manual.format).toBe('csv');

    expect(ReportEmailUnlockSchema.parse({ passcode: 'test-pass-1234' }).passcode).toBe(
      'test-pass-1234',
    );
    expect(() => ReportEmailUnlockSchema.parse({ passcode: '12' })).toThrow();

    const status = ReportEmailStatusResponseSchema.parse({
      smtpConfigured: false,
      senderAddress: null,
      lockConfigured: false,
      unlocked: false,
      unlockExpiresAt: null,
      autoEnabled: false,
      maxAttachmentBytes: 18874368,
      schedules: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          name: 'Morning Report',
          enabled: true,
          recipients: ['r***@example.com'],
          modules: ['oht'],
          ohtIds: null,
          ipsIds: null,
          windowPreset: '24h',
          peakHourStart: null,
          peakHourEnd: null,
          cadence: 'daily',
          sendTimeIst: '08:00',
          sendDayOfWeek: 1,
          sendDayOfMonth: 1,
          format: 'xlsx',
          lastSentAt: null,
          lastStatus: null,
          lastError: null,
          nextRunAt: '2026-12-24T02:30:00.000Z',
          createdAt: '2026-12-23T06:00:00.000Z',
          updatedAt: '2026-12-23T06:00:00.000Z',
        },
      ],
      deliveries: [],
    });
    expect(status.schedules[0].recipients).toEqual(['r***@example.com']);
  });
});
