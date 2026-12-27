import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  OHT_IDS,
  IPS_STATION_IDS,
  ohtHasFlowMeter,
  formatProcessDisplayValue,
  formatProcessSignalLabel,
  processSignalUnit,
  type OhtId,
  type IpsStationId,
  type HistoryResolution,
  type ReportEmailModule,
  type ReportEmailWindowPreset,
  type ReportEmailFormat,
  type ReportEmailCadence,
} from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { scadaDb } from '../storage/db.js';
import { historyService } from '../history/historyService.js';
import { intakeHistory, wtpHistory, ipsHistory } from '../history/intakeHistory.js';
import { intakeStore } from '../telemetry/intakeStore.js';
import { wtpStore } from '../telemetry/wtpStore.js';
import { ipsStations } from '../telemetry/ipsStore.js';
import {
  exportWorker,
  sanitizeCsvCell,
  sanitizeSpreadsheetText,
} from '../exports/exportWorker.js';
import type { SmtpAttachment } from './smtpClient.js';

export const IST_OFFSET_MS = 330 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const MAX_SHEET_DATA_ROWS = 1_000_000;
const OHT_PAGE_LIMIT = 2000;

export interface ComputedReportWindow {
  preset: ReportEmailWindowPreset;
  startUtc: string;
  endUtc: string;
  startIst: string;
  endIst: string;
  resolution: HistoryResolution;
  wtpResolution: HistoryResolution;
  timeOfDayStart?: string;
  timeOfDayEnd?: string;
  labelIst: string;
}

export interface ReportEmailBuildSpec {
  reportName: string;
  modules: ReportEmailModule[];
  ohtIds: OhtId[] | null;
  ipsIds: IpsStationId[] | null;
  windowPreset: ReportEmailWindowPreset;
  peakHourStart?: number | null;
  peakHourEnd?: number | null;
  format: ReportEmailFormat;
  nowUtc?: Date;
  maxAttachmentBytes: number;
  exportDir?: string;
}

export interface ReportEmailBuildResult {
  status: 'ready' | 'empty' | 'too_large';
  window: ComputedReportWindow;
  rowCounts: Partial<Record<ReportEmailModule, number>>;
  totalRows: number;
  totalBytes: number;
  attachments: SmtpAttachment[];
  subject: string;
  text: string;
  html: string;
  isDemo: boolean;
  cleanup: () => Promise<void>;
}

const MODULE_DISPLAY_NAMES: Record<ReportEmailModule, string> = {
  intake: 'Intake',
  wtp: 'WTP',
  ips: 'IPS',
  oht: 'OHT',
};

let isBuildActive = false;

export function formatIstTimestamp(utc: Date | string | number): string {
  const ms = typeof utc === 'number' ? utc : utc instanceof Date ? utc.getTime() : Date.parse(utc);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + IST_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 19);
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function formatMinuteOfDay(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function floorToIstMinuteMs(nowUtc: Date): number {
  const shifted = nowUtc.getTime() + IST_OFFSET_MS;
  return Math.floor(shifted / MINUTE_MS) * MINUTE_MS - IST_OFFSET_MS;
}

/**
 * Compute exact UTC & IST query boundaries and resolutions for a report email preset.
 * `Asia/Kolkata` is fixed UTC+05:30 with no DST transitions.
 */
export function computeReportWindow(
  preset: ReportEmailWindowPreset,
  nowUtc: Date = new Date(),
  peakHourStart?: number | null,
  peakHourEnd?: number | null,
): ComputedReportWindow {
  const endMs = floorToIstMinuteMs(nowUtc);

  if (preset === 'peak_hours') {
    if (
      typeof peakHourStart !== 'number' ||
      !Number.isInteger(peakHourStart) ||
      peakHourStart < 0 ||
      peakHourStart > 23 ||
      typeof peakHourEnd !== 'number' ||
      !Number.isInteger(peakHourEnd) ||
      peakHourEnd < 0 ||
      peakHourEnd > 23 ||
      peakHourStart === peakHourEnd
    ) {
      throw new Error('peak_hours preset requires distinct integer peakHourStart and peakHourEnd (0-23 IST)');
    }
    const startMs = endMs - DAY_MS;
    const prevMinute = (peakHourEnd * 60 + 1440 - 1) % 1440;
    const startUtc = new Date(startMs).toISOString();
    const endUtc = new Date(endMs).toISOString();
    return {
      preset,
      startUtc,
      endUtc,
      startIst: formatIstTimestamp(startMs),
      endIst: formatIstTimestamp(endMs),
      resolution: '5m',
      wtpResolution: '15m',
      timeOfDayStart: formatHour(peakHourStart),
      timeOfDayEnd: formatMinuteOfDay(prevMinute),
      labelIst: `Peak Hours ${formatHour(peakHourStart)}–${formatHour(peakHourEnd)} IST`,
    };
  }

  if (preset === '7d') {
    const startMs = endMs - 7 * DAY_MS;
    return {
      preset,
      startUtc: new Date(startMs).toISOString(),
      endUtc: new Date(endMs).toISOString(),
      startIst: formatIstTimestamp(startMs),
      endIst: formatIstTimestamp(endMs),
      resolution: '1h',
      wtpResolution: '1h',
      labelIst: 'Last 7 Days (IST)',
    };
  }

  if (preset === '30d') {
    const startMs = endMs - 30 * DAY_MS;
    return {
      preset,
      startUtc: new Date(startMs).toISOString(),
      endUtc: new Date(endMs).toISOString(),
      startIst: formatIstTimestamp(startMs),
      endIst: formatIstTimestamp(endMs),
      resolution: '1d',
      wtpResolution: '1d',
      labelIst: 'Last 30 Days (IST)',
    };
  }

  const startMs = endMs - DAY_MS;
  return {
    preset: '24h',
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
    startIst: formatIstTimestamp(startMs),
    endIst: formatIstTimestamp(endMs),
    resolution: '5m',
    wtpResolution: '15m',
    labelIst: 'Last 24 Hours (IST)',
  };
}

function makeUtcFromIst(year: number, month0: number, day: number, hour: number, minute: number): Date {
  return new Date(Date.UTC(year, month0, day, hour, minute, 0, 0) - IST_OFFSET_MS);
}

/**
 * Compute the next UTC instant strictly after `afterUtc` that matches the schedule
 * cadence and `sendTimeIst` in `Asia/Kolkata` (UTC+05:30).
 */
export function computeNextRunAt(
  schedule: {
    cadence: ReportEmailCadence;
    sendTimeIst: string;
    sendDayOfWeek: number;
    sendDayOfMonth: number;
  },
  afterUtc: Date = new Date(),
): Date {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(schedule.sendTimeIst);
  if (!match) {
    throw new Error(`Invalid sendTimeIst value: ${schedule.sendTimeIst}`);
  }
  const hh = Number.parseInt(match[1], 10);
  const mm = Number.parseInt(match[2], 10);

  const afterMs = afterUtc.getTime();
  const afterIst = new Date(afterMs + IST_OFFSET_MS);
  const year = afterIst.getUTCFullYear();
  const month0 = afterIst.getUTCMonth();
  const day = afterIst.getUTCDate();

  if (schedule.cadence === 'weekly') {
    const targetDow = ((Math.trunc(schedule.sendDayOfWeek) % 7) + 7) % 7;
    const currentDow = afterIst.getUTCDay();
    const deltaDays = (targetDow - currentDow + 7) % 7;
    const candidate = makeUtcFromIst(year, month0, day + deltaDays, hh, mm);
    if (candidate.getTime() <= afterMs) {
      return makeUtcFromIst(year, month0, day + deltaDays + 7, hh, mm);
    }
    return candidate;
  }

  if (schedule.cadence === 'monthly') {
    const targetDom = Math.min(28, Math.max(1, Math.trunc(schedule.sendDayOfMonth)));
    const candidate = makeUtcFromIst(year, month0, targetDom, hh, mm);
    if (candidate.getTime() <= afterMs) {
      return makeUtcFromIst(year, month0 + 1, targetDom, hh, mm);
    }
    return candidate;
  }

  const candidate = makeUtcFromIst(year, month0, day, hh, mm);
  if (candidate.getTime() <= afterMs) {
    return makeUtcFromIst(year, month0, day + 1, hh, mm);
  }
  return candidate;
}

function resolutionForModule(window: ComputedReportWindow, mod: ReportEmailModule): HistoryResolution {
  return mod === 'wtp' ? window.wtpResolution : window.resolution;
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeFileStamp(date: Date): string {
  return formatIstTimestamp(date).replace(/[: ]/g, '-');
}

async function writeChunkWithDrain(stream: fs.WriteStream, chunk: string): Promise<void> {
  if (!stream.write(chunk)) {
    await new Promise<void>((resolve, reject) => {
      const onDrain = () => {
        stream.off('error', onError);
        resolve();
      };
      const onError = (err: Error) => {
        stream.off('drain', onDrain);
        reject(err);
      };
      stream.once('drain', onDrain);
      stream.once('error', onError);
    });
  }
}

async function closeWriteStream(stream: fs.WriteStream): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    stream.once('error', reject);
    stream.once('finish', resolve);
    stream.end();
  });
}

function styleHeaderRow(row: ExcelJS.Row, argb = 'FF073A79'): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb },
  };
  row.height = 22;
  row.commit();
}

function safeFormatNumericOrDash(value: number | null | undefined, digits: number): number | string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Number(value.toFixed(digits));
  }
  return '—';
}

function safeFormatCsvNumber(value: number | null | undefined): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return '';
}

function formatProcessCellForExcel(
  value: number | boolean | 'ON' | 'OFF' | null,
  signal: string,
): number | string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean' || value === 'ON' || value === 'OFF') {
    return formatProcessDisplayValue(value, '', signal);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return '—';
}

function formatProcessCellForCsv(
  value: number | boolean | 'ON' | 'OFF' | null,
  signal: string,
): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean' || value === 'ON' || value === 'OFF') {
    return formatProcessDisplayValue(value, '', signal);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return '';
}

function renderReportEmailContent(params: {
  reportName: string;
  window: ComputedReportWindow;
  modules: ReportEmailModule[];
  ohtIds: OhtId[] | null;
  ipsIds: IpsStationId[] | null;
  rowCounts: Partial<Record<ReportEmailModule, number>>;
  totalRows: number;
  generatedAtIst: string;
  format: ReportEmailFormat;
  isDemo: boolean;
  ohtCount: number;
  statusNote?: string;
}): { subject: string; text: string; html: string } {
  const moduleSummary = params.modules.map((m) => MODULE_DISPLAY_NAMES[m]).join(', ');
  const demoPrefix = params.isDemo ? '[DEMO] ' : '';
  const subject = `${demoPrefix}Orbit WebSCADA Report — ${params.reportName} (${moduleSummary} · ${params.window.labelIst})`;

  const ohtScope = params.ohtIds ? `${params.ohtIds.length} selected (${params.ohtIds.join(', ')})` : `All ${params.ohtCount} OHTs`;
  const ipsScope = params.ipsIds ? `${params.ipsIds.length} selected (${params.ipsIds.join(', ')})` : `All ${IPS_STATION_IDS.length} IPS stations`;

  const moduleLines = params.modules.map((mod) => {
    const count = params.rowCounts[mod] ?? 0;
    const res = resolutionForModule(params.window, mod);
    const scope = mod === 'oht' ? ohtScope : mod === 'ips' ? ipsScope : 'Station telemetry';
    return { mod, label: MODULE_DISPLAY_NAMES[mod], count, res, scope };
  });

  const textLines = [
    'Orbit Engineering WebSCADA — DBL Gandhisagar Package, District Neemuch',
    '========================================================================',
    params.isDemo ? 'MODE: DEMO / SIMULATION (not live site telemetry)' : 'MODE: Live RTU Telemetry Archive (Read-Only)',
    `Report: ${params.reportName}`,
    `Window: ${params.window.labelIst}`,
    `From (IST): ${params.window.startIst}`,
    `To (IST):   ${params.window.endIst}`,
    params.window.timeOfDayStart && params.window.timeOfDayEnd
      ? `Daily Hour Filter (IST): ${params.window.timeOfDayStart} – ${params.window.timeOfDayEnd}`
      : null,
    `Format: ${params.format.toUpperCase()}`,
    `Generated (IST): ${params.generatedAtIst}`,
    params.statusNote ? `Note: ${params.statusNote}` : null,
    '',
    'Included Modules & Record Counts:',
    ...moduleLines.map(
      (line) => `  - ${line.label}: ${line.count.toLocaleString('en-IN')} rows (${line.res} interval) — ${line.scope}`,
    ),
    `  Total Rows: ${params.totalRows.toLocaleString('en-IN')}`,
    '',
    'Missing or unavailable readings are shown as "—" (never substituted with 0).',
    'This is an automated read-only SCADA notification. Do not reply to this mailbox.',
  ].filter((line): line is string => line !== null);

  const demoBannerHtml = params.isDemo
    ? `<div style="margin:0 0 16px;padding:10px 14px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;font-size:13px;font-weight:600;">DEMO / SIMULATION MODE — Attached data is simulated and not live site telemetry.</div>`
    : '';

  const noteBannerHtml = params.statusNote
    ? `<div style="margin:0 0 16px;padding:10px 14px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:13px;">${escapeHtml(params.statusNote)}</div>`
    : '';

  const hourRowHtml =
    params.window.timeOfDayStart && params.window.timeOfDayEnd
      ? `<tr><td style="padding:6px 10px;color:#475569;font-size:13px;border-bottom:1px solid #e2e8f0;">Daily Hour Filter (IST)</td><td style="padding:6px 10px;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(params.window.timeOfDayStart)} – ${escapeHtml(params.window.timeOfDayEnd)}</td></tr>`
      : '';

  const moduleRowsHtml = moduleLines
    .map(
      (line) => `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#073a79;">${escapeHtml(line.label)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;text-align:right;font-variant-numeric:tabular-nums;">${line.count.toLocaleString('en-IN')}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;">${escapeHtml(line.res)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">${escapeHtml(line.scope)}</td>
        </tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;">
          <tr>
            <td style="background:#073a79;padding:20px 24px;border-bottom:4px solid #0669d4;">
              <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#bfdbfe;font-weight:600;">Orbit Engineering · Read-Only WebSCADA</div>
              <div style="margin-top:4px;font-size:20px;font-weight:700;color:#ffffff;">${escapeHtml(params.reportName)}</div>
              <div style="margin-top:4px;font-size:13px;color:#dbeafe;">DBL Gandhisagar Package · District Neemuch, Madhya Pradesh</div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px;">
              ${demoBannerHtml}
              ${noteBannerHtml}
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:18px;">
                <tr>
                  <td style="padding:6px 10px;color:#475569;font-size:13px;border-bottom:1px solid #e2e8f0;width:38%;">Report Window</td>
                  <td style="padding:6px 10px;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(params.window.labelIst)}</td>
                </tr>
                <tr>
                  <td style="padding:6px 10px;color:#475569;font-size:13px;border-bottom:1px solid #e2e8f0;">From (IST)</td>
                  <td style="padding:6px 10px;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(params.window.startIst)}</td>
                </tr>
                <tr>
                  <td style="padding:6px 10px;color:#475569;font-size:13px;border-bottom:1px solid #e2e8f0;">To (IST)</td>
                  <td style="padding:6px 10px;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(params.window.endIst)}</td>
                </tr>
                ${hourRowHtml}
                <tr>
                  <td style="padding:6px 10px;color:#475569;font-size:13px;border-bottom:1px solid #e2e8f0;">Attachment Format</td>
                  <td style="padding:6px 10px;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(params.format.toUpperCase())}</td>
                </tr>
                <tr>
                  <td style="padding:6px 10px;color:#475569;font-size:13px;">Generated (IST)</td>
                  <td style="padding:6px 10px;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(params.generatedAtIst)}</td>
                </tr>
              </table>

              <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#073a79;margin-bottom:8px;">Report Overview</div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;">
                <thead>
                  <tr style="background:#eff6ff;">
                    <th align="left" style="padding:8px 10px;font-size:12px;color:#073a79;border-bottom:1px solid #cbd5e1;">Module</th>
                    <th align="right" style="padding:8px 10px;font-size:12px;color:#073a79;border-bottom:1px solid #cbd5e1;">Rows</th>
                    <th align="left" style="padding:8px 10px;font-size:12px;color:#073a79;border-bottom:1px solid #cbd5e1;">Interval</th>
                    <th align="left" style="padding:8px 10px;font-size:12px;color:#073a79;border-bottom:1px solid #cbd5e1;">Scope</th>
                  </tr>
                </thead>
                <tbody>
                  ${moduleRowsHtml}
                  <tr style="background:#f8fafc;">
                    <td style="padding:8px 10px;font-size:13px;font-weight:700;color:#0f172a;">Total</td>
                    <td style="padding:8px 10px;font-size:13px;font-weight:700;color:#0f172a;text-align:right;font-variant-numeric:tabular-nums;">${params.totalRows.toLocaleString('en-IN')}</td>
                    <td colspan="2" style="padding:8px 10px;font-size:12px;color:#475569;">Missing readings shown as &mdash; (never replaced with 0)</td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#f8fafc;padding:14px 24px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;line-height:1.5;">
              Automated read-only telemetry report generated by Orbit Engineering WebSCADA (DBL Gandhisagar Package, District Neemuch). No control commands are available from this interface.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text: textLines.join('\n'), html };
}

export function buildTestEmailContent(senderAddress: string, nowUtc: Date = new Date()): {
  subject: string;
  text: string;
  html: string;
} {
  const istNow = formatIstTimestamp(nowUtc);
  const subject = `Orbit WebSCADA — SMTP Test Notification (${istNow} IST)`;
  const text = [
    'Orbit Engineering WebSCADA — DBL Gandhisagar Package, District Neemuch',
    'SMTP connectivity test succeeded.',
    `Sender: ${senderAddress}`,
    `Sent At (IST): ${istNow}`,
    '',
    'Automated and manual report emails can now be delivered through this mailbox.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;">
    <tr>
      <td style="background:#073a79;padding:18px 22px;border-bottom:4px solid #0669d4;">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#bfdbfe;font-weight:600;">Orbit Engineering · Read-Only WebSCADA</div>
        <div style="margin-top:4px;font-size:18px;font-weight:700;color:#ffffff;">SMTP Connectivity Test</div>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 22px;font-size:14px;color:#0f172a;line-height:1.6;">
        <p style="margin:0 0 12px;">Email delivery for <strong>DBL Gandhisagar Package · District Neemuch</strong> is configured and working.</p>
        <p style="margin:0;color:#475569;font-size:13px;">Sender: <strong>${escapeHtml(senderAddress)}</strong><br>Sent At (IST): <strong>${escapeHtml(istNow)}</strong></p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

async function unlinkSafe(filePath: string): Promise<void> {
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // Ignore missing / already removed temp files.
  }
}

/**
 * Stream report data for any subset of Intake / WTP / IPS / OHT modules to temp disk files
 * (never buffering whole datasets in memory), enforcing single-flight execution and max size.
 */
export async function buildEmailReport(spec: ReportEmailBuildSpec): Promise<ReportEmailBuildResult> {
  if (isBuildActive) {
    throw new Error('Another report email export is currently being generated');
  }
  isBuildActive = true;

  const createdFiles: string[] = [];
  const cleanup = async () => {
    for (const filePath of createdFiles) {
      await unlinkSafe(filePath);
    }
    createdFiles.length = 0;
  };

  const runBuildAttempt = async (
    ohtResolutionOverride?: HistoryResolution,
    autoRollupNote?: string,
  ): Promise<ReportEmailBuildResult> => {
    const nowUtc = spec.nowUtc ?? new Date();
    const baseWindow = computeReportWindow(
      spec.windowPreset,
      nowUtc,
      spec.peakHourStart,
      spec.peakHourEnd,
    );
    const window: ComputedReportWindow = ohtResolutionOverride
      ? { ...baseWindow, resolution: ohtResolutionOverride }
      : baseWindow;
    const modules = Array.from(new Set(spec.modules));
    if (modules.length === 0) {
      throw new Error('At least one report module must be selected');
    }

    const baseDir = path.resolve(spec.exportDir ?? exportWorker.getExportDir());
    await fs.promises.mkdir(baseDir, { recursive: true });

    const jobToken = crypto.randomUUID().slice(0, 8);
    const stamp = makeFileStamp(nowUtc);
    const wantXlsx = spec.format === 'xlsx' || spec.format === 'both';
    const wantCsv = spec.format === 'csv' || spec.format === 'both';

    const registeredOhtIds = scadaDb.getOhts().map((o) => o.id);
    const allOhtIds: OhtId[] = registeredOhtIds.length > 0 ? registeredOhtIds : [...OHT_IDS];
    const effectiveOhtIds: OhtId[] =
      spec.ohtIds && spec.ohtIds.length > 0 ? spec.ohtIds : allOhtIds;
    const effectiveIpsIds: IpsStationId[] =
      spec.ipsIds && spec.ipsIds.length > 0 ? spec.ipsIds : [...IPS_STATION_IDS];

    const isDemo =
      (modules.includes('oht') && env.ENABLE_DEMO_SIMULATOR) ||
      (modules.includes('intake') && intakeStore.state.isDemo) ||
      (modules.includes('wtp') && wtpStore.state.isDemo) ||
      (modules.includes('ips') &&
        effectiveIpsIds.some((id) => ipsStations[id].store.state.isDemo));

    const attachments: SmtpAttachment[] = [];
    const rowCounts: Partial<Record<ReportEmailModule, number>> = {};
    let totalRows = 0;

    let workbook: ExcelJS.stream.xlsx.WorkbookWriter | null = null;
    let xlsxPath: string | null = null;
    let xlsxFilename: string | null = null;

    if (wantXlsx) {
      xlsxFilename = `DBL_Gandhisagar_Report_${stamp}.xlsx`;
      xlsxPath = path.join(baseDir, `report-email-${jobToken}-${xlsxFilename}`);
      createdFiles.push(xlsxPath);
      workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: xlsxPath, useStyles: true });
      workbook.creator = 'Orbit Engineering WebSCADA';
      workbook.created = nowUtc;

      const summary = workbook.addWorksheet('Overview', { views: [{ state: 'frozen', ySplit: 1 }] });
      summary.columns = [
        { header: 'Report Parameter', key: 'param', width: 32 },
        { header: 'Value', key: 'value', width: 58 },
      ];
      styleHeaderRow(summary.getRow(1), 'FF073A79');
      summary.addRow({ param: 'Project', value: 'DBL Gandhisagar Package — District Neemuch, MP' }).commit();
      summary.addRow({ param: 'System', value: 'Orbit Engineering WebSCADA (Read-Only)' }).commit();
      summary.addRow({ param: 'Report Name', value: sanitizeSpreadsheetText(spec.reportName) }).commit();
      summary.addRow({ param: 'Modules', value: sanitizeSpreadsheetText(modules.map((m) => MODULE_DISPLAY_NAMES[m]).join(', ')) }).commit();
      summary.addRow({ param: 'Window Preset', value: sanitizeSpreadsheetText(window.labelIst) }).commit();
      summary.addRow({ param: 'Window Start (IST)', value: sanitizeSpreadsheetText(window.startIst) }).commit();
      summary.addRow({ param: 'Window End (IST)', value: sanitizeSpreadsheetText(window.endIst) }).commit();
      if (window.timeOfDayStart && window.timeOfDayEnd) {
        summary.addRow({
          param: 'Daily Hour Filter (IST)',
          value: sanitizeSpreadsheetText(`${window.timeOfDayStart} – ${window.timeOfDayEnd}`),
        }).commit();
      }
      if (autoRollupNote) {
        summary.addRow({ param: 'Resolution Note', value: sanitizeSpreadsheetText(autoRollupNote) }).commit();
      }
      summary.addRow({ param: 'Generated At (IST)', value: sanitizeSpreadsheetText(formatIstTimestamp(nowUtc)) }).commit();
      summary.addRow({ param: 'Source Mode', value: isDemo ? 'DEMO / SIMULATION' : 'RTU Archive' }).commit();
      if (modules.includes('oht')) {
        summary.addRow({
          param: 'OHT Scope',
          value: spec.ohtIds ? sanitizeSpreadsheetText(effectiveOhtIds.join(', ')) : `All ${allOhtIds.length} OHTs`,
        }).commit();
      }
      if (modules.includes('ips')) {
        summary.addRow({
          param: 'IPS Scope',
          value: spec.ipsIds ? sanitizeSpreadsheetText(effectiveIpsIds.join(', ')) : `All ${IPS_STATION_IDS.length} IPS stations`,
        }).commit();
      }
      summary.commit();
    }

    const openCsvAttachment = (mod: ReportEmailModule, headerLine: string) => {
      if (!wantCsv) return null;
      const filename = `DBL_Gandhisagar_${MODULE_DISPLAY_NAMES[mod]}_${stamp}.csv`;
      const filePath = path.join(baseDir, `report-email-${jobToken}-${filename}`);
      createdFiles.push(filePath);
      const stream = fs.createWriteStream(filePath, { encoding: 'utf8' });
      return { filename, filePath, stream, headerWritten: false, headerLine };
    };

    const ensureCsvHeader = async (csv: ReturnType<typeof openCsvAttachment>) => {
      if (csv && !csv.headerWritten) {
        csv.headerWritten = true;
        await writeChunkWithDrain(csv.stream, csv.headerLine);
      }
    };

    const finalizeCsv = async (csv: ReturnType<typeof openCsvAttachment>) => {
      if (!csv) return;
      await ensureCsvHeader(csv);
      await closeWriteStream(csv.stream);
      const stat = await fs.promises.stat(csv.filePath);
      attachments.push({
        filename: csv.filename,
        contentType: 'text/csv; charset=utf-8',
        filePath: csv.filePath,
        sizeBytes: stat.size,
      });
    };

    for (const mod of modules) {
      let modCount = 0;

      if (mod === 'oht') {
        const includeFlowColumns = effectiveOhtIds.some((id) => ohtHasFlowMeter(id));
        const res = resolutionForModule(window, 'oht');
        const csvHeader = includeFlowColumns
          ? 'DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L,Flow_m3h,Totalizer_m3\r\n'
          : 'DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L\r\n';
        const csv = openCsvAttachment('oht', csvHeader);

        let sheetIdx = 1;
        let sheetRows = 0;
        const makeOhtSheet = () => {
          if (!workbook) return null;
          const ws = workbook.addWorksheet(sheetIdx === 1 ? 'OHT' : `OHT ${sheetIdx}`, {
            views: [{ state: 'frozen', ySplit: 1 }],
          });
          ws.columns = includeFlowColumns
            ? [
                { header: 'Date & Time (IST)', key: 'dtIst', width: 22 },
                { header: 'Date & Time (UTC)', key: 'dtUtc', width: 25 },
                { header: 'OHT ID', key: 'ohtId', width: 12 },
                { header: 'Water Level (%)', key: 'level', width: 17 },
                { header: 'Residual Chlorine (mg/L)', key: 'chlorine', width: 25 },
                { header: 'Flow Rate (m³/h)', key: 'flow', width: 18 },
                { header: 'Totalizer (m³)', key: 'totalizer', width: 18 },
              ]
            : [
                { header: 'Date & Time (IST)', key: 'dtIst', width: 22 },
                { header: 'Date & Time (UTC)', key: 'dtUtc', width: 25 },
                { header: 'OHT ID', key: 'ohtId', width: 12 },
                { header: 'Water Level (%)', key: 'level', width: 17 },
                { header: 'Residual Chlorine (mg/L)', key: 'chlorine', width: 25 },
              ];
          styleHeaderRow(ws.getRow(1), 'FF0669D4');
          return ws;
        };

        let sheet = makeOhtSheet();
        let cursor: string | undefined;

        for (;;) {
          const page = await historyService.getHistory({
            preset: 'custom',
            from: window.startUtc,
            to: window.endUtc,
            ohtIds: effectiveOhtIds,
            resolution: res,
            timeOfDayStart: window.timeOfDayStart,
            timeOfDayEnd: window.timeOfDayEnd,
            cursor,
            limit: OHT_PAGE_LIMIT,
          });

          for (const r of page.records) {
            if (sheet && sheetRows >= MAX_SHEET_DATA_ROWS) {
              sheet.commit();
              sheetIdx++;
              sheetRows = 0;
              sheet = makeOhtSheet();
            }
            if (sheet) {
              sheet.addRow(
                includeFlowColumns
                  ? {
                      dtIst: sanitizeSpreadsheetText(r.bucketAtIst),
                      dtUtc: sanitizeSpreadsheetText(r.bucketAt),
                      ohtId: sanitizeSpreadsheetText(r.ohtId),
                      level: safeFormatNumericOrDash(r.level_pct, 1),
                      chlorine: safeFormatNumericOrDash(r.chlorine_mg_l, 3),
                      flow: safeFormatNumericOrDash(r.flow_m3h, 1),
                      totalizer: safeFormatNumericOrDash(r.totalizer_m3, 1),
                    }
                  : {
                      dtIst: sanitizeSpreadsheetText(r.bucketAtIst),
                      dtUtc: sanitizeSpreadsheetText(r.bucketAt),
                      ohtId: sanitizeSpreadsheetText(r.ohtId),
                      level: safeFormatNumericOrDash(r.level_pct, 1),
                      chlorine: safeFormatNumericOrDash(r.chlorine_mg_l, 3),
                    },
              ).commit();
              sheetRows++;
            }
            if (csv) {
              await ensureCsvHeader(csv);
              const cols = includeFlowColumns
                ? [
                    sanitizeCsvCell(r.bucketAtIst),
                    sanitizeCsvCell(r.bucketAt),
                    sanitizeCsvCell(r.ohtId),
                    sanitizeCsvCell(safeFormatCsvNumber(r.level_pct)),
                    sanitizeCsvCell(safeFormatCsvNumber(r.chlorine_mg_l)),
                    sanitizeCsvCell(safeFormatCsvNumber(r.flow_m3h)),
                    sanitizeCsvCell(safeFormatCsvNumber(r.totalizer_m3)),
                  ]
                : [
                    sanitizeCsvCell(r.bucketAtIst),
                    sanitizeCsvCell(r.bucketAt),
                    sanitizeCsvCell(r.ohtId),
                    sanitizeCsvCell(safeFormatCsvNumber(r.level_pct)),
                    sanitizeCsvCell(safeFormatCsvNumber(r.chlorine_mg_l)),
                  ];
              await writeChunkWithDrain(csv.stream, `${cols.join(',')}\r\n`);
            }
            modCount++;
          }

          if (!page.nextCursor || page.records.length === 0) break;
          cursor = page.nextCursor;
        }

        if (sheet) sheet.commit();
        await finalizeCsv(csv);
      } else {
        const res = resolutionForModule(window, mod);
        const csvHeader =
          mod === 'ips'
            ? 'DateTime_IST,DateTime_UTC,Station,Signal,Value,Unit,Resolution,Source\r\n'
            : 'DateTime_IST,DateTime_UTC,Signal,Value,Unit,Resolution,Source\r\n';
        const csv = openCsvAttachment(mod, csvHeader);

        let sheetIdx = 1;
        let sheetRows = 0;
        const baseSheetName = MODULE_DISPLAY_NAMES[mod];
        const makeProcessSheet = () => {
          if (!workbook) return null;
          const ws = workbook.addWorksheet(
            sheetIdx === 1 ? baseSheetName : `${baseSheetName} ${sheetIdx}`,
            { views: [{ state: 'frozen', ySplit: 1 }] },
          );
          ws.columns =
            mod === 'ips'
              ? [
                  { header: 'Date & Time (IST)', key: 'dtIst', width: 22 },
                  { header: 'Date & Time (UTC)', key: 'dtUtc', width: 25 },
                  { header: 'Station', key: 'station', width: 12 },
                  { header: 'Signal', key: 'signal', width: 38 },
                  { header: 'Value', key: 'value', width: 18 },
                  { header: 'Unit', key: 'unit', width: 12 },
                  { header: 'Interval', key: 'resolution', width: 11 },
                  { header: 'Source', key: 'source', width: 18 },
                ]
              : [
                  { header: 'Date & Time (IST)', key: 'dtIst', width: 22 },
                  { header: 'Date & Time (UTC)', key: 'dtUtc', width: 25 },
                  { header: 'Signal', key: 'signal', width: 42 },
                  { header: 'Value', key: 'value', width: 18 },
                  { header: 'Unit', key: 'unit', width: 12 },
                  { header: 'Interval', key: 'resolution', width: 11 },
                  { header: 'Source', key: 'source', width: 18 },
                ];
          styleHeaderRow(ws.getRow(1), 'FF0669D4');
          return ws;
        };

        let sheet = makeProcessSheet();

        const querySpec = {
          from: window.startUtc,
          to: window.endUtc,
          resolution: res,
          timeOfDayStart: window.timeOfDayStart,
          timeOfDayEnd: window.timeOfDayEnd,
          order: 'desc' as const,
          limit: 500,
        };

        const sources: Array<{
          plant: string;
          demo: boolean;
          iter: () => AsyncGenerator<{ sampledAt: string; signal: string; value: number | boolean | 'ON' | 'OFF' | null }>;
        }> =
          mod === 'intake'
            ? [
                {
                  plant: 'intake',
                  demo: intakeStore.state.isDemo,
                  iter: () => intakeHistory.exportRows(querySpec, intakeStore.state.isDemo, false),
                },
              ]
            : mod === 'wtp'
              ? [
                  {
                    plant: 'wtp',
                    demo: wtpStore.state.isDemo,
                    iter: () => wtpHistory.exportRows(querySpec, wtpStore.state.isDemo, false),
                  },
                ]
              : effectiveIpsIds.map((ipsId) => ({
                  plant: ipsId,
                  demo: ipsStations[ipsId].store.state.isDemo,
                  iter: () => ipsHistory[ipsId].exportRows(querySpec, ipsStations[ipsId].store.state.isDemo, false),
                }));

        for (const src of sources) {
          const sourceLabel = src.demo ? 'DEMO / SIMULATION' : 'RTU';
          const rows = src.iter();
          try {
            for await (const row of rows) {
              if (sheet && sheetRows >= MAX_SHEET_DATA_ROWS) {
                sheet.commit();
                sheetIdx++;
                sheetRows = 0;
                sheet = makeProcessSheet();
              }
              const dtIst = formatIstTimestamp(row.sampledAt);
              const label = formatProcessSignalLabel(src.plant, row.signal);
              const unit = processSignalUnit(row.signal);

              if (sheet) {
                sheet.addRow(
                  mod === 'ips'
                    ? {
                        dtIst: sanitizeSpreadsheetText(dtIst),
                        dtUtc: sanitizeSpreadsheetText(row.sampledAt),
                        station: sanitizeSpreadsheetText(src.plant),
                        signal: sanitizeSpreadsheetText(label),
                        value: formatProcessCellForExcel(row.value, row.signal),
                        unit: sanitizeSpreadsheetText(unit),
                        resolution: res,
                        source: sourceLabel,
                      }
                    : {
                        dtIst: sanitizeSpreadsheetText(dtIst),
                        dtUtc: sanitizeSpreadsheetText(row.sampledAt),
                        signal: sanitizeSpreadsheetText(label),
                        value: formatProcessCellForExcel(row.value, row.signal),
                        unit: sanitizeSpreadsheetText(unit),
                        resolution: res,
                        source: sourceLabel,
                      },
                ).commit();
                sheetRows++;
              }

              if (csv) {
                await ensureCsvHeader(csv);
                const cols =
                  mod === 'ips'
                    ? [
                        sanitizeCsvCell(dtIst),
                        sanitizeCsvCell(row.sampledAt),
                        sanitizeCsvCell(src.plant),
                        sanitizeCsvCell(label),
                        sanitizeCsvCell(formatProcessCellForCsv(row.value, row.signal)),
                        sanitizeCsvCell(unit),
                        sanitizeCsvCell(res),
                        sanitizeCsvCell(sourceLabel),
                      ]
                    : [
                        sanitizeCsvCell(dtIst),
                        sanitizeCsvCell(row.sampledAt),
                        sanitizeCsvCell(label),
                        sanitizeCsvCell(formatProcessCellForCsv(row.value, row.signal)),
                        sanitizeCsvCell(unit),
                        sanitizeCsvCell(res),
                        sanitizeCsvCell(sourceLabel),
                      ];
                await writeChunkWithDrain(csv.stream, `${cols.join(',')}\r\n`);
              }
              modCount++;
            }
          } finally {
            await rows.return(undefined).catch(() => {});
          }
        }

        if (sheet) sheet.commit();
        await finalizeCsv(csv);
      }

      rowCounts[mod] = modCount;
      totalRows += modCount;
    }

    if (workbook && xlsxPath && xlsxFilename) {
      await workbook.commit();
      const stat = await fs.promises.stat(xlsxPath);
      attachments.unshift({
        filename: xlsxFilename,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filePath: xlsxPath,
        sizeBytes: stat.size,
      });
    }

    const totalBytes = attachments.reduce((sum, att) => sum + att.sizeBytes, 0);
    const generatedAtIst = formatIstTimestamp(nowUtc);

    if (totalBytes > spec.maxAttachmentBytes) {
      await cleanup();
      const limitMb = (spec.maxAttachmentBytes / (1024 * 1024)).toFixed(1);
      const actualMb = (totalBytes / (1024 * 1024)).toFixed(1);
      if (
        !ohtResolutionOverride &&
        modules.includes('oht') &&
        effectiveOhtIds.length > 50 &&
        (window.resolution === '1m' || window.resolution === '5m')
      ) {
        const note = `Auto-rolled up OHT data from ${window.resolution} to 1h because the initial attachment (${actualMb} MiB) exceeded the ${limitMb} MiB limit for ${effectiveOhtIds.length} OHTs.`;
        return runBuildAttempt('1h', note);
      }
      const content = renderReportEmailContent({
        reportName: spec.reportName,
        window,
        modules,
        ohtIds: spec.ohtIds,
        ipsIds: spec.ipsIds,
        ohtCount: allOhtIds.length,
        rowCounts,
        totalRows,
        generatedAtIst,
        format: spec.format,
        isDemo,
        statusNote: `Attachment size (${actualMb} MiB) exceeded the ${limitMb} MiB limit. Choose a shorter window, fewer modules, CSV format, or a subset of stations.`,
      });
      return {
        status: 'too_large',
        window,
        rowCounts,
        totalRows,
        totalBytes,
        attachments: [],
        ...content,
        isDemo,
        cleanup: async () => {},
      };
    }

    const content = renderReportEmailContent({
      reportName: spec.reportName,
      window,
      modules,
      ohtIds: spec.ohtIds,
      ipsIds: spec.ipsIds,
      ohtCount: allOhtIds.length,
      rowCounts,
      totalRows,
      generatedAtIst,
      format: spec.format,
      isDemo,
      statusNote: autoRollupNote,
    });

    if (totalRows === 0) {
      await cleanup();
      return {
        status: 'empty',
        window,
        rowCounts,
        totalRows: 0,
        totalBytes: 0,
        attachments: [],
        ...content,
        isDemo,
        cleanup: async () => {},
      };
    }

    return {
      status: 'ready',
      window,
      rowCounts,
      totalRows,
      totalBytes,
      attachments,
      ...content,
      isDemo,
      cleanup,
    };
  };

  try {
    return await runBuildAttempt();
  } catch (err) {
    await cleanup();
    throw err;
  } finally {
    isBuildActive = false;
  }
}
