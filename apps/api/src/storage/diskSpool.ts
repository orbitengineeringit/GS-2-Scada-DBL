import fs from 'fs';
import path from 'path';

export type SpoolRecordType = 'minute' | 'hour' | 'alarm' | 'audit' | 'intake' | 'wtp' | 'ips01' | 'ips03' | 'ips06' | 'ips08' | 'ips04' | 'ips071' | 'ips12' | 'ips17' | 'ips18' | 'ips20';

export interface SpoolEntry<T = unknown> {
  type: SpoolRecordType;
  ts: string;
  payload: T;
}

export interface DiskSpoolOptions {
  dir: string;
  maxBytes?: number;
  chunkRotateBytes?: number;
  minFreeBytes?: number;
}

export interface SpoolReplayResult {
  replayed: number;
  quarantined: number;
  remaining: number;
}

export type SpoolBatchHandler = (entries: SpoolEntry[]) => Promise<number | void>;

const DEFAULT_MAX_BYTES = 536_870_912; // 512 MiB
const DEFAULT_CHUNK_ROTATE_BYTES = 10 * 1024 * 1024; // 10 MiB
const DEFAULT_MIN_FREE_BYTES = 256 * 1024 * 1024; // 256 MiB
const CHUNK_FILE_REGEX = /^pending\.(\d+)\.ndjson$/;
const VALID_SPOOL_TYPES = new Set<SpoolRecordType>(['minute', 'hour', 'alarm', 'audit','intake','wtp','ips01','ips03','ips06','ips08','ips04','ips071','ips12','ips17','ips18','ips20']);

function formatChunkFilename(seq: number): string {
  return `pending.${String(seq).padStart(6, '0')}.ndjson`;
}

function isValidSpoolEntry(value: unknown): value is SpoolEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.type === 'string' &&
    VALID_SPOOL_TYPES.has(obj.type as SpoolRecordType) &&
    typeof obj.ts === 'string' &&
    'payload' in obj
  );
}

/**
 * Durable fsync-backed NDJSON Disk WAL Spool.
 * Buffers minute/hour/alarm/audit records when Postgres is unavailable or paused.
 */
export class DiskSpool {
  public readonly dir: string;
  public readonly maxBytes: number;
  public readonly chunkRotateBytes: number;
  public readonly minFreeBytes: number;

  private isReplaying = false;
  private replayingChunkPath: string | null = null;
  private cachedPendingCount: number | null = null;
  private lastDiskWarnAt = 0;
  private lastCapWarnAt = 0;

  constructor(options: DiskSpoolOptions) {
    this.dir = path.resolve(options.dir);
    this.maxBytes =
      typeof options.maxBytes === 'number' && options.maxBytes > 0
        ? options.maxBytes
        : DEFAULT_MAX_BYTES;
    this.chunkRotateBytes =
      typeof options.chunkRotateBytes === 'number' && options.chunkRotateBytes > 0
        ? options.chunkRotateBytes
        : DEFAULT_CHUNK_ROTATE_BYTES;
    this.minFreeBytes =
      typeof options.minFreeBytes === 'number' && options.minFreeBytes >= 0
        ? options.minFreeBytes
        : DEFAULT_MIN_FREE_BYTES;
  }

  private ensureDir(): boolean {
    try {
      if (!fs.existsSync(this.dir)) {
        fs.mkdirSync(this.dir, { recursive: true });
      }
      return true;
    } catch (err) {
      this.warnThrottled('disk', `[DiskSpool] Failed to ensure spool directory ${this.dir}: ${(err as Error).message}`);
      return false;
    }
  }

  private warnThrottled(kind: 'disk' | 'cap', message: string): void {
    const now = Date.now();
    if (kind === 'disk') {
      if (now - this.lastDiskWarnAt > 30_000) {
        this.lastDiskWarnAt = now;
        console.warn(message);
      }
    } else if (now - this.lastCapWarnAt > 30_000) {
      this.lastCapWarnAt = now;
      console.warn(message);
    }
  }

  private listChunkFiles(): Array<{ seq: number; filename: string; fullPath: string; size: number }> {
    if (!fs.existsSync(this.dir)) {
      return [];
    }
    const entries = fs.readdirSync(this.dir);
    const chunks: Array<{ seq: number; filename: string; fullPath: string; size: number }> = [];
    for (const name of entries) {
      const match = CHUNK_FILE_REGEX.exec(name);
      if (!match) continue;
      const seq = Number.parseInt(match[1], 10);
      if (!Number.isFinite(seq) || seq < 1) continue;
      const fullPath = path.join(this.dir, name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile()) {
          chunks.push({ seq, filename: name, fullPath, size: stat.size });
        }
      } catch {
        // Ignore transient file removal
      }
    }
    chunks.sort((a, b) => a.seq - b.seq);
    return chunks;
  }

  private hasEnoughFreeDisk(incomingBytes: number): boolean {
    if (this.minFreeBytes <= 0) return true;
    try {
      const stat = fs.statfsSync(this.dir);
      const bavail = Number(stat.bavail ?? stat.bfree ?? 0);
      const bsize = Number(stat.bsize ?? 0);
      const freeBytes = bavail * bsize;
      if (!Number.isFinite(freeBytes)) return true;
      if (freeBytes - incomingBytes < this.minFreeBytes) {
        this.warnThrottled(
          'disk',
          `[DiskSpool] Free disk space (${Math.round(freeBytes / (1024 * 1024))} MiB) below safety floor (${Math.round(this.minFreeBytes / (1024 * 1024))} MiB); refusing spool write`
        );
        return false;
      }
      return true;
    } catch {
      // If statfsSync is unavailable on a virtual filesystem, allow bounded write
      return true;
    }
  }

  private atomicAppendLine(filePath: string, lineBuf: Buffer): void {
    let fd: number | undefined;
    try {
      fd = fs.openSync(filePath, 'a');
      let written = 0;
      while (written < lineBuf.length) {
        written += fs.writeSync(fd, lineBuf, written, lineBuf.length - written);
      }
      fs.fsyncSync(fd);
    } finally {
      if (fd !== undefined) {
        fs.closeSync(fd);
      }
    }
  }

  private atomicRewriteFile(filePath: string, content: string): void {
    const tmpPath = `${filePath}.tmp`;
    const buf = Buffer.from(content, 'utf8');
    let fd: number | undefined;
    try {
      fd = fs.openSync(tmpPath, 'w');
      let written = 0;
      while (written < buf.length) {
        written += fs.writeSync(fd, buf, written, buf.length - written);
      }
      fs.fsyncSync(fd);
    } finally {
      if (fd !== undefined) {
        fs.closeSync(fd);
      }
    }
    fs.renameSync(tmpPath, filePath);
  }

  private quarantineLine(rawLine: string, sourceFile: string, lineNumber: number, reason: string): void {
    const quarantinePath = path.join(this.dir, 'quarantine.ndjson');
    const record = JSON.stringify({
      quarantinedAt: new Date().toISOString(),
      sourceFile,
      lineNumber,
      reason,
      raw: rawLine,
    });
    try {
      this.atomicAppendLine(quarantinePath, Buffer.from(`${record}\n`, 'utf8'));
    } catch (err) {
      console.warn(`[DiskSpool] Failed writing quarantine record: ${(err as Error).message}`);
    }
    console.warn(`[DiskSpool] Quarantined malformed line in ${sourceFile}:${lineNumber} (${reason})`);
  }

  /**
   * Synchronously append a record to the active chunk file with fsync durability.
   * Returns true if persisted to spool, false if dropped due to disk floor or spool cap.
   */
  append<T>(type: SpoolRecordType, payload: T): boolean {
    if (!this.ensureDir()) {
      return false;
    }

    const entry: SpoolEntry<T> = {
      type,
      ts: new Date().toISOString(),
      payload,
    };
    const lineBuf = Buffer.from(`${JSON.stringify(entry)}\n`, 'utf8');

    if (!this.hasEnoughFreeDisk(lineBuf.length)) {
      return false;
    }

    const chunks = this.listChunkFiles();
    const totalBytes = chunks.reduce((acc, c) => acc + c.size, 0);
    if (totalBytes + lineBuf.length > this.maxBytes) {
      this.warnThrottled(
        'cap',
        `[DiskSpool] Spool byte limit reached (${totalBytes}/${this.maxBytes} bytes); refusing new spool write`
      );
      return false;
    }

    let targetPath: string;
    if (chunks.length === 0) {
      targetPath = path.join(this.dir, formatChunkFilename(1));
    } else {
      const latest = chunks[chunks.length - 1];
      const beingReplayed = this.replayingChunkPath === latest.fullPath;
      const needsRotation = latest.size > 0 && latest.size + lineBuf.length > this.chunkRotateBytes;
      if (beingReplayed || needsRotation) {
        targetPath = path.join(this.dir, formatChunkFilename(latest.seq + 1));
      } else {
        targetPath = latest.fullPath;
      }
    }

    try {
      this.atomicAppendLine(targetPath, lineBuf);
      if (this.cachedPendingCount !== null) {
        this.cachedPendingCount += 1;
      }
      return true;
    } catch (err) {
      console.warn(`[DiskSpool] Atomic append failed: ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * Return number of pending records waiting across all chunk files.
   */
  getPendingCount(): number {
    if (this.cachedPendingCount !== null) {
      return this.cachedPendingCount;
    }
    const chunks = this.listChunkFiles();
    let count = 0;
    for (const chunk of chunks) {
      try {
        const text = fs.readFileSync(chunk.fullPath, 'utf8');
        const lines = text.split('\n');
        for (const line of lines) {
          if (line.trim().length > 0) {
            count++;
          }
        }
      } catch {
        // Ignore transient read error
      }
    }
    this.cachedPendingCount = count;
    return count;
  }

  getTotalBytes(): number {
    return this.listChunkFiles().reduce((acc, c) => acc + c.size, 0);
  }

  /**
   * Replay up to `batchSize` valid records in strict FIFO order.
   * Quarantines malformed/partial crash-tail lines without stalling valid records.
   */
  async replayBatch(handler: SpoolBatchHandler, batchSize = 100): Promise<SpoolReplayResult> {
    if (this.isReplaying) {
      return { replayed: 0, quarantined: 0, remaining: this.getPendingCount() };
    }

    this.isReplaying = true;
    const boundedBatchSize = Math.max(1, Math.trunc(batchSize));
    let totalReplayed = 0;
    let totalQuarantined = 0;

    try {
      const chunks = this.listChunkFiles();
      for (const chunk of chunks) {
        if (totalReplayed >= boundedBatchSize) {
          break;
        }

        this.replayingChunkPath = chunk.fullPath;
        let content: string;
        try {
          content = fs.readFileSync(chunk.fullPath, 'utf8');
        } catch {
          this.replayingChunkPath = null;
          continue;
        }

        const rawLines = content.split('\n');
        const validEntries: SpoolEntry[] = [];
        let consumedLines = 0;
        let chunkQuarantined = 0;
        const needed = boundedBatchSize - totalReplayed;

        for (let i = 0; i < rawLines.length; i++) {
          const rawLine = rawLines[i];
          const trimmed = rawLine.trim();
          if (trimmed.length === 0) {
            consumedLines = i + 1;
            continue;
          }

          let parsed: unknown;
          let invalidReason: string | null = null;
          try {
            parsed = JSON.parse(trimmed);
            if (!isValidSpoolEntry(parsed)) {
              invalidReason = 'invalid spool entry schema';
            }
          } catch (err) {
            invalidReason = (err as Error).message || 'JSON parse error';
          }

          if (invalidReason) {
            this.quarantineLine(rawLine, chunk.filename, i + 1, invalidReason);
            chunkQuarantined++;
            consumedLines = i + 1;
            continue;
          }

          validEntries.push(parsed as SpoolEntry);
          consumedLines = i + 1;
          if (validEntries.length >= needed) {
            break;
          }
        }

        let succeededInChunk = 0;
        let handlerFailed = false;
        if (validEntries.length > 0) {
          try {
            const handledCount = await handler(validEntries);
            if (typeof handledCount === 'number' && Number.isFinite(handledCount)) {
              succeededInChunk = Math.max(0, Math.min(validEntries.length, Math.trunc(handledCount)));
            } else {
              succeededInChunk = validEntries.length;
            }
          } catch {
            succeededInChunk = 0;
            handlerFailed = true;
          }
        }

        totalReplayed += succeededInChunk;
        totalQuarantined += chunkQuarantined;

        // Determine exact remaining lines in this chunk:
        // If handler partially succeeded (succeededInChunk < validEntries.length),
        // keep the un-replayed valid entries plus everything after consumedLines.
        const unconsumedValidLines: string[] = [];
        if (succeededInChunk < validEntries.length) {
          for (let j = succeededInChunk; j < validEntries.length; j++) {
            unconsumedValidLines.push(JSON.stringify(validEntries[j]));
          }
        }
        const trailingLines = rawLines
          .slice(consumedLines)
          .filter((line) => line.trim().length > 0);
        const remainingLines = [...unconsumedValidLines, ...trailingLines];

        if (remainingLines.length === 0) {
          try {
            fs.unlinkSync(chunk.fullPath);
          } catch {
            // Ignore if already removed
          }
        } else if (succeededInChunk > 0 || chunkQuarantined > 0) {
          this.atomicRewriteFile(chunk.fullPath, `${remainingLines.join('\n')}\n`);
        }

        this.cachedPendingCount = null;
        this.replayingChunkPath = null;

        if (handlerFailed || succeededInChunk < validEntries.length) {
          break;
        }
      }
    } finally {
      this.replayingChunkPath = null;
      this.isReplaying = false;
    }

    return {
      replayed: totalReplayed,
      quarantined: totalQuarantined,
      remaining: this.getPendingCount(),
    };
  }
}
