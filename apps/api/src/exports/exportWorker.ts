import ExcelJS from 'exceljs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  OHT_IDS,
  ohtHasFlowMeter,
  type ExportJob,
  type CreateExportRequest,
  type HistoryRecord,
  type HistoryResponse,
} from '@dbl-scada/contracts';
import { historyService } from '../history/historyService.js';
import { auditService } from '../auth/audit.js';

interface QueuedExportTask {
  job: ExportJob;
  request: CreateExportRequest;
}

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]|^[\s\u0000-\u001f]+[=+\-@]/;

/**
 * Neutralize spreadsheet formula triggers (CWE-1236) in text cells.
 */
export function sanitizeSpreadsheetText(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.length === 0) return '';
  const first = str.charCodeAt(0);
  // Fast path for ASCII digits and letters (cannot match formula triggers or leading spaces)
  if ((first >= 48 && first <= 57) || (first >= 65 && first <= 122)) {
    return str;
  }
  if (FORMULA_TRIGGER_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Sanitize and RFC-4180 quote a CSV cell with CWE-1236 formula neutralization.
 */
export function sanitizeCsvCell(val: unknown): string {
  const safe = sanitizeSpreadsheetText(val);
  if (/[",\r\n\t]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

class ExportWorker {
  public jobs = new Map<string, ExportJob>();
  private exportDir: string;
  private activeJobsCount = 0;
  private readonly maxConcurrentJobs = 2; // Concurrency limit to prevent heap exhaustion
  private readonly maxQueuedJobs = 50;
  private readonly maxTrackedJobs = 100;
  private jobQueue: QueuedExportTask[] = [];
  public static readonly MAX_EXPORT_RECORDS = 1000000; // Bounded envelope ceiling

  constructor() {
    const configuredDir = process.env.EXPORT_TEMP_DIR?.trim();
    this.exportDir = configuredDir
      ? path.resolve(configuredDir)
      : path.resolve(process.cwd(), 'temp_exports');
    if (!fs.existsSync(this.exportDir)) {
      fs.mkdirSync(this.exportDir, { recursive: true });
    }

    // Periodic cleanup of expired temporary export files (older than 2 hours)
    setInterval(() => this.cleanupExpiredFiles(), 15 * 60 * 1000).unref();
  }

  getExportDir(): string {
    return this.exportDir;
  }

  private resolveSafeExportPath(filename: string): string | null {
    const safeFilename = path.basename(filename);
    if (!safeFilename || safeFilename === '.' || safeFilename === '..') {
      return null;
    }
    const normalizedRoot = path.resolve(this.exportDir) + path.sep;
    const fp = path.resolve(this.exportDir, safeFilename);
    if (!fp.startsWith(normalizedRoot)) {
      return null;
    }
    return fp;
  }

  private isJobExpired(job: ExportJob, nowMs = Date.now()): boolean {
    if (!job.expiresAt) return false;
    const expMs = Date.parse(job.expiresAt);
    return Number.isFinite(expMs) && nowMs > expMs;
  }

  private evictJob(id: string): void {
    const job = this.jobs.get(id);
    if (job?.filename) {
      const fp = this.resolveSafeExportPath(job.filename);
      if (fp && fs.existsSync(fp)) {
        try {
          fs.unlinkSync(fp);
        } catch {
          // Ignore file removal errors
        }
      }
    }
    this.jobs.delete(id);
  }

  getJob(jobId: string): ExportJob | null {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    if (this.isJobExpired(job)) {
      this.evictJob(jobId);
      return null;
    }
    return job;
  }

  getFilePath(jobId: string): string | null {
    const job = this.getJob(jobId);
    if (!job || !job.filename) return null;

    const fp = this.resolveSafeExportPath(job.filename);
    if (!fp) return null;

    try {
      const stat = fs.statSync(fp);
      return stat.isFile() ? fp : null;
    } catch {
      return null;
    }
  }

  async createExportJob(request: CreateExportRequest, actor: string): Promise<ExportJob> {
    if (this.jobQueue.length >= this.maxQueuedJobs) {
      throw new Error('Export queue capacity reached; please wait for pending exports to complete');
    }

    if (this.jobs.size >= this.maxTrackedJobs) {
      this.cleanupExpiredFiles();
      while (this.jobs.size >= this.maxTrackedJobs) {
        const evictableEntry = Array.from(this.jobs.entries()).find(
          ([, existing]) => existing.status === 'COMPLETED' || existing.status === 'FAILED'
        );
        if (!evictableEntry) break;
        this.evictJob(evictableEntry[0]);
      }
    }

    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const ext = request.format === 'csv' ? 'csv' : 'xlsx';
    const filename = `DBL_Gandhisagar_OHT_History_${timestamp}_${id.slice(0, 8)}.${ext}`;

    const job: ExportJob = {
      id,
      ownerUsername: actor,
      status: 'QUEUED',
      format: request.format,
      filename,
      totalRows: null,
      processedRows: 0,
      progressPercent: 0,
      downloadUrl: `/api/v1/exports/${id}/file`,
      createdAt: new Date().toISOString(),
      completedAt: null,
      expiresAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString(), // 2 hr TTL
      errorMessage: null,
    };

    this.jobs.set(id, job);

    auditService
      .log(actor, 'EXPORT_REQUESTED', {
        jobId: id,
        format: request.format,
        query: request.query,
      })
      .catch(() => {});

    // Enqueue job with concurrency limiting
    this.jobQueue.push({ job, request });
    this.processQueue();

    return job;
  }

  private async processQueue(): Promise<void> {
    if (this.activeJobsCount >= this.maxConcurrentJobs || this.jobQueue.length === 0) {
      return;
    }

    const nextTask = this.jobQueue.shift();
    if (!nextTask) return;

    this.activeJobsCount++;

    try {
      await this.processJob(nextTask.job, nextTask.request);
    } catch {
      nextTask.job.status = 'FAILED';
      nextTask.job.errorMessage = 'Export generation failed due to an internal server error';
    } finally {
      this.activeJobsCount--;
      // Process next queued job
      this.processQueue();
    }
  }

  private async processJob(job: ExportJob, request: CreateExportRequest): Promise<void> {
    job.status = 'PROCESSING';
    job.progressPercent = 10;

    // Enforce safe record ceiling to protect against heap exhaustion
    const requestedLimit = request.query?.limit ? Number(request.query.limit) : ExportWorker.MAX_EXPORT_RECORDS;
    const boundedLimit = Math.min(Math.max(1, requestedLimit), ExportWorker.MAX_EXPORT_RECORDS);


    // Pin preset boundaries for the whole export, even across IST midnight.
    const first = await historyService.getHistory({
      ...request.query, limit: Math.min(boundedLimit, 10000),
    });
    const total = Math.min(first.totalEstimated, boundedLimit);
    if (!request.query.limit && first.totalEstimated > boundedLimit)
      throw new Error('Export too large. Use a shorter period or daily intervals.');
    job.totalRows = total;
    job.progressPercent = 30;
    async function* pages() {
      let page = first;
      let count = 0;
      for (;;) {
        yield* page.records;
        count += page.records.length;
        job.processedRows = count;
        job.progressPercent = Math.min(99, 30 + Math.floor(69 * count / Math.max(1,total)));
        if (!page.nextCursor || count >= boundedLimit) break;
        if (!page.records.length) throw new Error('History pagination did not advance');
        page = await historyService.getHistory({
          ...request.query, preset: 'custom',
          from: first.queryBoundsUtc.from, to: first.queryBoundsUtc.to,
          cursor: page.nextCursor, limit: Math.min(10000, boundedLimit - count),
          includeTotal: false,
        });
      }
      if (!request.query.cursor && count !== total)
        throw new Error('History changed during export. Please retry.');
    }
    const records = pages();
    const historyRes = { ...first, filteredCount: total };

    const outPath = this.resolveSafeExportPath(job.filename);
    if (!outPath) {
      throw new Error('Resolved export file path escaped export directory');
    }

    const effectiveIds =
      request.query.ohtIds && request.query.ohtIds.length > 0 ? request.query.ohtIds : OHT_IDS;
    const includeFlowColumns = effectiveIds.some((id) => ohtHasFlowMeter(id));
    const exportOhtCount =
      request.query.ohtIds && request.query.ohtIds.length > 0
        ? request.query.ohtIds.length
        : new Set(first.records.map((r) => r.ohtId)).size || OHT_IDS.length;

    if (request.format === 'csv') {
      await this.generateCsv(outPath, records, includeFlowColumns);
    } else {
      await this.generateXlsx(outPath, records, historyRes, includeFlowColumns, exportOhtCount);
    }

    job.totalRows = job.processedRows;
    job.progressPercent = 100;
    job.status = 'COMPLETED';
    job.completedAt = new Date().toISOString();
  }

  private async generateCsv(
    outPath: string,
    records: AsyncIterable<HistoryRecord>,
    includeFlowColumns: boolean
  ): Promise<void> {
    const header = includeFlowColumns
      ? 'DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L,Flow_m3h,Totalizer_m3\n'
      : 'DateTime_IST,DateTime_UTC,OHT_ID,Level_Pct,Chlorine_mg_L\n';
    const writeStream = fs.createWriteStream(outPath, { encoding: 'utf8' });

    const writePromise = new Promise<void>((resolve, reject) => {
      writeStream.once('error', reject);
      writeStream.once('finish', resolve);
    });

    writeStream.write(header);

    const CSV_BATCH_LINES = 256;
    let lines: string[] = [];
    for await (const r of records) {
      const row = includeFlowColumns
        ? [
            sanitizeCsvCell(r.bucketAtIst),
            sanitizeCsvCell(r.bucketAt),
            sanitizeCsvCell(r.ohtId),
            sanitizeCsvCell(r.level_pct),
            sanitizeCsvCell(r.chlorine_mg_l),
            sanitizeCsvCell(r.flow_m3h),
            sanitizeCsvCell(r.totalizer_m3),
          ]
        : [
            sanitizeCsvCell(r.bucketAtIst),
            sanitizeCsvCell(r.bucketAt),
            sanitizeCsvCell(r.ohtId),
            sanitizeCsvCell(r.level_pct),
            sanitizeCsvCell(r.chlorine_mg_l),
          ];
      lines.push(`${row.join(',')}\n`);
      if (lines.length >= CSV_BATCH_LINES) {
        if (!writeStream.write(lines.join(''))) {
          await new Promise<void>((resolve) => writeStream.once('drain', resolve));
        }
        lines = [];
      }
    }
    if (lines.length > 0) {
      if (!writeStream.write(lines.join(''))) {
        await new Promise<void>((resolve) => writeStream.once('drain', resolve));
      }
    }

    writeStream.end();
    await writePromise;
  }

  private async generateXlsx(
    outPath: string,
    records: AsyncIterable<HistoryRecord>,
    meta: HistoryResponse,
    includeFlowColumns: boolean,
    ohtCount: number
  ): Promise<void> {
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: outPath, useStyles: true });
    workbook.creator = 'DBL Gandhisagar SCADA';
    workbook.created = new Date();

    // Sheet 1: Project Overview
    const summarySheet = workbook.addWorksheet('Overview');
    summarySheet.columns = [
      { header: 'Project Metadata Parameter', key: 'param', width: 35 },
      { header: 'Configured Value', key: 'value', width: 45 },
    ];
    summarySheet.addRow({ param: 'Project Owner', value: 'Dilip Buildcon Limited (DBL)' });
    summarySheet.addRow({ param: 'Project Title', value: 'Gandhisagar Package' });
    summarySheet.addRow({ param: 'Jurisdiction', value: 'District Neemuch, Madhya Pradesh' });
    summarySheet.addRow({ param: 'System Purpose', value: `${ohtCount} Overhead Tanks (OHTs) Monitoring SCADA` });
    summarySheet.addRow({
      param: 'Export Generated At (IST)',
      value: sanitizeSpreadsheetText(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })),
    });
    summarySheet.addRow({ param: 'Query Start (IST)', value: sanitizeSpreadsheetText(meta.queryBoundsIst.from) });
    summarySheet.addRow({ param: 'Query End (IST)', value: sanitizeSpreadsheetText(meta.queryBoundsIst.to) });
    summarySheet.addRow({ param: 'Aggregation Resolution', value: sanitizeSpreadsheetText(meta.resolution) });
    summarySheet.addRow({ param: 'Total Exported Rows', value: meta.filteredCount });

    // Format Summary Header
    summarySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    summarySheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF073A79' }, // DBL SCADA Navy Blue
    };

    // Sheet 2: Data
    const dataSheet = workbook.addWorksheet('Historical Data', { views: [{ state: 'frozen', xSplit: 0, ySplit: 1 }] });
    dataSheet.columns = includeFlowColumns
      ? [
          { header: 'Date & Time (IST)', key: 'dtIst', width: 22 },
          { header: 'Date & Time (UTC)', key: 'dtUtc', width: 24 },
          { header: 'OHT ID', key: 'ohtId', width: 14 },
          { header: 'Water Level (%)', key: 'level', width: 18 },
          { header: 'Residual Chlorine (mg/L)', key: 'chlorine', width: 26 },
          { header: 'Flow Rate (m³/h)', key: 'flow', width: 18 },
          { header: 'Cumulative Totalizer (m³)', key: 'totalizer', width: 26 },
        ]
      : [
          { header: 'Date & Time (IST)', key: 'dtIst', width: 22 },
          { header: 'Date & Time (UTC)', key: 'dtUtc', width: 24 },
          { header: 'OHT ID', key: 'ohtId', width: 14 },
          { header: 'Water Level (%)', key: 'level', width: 18 },
          { header: 'Residual Chlorine (mg/L)', key: 'chlorine', width: 26 },
        ];

    dataSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    dataSheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0669D4' }, // DBL SCADA Royal Blue
    };

    // Freeze header row and enable auto-filter
    summarySheet.commit();
    dataSheet.autoFilter = includeFlowColumns ? 'A1:G1' : 'A1:E1';

    for await (const r of records) {
      dataSheet.addRow(
        includeFlowColumns
          ? {
              dtIst: sanitizeSpreadsheetText(r.bucketAtIst),
              dtUtc: sanitizeSpreadsheetText(r.bucketAt),
              ohtId: sanitizeSpreadsheetText(r.ohtId),
              level: r.level_pct !== null ? Number(r.level_pct.toFixed(1)) : '—',
              chlorine: r.chlorine_mg_l !== null ? Number(r.chlorine_mg_l.toFixed(3)) : '—',
              flow: r.flow_m3h !== null ? Number(r.flow_m3h.toFixed(1)) : '—',
              totalizer: r.totalizer_m3 !== null ? Number(r.totalizer_m3.toFixed(1)) : '—',
            }
          : {
              dtIst: sanitizeSpreadsheetText(r.bucketAtIst),
              dtUtc: sanitizeSpreadsheetText(r.bucketAt),
              ohtId: sanitizeSpreadsheetText(r.ohtId),
              level: r.level_pct !== null ? Number(r.level_pct.toFixed(1)) : '—',
              chlorine: r.chlorine_mg_l !== null ? Number(r.chlorine_mg_l.toFixed(3)) : '—',
            }
      ).commit();
    }
    dataSheet.commit();

    // Sheet 3: Definitions and Units
    const defSheet = workbook.addWorksheet('Definitions & Units');
    defSheet.columns = [
      { header: 'Instrument / Tag', key: 'tag', width: 25 },
      { header: 'Engineering Unit', key: 'unit', width: 20 },
      { header: 'Physical Sensor Details', key: 'details', width: 50 },
    ];
    defSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    defSheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF073A79' },
    };

    defSheet.addRow({
      tag: 'Water Level (level_pct)',
      unit: '% (Percentage of Span)',
      details: '1x Hydrostatic / Ultrasonic Level Transmitter (LT) per OHT',
    });
    defSheet.addRow({
      tag: 'Residual Chlorine (chlorine_mg_l)',
      unit: 'mg/L (PPM)',
      details: '1x Potable Residual Chlorine Sensor on analyzer line',
    });
    if (includeFlowColumns) {
      defSheet.addRow({
        tag: 'Flow Rate (flow_m3h)',
        unit: 'm³/h',
        details: '1x Electromagnetic Flow Meter (Instantaneous output)',
      });
      defSheet.addRow({
        tag: 'Totalizer (totalizer_m3)',
        unit: 'm³',
        details: 'Same Electromagnetic Flow Meter (Integrated volume counter)',
      });
    }

    await workbook.commit();
  }

  public cleanupExpiredFiles(): void {
    try {
      const now = Date.now();
      if (!fs.existsSync(this.exportDir)) return;

      const files = fs.readdirSync(this.exportDir);
      for (const file of files) {
        const filePath = this.resolveSafeExportPath(file);
        if (!filePath) continue;
        try {
          const stat = fs.statSync(filePath);
          // Delete files older than 2 hours
          if (stat.isFile() && now - stat.mtimeMs > 2 * 3600 * 1000) {
            fs.unlinkSync(filePath);
          }
        } catch {
          // Ignore individual file unlink errors
        }
      }

      // Evict expired jobs from in-memory tracking
      for (const [id, job] of this.jobs.entries()) {
        if (this.isJobExpired(job, now)) {
          this.evictJob(id);
        }
      }
    } catch {
      // Non-fatal disk cleanup catch
    }
  }
}

export const exportWorker = new ExportWorker();
