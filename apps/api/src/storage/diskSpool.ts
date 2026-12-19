import crypto from 'crypto';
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
  priorityHeadroomBytes?: number;
  maxQuarantineBytes?: number;
}

export interface SpoolReplayResult {
  replayed: number;
  quarantined: number;
  remaining: number;
}

export interface SpoolBatchOutcome {
  committed: number;
  nonTransientFailures?: Array<{ index: number; reason: string }>;
  pause?: boolean;
}

export type SpoolBatchHandler = (
  entries: SpoolEntry[]
) => Promise<number | void | SpoolBatchOutcome>;

const DEFAULT_MAX_BYTES = 536_870_912; // 512 MiB
const DEFAULT_CHUNK_ROTATE_BYTES = 10 * 1024 * 1024; // 10 MiB
const DEFAULT_MIN_FREE_BYTES = 256 * 1024 * 1024; // 256 MiB
const DEFAULT_PRIORITY_HEADROOM_BYTES = 16 * 1024 * 1024; // 16 MiB reserved for alarm/audit
const DEFAULT_MAX_QUARANTINE_BYTES = 50 * 1024 * 1024; // 50 MiB quarantine cap
const MAX_POISON_RETRIES = 3;
const MAX_RETRY_MAP_KEYS = 10_000;
const CHUNK_FILE_REGEX = /^pending\.(\d+)\.ndjson$/;
const VALID_SPOOL_TYPES = new Set<SpoolRecordType>(['minute', 'hour', 'alarm', 'audit','intake','wtp','ips01','ips03','ips06','ips08','ips04','ips071','ips12','ips17','ips18','ips20']);
const PRIORITY_SPOOL_TYPES = new Set<SpoolRecordType>(['alarm', 'audit']);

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
  public readonly priorityHeadroomBytes: number;
  public readonly maxQuarantineBytes: number;

  private isReplaying = false;
  private replayingChunkPath: string | null = null;
  private cachedPendingCount: number | null = null;
  private lastDiskWarnAt = 0;
  private lastCapWarnAt = 0;
  private lastQuarantineWarnAt = 0;
  private checkedTrailingNewlineFiles = new Set<string>();
  private poisonRetries = new Map<string, number>();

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
    this.priorityHeadroomBytes =
      typeof options.priorityHeadroomBytes === 'number' && options.priorityHeadroomBytes >= 0
        ? Math.min(options.priorityHeadroomBytes, this.maxBytes)
        : this.maxBytes > DEFAULT_PRIORITY_HEADROOM_BYTES * 2
          ? DEFAULT_PRIORITY_HEADROOM_BYTES
          : Math.floor(this.maxBytes * 0.1);
    this.maxQuarantineBytes =
      typeof options.maxQuarantineBytes === 'number' && options.maxQuarantineBytes >= 0
        ? options.maxQuarantineBytes
        : DEFAULT_MAX_QUARANTINE_BYTES;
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

  private warnThrottled(kind: 'disk' | 'cap' | 'quarantine', message: string): void {
    const now = Date.now();
    if (kind === 'disk') {
      if (now - this.lastDiskWarnAt > 30_000) {
        this.lastDiskWarnAt = now;
        console.warn(message);
      }
    } else if (kind === 'quarantine') {
      if (now - this.lastQuarantineWarnAt > 30_000) {
        this.lastQuarantineWarnAt = now;
        console.warn(message);
      }
    } else if (now - this.lastCapWarnAt > 30_000) {
      this.lastCapWarnAt = now;
      console.warn(message);
    }
  }

  private fsyncDir(): void {
    let fd: number | undefined;
    try {
      fd = fs.openSync(this.dir, 'r');
      fs.fsyncSync(fd);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (
        code === 'EINVAL' ||
        code === 'EBADF' ||
        code === 'EPERM' ||
        code === 'EISDIR' ||
        code === 'ENOSYS'
      ) {
        return;
      }
      this.warnThrottled(
        'disk',
        `[DiskSpool] Parent directory fsync warning for ${this.dir}: ${(err as Error).message}`
      );
    } finally {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd);
        } catch {
          // Ignore close error
        }
      }
    }
  }

  private ensureTrailingNewline(filePath: string): void {
    if (this.checkedTrailingNewlineFiles.has(filePath)) return;
    if (!fs.existsSync(filePath)) {
      this.checkedTrailingNewlineFiles.add(filePath);
      return;
    }
    let fd: number | undefined;
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > 0) {
        fd = fs.openSync(filePath, 'r+');
        const lastByte = Buffer.alloc(1);
        const read = fs.readSync(fd, lastByte, 0, 1, stat.size - 1);
        if (read === 1 && lastByte[0] !== 0x0a) {
          const nl = Buffer.from('\n', 'utf8');
          fs.writeSync(fd, nl, 0, nl.length, stat.size);
          fs.fsyncSync(fd);
          console.warn(`[DiskSpool] Recovered missing trailing newline in ${path.basename(filePath)}`);
        }
      }
      this.checkedTrailingNewlineFiles.add(filePath);
    } finally {
      if (fd !== undefined) {
        fs.closeSync(fd);
      }
    }
  }

  private makeRetryKey(filename: string, rawLine: string): string {
    return crypto.createHash('sha256').update(filename).update('\0').update(rawLine).digest('hex');
  }

  private bumpRetryCount(key: string): number {
    if (!this.poisonRetries.has(key) && this.poisonRetries.size >= MAX_RETRY_MAP_KEYS) {
      const oldest = this.poisonRetries.keys().next().value;
      if (oldest !== undefined) {
        this.poisonRetries.delete(oldest);
      }
    }
    const next = (this.poisonRetries.get(key) ?? 0) + 1;
    this.poisonRetries.set(key, next);
    return next;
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
    this.fsyncDir();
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
    const recordBuf = Buffer.from(`${record}\n`, 'utf8');
    try {
      const existed = fs.existsSync(quarantinePath);
      if (existed) {
        const size = fs.statSync(quarantinePath).size;
        if (size + recordBuf.length > this.maxQuarantineBytes) {
          this.warnThrottled(
            'quarantine',
            `[DiskSpool] quarantine.ndjson reached cap (${size}/${this.maxQuarantineBytes} bytes); skipping quarantine append for ${sourceFile}:${lineNumber} (${reason})`
          );
          return;
        }
      }
      this.atomicAppendLine(quarantinePath, recordBuf);
      if (!existed) {
        this.fsyncDir();
      }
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
    const effectiveMaxBytes = PRIORITY_SPOOL_TYPES.has(type)
      ? this.maxBytes
      : Math.max(0, this.maxBytes - this.priorityHeadroomBytes);
    if (totalBytes + lineBuf.length > effectiveMaxBytes) {
      this.warnThrottled(
        'cap',
        `[DiskSpool] Spool byte limit reached for ${type} (${totalBytes}/${effectiveMaxBytes} bytes; max=${this.maxBytes}); refusing new spool write`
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
      const existed = fs.existsSync(targetPath);
      if (existed) {
        this.ensureTrailingNewline(targetPath);
      }
      this.atomicAppendLine(targetPath, lineBuf);
      if (!existed) {
        this.checkedTrailingNewlineFiles.add(targetPath);
        this.fsyncDir();
      }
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
   * Quarantines malformed/partial crash-tail lines and persistent non-transient
   * poison pills (after 3 attempts) without stalling valid records.
   * Rewrites/truncates each chunk file at most once per replay pass.
   */
  async replayBatch(
    handler: SpoolBatchHandler,
    batchSize = 100,
    handlerBatchSize = batchSize
  ): Promise<SpoolReplayResult> {
    if (this.isReplaying) {
      return { replayed: 0, quarantined: 0, remaining: this.getPendingCount() };
    }

    this.isReplaying = true;
    const boundedBatchSize = Math.max(1, Math.trunc(batchSize));
    const boundedSliceSize = Math.max(1, Math.min(boundedBatchSize, Math.trunc(handlerBatchSize)));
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
        let cursorIdx = 0;
        let chunkReplayed = 0;
        let chunkQuarantined = 0;
        let pauseReplay = false;
        const keptLines: string[] = [];

        while (cursorIdx < rawLines.length && totalReplayed < boundedBatchSize) {
          const batch: Array<{
            entry: SpoolEntry;
            rawLine: string;
            retryKey: string;
            lineIndex: number;
          }> = [];
          const needed = Math.min(boundedSliceSize, boundedBatchSize - totalReplayed);

          for (let i = cursorIdx; i < rawLines.length; i++) {
            const rawLine = rawLines[i];
            const trimmed = rawLine.trim();
            if (trimmed.length === 0) {
              cursorIdx = i + 1;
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
              totalQuarantined++;
              cursorIdx = i + 1;
              continue;
            }

            batch.push({
              entry: parsed as SpoolEntry,
              rawLine: trimmed,
              retryKey: this.makeRetryKey(chunk.filename, trimmed),
              lineIndex: i,
            });
            cursorIdx = i + 1;
            if (batch.length >= needed) {
              break;
            }
          }

          if (batch.length === 0) {
            break;
          }

          let committedCount = 0;
          const nonTransientByIndex = new Map<number, string>();
          let handlerRequestedPause = false;

          try {
            const outcome = await handler(batch.map((b) => b.entry));
            if (typeof outcome === 'number' && Number.isFinite(outcome)) {
              committedCount = Math.max(0, Math.min(batch.length, Math.trunc(outcome)));
              if (committedCount < batch.length) {
                handlerRequestedPause = true;
              }
            } else if (outcome && typeof outcome === 'object') {
              committedCount = Math.max(0, Math.min(batch.length, Math.trunc(outcome.committed)));
              if (Array.isArray(outcome.nonTransientFailures)) {
                for (const failure of outcome.nonTransientFailures) {
                  if (
                    Number.isInteger(failure.index) &&
                    failure.index >= committedCount &&
                    failure.index < batch.length
                  ) {
                    nonTransientByIndex.set(failure.index, failure.reason);
                  }
                }
              }
              handlerRequestedPause = Boolean(outcome.pause);
            } else {
              committedCount = batch.length;
            }
          } catch {
            committedCount = 0;
            handlerRequestedPause = true;
          }

          let quarantinedPoisonInBatch = false;
          let quarantinedIndex = -1;
          let waitedPoisonInBatch = false;

          for (let j = 0; j < batch.length; j++) {
            const item = batch[j];
            if (j < committedCount) {
              this.poisonRetries.delete(item.retryKey);
              chunkReplayed++;
              totalReplayed++;
              continue;
            }

            const nonTransientReason = nonTransientByIndex.get(j);
            if (nonTransientReason !== undefined) {
              const attempts = this.bumpRetryCount(item.retryKey);
              if (attempts >= MAX_POISON_RETRIES) {
                this.quarantineLine(
                  item.rawLine,
                  chunk.filename,
                  item.lineIndex + 1,
                  `non-transient error after ${attempts} attempts: ${nonTransientReason}`
                );
                this.poisonRetries.delete(item.retryKey);
                chunkQuarantined++;
                totalQuarantined++;
                quarantinedPoisonInBatch = true;
                quarantinedIndex = j;
                // Resume FIFO scanning right after the quarantined poison pill
                cursorIdx = item.lineIndex + 1;
                break;
              } else {
                keptLines.push(item.rawLine);
                waitedPoisonInBatch = true;
                console.warn(
                  `[DiskSpool] Non-transient error on ${chunk.filename}:${item.lineIndex + 1} (attempt ${attempts}/${MAX_POISON_RETRIES}): ${nonTransientReason}`
                );
                continue;
              }
            }

            keptLines.push(item.rawLine);
          }

          if (quarantinedPoisonInBatch && quarantinedIndex >= 0) {
            // Do not pause: continue replaying remaining records immediately in FIFO order
            continue;
          }

          if (handlerRequestedPause || waitedPoisonInBatch || committedCount < batch.length) {
            pauseReplay = true;
            break;
          }
        }

        const trailingLines = rawLines
          .slice(cursorIdx)
          .map((line) => line.trim())
          .filter((line) => line.length > 0);
        const remainingLines = [...keptLines, ...trailingLines];

        if (remainingLines.length === 0) {
          try {
            fs.unlinkSync(chunk.fullPath);
            this.checkedTrailingNewlineFiles.delete(chunk.fullPath);
            this.fsyncDir();
          } catch {
            // Ignore if already removed
          }
        } else if (chunkReplayed > 0 || chunkQuarantined > 0) {
          this.atomicRewriteFile(chunk.fullPath, `${remainingLines.join('\n')}\n`);
        }

        this.cachedPendingCount = null;
        this.replayingChunkPath = null;

        if (pauseReplay) {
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
