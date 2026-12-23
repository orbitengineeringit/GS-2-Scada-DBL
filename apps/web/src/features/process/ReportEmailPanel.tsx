import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  History,
  Lock,
  LockOpen,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  CONFIGURED_OHTS,
  IPS_STATION_IDS,
  OHT_IDS,
  REPORT_EMAIL_CADENCES,
  REPORT_EMAIL_FORMATS,
  REPORT_EMAIL_MAX_RECIPIENTS,
  REPORT_EMAIL_MODULES,
  REPORT_EMAIL_WINDOW_PRESETS,
  ReportEmailRecipientSchema,
  ReportEmailStatusResponseSchema,
  dedupeEmails,
  getIpsStationMeta,
  type IpsStationId,
  type OhtId,
  type ReportEmailCadence,
  type ReportEmailDelivery,
  type ReportEmailDeliveryStatus,
  type ReportEmailFormat,
  type ReportEmailModule,
  type ReportEmailScheduleView,
  type ReportEmailStatusResponse,
  type ReportEmailTriggerType,
  type ReportEmailWindowPreset,
} from '@dbl-scada/contracts';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { useAuth } from '../../context/AuthContext.js';
import { apiFetch } from '../../lib/apiFetch.js';

export type ReportEmailTab = 'manual' | 'rules' | 'log';

export interface ReportDraftFields {
  name: string;
  recipients: string[];
  modules: ReportEmailModule[];
  ohtIds: OhtId[] | null;
  ipsIds: IpsStationId[] | null;
  windowPreset: ReportEmailWindowPreset;
  peakHourStart: number;
  peakHourEnd: number;
  format: ReportEmailFormat;
}

export interface ScheduleDraftFields extends ReportDraftFields {
  id: string | null;
  enabled: boolean;
  cadence: ReportEmailCadence;
  sendTimeIst: string;
  sendDayOfWeek: number;
  sendDayOfMonth: number;
}

export interface EmailToastMessage {
  tone: 'success' | 'error' | 'info';
  text: string;
}

const MODULE_LABELS: Record<ReportEmailModule, string> = {
  intake: 'Intake',
  wtp: 'WTP',
  ips: 'IPS',
  oht: 'OHT',
};

const WINDOW_LABELS: Record<ReportEmailWindowPreset, string> = {
  '24h': 'Daily (24 Hours)',
  peak_hours: 'Peak Hours (IST)',
  '7d': '1 Week (7 Days)',
  '30d': '1 Month (30 Days)',
};

const FORMAT_LABELS: Record<ReportEmailFormat, string> = {
  xlsx: 'Excel (.xlsx)',
  csv: 'CSV (.csv)',
  both: 'Both (.xlsx + .csv)',
};

const FORMAT_SHORT_LABELS: Record<ReportEmailFormat, string> = {
  xlsx: 'XLSX',
  csv: 'CSV',
  both: 'XLSX + CSV',
};

const CADENCE_LABELS: Record<ReportEmailCadence, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

const DAY_OF_WEEK_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DAY_OF_WEEK_FULL_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const TRIGGER_LABELS: Record<ReportEmailTriggerType, string> = {
  auto: 'Auto',
  manual: 'Manual',
  test: 'Test',
};

const HOURS_IST = Array.from({ length: 24 }, (_, idx) => idx);
const DAYS_OF_MONTH = Array.from({ length: 28 }, (_, idx) => idx + 1);
const ALL_OHT_SITE_BY_ID = new Map<OhtId, string>(
  CONFIGURED_OHTS.map((oht) => [oht.id, oht.siteLabel]),
);
const IST_DATE_TIME_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function parseRecipientTokens(raw: string): {
  valid: string[];
  invalid: string[];
  duplicates: string[];
} {
  const parts = raw
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
  const valid: string[] = [];
  const invalid: string[] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();

  for (const part of parts) {
    const parsed = ReportEmailRecipientSchema.safeParse(part);
    if (!parsed.success) {
      invalid.push(part);
      continue;
    }
    if (seen.has(parsed.data)) {
      duplicates.push(parsed.data);
      continue;
    }
    seen.add(parsed.data);
    valid.push(parsed.data);
  }
  return { valid, invalid, duplicates };
}

export function mergeRecipients(
  existing: readonly string[],
  incoming: readonly string[],
  max: number = REPORT_EMAIL_MAX_RECIPIENTS,
): { next: string[]; droppedOverflow: number } {
  const combined = dedupeEmails([...existing, ...incoming]);
  if (combined.length <= max) {
    return { next: combined, droppedOverflow: 0 };
  }
  return {
    next: combined.slice(0, max),
    droppedOverflow: combined.length - max,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatHourIst(hour: number | null | undefined): string {
  if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    return '--:00';
  }
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatIstTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '—';
  return `${IST_DATE_TIME_FMT.format(new Date(parsed))} IST`;
}

export function formatCountdown(unlockExpiresAt: string | null, nowMs: number): string {
  if (!unlockExpiresAt) return 'Locked';
  const expiresMs = Date.parse(unlockExpiresAt);
  if (!Number.isFinite(expiresMs)) return 'Locked';
  const remainingSec = Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
  if (remainingSec <= 0) return 'Expired';
  const minutes = Math.floor(remainingSec / 60);
  const seconds = remainingSec % 60;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s left`;
}

export function isPeakHourRangeValid(start: number, end: number): boolean {
  return (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    start <= 23 &&
    end >= 0 &&
    end <= 23 &&
    start !== end
  );
}

export function getPeakHourDurationHours(start: number, end: number): number | null {
  if (!isPeakHourRangeValid(start, end)) return null;
  return end > start ? end - start : 24 - start + end;
}

export function formatWindowLabel(
  preset: ReportEmailWindowPreset,
  peakHourStart?: number | null,
  peakHourEnd?: number | null,
): string {
  if (preset === '24h') return '24h';
  if (preset === '7d') return '7d';
  if (preset === '30d') return '30d';
  if (
    typeof peakHourStart !== 'number' ||
    !Number.isInteger(peakHourStart) ||
    typeof peakHourEnd !== 'number' ||
    !Number.isInteger(peakHourEnd)
  ) {
    return 'Peak Hours (IST)';
  }
  const start = formatHourIst(peakHourStart);
  const end = formatHourIst(peakHourEnd);
  const wraps = peakHourStart > peakHourEnd;
  return wraps ? `Peak ${start}–${end} IST (overnight)` : `Peak ${start}–${end} IST`;
}

export function formatCadenceLabel(
  cadence: ReportEmailCadence,
  sendTimeIst: string,
  sendDayOfWeek: number,
  sendDayOfMonth: number,
): string {
  if (cadence === 'daily') return `Daily · ${sendTimeIst} IST`;
  if (cadence === 'weekly') {
    const day = DAY_OF_WEEK_LABELS[sendDayOfWeek] ?? 'Mon';
    return `Weekly · ${day} · ${sendTimeIst} IST`;
  }
  return `Monthly · Day ${sendDayOfMonth} · ${sendTimeIst} IST`;
}

export function formatFormatLabel(format: ReportEmailFormat): string {
  return FORMAT_LABELS[format];
}

export function formatTriggerLabel(trigger: ReportEmailTriggerType): string {
  return TRIGGER_LABELS[trigger];
}

export function hasActiveDeliveries(deliveries: readonly ReportEmailDelivery[]): boolean {
  return deliveries.some((row) => row.status === 'queued' || row.status === 'sending');
}

export function getDeliveryStatusMeta(status: ReportEmailDeliveryStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'sent':
      return {
        label: 'Sent',
        badgeClass:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
      };
    case 'queued':
      return {
        label: 'Queued',
        badgeClass:
          'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70',
      };
    case 'sending':
      return {
        label: 'Sending',
        badgeClass:
          'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
      };
    case 'failed':
      return {
        label: 'Failed',
        badgeClass:
          'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
      };
    case 'too_large':
      return {
        label: 'Too Large',
        badgeClass:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
      };
    case 'skipped_empty':
      return {
        label: 'Skipped',
        badgeClass:
          'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
    case 'skipped_disabled':
      return {
        label: 'Skipped',
        badgeClass:
          'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
  }
}

export function buildInitialManualDraft(): ReportDraftFields {
  return {
    name: '',
    recipients: [],
    modules: ['intake', 'wtp', 'ips', 'oht'],
    ohtIds: null,
    ipsIds: null,
    windowPreset: '24h',
    peakHourStart: 6,
    peakHourEnd: 10,
    format: 'xlsx',
  };
}

export function buildInitialRuleDraft(): ScheduleDraftFields {
  return {
    id: null,
    name: '',
    enabled: true,
    recipients: [],
    modules: ['intake', 'wtp', 'ips', 'oht'],
    ohtIds: null,
    ipsIds: null,
    windowPreset: '24h',
    peakHourStart: 6,
    peakHourEnd: 10,
    cadence: 'daily',
    sendTimeIst: '08:00',
    sendDayOfWeek: 1,
    sendDayOfMonth: 1,
    format: 'xlsx',
  };
}

export function ruleToDraft(rule: ReportEmailScheduleView): ScheduleDraftFields {
  return {
    id: rule.id,
    name: rule.name,
    enabled: rule.enabled,
    recipients: [...rule.recipients],
    modules: [...rule.modules],
    ohtIds: rule.ohtIds ? [...rule.ohtIds] : null,
    ipsIds: rule.ipsIds ? [...rule.ipsIds] : null,
    windowPreset: rule.windowPreset,
    peakHourStart: rule.peakHourStart ?? 6,
    peakHourEnd: rule.peakHourEnd ?? 10,
    cadence: rule.cadence,
    sendTimeIst: rule.sendTimeIst,
    sendDayOfWeek: rule.sendDayOfWeek,
    sendDayOfMonth: rule.sendDayOfMonth,
    format: rule.format,
  };
}

export function validateReportDraft(
  draft: ReportDraftFields,
  options?: { requireName?: boolean; sendTimeIst?: string },
): string | null {
  if (options?.requireName && draft.name.trim().length === 0) {
    return 'Enter a rule name.';
  }
  if (draft.recipients.length === 0) {
    return 'Add at least one valid recipient email address.';
  }
  if (draft.recipients.length > REPORT_EMAIL_MAX_RECIPIENTS) {
    return `Maximum ${REPORT_EMAIL_MAX_RECIPIENTS} recipients allowed.`;
  }
  if (draft.modules.length === 0) {
    return 'Select at least one plant module.';
  }
  if (
    draft.windowPreset === 'peak_hours' &&
    !isPeakHourRangeValid(draft.peakHourStart, draft.peakHourEnd)
  ) {
    return 'Peak Hours start and end hours must be different.';
  }
  if (
    options?.sendTimeIst !== undefined &&
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(options.sendTimeIst)
  ) {
    return 'Enter a valid send time (HH:mm IST).';
  }
  return null;
}

function summarizeOhtSubset(ohtIds: OhtId[] | null): string {
  if (!ohtIds) return `All ${OHT_IDS.length} OHTs`;
  return `${ohtIds.length} OHT${ohtIds.length === 1 ? '' : 's'}`;
}

function summarizeIpsSubset(ipsIds: IpsStationId[] | null): string {
  if (!ipsIds) return `All ${IPS_STATION_IDS.length} IPS`;
  return `${ipsIds.length} IPS`;
}

function extractApiErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    if (typeof rec.message === 'string' && rec.message.trim().length > 0) {
      return rec.message;
    }
    if (typeof rec.errorMessage === 'string' && rec.errorMessage.trim().length > 0) {
      return rec.errorMessage;
    }
  }
  return fallback;
}

export function formatMutationError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.name !== 'TypeError') {
    const message = err.message.trim();
    if (message.length > 0) {
      return `${fallback} (${message})`;
    }
  }
  return fallback;
}

function RecipientChipInput({
  inputId,
  recipients,
  onChange,
  disabled,
  placeholder,
}: {
  inputId: string;
  recipients: string[];
  onChange: (next: string[]) => void;
  disabled: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  const commitRaw = useCallback(
    (raw: string, keepInvalidText: boolean) => {
      const { valid, invalid } = parseRecipientTokens(raw);
      if (valid.length > 0) {
        const { next, droppedOverflow } = mergeRecipients(recipients, valid);
        onChange(next);
        if (droppedOverflow > 0) {
          setInputError(`Maximum ${REPORT_EMAIL_MAX_RECIPIENTS} recipients allowed.`);
        } else if (invalid.length > 0) {
          setInputError(`Skipped invalid address: ${invalid.slice(0, 3).join(', ')}`);
        } else {
          setInputError(null);
        }
      } else if (invalid.length > 0) {
        setInputError(`Invalid email address: ${invalid.slice(0, 3).join(', ')}`);
      }
      if (keepInvalidText && invalid.length > 0 && valid.length === 0) {
        setText(raw);
      } else if (invalid.length > 0 && valid.length > 0) {
        setText('');
      } else {
        setText('');
      }
    },
    [onChange, recipients],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      if (text.trim().length > 0) {
        e.preventDefault();
        commitRaw(text, true);
      }
    } else if (e.key === 'Backspace' && text.length === 0 && recipients.length > 0 && !disabled) {
      onChange(recipients.slice(0, -1));
      setInputError(null);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && /[\s,;]/.test(pasted)) {
      e.preventDefault();
      commitRaw(pasted, false);
    }
  };

  return (
    <div className="space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-bold text-slate-700 dark:text-slate-200">
          Recipients
        </label>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          {recipients.length}/{REPORT_EMAIL_MAX_RECIPIENTS}
        </span>
      </div>

      <div
        className={`rounded-xl border p-2 transition-colors min-w-0 ${
          disabled
            ? 'bg-slate-100/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-75'
            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20'
        }`}
      >
        {recipients.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {recipients.map((email) => (
              <span
                key={email}
                className="inline-flex items-center gap-1 max-w-full rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 pl-2.5 pr-1 py-1 text-xs font-medium text-blue-800 dark:text-sky-200"
              >
                <span className="truncate break-all">{email}</span>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onChange(recipients.filter((r) => r !== email))}
                    aria-label={`Remove ${email}`}
                    className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-600 dark:text-sky-300 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 min-w-0">
          <input
            id={inputId}
            type="text"
            inputMode="email"
            autoComplete="off"
            disabled={disabled}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (inputError) setInputError(null);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onBlur={() => {
              if (text.trim().length > 0 && !disabled) {
                commitRaw(text, true);
              }
            }}
            placeholder={
              placeholder ?? 'Type or paste emails (comma, space, or newline separated)'
            }
            className="flex-1 min-w-0 min-h-[40px] bg-transparent px-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
          />
          {!disabled && text.trim().length > 0 && (
            <button
              type="button"
              onClick={() => commitRaw(text, true)}
              className="min-h-[40px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Add
            </button>
          )}
        </div>
      </div>

      {inputError ? (
        <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {inputError}
        </p>
      ) : (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Press Enter or paste multiple addresses; duplicates are removed automatically.
        </p>
      )}
    </div>
  );
}

function ReportScopeFields({
  idPrefix,
  draft,
  onChange,
  disabled,
  maxAttachmentBytes,
}: {
  idPrefix: string;
  draft: ReportDraftFields;
  onChange: (patch: Partial<ReportDraftFields>) => void;
  disabled: boolean;
  maxAttachmentBytes?: number;
}) {
  const [ohtPickerOpen, setOhtPickerOpen] = useState(draft.ohtIds !== null);
  const [ipsPickerOpen, setIpsPickerOpen] = useState(draft.ipsIds !== null);

  const toggleModule = (mod: ReportEmailModule) => {
    const exists = draft.modules.includes(mod);
    const next = exists ? draft.modules.filter((m) => m !== mod) : [...draft.modules, mod];
    onChange({
      modules: next,
      ...(mod === 'oht' && exists ? { ohtIds: null } : {}),
      ...(mod === 'ips' && exists ? { ipsIds: null } : {}),
    });
  };

  const toggleOht = (id: OhtId) => {
    const current = draft.ohtIds ? [...draft.ohtIds] : [];
    const exists = current.includes(id);
    const next = exists ? current.filter((item) => item !== id) : [...current, id];
    onChange({ ohtIds: next.length === 0 || next.length === OHT_IDS.length ? null : next });
  };

  const toggleIps = (id: IpsStationId) => {
    const current = draft.ipsIds ? [...draft.ipsIds] : [];
    const exists = current.includes(id);
    const next = exists ? current.filter((item) => item !== id) : [...current, id];
    onChange({
      ipsIds: next.length === 0 || next.length === IPS_STATION_IDS.length ? null : next,
    });
  };

  const peakDuration = getPeakHourDurationHours(draft.peakHourStart, draft.peakHourEnd);
  const peakInvalid =
    draft.windowPreset === 'peak_hours' &&
    !isPeakHourRangeValid(draft.peakHourStart, draft.peakHourEnd);
  const peakOvernight =
    draft.windowPreset === 'peak_hours' &&
    !peakInvalid &&
    draft.peakHourStart > draft.peakHourEnd;
  const maxMb =
    typeof maxAttachmentBytes === 'number' && maxAttachmentBytes > 0
      ? Math.round(maxAttachmentBytes / (1024 * 1024))
      : 18;

  return (
    <div className="space-y-4 min-w-0">
      {/* Modules multi-select */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Plant Modules
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ modules: [...REPORT_EMAIL_MODULES] })}
            className="min-h-[36px] px-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-50 cursor-pointer"
          >
            All 4
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {REPORT_EMAIL_MODULES.map((mod) => {
            const active = draft.modules.includes(mod);
            return (
              <button
                key={mod}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => toggleModule(mod)}
                className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                <span>{MODULE_LABELS[mod]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional OHT Subset Picker */}
      {draft.modules.includes('oht') && (
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 overflow-hidden">
          <button
            type="button"
            disabled={disabled}
            aria-expanded={ohtPickerOpen}
            onClick={() => setOhtPickerOpen((prev) => !prev)}
            className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer disabled:opacity-60"
          >
            <span className="truncate">
              Specific OHTs (Default: All {OHT_IDS.length})
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-mono text-blue-700 dark:text-sky-300">
              <span>{summarizeOhtSubset(draft.ohtIds)}</span>
              {ohtPickerOpen ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </button>

          {ohtPickerOpen && (
            <div className="p-3 pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Leave empty or select All to include all {OHT_IDS.length} OHTs.
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ ohtIds: null })}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  All {OHT_IDS.length} OHTs
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto overscroll-contain pr-1">
                {OHT_IDS.map((id) => {
                  const selected = draft.ohtIds?.includes(id) ?? false;
                  const site = ALL_OHT_SITE_BY_ID.get(id) ?? id;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      onClick={() => toggleOht(id)}
                      className={`min-h-[40px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left text-[11px] transition-colors cursor-pointer disabled:opacity-50 ${
                        selected
                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <span className="font-mono shrink-0">{id}</span>
                      <span className="truncate opacity-85">{site}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Optional IPS Subset Picker */}
      {draft.modules.includes('ips') && (
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 overflow-hidden">
          <button
            type="button"
            disabled={disabled}
            aria-expanded={ipsPickerOpen}
            onClick={() => setIpsPickerOpen((prev) => !prev)}
            className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer disabled:opacity-60"
          >
            <span className="truncate">
              Specific IPS (Default: All {IPS_STATION_IDS.length})
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-mono text-blue-700 dark:text-sky-300">
              <span>{summarizeIpsSubset(draft.ipsIds)}</span>
              {ipsPickerOpen ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </button>

          {ipsPickerOpen && (
            <div className="p-3 pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Leave empty or select All to include all {IPS_STATION_IDS.length} IPS stations.
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ ipsIds: null })}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  All {IPS_STATION_IDS.length} IPS
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto overscroll-contain pr-1">
                {IPS_STATION_IDS.map((id) => {
                  const selected = draft.ipsIds?.includes(id) ?? false;
                  const meta = getIpsStationMeta(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      onClick={() => toggleIps(id)}
                      className={`min-h-[40px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left text-[11px] transition-colors cursor-pointer disabled:opacity-50 ${
                        selected
                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <span className="font-mono shrink-0">{meta.shortName}</span>
                      <span className="truncate opacity-85">{meta.routeName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Time Window */}
      <div className="space-y-2">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
          Time Window
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {REPORT_EMAIL_WINDOW_PRESETS.map((preset) => {
            const active = draft.windowPreset === preset;
            return (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onChange({ windowPreset: preset })}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 text-blue-800 dark:text-sky-200 shadow-xs'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                }`}
              >
                {WINDOW_LABELS[preset]}
              </button>
            );
          })}
        </div>

        {draft.windowPreset === 'peak_hours' && (
          <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/25 p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0">
                <label
                  htmlFor={`${idPrefix}-peak-start`}
                  className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block"
                >
                  Start Hour (IST)
                </label>
                <ScadaSelect
                  id={`${idPrefix}-peak-start`}
                  disabled={disabled}
                  value={String(draft.peakHourStart)}
                  onChange={(e) => onChange({ peakHourStart: Number(e.target.value) })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  {HOURS_IST.map((hour) => (
                    <option key={hour} value={hour}>
                      {formatHourIst(hour)} IST
                    </option>
                  ))}
                </ScadaSelect>
              </div>

              <div className="space-y-1 min-w-0">
                <label
                  htmlFor={`${idPrefix}-peak-end`}
                  className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block"
                >
                  End Hour (IST)
                </label>
                <ScadaSelect
                  id={`${idPrefix}-peak-end`}
                  disabled={disabled}
                  value={String(draft.peakHourEnd)}
                  onChange={(e) => onChange({ peakHourEnd: Number(e.target.value) })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  {HOURS_IST.map((hour) => (
                    <option key={hour} value={hour}>
                      {formatHourIst(hour)} IST
                    </option>
                  ))}
                </ScadaSelect>
              </div>
            </div>

            {peakInvalid ? (
              <p role="alert" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                Start Hour (IST) and End Hour (IST) must be different.
              </p>
            ) : (
              <p className="text-[11px] font-medium text-blue-800 dark:text-sky-300">
                {peakOvernight
                  ? `Overnight wrap: ${formatHourIst(draft.peakHourStart)} → ${formatHourIst(draft.peakHourEnd)} IST (${peakDuration}h crossing midnight).`
                  : `Daily window: ${formatHourIst(draft.peakHourStart)} → ${formatHourIst(draft.peakHourEnd)} IST (${peakDuration}h).`}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Format */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Attachment Format
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            Max {maxMb} MB per email
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {REPORT_EMAIL_FORMATS.map((fmt) => {
            const active = draft.format === fmt;
            return (
              <button
                key={fmt}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onChange({ format: fmt })}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 text-blue-800 dark:text-sky-200 shadow-xs'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                }`}
              >
                {FORMAT_LABELS[fmt]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function DeliveryStatusBadge({ status }: { status: ReportEmailDeliveryStatus }) {
  const meta = getDeliveryStatusMeta(status);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${meta.badgeClass}`}
    >
      {status === 'sending' || status === 'queued' ? (
        <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
      ) : status === 'sent' ? (
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
      ) : status === 'failed' || status === 'too_large' ? (
        <AlertCircle className="w-3 h-3" aria-hidden="true" />
      ) : null}
      <span>{meta.label}</span>
    </span>
  );
}

export interface ReportEmailPanelViewProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  closeBtnRef?: React.RefObject<HTMLButtonElement>;
  passcodeInputRef?: React.RefObject<HTMLInputElement>;
  status: ReportEmailStatusResponse | null;
  loading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  activeTab: ReportEmailTab;
  onSelectTab: (tab: ReportEmailTab) => void;
  isViewer: boolean;
  nowMs: number;
  toast: EmailToastMessage | null;
  onDismissToast: () => void;

  unlockOpen: boolean;
  onOpenUnlock: () => void;
  onCancelUnlock: () => void;
  passcodeValue: string;
  onPasscodeChange: (val: string) => void;
  unlockBusy: boolean;
  unlockError: string | null;
  onSubmitUnlock: () => void;
  onLockNow: () => void;
  lockBusy: boolean;

  globalBusy: boolean;
  onToggleGlobalAuto: () => void;

  manualDraft: ReportDraftFields;
  onChangeManualDraft: (patch: Partial<ReportDraftFields>) => void;
  manualBusy: boolean;
  testBusy: boolean;
  onSendManualNow: () => void;
  onSendTestEmail: () => void;

  ruleFormOpen: boolean;
  ruleDraft: ScheduleDraftFields;
  onOpenNewRule: () => void;
  onEditRule: (rule: ReportEmailScheduleView) => void;
  onCancelRuleForm: () => void;
  onChangeRuleDraft: (patch: Partial<ScheduleDraftFields>) => void;
  ruleSaveBusy: boolean;
  onSaveRule: () => void;
  ruleActionBusyId: string | null;
  deleteConfirmId: string | null;
  onRequestDeleteRule: (id: string | null) => void;
  onConfirmDeleteRule: (id: string) => void;
  onToggleRuleEnabled: (rule: ReportEmailScheduleView) => void;
  onSendRuleNow: (rule: ReportEmailScheduleView) => void;

  onRefreshStatus: () => void;
  refreshing: boolean;
}

export function ReportEmailPanelView({
  open,
  onClose,
  titleId,
  closeBtnRef,
  passcodeInputRef,
  status,
  loading,
  loadError,
  onRetryLoad,
  activeTab,
  onSelectTab,
  isViewer,
  nowMs,
  toast,
  onDismissToast,
  unlockOpen,
  onOpenUnlock,
  onCancelUnlock,
  passcodeValue,
  onPasscodeChange,
  unlockBusy,
  unlockError,
  onSubmitUnlock,
  onLockNow,
  lockBusy,
  globalBusy,
  onToggleGlobalAuto,
  manualDraft,
  onChangeManualDraft,
  manualBusy,
  testBusy,
  onSendManualNow,
  onSendTestEmail,
  ruleFormOpen,
  ruleDraft,
  onOpenNewRule,
  onEditRule,
  onCancelRuleForm,
  onChangeRuleDraft,
  ruleSaveBusy,
  onSaveRule,
  ruleActionBusyId,
  deleteConfirmId,
  onRequestDeleteRule,
  onConfirmDeleteRule,
  onToggleRuleEnabled,
  onSendRuleNow,
  onRefreshStatus,
  refreshing,
}: ReportEmailPanelViewProps) {
  if (!open) return null;

  const lockConfigured = status?.lockConfigured ?? false;
  const smtpConfigured = status?.smtpConfigured ?? false;
  const unlocked = Boolean(status?.unlocked);
  const canEdit = !isViewer && lockConfigured && unlocked;
  const canSend = canEdit && smtpConfigured;
  const pollingActive = Boolean(status && hasActiveDeliveries(status.deliveries));
  const senderText = status?.senderAddress?.trim() || 'Setup Pending';
  const countdownText = formatCountdown(status?.unlockExpiresAt ?? null, nowMs);
  const manualValidationError = validateReportDraft(manualDraft);
  const ruleValidationError = validateReportDraft(ruleDraft, {
    requireName: true,
    sendTimeIst: ruleDraft.sendTimeIst,
  });
  const tabBaseId = `${titleId}-tab`;
  const panelBaseId = `${titleId}-panel`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-4xl min-w-0 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {/* Sticky Modal Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-950 dark:to-slate-800 border border-blue-200/70 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-sky-300 shrink-0">
                <Mail className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h2
                    id={titleId}
                    className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight"
                  >
                    Email Reports
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      smtpConfigured
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        smtpConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{smtpConfigured ? 'Configured' : 'Setup Needed'}</span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 max-w-full rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 px-2 py-0.5 text-[11px] font-mono text-slate-700 dark:text-slate-300 truncate">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">From:</span>
                    <span className="truncate">{senderText}</span>
                  </span>
                </div>
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close Email Reports modal"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Lock & Global Auto-Send Status Strip */}
          {status && (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 p-2.5 sm:p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Lock Control */}
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {!lockConfigured ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Lock Not Configured</span>
                  </span>
                ) : unlocked ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      <LockOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Unlocked</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span>{countdownText}</span>
                    </span>
                    <button
                      type="button"
                      onClick={onLockNow}
                      disabled={lockBusy}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{lockBusy ? 'Locking…' : 'Lock Now'}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Locked</span>
                    </span>
                    {!isViewer && (
                      <button
                        type="button"
                        onClick={onOpenUnlock}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
                      >
                        <LockOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Unlock</span>
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Global Auto-Email Master Toggle */}
              <div className="flex items-center justify-between md:justify-end gap-3 pt-2 md:pt-0 border-t md:border-t-0 border-slate-200/70 dark:border-slate-700/70 min-w-0">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Auto-Send Every Schedule
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    When OFF, zero automated emails are sent.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={status.autoEnabled}
                  aria-label="Auto-Send Every Schedule"
                  disabled={!canEdit || globalBusy}
                  onClick={onToggleGlobalAuto}
                  className={`min-h-[44px] min-w-[74px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border text-xs font-bold transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                    status.autoEnabled
                      ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      status.autoEnabled ? 'bg-white' : 'bg-slate-500 dark:bg-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{status.autoEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Inline Unlock Passcode Bar */}
          {unlockOpen && lockConfigured && !unlocked && !isViewer && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSubmitUnlock();
              }}
              className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30 p-3 space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label
                  htmlFor={`${titleId}-passcode`}
                  className="text-xs font-bold text-slate-800 dark:text-slate-100 shrink-0"
                >
                  Lock Passcode
                </label>
                <input
                  ref={passcodeInputRef}
                  id={`${titleId}-passcode`}
                  type="password"
                  autoComplete="off"
                  value={passcodeValue}
                  onChange={(e) => onPasscodeChange(e.target.value)}
                  placeholder="Enter passcode to unlock for 15 minutes"
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={unlockBusy || passcodeValue.trim().length < 4}
                    className="flex-1 sm:flex-initial min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {unlockBusy ? 'Verifying…' : 'Submit'}
                  </button>
                  <button
                    type="button"
                    onClick={onCancelUnlock}
                    className="flex-1 sm:flex-initial min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
              {unlockError && (
                <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {unlockError}
                </p>
              )}
            </form>
          )}

          {/* Tab Strip */}
          <div
            role="tablist"
            aria-label="Email report sections"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
          >
            {(
              [
                { id: 'manual', label: 'Manual Send', shortLabel: 'Manual', icon: Send },
                { id: 'rules', label: 'Automated Rules', shortLabel: 'Rules', icon: CalendarClock },
                { id: 'log', label: 'Delivery Log', shortLabel: 'Log', icon: History },
              ] as const
            ).map(({ id, label, shortLabel, icon: Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  id={`${tabBaseId}-${id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  aria-controls={`${panelBaseId}-${id}`}
                  onClick={() => onSelectTab(id)}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer min-w-0 ${
                    selected
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-sky-300 shadow-xs font-bold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline truncate">{label}</span>
                  <span className="sm:hidden truncate">{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-4 sm:p-5 space-y-4">
          {/* Calm Status Banners */}
          {isViewer && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                View-only access. Operator or admin role is required to unlock settings, edit
                schedules, or send emails.
              </span>
            </div>
          )}

          {status && !lockConfigured && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Report email lock passcode is not configured on the server yet (set{' '}
                <code className="font-mono font-semibold">REPORT_EMAIL_LOCK_HASH</code>).
              </span>
            </div>
          )}

          {status && !smtpConfigured && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/60 dark:bg-blue-950/25 text-xs text-blue-900 dark:text-sky-200">
              <Mail className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                SMTP mail server setup is pending. You can review settings and rules now, while
                sending remains paused until server SMTP credentials are configured.
              </span>
            </div>
          )}

          {toast && (
            <div
              role={toast.tone === 'error' ? 'alert' : 'status'}
              className={`flex items-start justify-between gap-2 p-3 rounded-xl border text-xs font-medium ${
                toast.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800/70 dark:text-emerald-200'
                  : toast.tone === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800/70 dark:text-rose-200'
                    : 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950/40 dark:border-blue-800/70 dark:text-sky-200'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={onDismissToast}
                aria-label="Dismiss notification"
                className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {loading && !status ? (
            <div className="space-y-3 py-4" aria-busy="true" aria-label="Loading email report settings">
              <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-28 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : loadError && !status ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={onRetryLoad}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : status ? (
            <>
              {/* TAB 1: Manual Send */}
              {activeTab === 'manual' && (
                <div
                  id={`${panelBaseId}-manual`}
                  role="tabpanel"
                  aria-labelledby={`${tabBaseId}-manual`}
                  className="space-y-5 min-w-0"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`${titleId}-manual-name`}
                      className="text-xs font-bold text-slate-700 dark:text-slate-200 block"
                    >
                      Report Label <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id={`${titleId}-manual-name`}
                      type="text"
                      maxLength={80}
                      disabled={!canEdit}
                      value={manualDraft.name}
                      onChange={(e) => onChangeManualDraft({ name: e.target.value })}
                      placeholder="e.g. Morning Shift Summary"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 disabled:opacity-60"
                    />
                  </div>

                  <RecipientChipInput
                    inputId={`${titleId}-manual-recipients`}
                    recipients={manualDraft.recipients}
                    onChange={(recipients) => onChangeManualDraft({ recipients })}
                    disabled={!canEdit}
                  />

                  <ReportScopeFields
                    idPrefix={`${titleId}-manual`}
                    draft={manualDraft}
                    onChange={onChangeManualDraft}
                    disabled={!canEdit}
                    maxAttachmentBytes={status.maxAttachmentBytes}
                  />

                  {manualDraft.recipients.length > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                      Test email sends to the first recipient:{' '}
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {manualDraft.recipients[0]}
                      </span>
                    </p>
                  )}

                  {!isViewer && lockConfigured && !unlocked && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3 py-2.5">
                      Unlock above with the passcode to edit recipients or send manual/test emails.
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={
                        !canSend || manualDraft.recipients.length === 0 || testBusy || manualBusy
                      }
                      onClick={onSendTestEmail}
                      className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {testBusy ? (
                        <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Mail className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>{testBusy ? 'Sending Test…' : 'Send Test Email'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        !canSend || manualValidationError !== null || manualBusy || testBusy
                      }
                      onClick={onSendManualNow}
                      className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm shadow-blue-600/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {manualBusy ? (
                        <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>{manualBusy ? 'Queuing…' : 'Send Email Now'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: Automated Rules */}
              {activeTab === 'rules' && (
                <div
                  id={`${panelBaseId}-rules`}
                  role="tabpanel"
                  aria-labelledby={`${tabBaseId}-rules`}
                  className="space-y-4 min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Scheduled Report Rules ({status.schedules.length})
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {unlocked
                          ? 'Showing full recipient addresses while unlocked.'
                          : 'Recipient addresses are masked while locked.'}
                      </p>
                    </div>
                    {!isViewer && !ruleFormOpen && (
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={onOpenNewRule}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>New Rule</span>
                      </button>
                    )}
                  </div>

                  {/* New / Edit Rule Form */}
                  {ruleFormOpen && canEdit && (
                    <div className="rounded-2xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/25 dark:bg-blue-950/20 p-4 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {ruleDraft.id ? 'Edit Automated Rule' : 'New Automated Rule'}
                        </h4>
                        <button
                          type="button"
                          onClick={onCancelRuleForm}
                          aria-label="Cancel rule editor"
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
                        <div className="space-y-1.5 min-w-0">
                          <label
                            htmlFor={`${titleId}-rule-name`}
                            className="text-xs font-bold text-slate-700 dark:text-slate-200 block"
                          >
                            Rule Name
                          </label>
                          <input
                            id={`${titleId}-rule-name`}
                            type="text"
                            maxLength={80}
                            value={ruleDraft.name}
                            onChange={(e) => onChangeRuleDraft({ name: e.target.value })}
                            placeholder="e.g. Daily Morning Package Summary"
                            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={ruleDraft.enabled}
                          aria-label="Rule Enabled"
                          onClick={() => onChangeRuleDraft({ enabled: !ruleDraft.enabled })}
                          className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold cursor-pointer ${
                            ruleDraft.enabled
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {ruleDraft.enabled ? 'Enabled · ON' : 'Paused · OFF'}
                        </button>
                      </div>

                      <RecipientChipInput
                        inputId={`${titleId}-rule-recipients`}
                        recipients={ruleDraft.recipients}
                        onChange={(recipients) => onChangeRuleDraft({ recipients })}
                        disabled={false}
                      />

                      <ReportScopeFields
                        key={ruleDraft.id ?? 'new'}
                        idPrefix={`${titleId}-rule`}
                        draft={ruleDraft}
                        onChange={onChangeRuleDraft}
                        disabled={false}
                        maxAttachmentBytes={status.maxAttachmentBytes}
                      />

                      {/* Cadence & IST Send Time */}
                      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 space-y-3">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
                          Schedule Cadence (IST)
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {REPORT_EMAIL_CADENCES.map((cadence) => {
                            const active = ruleDraft.cadence === cadence;
                            return (
                              <button
                                key={cadence}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onChangeRuleDraft({ cadence })}
                                className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                                  active
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {CADENCE_LABELS[cadence]}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1 min-w-0">
                            <label
                              htmlFor={`${titleId}-rule-time`}
                              className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block"
                            >
                              Send Time (IST)
                            </label>
                            <input
                              id={`${titleId}-rule-time`}
                              type="time"
                              value={ruleDraft.sendTimeIst}
                              onChange={(e) => onChangeRuleDraft({ sendTimeIst: e.target.value })}
                              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
                            />
                          </div>

                          {ruleDraft.cadence === 'weekly' && (
                            <div className="space-y-1 min-w-0">
                              <label
                                htmlFor={`${titleId}-rule-dow`}
                                className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block"
                              >
                                Day of Week
                              </label>
                              <ScadaSelect
                                id={`${titleId}-rule-dow`}
                                value={String(ruleDraft.sendDayOfWeek)}
                                onChange={(e) =>
                                  onChangeRuleDraft({ sendDayOfWeek: Number(e.target.value) })
                                }
                                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                              >
                                {DAY_OF_WEEK_FULL_LABELS.map((label, dayIdx) => (
                                  <option key={label} value={dayIdx}>
                                    {label}
                                  </option>
                                ))}
                              </ScadaSelect>
                            </div>
                          )}

                          {ruleDraft.cadence === 'monthly' && (
                            <div className="space-y-1 min-w-0">
                              <label
                                htmlFor={`${titleId}-rule-dom`}
                                className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block"
                              >
                                Day of Month (1–28)
                              </label>
                              <ScadaSelect
                                id={`${titleId}-rule-dom`}
                                value={String(ruleDraft.sendDayOfMonth)}
                                onChange={(e) =>
                                  onChangeRuleDraft({ sendDayOfMonth: Number(e.target.value) })
                                }
                                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                              >
                                {DAYS_OF_MONTH.map((dayNum) => (
                                  <option key={dayNum} value={dayNum}>
                                    Day {dayNum}
                                  </option>
                                ))}
                              </ScadaSelect>
                            </div>
                          )}
                        </div>
                      </div>

                      {ruleValidationError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-rose-600 dark:text-rose-400"
                        >
                          {ruleValidationError}
                        </p>
                      )}

                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={onCancelRuleForm}
                          disabled={ruleSaveBusy}
                          className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={onSaveRule}
                          disabled={ruleSaveBusy || ruleValidationError !== null}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {ruleSaveBusy && (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          )}
                          <span>{ruleDraft.id ? 'Save Changes' : 'Create Rule'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Rules List */}
                  {status.schedules.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 sm:p-8 text-center space-y-1.5">
                      <CalendarClock
                        className="w-7 h-7 mx-auto text-slate-400 dark:text-slate-500"
                        aria-hidden="true"
                      />
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        No automated report rules yet
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Unlock settings and create a Daily, Weekly, or Monthly schedule.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {status.schedules.map((rule) => {
                        const rowBusy = ruleActionBusyId === rule.id;
                        const confirmingDelete = deleteConfirmId === rule.id;
                        return (
                          <article
                            key={rule.id}
                            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3 shadow-xs min-w-0"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2.5">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="text-sm font-bold text-slate-900 dark:text-white break-words">
                                    {rule.name}
                                  </h4>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      rule.enabled
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                                        : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                                    }`}
                                  >
                                    {rule.enabled ? 'ON' : 'OFF'}
                                  </span>
                                </div>
                                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                  {formatCadenceLabel(
                                    rule.cadence,
                                    rule.sendTimeIst,
                                    rule.sendDayOfWeek,
                                    rule.sendDayOfMonth,
                                  )}
                                </div>
                              </div>

                              {!isViewer && (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={rule.enabled}
                                  aria-label={`Toggle ${rule.name}`}
                                  disabled={!canEdit || rowBusy}
                                  onClick={() => onToggleRuleEnabled(rule)}
                                  className={`min-h-[44px] min-w-[66px] px-3 rounded-xl border text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0 ${
                                    rule.enabled
                                      ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                                      : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {rule.enabled ? 'ON' : 'OFF'}
                                </button>
                              )}
                            </div>

                            {/* Badges: Modules, Subsets, Window, Format */}
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {rule.modules.map((mod) => (
                                <span
                                  key={mod}
                                  className="rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 px-2 py-0.5 font-semibold text-blue-700 dark:text-sky-300"
                                >
                                  {MODULE_LABELS[mod]}
                                  {mod === 'oht' && rule.ohtIds
                                    ? ` (${rule.ohtIds.length})`
                                    : mod === 'ips' && rule.ipsIds
                                      ? ` (${rule.ipsIds.length})`
                                      : ''}
                                </span>
                              ))}
                              <span className="rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-medium text-slate-700 dark:text-slate-200">
                                {formatWindowLabel(
                                  rule.windowPreset,
                                  rule.peakHourStart,
                                  rule.peakHourEnd,
                                )}
                              </span>
                              <span className="rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono font-semibold text-slate-700 dark:text-slate-200">
                                {FORMAT_SHORT_LABELS[rule.format]}
                              </span>
                            </div>

                            {/* Recipients & Metadata */}
                            <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                              <div className="break-all">
                                <span className="font-semibold text-slate-500 dark:text-slate-400">
                                  Recipients ({rule.recipients.length}):{' '}
                                </span>
                                <span className="font-mono">{rule.recipients.join(', ')}</span>
                              </div>
                              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400">
                                <span>
                                  Next Run:{' '}
                                  <span className="font-mono text-slate-700 dark:text-slate-200">
                                    {formatIstTimestamp(rule.nextRunAt)}
                                  </span>
                                </span>
                                <span className="inline-flex items-center gap-1.5 flex-wrap">
                                  <span>Last Sent:</span>
                                  <span className="font-mono text-slate-700 dark:text-slate-200">
                                    {formatIstTimestamp(rule.lastSentAt)}
                                  </span>
                                  {rule.lastStatus && (
                                    <DeliveryStatusBadge status={rule.lastStatus} />
                                  )}
                                </span>
                              </div>
                              {rule.lastError && (
                                <p className="text-rose-600 dark:text-rose-400 break-words">
                                  Last error: {rule.lastError}
                                </p>
                              )}
                            </div>

                            {/* Actions */}
                            {!isViewer && (
                              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                <button
                                  type="button"
                                  disabled={!canSend || rowBusy}
                                  onClick={() => onSendRuleNow(rule)}
                                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>Send Now</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={!canEdit || rowBusy}
                                  onClick={() => onEditRule(rule)}
                                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>Edit</span>
                                </button>

                                {confirmingDelete ? (
                                  <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                                    <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                                      Delete this rule?
                                    </span>
                                    <button
                                      type="button"
                                      disabled={rowBusy}
                                      onClick={() => onConfirmDeleteRule(rule.id)}
                                      className="min-h-[44px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      disabled={rowBusy}
                                      onClick={() => onRequestDeleteRule(null)}
                                      className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!canEdit || rowBusy}
                                    onClick={() => onRequestDeleteRule(rule.id)}
                                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 sm:ml-auto rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Delivery Log */}
              {activeTab === 'log' && (
                <div
                  id={`${panelBaseId}-log`}
                  role="tabpanel"
                  aria-labelledby={`${tabBaseId}-log`}
                  className="space-y-3 min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                        <span>Recent Deliveries ({status.deliveries.length})</span>
                        {pollingActive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-sky-300">
                            <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                            <span>Auto-refreshing</span>
                          </span>
                        )}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Recipients remain masked in delivery audit history.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={onRefreshStatus}
                      disabled={refreshing}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${refreshing ? 'animate-spin text-blue-600 dark:text-sky-400' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {status.deliveries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 sm:p-8 text-center space-y-1.5">
                      <History
                        className="w-7 h-7 mx-auto text-slate-400 dark:text-slate-500"
                        aria-hidden="true"
                      />
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        No email deliveries recorded yet
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Manual, test, and automated email sends appear here with live status.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Cards (<640px) */}
                      <div className="sm:hidden space-y-2.5">
                        {status.deliveries.map((row) => (
                          <article
                            key={row.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white break-words">
                                  {row.scheduleName}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                                  {formatIstTimestamp(row.sentAt)}
                                </div>
                              </div>
                              <DeliveryStatusBadge status={row.status} />
                            </div>

                            <div className="flex flex-wrap gap-1.5 text-[11px]">
                              <span className="rounded-md bg-slate-200/70 dark:bg-slate-700 px-1.5 py-0.5 font-semibold text-slate-700 dark:text-slate-200">
                                {formatTriggerLabel(row.triggerType)}
                              </span>
                              <span className="rounded-md bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 font-medium text-blue-700 dark:text-sky-300">
                                {row.modules.map((m) => MODULE_LABELS[m]).join(', ')}
                              </span>
                              <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-600 dark:text-slate-300">
                                {formatWindowLabel(row.windowPreset)}
                              </span>
                              <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-slate-600 dark:text-slate-300">
                                {FORMAT_SHORT_LABELS[row.format]}
                              </span>
                            </div>

                            <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                              <div className="font-mono break-all">
                                {row.recipientsMasked.join(', ')}
                              </div>
                              <div className="font-mono text-slate-500 dark:text-slate-400">
                                Size: {formatBytes(row.attachmentBytes)}
                              </div>
                            </div>

                            {row.errorMessage && (
                              <p className="text-[11px] text-rose-600 dark:text-rose-400 break-words pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                                {row.errorMessage}
                              </p>
                            )}
                          </article>
                        ))}
                      </div>

                      {/* Desktop Table (>=640px) */}
                      <div
                        role="region"
                        aria-label="Email delivery log table"
                        tabIndex={0}
                        className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
                      >
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700">
                            <tr>
                              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                Time (IST)
                              </th>
                              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                Trigger
                              </th>
                              <th scope="col" className="px-3 py-2.5">
                                Rule / Name
                              </th>
                              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                Modules
                              </th>
                              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                Window
                              </th>
                              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                Format
                              </th>
                              <th scope="col" className="px-3 py-2.5">
                                Recipients
                              </th>
                              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                Size
                              </th>
                              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                Status
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {status.deliveries.map((row) => (
                              <tr
                                key={row.id}
                                className="bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                              >
                                <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {formatIstTimestamp(row.sentAt)}
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-200">
                                  {formatTriggerLabel(row.triggerType)}
                                </td>
                                <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white min-w-[140px]">
                                  {row.scheduleName}
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap text-slate-700 dark:text-slate-200">
                                  {row.modules.map((m) => MODULE_LABELS[m]).join(', ')}
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                                  {formatWindowLabel(row.windowPreset)}
                                </td>
                                <td className="px-3 py-2.5 font-mono whitespace-nowrap text-slate-700 dark:text-slate-200">
                                  {FORMAT_SHORT_LABELS[row.format]}
                                </td>
                                <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 max-w-[190px] break-all">
                                  {row.recipientsMasked.join(', ')}
                                </td>
                                <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                                  {formatBytes(row.attachmentBytes)}
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <div className="space-y-1">
                                    <div title={row.errorMessage ?? undefined}>
                                      <DeliveryStatusBadge status={row.status} />
                                    </div>
                                    {row.errorMessage && (
                                      <div className="max-w-[180px] whitespace-normal break-words text-[10px] text-rose-600 dark:text-rose-400">
                                        {row.errorMessage}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Read-only SCADA reporting · All times in IST
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReportEmailPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { csrfToken, user } = useAuth();
  const isViewer = user?.role === 'viewer';
  const titleId = useId();

  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const passcodeInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const expiryRefetchedForRef = useRef<string | null>(null);

  const [status, setStatus] = useState<ReportEmailStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ReportEmailTab>('manual');
  const [toast, setToast] = useState<EmailToastMessage | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Unlock bar state (never persisted in browser storage)
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [passcodeValue, setPasscodeValue] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [lockBusy, setLockBusy] = useState(false);

  // Global auto-send state
  const [globalBusy, setGlobalBusy] = useState(false);

  // Manual send state
  const [manualDraft, setManualDraft] = useState<ReportDraftFields>(buildInitialManualDraft);
  const [manualBusy, setManualBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);

  // Automated rules state
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  const [ruleDraft, setRuleDraft] = useState<ScheduleDraftFields>(buildInitialRuleDraft);
  const [ruleSaveBusy, setRuleSaveBusy] = useState(false);
  const [ruleActionBusyId, setRuleActionBusyId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const fetchStatus = useCallback(async (opts?: { silent?: boolean }) => {
    if (opts?.silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const res = await apiFetch('/api/v1/report-email/status');
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          extractApiErrorMessage(data, `Unable to load report email settings (${res.status}).`),
        );
      }
      const parsed = ReportEmailStatusResponseSchema.safeParse(data);
      if (!parsed.success) {
        throw new Error('Unexpected response format from report email service.');
      }
      setStatus(parsed.data);
      setLoadError(null);
      setNowMs(Date.now());
      if (!parsed.data.unlocked) {
        setRuleFormOpen(false);
        setDeleteConfirmId(null);
      }
    } catch (err: unknown) {
      if (!opts?.silent) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to reach report email service.',
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Load status on open and reset transient passcode state on close
  useEffect(() => {
    if (!open) {
      setPasscodeValue('');
      setUnlockOpen(false);
      setUnlockError(null);
      return;
    }
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void fetchStatus();
    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 10);
    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [open, fetchStatus]);

  // Escape key closes modal (respecting ScadaSelect stopPropagation / preventDefault)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        setPasscodeValue('');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Focus passcode input when unlock bar opens
  useEffect(() => {
    if (!open || !unlockOpen) return;
    const timer = window.setTimeout(() => {
      passcodeInputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [open, unlockOpen]);

  // Live 1s countdown timer while unlocked
  useEffect(() => {
    if (!open || !status?.unlocked || !status.unlockExpiresAt) {
      expiryRefetchedForRef.current = null;
      return;
    }
    const expiresAt = status.unlockExpiresAt;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= Date.parse(expiresAt) && expiryRefetchedForRef.current !== expiresAt) {
        expiryRefetchedForRef.current = expiresAt;
        void fetchStatus({ silent: true });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, status?.unlocked, status?.unlockExpiresAt, fetchStatus]);

  // Poll every 3s ONLY while modal is open AND any delivery is queued or sending
  const pollingNeeded = open && Boolean(status && hasActiveDeliveries(status.deliveries));
  useEffect(() => {
    if (!pollingNeeded) return;
    const timer = window.setInterval(() => {
      void fetchStatus({ silent: true });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [pollingNeeded, fetchStatus]);

  const mutationHeaders = useCallback((): Record<string, string> | null => {
    if (!csrfToken) {
      setToast({
        tone: 'error',
        text: 'Missing security token for this session. Please refresh and sign in again.',
      });
      return null;
    }
    return {
      'Content-Type': 'application/json',
      'x-csrf-token': csrfToken,
    };
  }, [csrfToken]);

  const handleLockedResponse = useCallback(
    async (res: Response, payload: unknown): Promise<boolean> => {
      if (res.status === 423) {
        setToast({
          tone: 'error',
          text: extractApiErrorMessage(
            payload,
            'Settings locked again. Unlock with the passcode to continue.',
          ),
        });
        await fetchStatus({ silent: true });
        return true;
      }
      return false;
    },
    [fetchStatus],
  );

  const handleSubmitUnlock = useCallback(async () => {
    const code = passcodeValue;
    setPasscodeValue('');
    setUnlockError(null);
    if (code.trim().length < 4) {
      setUnlockError('Enter a valid passcode (at least 4 characters).');
      return;
    }
    const headers = mutationHeaders();
    if (!headers) return;
    setUnlockBusy(true);
    try {
      const res = await apiFetch('/api/v1/report-email/unlock', {
        method: 'POST',
        headers,
        body: JSON.stringify({ passcode: code }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setUnlockError(
          extractApiErrorMessage(
            data,
            res.status === 429
              ? 'Too many attempts. Please wait before trying again.'
              : 'Invalid lock passcode.',
          ),
        );
        return;
      }
      setUnlockOpen(false);
      setUnlockError(null);
      setToast({ tone: 'success', text: 'Email report settings unlocked.' });
      await fetchStatus({ silent: true });
    } catch {
      setUnlockError('Unable to reach server while unlocking.');
    } finally {
      setUnlockBusy(false);
    }
  }, [passcodeValue, mutationHeaders, fetchStatus]);

  const handleLockNow = useCallback(async () => {
    const headers = mutationHeaders();
    if (!headers) return;
    setLockBusy(true);
    try {
      const res = await apiFetch('/api/v1/report-email/lock', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setToast({
          tone: 'error',
          text: extractApiErrorMessage(data, 'Unable to lock settings.'),
        });
        return;
      }
      setPasscodeValue('');
      setUnlockOpen(false);
      setRuleFormOpen(false);
      setDeleteConfirmId(null);
      setToast({ tone: 'info', text: 'Email report settings locked.' });
      await fetchStatus({ silent: true });
    } catch (err: unknown) {
      setToast({
        tone: 'error',
        text: formatMutationError(err, 'Unable to reach server while locking settings.'),
      });
    } finally {
      setLockBusy(false);
    }
  }, [mutationHeaders, fetchStatus]);

  const handleToggleGlobalAuto = useCallback(async () => {
    if (!status) return;
    const headers = mutationHeaders();
    if (!headers) return;
    setGlobalBusy(true);
    try {
      const nextAuto = !status.autoEnabled;
      const res = await apiFetch('/api/v1/report-email/global', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ autoEnabled: nextAuto }),
      });
      const data = await res.json().catch(() => null);
      if (await handleLockedResponse(res, data)) return;
      if (!res.ok) {
        setToast({
          tone: 'error',
          text: extractApiErrorMessage(data, 'Unable to update auto-send setting.'),
        });
        return;
      }
      setToast({
        tone: 'success',
        text: nextAuto
          ? 'Automated email schedules enabled.'
          : 'Automated email schedules paused. Zero automated emails will be sent.',
      });
      await fetchStatus({ silent: true });
    } catch (err: unknown) {
      setToast({
        tone: 'error',
        text: formatMutationError(err, 'Unable to reach server while updating auto-send setting.'),
      });
    } finally {
      setGlobalBusy(false);
    }
  }, [status, mutationHeaders, handleLockedResponse, fetchStatus]);

  const handleSendManualNow = useCallback(async () => {
    const validationErr = validateReportDraft(manualDraft);
    if (validationErr) {
      setToast({ tone: 'error', text: validationErr });
      return;
    }
    const headers = mutationHeaders();
    if (!headers) return;
    setManualBusy(true);
    try {
      const payload = {
        ...(manualDraft.name.trim().length > 0 ? { name: manualDraft.name.trim() } : {}),
        recipients: manualDraft.recipients,
        modules: manualDraft.modules,
        ohtIds: manualDraft.modules.includes('oht') ? manualDraft.ohtIds : null,
        ipsIds: manualDraft.modules.includes('ips') ? manualDraft.ipsIds : null,
        windowPreset: manualDraft.windowPreset,
        peakHourStart:
          manualDraft.windowPreset === 'peak_hours' ? manualDraft.peakHourStart : null,
        peakHourEnd: manualDraft.windowPreset === 'peak_hours' ? manualDraft.peakHourEnd : null,
        format: manualDraft.format,
      };
      const res = await apiFetch('/api/v1/report-email/send-now', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (await handleLockedResponse(res, data)) return;
      if (!res.ok) {
        setToast({
          tone: 'error',
          text: extractApiErrorMessage(data, 'Failed to queue manual report email.'),
        });
        return;
      }
      setToast({
        tone: 'success',
        text: 'Report email queued for delivery. Tracking live status in Delivery Log.',
      });
      setActiveTab('log');
      await fetchStatus({ silent: true });
    } catch (err: unknown) {
      setToast({
        tone: 'error',
        text: formatMutationError(err, 'Unable to reach server while queueing report email.'),
      });
    } finally {
      setManualBusy(false);
    }
  }, [manualDraft, mutationHeaders, handleLockedResponse, fetchStatus]);

  const handleSendTestEmail = useCallback(async () => {
    const recipient = manualDraft.recipients[0];
    if (!recipient) {
      setToast({ tone: 'error', text: 'Add at least one recipient first to send a test email.' });
      return;
    }
    const headers = mutationHeaders();
    if (!headers) return;
    setTestBusy(true);
    try {
      const res = await apiFetch('/api/v1/report-email/test', {
        method: 'POST',
        headers,
        body: JSON.stringify({ recipient }),
      });
      const data = await res.json().catch(() => null);
      if (await handleLockedResponse(res, data)) return;
      if (!res.ok) {
        setToast({
          tone: 'error',
          text: extractApiErrorMessage(data, `Test email failed (${res.status}).`),
        });
        await fetchStatus({ silent: true });
        return;
      }
      setToast({
        tone: 'success',
        text: `Test email sent to ${recipient}.`,
      });
      setActiveTab('log');
      await fetchStatus({ silent: true });
    } catch (err: unknown) {
      setToast({
        tone: 'error',
        text: formatMutationError(err, 'Unable to reach server while sending test email.'),
      });
    } finally {
      setTestBusy(false);
    }
  }, [manualDraft.recipients, mutationHeaders, handleLockedResponse, fetchStatus]);

  const handleSaveRule = useCallback(async () => {
    const validationErr = validateReportDraft(ruleDraft, {
      requireName: true,
      sendTimeIst: ruleDraft.sendTimeIst,
    });
    if (validationErr) {
      setToast({ tone: 'error', text: validationErr });
      return;
    }
    const headers = mutationHeaders();
    if (!headers) return;
    setRuleSaveBusy(true);
    try {
      const payload = {
        name: ruleDraft.name.trim(),
        enabled: ruleDraft.enabled,
        recipients: ruleDraft.recipients,
        modules: ruleDraft.modules,
        ohtIds: ruleDraft.modules.includes('oht') ? ruleDraft.ohtIds : null,
        ipsIds: ruleDraft.modules.includes('ips') ? ruleDraft.ipsIds : null,
        windowPreset: ruleDraft.windowPreset,
        peakHourStart: ruleDraft.windowPreset === 'peak_hours' ? ruleDraft.peakHourStart : null,
        peakHourEnd: ruleDraft.windowPreset === 'peak_hours' ? ruleDraft.peakHourEnd : null,
        cadence: ruleDraft.cadence,
        sendTimeIst: ruleDraft.sendTimeIst,
        sendDayOfWeek: ruleDraft.sendDayOfWeek,
        sendDayOfMonth: ruleDraft.sendDayOfMonth,
        format: ruleDraft.format,
      };
      const isEdit = Boolean(ruleDraft.id);
      const res = await apiFetch(
        isEdit
          ? `/api/v1/report-email/schedules/${encodeURIComponent(ruleDraft.id!)}`
          : '/api/v1/report-email/schedules',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers,
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => null);
      if (await handleLockedResponse(res, data)) return;
      if (!res.ok) {
        setToast({
          tone: 'error',
          text: extractApiErrorMessage(
            data,
            isEdit ? 'Unable to update schedule.' : 'Unable to create schedule.',
          ),
        });
        return;
      }
      setRuleFormOpen(false);
      setToast({
        tone: 'success',
        text: isEdit ? 'Report rule updated.' : 'Report rule created.',
      });
      await fetchStatus({ silent: true });
    } catch (err: unknown) {
      setToast({
        tone: 'error',
        text: formatMutationError(
          err,
          ruleDraft.id
            ? 'Unable to reach server while updating schedule.'
            : 'Unable to reach server while creating schedule.',
        ),
      });
    } finally {
      setRuleSaveBusy(false);
    }
  }, [ruleDraft, mutationHeaders, handleLockedResponse, fetchStatus]);

  const handleToggleRuleEnabled = useCallback(
    async (rule: ReportEmailScheduleView) => {
      const headers = mutationHeaders();
      if (!headers) return;
      setRuleActionBusyId(rule.id);
      try {
        const res = await apiFetch(
          `/api/v1/report-email/schedules/${encodeURIComponent(rule.id)}`,
          {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ enabled: !rule.enabled }),
          },
        );
        const data = await res.json().catch(() => null);
        if (await handleLockedResponse(res, data)) return;
        if (!res.ok) {
          setToast({
            tone: 'error',
            text: extractApiErrorMessage(data, 'Unable to update rule state.'),
          });
          return;
        }
        setToast({
          tone: 'success',
          text: !rule.enabled ? `"${rule.name}" enabled.` : `"${rule.name}" paused.`,
        });
        await fetchStatus({ silent: true });
      } catch (err: unknown) {
        setToast({
          tone: 'error',
          text: formatMutationError(err, 'Unable to reach server while updating rule state.'),
        });
      } finally {
        setRuleActionBusyId(null);
      }
    },
    [mutationHeaders, handleLockedResponse, fetchStatus],
  );

  const handleSendRuleNow = useCallback(
    async (rule: ReportEmailScheduleView) => {
      const headers = mutationHeaders();
      if (!headers) return;
      setRuleActionBusyId(rule.id);
      try {
        const res = await apiFetch(
          `/api/v1/report-email/schedules/${encodeURIComponent(rule.id)}/send-now`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({}),
          },
        );
        const data = await res.json().catch(() => null);
        if (await handleLockedResponse(res, data)) return;
        if (!res.ok) {
          setToast({
            tone: 'error',
            text: extractApiErrorMessage(data, 'Unable to queue rule delivery.'),
          });
          return;
        }
        setToast({
          tone: 'success',
          text: `"${rule.name}" queued for delivery.`,
        });
        setActiveTab('log');
        await fetchStatus({ silent: true });
      } catch (err: unknown) {
        setToast({
          tone: 'error',
          text: formatMutationError(err, 'Unable to reach server while queueing rule delivery.'),
        });
      } finally {
        setRuleActionBusyId(null);
      }
    },
    [mutationHeaders, handleLockedResponse, fetchStatus],
  );

  const handleConfirmDeleteRule = useCallback(
    async (id: string) => {
      const headers = mutationHeaders();
      if (!headers) return;
      setRuleActionBusyId(id);
      try {
        const res = await apiFetch(`/api/v1/report-email/schedules/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers,
        });
        const data = await res.json().catch(() => null);
        if (await handleLockedResponse(res, data)) return;
        if (!res.ok) {
          setToast({
            tone: 'error',
            text: extractApiErrorMessage(data, 'Unable to delete rule.'),
          });
          return;
        }
        setDeleteConfirmId(null);
        setToast({ tone: 'info', text: 'Report rule deleted.' });
        await fetchStatus({ silent: true });
      } catch (err: unknown) {
        setToast({
          tone: 'error',
          text: formatMutationError(err, 'Unable to reach server while deleting rule.'),
        });
      } finally {
        setRuleActionBusyId(null);
      }
    },
    [mutationHeaders, handleLockedResponse, fetchStatus],
  );

  const onChangeManualDraft = useCallback((patch: Partial<ReportDraftFields>) => {
    setManualDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const onChangeRuleDraft = useCallback((patch: Partial<ScheduleDraftFields>) => {
    setRuleDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const openNewRule = useCallback(() => {
    setRuleDraft(buildInitialRuleDraft());
    setRuleFormOpen(true);
    setDeleteConfirmId(null);
  }, []);

  const editRule = useCallback((rule: ReportEmailScheduleView) => {
    setRuleDraft(ruleToDraft(rule));
    setRuleFormOpen(true);
    setDeleteConfirmId(null);
  }, []);

  const memoizedPanelProps = useMemo(
    () => ({
      open,
      onClose,
      titleId,
      closeBtnRef,
      passcodeInputRef,
      status,
      loading,
      loadError,
      onRetryLoad: () => void fetchStatus(),
      activeTab,
      onSelectTab: setActiveTab,
      isViewer,
      nowMs,
      toast,
      onDismissToast: () => setToast(null),
      unlockOpen,
      onOpenUnlock: () => {
        setUnlockError(null);
        setPasscodeValue('');
        setUnlockOpen(true);
      },
      onCancelUnlock: () => {
        setPasscodeValue('');
        setUnlockError(null);
        setUnlockOpen(false);
      },
      passcodeValue,
      onPasscodeChange: setPasscodeValue,
      unlockBusy,
      unlockError,
      onSubmitUnlock: () => void handleSubmitUnlock(),
      onLockNow: () => void handleLockNow(),
      lockBusy,
      globalBusy,
      onToggleGlobalAuto: () => void handleToggleGlobalAuto(),
      manualDraft,
      onChangeManualDraft,
      manualBusy,
      testBusy,
      onSendManualNow: () => void handleSendManualNow(),
      onSendTestEmail: () => void handleSendTestEmail(),
      ruleFormOpen,
      ruleDraft,
      onOpenNewRule: openNewRule,
      onEditRule: editRule,
      onCancelRuleForm: () => setRuleFormOpen(false),
      onChangeRuleDraft,
      ruleSaveBusy,
      onSaveRule: () => void handleSaveRule(),
      ruleActionBusyId,
      deleteConfirmId,
      onRequestDeleteRule: setDeleteConfirmId,
      onConfirmDeleteRule: (id: string) => void handleConfirmDeleteRule(id),
      onToggleRuleEnabled: (rule: ReportEmailScheduleView) => void handleToggleRuleEnabled(rule),
      onSendRuleNow: (rule: ReportEmailScheduleView) => void handleSendRuleNow(rule),
      onRefreshStatus: () => void fetchStatus({ silent: true }),
      refreshing,
    }),
    [
      open,
      onClose,
      titleId,
      status,
      loading,
      loadError,
      fetchStatus,
      activeTab,
      isViewer,
      nowMs,
      toast,
      unlockOpen,
      passcodeValue,
      unlockBusy,
      unlockError,
      handleSubmitUnlock,
      handleLockNow,
      lockBusy,
      globalBusy,
      handleToggleGlobalAuto,
      manualDraft,
      onChangeManualDraft,
      manualBusy,
      testBusy,
      handleSendManualNow,
      handleSendTestEmail,
      ruleFormOpen,
      ruleDraft,
      openNewRule,
      editRule,
      onChangeRuleDraft,
      ruleSaveBusy,
      handleSaveRule,
      ruleActionBusyId,
      deleteConfirmId,
      handleConfirmDeleteRule,
      handleToggleRuleEnabled,
      handleSendRuleNow,
      refreshing,
    ],
  );

  return <ReportEmailPanelView {...memoizedPanelProps} />;
}
