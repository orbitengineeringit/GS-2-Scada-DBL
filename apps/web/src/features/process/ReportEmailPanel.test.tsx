import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useLayoutEffect: react.useEffect };
});
import {
  OHT_IDS,
  maskEmail,
  type ReportEmailScheduleView,
  type ReportEmailStatusResponse,
} from '@dbl-scada/contracts';
import { ReportHeader } from './ReportControls.js';
import {
  ReportEmailPanelView,
  buildInitialManualDraft,
  buildInitialRuleDraft,
  formatBytes,
  formatCadenceLabel,
  formatCountdown,
  formatIstTimestamp,
  formatMutationError,
  formatWindowLabel,
  getPeakHourDurationHours,
  hasActiveDeliveries,
  isPeakHourRangeValid,
  mergeRecipients,
  parseRecipientTokens,
  validateReportDraft,
  type ReportEmailPanelViewProps,
} from './ReportEmailPanel.js';

const NOW_MS = Date.parse('2026-12-23T06:00:00.000Z');
const UNLOCK_EXPIRES = '2026-12-23T06:14:52.000Z';

const BASE_SCHEDULE: ReportEmailScheduleView = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Morning Package Summary',
  enabled: true,
  recipients: ['ops@example.com', 'chief@example.com'],
  modules: ['intake', 'wtp', 'ips', 'oht'],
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
  lastSentAt: '2026-12-22T02:30:00.000Z',
  lastStatus: 'sent',
  lastError: null,
  nextRunAt: '2026-12-24T02:30:00.000Z',
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
};

const LOCKED_STATUS: ReportEmailStatusResponse = {
  smtpConfigured: true,
  senderAddress: 'noreply.orbitengineeringso@gmail.com',
  lockConfigured: true,
  unlocked: false,
  unlockExpiresAt: null,
  autoEnabled: true,
  maxAttachmentBytes: 18 * 1024 * 1024,
  schedules: [
    {
      ...BASE_SCHEDULE,
      recipients: BASE_SCHEDULE.recipients.map(maskEmail),
    },
  ],
  deliveries: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      scheduleId: BASE_SCHEDULE.id,
      scheduleName: 'Morning Package Summary',
      triggerType: 'auto',
      windowStart: '2026-12-21T02:30:00.000Z',
      windowEnd: '2026-12-22T02:30:00.000Z',
      modules: ['intake', 'wtp', 'ips', 'oht'],
      windowPreset: '24h',
      format: 'both',
      recipientCount: 2,
      recipientsMasked: ['o***@example.com', 'c***@example.com'],
      attachmentBytes: 1_572_864,
      status: 'sent',
      errorMessage: null,
      smtpMessageId: '<msg-1@example.com>',
      sentAt: '2026-12-22T02:30:10.000Z',
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      scheduleId: null,
      scheduleName: 'Night Peak Run',
      triggerType: 'manual',
      windowStart: '2026-12-22T16:30:00.000Z',
      windowEnd: '2026-12-22T22:30:00.000Z',
      modules: ['oht'],
      windowPreset: 'peak_hours',
      format: 'csv',
      recipientCount: 1,
      recipientsMasked: ['o***@example.com'],
      attachmentBytes: 0,
      status: 'queued',
      errorMessage: null,
      smtpMessageId: null,
      sentAt: '2026-12-23T05:59:50.000Z',
    },
  ],
};

function makeViewProps(
  overrides: Partial<ReportEmailPanelViewProps> = {},
): ReportEmailPanelViewProps {
  return {
    open: true,
    onClose: vi.fn(),
    titleId: 'email-reports-test',
    status: LOCKED_STATUS,
    loading: false,
    loadError: null,
    onRetryLoad: vi.fn(),
    activeTab: 'manual',
    onSelectTab: vi.fn(),
    isViewer: false,
    nowMs: NOW_MS,
    toast: null,
    onDismissToast: vi.fn(),
    unlockOpen: false,
    onOpenUnlock: vi.fn(),
    onCancelUnlock: vi.fn(),
    passcodeValue: '',
    onPasscodeChange: vi.fn(),
    unlockBusy: false,
    unlockError: null,
    onSubmitUnlock: vi.fn(),
    onLockNow: vi.fn(),
    lockBusy: false,
    globalBusy: false,
    onToggleGlobalAuto: vi.fn(),
    manualDraft: buildInitialManualDraft(),
    onChangeManualDraft: vi.fn(),
    manualBusy: false,
    testBusy: false,
    onSendManualNow: vi.fn(),
    onSendTestEmail: vi.fn(),
    ruleFormOpen: false,
    ruleDraft: buildInitialRuleDraft(),
    onOpenNewRule: vi.fn(),
    onEditRule: vi.fn(),
    onCancelRuleForm: vi.fn(),
    onChangeRuleDraft: vi.fn(),
    ruleSaveBusy: false,
    onSaveRule: vi.fn(),
    ruleActionBusyId: null,
    deleteConfirmId: null,
    onRequestDeleteRule: vi.fn(),
    onConfirmDeleteRule: vi.fn(),
    onToggleRuleEnabled: vi.fn(),
    onSendRuleNow: vi.fn(),
    onRefreshStatus: vi.fn(),
    refreshing: false,
    ...overrides,
  };
}

function assertCleanClientCopy(html: string) {
  const visibleText = html.replace(/<[^>]+>/g, ' ');
  expect(visibleText).not.toMatch(/\bquality\b/i);
  expect(visibleText).not.toMatch(/\bfeedback\b/i);
  expect(visibleText).not.toMatch(/\b(true|false)\b/i);
}

describe('ReportEmailPanel helpers', () => {
  it('parses, validates, and deduplicates recipients case-insensitively', () => {
    const parsed = parseRecipientTokens(
      'Ops@Example.com, bad-email;\nchief@example.com  ops@example.com  team@dbl.in',
    );
    expect(parsed.valid).toEqual(['ops@example.com', 'chief@example.com', 'team@dbl.in']);
    expect(parsed.invalid).toEqual(['bad-email']);
    expect(parsed.duplicates).toEqual(['ops@example.com']);

    const merged = mergeRecipients(['ops@example.com'], ['OPS@example.com', 'new@example.com']);
    expect(merged.next).toEqual(['ops@example.com', 'new@example.com']);
    expect(merged.droppedOverflow).toBe(0);

    const overflow = mergeRecipients(
      Array.from({ length: 49 }, (_, i) => `u${i}@example.com`),
      ['extra1@example.com', 'extra2@example.com'],
      50,
    );
    expect(overflow.next).toHaveLength(50);
    expect(overflow.droppedOverflow).toBe(1);
  });

  it('supports Peak Hours overnight wrap (22 -> 04) and rejects equal start/end hours', () => {
    expect(isPeakHourRangeValid(6, 10)).toBe(true);
    expect(isPeakHourRangeValid(22, 4)).toBe(true);
    expect(isPeakHourRangeValid(23, 0)).toBe(true);
    expect(isPeakHourRangeValid(8, 8)).toBe(false);

    expect(getPeakHourDurationHours(6, 10)).toBe(4);
    expect(getPeakHourDurationHours(22, 4)).toBe(6);
    expect(getPeakHourDurationHours(8, 8)).toBeNull();

    expect(formatWindowLabel('peak_hours', 22, 4)).toBe('Peak 22:00–04:00 IST (overnight)');
    expect(formatWindowLabel('peak_hours', 6, 10)).toBe('Peak 06:00–10:00 IST');
    expect(formatWindowLabel('peak_hours')).toBe('Peak Hours (IST)');

    const invalidDraft = {
      ...buildInitialManualDraft(),
      recipients: ['ops@example.com'],
      windowPreset: 'peak_hours' as const,
      peakHourStart: 9,
      peakHourEnd: 9,
    };
    expect(validateReportDraft(invalidDraft)).toContain('must be different');

    const overnightDraft = {
      ...invalidDraft,
      peakHourStart: 22,
      peakHourEnd: 4,
    };
    expect(validateReportDraft(overnightDraft)).toBeNull();
  });

  it('formats countdowns, byte sizes, cadences, and active delivery polling flag', () => {
    expect(formatCountdown(UNLOCK_EXPIRES, NOW_MS)).toBe('14m 52s left');
    expect(formatCountdown('2026-12-23T05:59:00.000Z', NOW_MS)).toBe('Expired');
    expect(formatBytes(0)).toBe('—');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1_572_864)).toBe('1.50 MB');
    expect(formatCadenceLabel('daily', '08:00', 1, 1)).toBe('Daily · 08:00 IST');
    expect(formatCadenceLabel('weekly', '07:30', 1, 1)).toBe('Weekly · Mon · 07:30 IST');
    expect(formatCadenceLabel('monthly', '09:15', 1, 15)).toBe('Monthly · Day 15 · 09:15 IST');
    expect(hasActiveDeliveries(LOCKED_STATUS.deliveries)).toBe(true);
    expect(hasActiveDeliveries([LOCKED_STATUS.deliveries[0]])).toBe(false);
    expect(formatIstTimestamp('2026-12-23T19:34:59.000Z')).toBe(
      '24 Dec 2026, 01:04:59 AM IST',
    );
    expect(formatIstTimestamp('2026-09-05T06:30:00.000Z')).toBe(
      '05 Sep 2026, 12:00:00 PM IST',
    );
    expect(formatIstTimestamp(null)).toBe('—');
  });
});

describe('ReportEmailPanelView SSR', () => {
  it('renders locked Automated Rules with masked emails and unlocked with full emails', () => {
    const lockedHtml = renderToStaticMarkup(
      <ReportEmailPanelView {...makeViewProps({ activeTab: 'rules' })} />,
    );
    expect(lockedHtml).toContain('role="dialog"');
    expect(lockedHtml).toContain('aria-modal="true"');
    expect(lockedHtml).toContain('Email Reports');
    expect(lockedHtml).toContain('noreply.orbitengineeringso@gmail.com');
    expect(lockedHtml).toContain('Configured');
    expect(lockedHtml).toContain('Locked');
    expect(lockedHtml).toContain('Unlock');
    expect(lockedHtml).toContain('Auto-Send Every Schedule');
    expect(lockedHtml).toContain('o***@example.com');
    expect(lockedHtml).not.toContain('ops@example.com');
    assertCleanClientCopy(lockedHtml);

    const unlockedHtml = renderToStaticMarkup(
      <ReportEmailPanelView
        {...makeViewProps({
          activeTab: 'rules',
          status: {
            ...LOCKED_STATUS,
            unlocked: true,
            unlockExpiresAt: UNLOCK_EXPIRES,
            schedules: [BASE_SCHEDULE],
          },
        })}
      />,
    );
    expect(unlockedHtml).toContain('Unlocked');
    expect(unlockedHtml).toContain('14m 52s left');
    expect(unlockedHtml).toContain('Lock Now');
    expect(unlockedHtml).toContain('ops@example.com');
    expect(unlockedHtml).toContain('chief@example.com');
    assertCleanClientCopy(unlockedHtml);
  });

  it('shows Lock Not Configured and Setup Needed SMTP banners cleanly without blocking viewing', () => {
    const html = renderToStaticMarkup(
      <ReportEmailPanelView
        {...makeViewProps({
          status: {
            ...LOCKED_STATUS,
            smtpConfigured: false,
            senderAddress: null,
            lockConfigured: false,
          },
        })}
      />,
    );
    expect(html).toContain('Setup Needed');
    expect(html).toContain('Setup Pending');
    expect(html).toContain('Lock Not Configured');
    expect(html).toContain('REPORT_EMAIL_LOCK_HASH');
    expect(html).toContain('SMTP mail server setup is pending');
    assertCleanClientCopy(html);
  });

  it('hides edit and send actions for viewer accounts', () => {
    const html = renderToStaticMarkup(
      <ReportEmailPanelView
        {...makeViewProps({
          activeTab: 'rules',
          isViewer: true,
        })}
      />,
    );
    expect(html).toContain('View-only access');
    expect(html).not.toContain('>Unlock<');
    expect(html).not.toContain('>New Rule<');
    expect(html).not.toContain('>Delete<');
    expect(html).not.toContain('>Send Now<');
    assertCleanClientCopy(html);
  });

  it('renders Manual Send Peak Hours overnight wrap and Delivery Log cleanly', () => {
    const manualHtml = renderToStaticMarkup(
      <ReportEmailPanelView
        {...makeViewProps({
          activeTab: 'manual',
          status: {
            ...LOCKED_STATUS,
            unlocked: true,
            unlockExpiresAt: UNLOCK_EXPIRES,
          },
          manualDraft: {
            ...buildInitialManualDraft(),
            recipients: ['ops@example.com'],
            windowPreset: 'peak_hours',
            peakHourStart: 22,
            peakHourEnd: 4,
          },
        })}
      />,
    );
    expect(manualHtml).toContain('Overnight wrap: 22:00 → 04:00 IST (6h crossing midnight).');
    expect(manualHtml).toContain(`Specific OHTs (Default: All ${OHT_IDS.length})`);
    expect(manualHtml).toContain('Specific IPS (Default: All 10)');
    expect(manualHtml).toContain('Send Email Now');
    expect(manualHtml).toContain('Send Test Email');
    assertCleanClientCopy(manualHtml);

    const logHtml = renderToStaticMarkup(
      <ReportEmailPanelView {...makeViewProps({ activeTab: 'log' })} />,
    );
    expect(logHtml).toContain('Recent Deliveries (2)');
    expect(logHtml).toContain('Auto-refreshing');
    expect(logHtml).toContain('Morning Package Summary');
    expect(logHtml).toContain('Night Peak Run');
    expect(logHtml).toContain('Peak Hours (IST)');
    expect(logHtml).toContain('1.50 MB');
    expect(logHtml).toContain('Sent');
    expect(logHtml).toContain('Queued');
    expect(logHtml).toContain('o***@example.com');
    assertCleanClientCopy(logHtml);
  });

  it('renders ReportHeader Email Reports trigger cleanly and enforces storage/security invariants', () => {
    const headerHtml = renderToStaticMarkup(
      <ReportHeader
        label="Intake"
        onExport={() => {}}
        onOpenEmailReports={() => {}}
      />,
    );
    expect(headerHtml).toContain('Email Reports');
    expect(headerHtml).toContain('Full Historical Query &amp; Export');
    assertCleanClientCopy(headerHtml);

    const srcDir = path.resolve(__dirname);
    const panelSrc = fs.readFileSync(path.join(srcDir, 'ReportEmailPanel.tsx'), 'utf8');
    expect(panelSrc).not.toContain('localStorage');
    expect(panelSrc).not.toContain('sessionStorage');
    expect(panelSrc).not.toContain('useQuery');
    expect(panelSrc).not.toContain('window.confirm');
    expect(panelSrc).not.toContain('dangerously' + 'SetInnerHTML');
    expect(panelSrc).not.toMatch(/\.innerHTML\s*=/);
    expect(panelSrc).toContain("'x-csrf-token'");
    expect(panelSrc).not.toMatch(/\bquality\b/i);
    expect(panelSrc).not.toMatch(/\bfeedback\b/i);

    const handlerNames = [
      'handleLockNow',
      'handleToggleGlobalAuto',
      'handleSendManualNow',
      'handleSendTestEmail',
      'handleSaveRule',
      'handleToggleRuleEnabled',
      'handleSendRuleNow',
      'handleConfirmDeleteRule',
    ];
    for (const name of handlerNames) {
      const start = panelSrc.indexOf(`const ${name} =`);
      expect(start).toBeGreaterThan(-1);
      const nextHandler = panelSrc.indexOf('const handle', start + 1);
      const slice = panelSrc.slice(start, nextHandler > -1 ? nextHandler : panelSrc.length);
      expect(slice).toContain('} catch (err: unknown) {');
      expect(slice).toContain('formatMutationError(');
    }

    expect(formatMutationError(new TypeError('Failed to fetch'), 'Unable to reach server.')).toBe(
      'Unable to reach server.',
    );
    expect(formatMutationError(new Error('Request aborted'), 'Unable to reach server.')).toBe(
      'Unable to reach server. (Request aborted)',
    );
    expect(formatMutationError('unknown', 'Unable to reach server.')).toBe(
      'Unable to reach server.',
    );
  });
});
