import crypto from 'crypto';
import { scadaDb } from '../storage/db.js';

export interface AuditRecord {
  id: string;
  actor: string;
  sessionId: string | null;
  action: string;
  contextJson: Record<string, unknown>;
  createdAt: string;
}

const SENSITIVE_KEY_PATTERN = /password|pass|secret|csrf|token|cookie|authorization|private.?key/i;
const SESSION_KEY_PATTERN = /^sessionid$/i;
const MAX_SANITIZE_DEPTH = 5;

/**
 * Convert a raw session ID into a non-reversible truncated SHA-256 fingerprint
 * so raw session bearer tokens never enter audit logs.
 */
export function redactSessionId(sessionId: string | null | undefined): string | null {
  if (!sessionId || typeof sessionId !== 'string') {
    return null;
  }
  if (/^sid_[a-f0-9]{12}$/.test(sessionId)) {
    return sessionId;
  }
  const digest = crypto.createHash('sha256').update(sessionId, 'utf8').digest('hex');
  return `sid_${digest.slice(0, 12)}`;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth >= MAX_SANITIZE_DEPTH) {
    return '[TRUNCATED]';
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SESSION_KEY_PATTERN.test(key)) {
        out[key] = typeof val === 'string' ? redactSessionId(val) : null;
      } else if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeValue(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function sanitizeAuditContext(context: Record<string, unknown>): Record<string, unknown> {
  const sanitized = sanitizeValue(context, 0);
  if (sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)) {
    return sanitized as Record<string, unknown>;
  }
  return {};
}

class AuditService {
  private inMemoryLog: AuditRecord[] = [];
  private readonly maxMemoryLogs = 1000;

  async log(
    actor: string,
    action: string,
    context: Record<string, unknown> = {},
    sessionId: string | null = null
  ): Promise<AuditRecord> {
    const safeActor = typeof actor === 'string' ? actor.slice(0, 128) : 'unknown';
    const record: AuditRecord = {
      id: crypto.randomUUID(),
      actor: safeActor,
      sessionId: redactSessionId(sessionId),
      action,
      contextJson: sanitizeAuditContext(context),
      createdAt: new Date().toISOString(),
    };

    this.inMemoryLog.unshift(record);
    if (this.inMemoryLog.length > this.maxMemoryLogs) {
      this.inMemoryLog.pop();
    }

    await scadaDb.recordAuditLog(record).catch((err) => {
      console.warn('[Audit] Failed to persist audit record:', (err as Error).message);
    });

    return record;
  }

  getRecentLogs(limit = 50): AuditRecord[] {
    const safeLimit = Math.max(1, Math.min(limit, this.maxMemoryLogs));
    return this.inMemoryLog.slice(0, safeLimit);
  }
}

export const auditService = new AuditService();
