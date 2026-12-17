import crypto from 'crypto';
import cookie from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config/env.js';
import { scadaDb } from '../storage/db.js';

export type UserRole = 'operator' | 'admin' | 'viewer';

export interface UserSession {
  sessionId: string;
  username: string;
  role: UserRole;
  displayName: string;
  ipAddress: string;
  userAgent: string;
  userAgentHash: string;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
  csrfToken: string;
}

export interface SessionValidationContext {
  userAgent?: string;
}

const SESSION_ID_PATTERN = /^[a-f0-9]{64}$/;
const MAX_SESSIONS = 500;
const ABSOLUTE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
const TOUCH_PERSIST_INTERVAL_MS = 60 * 1000; // Persist lastAccessedAt at most once per minute

interface StoredSessionEntry {
  sessionHash: string;
  username: string;
  role: UserRole;
  displayName: string;
  ipAddress: string;
  userAgent: string;
  userAgentHash: string;
  createdAt: number;
  lastAccessedAt: number;
  lastPersistedTouchAt: number;
  expiresAt: number;
  csrfToken: string;
}

function hashSha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function constantTimeHexEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Derive a non-reversible truncated fingerprint from a session ID for logging and ownership binding.
 */
export function getSessionFingerprint(sessionId: string): string {
  return `sid_${hashSha256(sessionId).slice(0, 12)}`;
}

class SessionStore {
  private sessions = new Map<string, StoredSessionEntry>();
  private readonly ttlMs = ABSOLUTE_TTL_MS;
  private readonly idleTimeoutMs = IDLE_TIMEOUT_MS;
  private readonly maxSessions = MAX_SESSIONS;

  async hydrateFromDb(): Promise<void> {
    const now = Date.now();
    const persisted = await scadaDb.loadActiveSessions(now, this.idleTimeoutMs);
    for (const rec of persisted) {
      if (this.sessions.has(rec.sessionHash)) continue;
      if (rec.expiresAt <= now || now - rec.lastAccessedAt > this.idleTimeoutMs) continue;
      const role: UserRole =
        rec.role === 'admin' || rec.role === 'operator' || rec.role === 'viewer'
          ? rec.role
          : 'operator';
      this.sessions.set(rec.sessionHash, {
        sessionHash: rec.sessionHash,
        username: rec.username,
        role,
        displayName: rec.displayName,
        ipAddress: rec.ipAddress,
        userAgent: 'hydrated',
        userAgentHash: rec.userAgentHash,
        createdAt: rec.createdAt,
        lastAccessedAt: rec.lastAccessedAt,
        lastPersistedTouchAt: rec.lastAccessedAt,
        expiresAt: rec.expiresAt,
        csrfToken: rec.csrfToken,
      });
    }
  }

  createSession(
    username: string,
    role: UserRole,
    displayName: string,
    ipAddress: string,
    userAgent: string
  ): UserSession {
    const now = Date.now();
    this.cleanup(now);

    // Enforce bounded session map size by evicting least-recently-used sessions
    while (this.sessions.size >= this.maxSessions) {
      let oldestKey: string | null = null;
      let oldestAccessedAt = Infinity;
      for (const [id, entry] of this.sessions.entries()) {
        if (entry.lastAccessedAt < oldestAccessedAt) {
          oldestAccessedAt = entry.lastAccessedAt;
          oldestKey = id;
        }
      }
      if (!oldestKey) break;
      this.sessions.delete(oldestKey);
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    const sessionHash = hashSha256(sessionId);
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const normalizedUa = userAgent || 'unknown';
    const userAgentHash = hashSha256(normalizedUa);
    const expiresAt = now + this.ttlMs;

    const entry: StoredSessionEntry = {
      sessionHash,
      username,
      role,
      displayName,
      ipAddress,
      userAgent: normalizedUa,
      userAgentHash,
      createdAt: now,
      lastAccessedAt: now,
      lastPersistedTouchAt: now,
      expiresAt,
      csrfToken,
    };

    this.sessions.set(sessionHash, entry);
    scadaDb
      .saveSession({
        sessionHash,
        username,
        role,
        displayName,
        ipAddress,
        userAgentHash,
        createdAt: now,
        lastAccessedAt: now,
        expiresAt,
        csrfToken,
      })
      .catch(() => {});

    return {
      sessionId,
      username,
      role,
      displayName,
      ipAddress,
      userAgent: normalizedUa,
      userAgentHash,
      createdAt: now,
      lastAccessedAt: now,
      expiresAt,
      csrfToken,
    };
  }

  /**
   * Look up a session ONLY after HMAC cookie signature verification has already succeeded.
   */
  getSessionByVerifiedId(
    verifiedSessionId: string,
    context?: SessionValidationContext
  ): UserSession | null {
    if (!verifiedSessionId || !SESSION_ID_PATTERN.test(verifiedSessionId)) {
      return null;
    }

    const incomingHash = hashSha256(verifiedSessionId);
    const entry = this.sessions.get(incomingHash);
    if (!entry) {
      return null;
    }

    const now = Date.now();
    if (now > entry.expiresAt || now - entry.lastAccessedAt > this.idleTimeoutMs) {
      this.sessions.delete(incomingHash);
      scadaDb.deleteSession(incomingHash).catch(() => {});
      return null;
    }

    // Validate stored session integrity
    if (
      !constantTimeHexEquals(entry.sessionHash, incomingHash) ||
      typeof entry.csrfToken !== 'string' ||
      entry.csrfToken.length < 32
    ) {
      this.sessions.delete(incomingHash);
      scadaDb.deleteSession(incomingHash).catch(() => {});
      return null;
    }

    // Bind User-Agent integrity when provided
    if (context?.userAgent !== undefined) {
      const incomingUaHash = hashSha256(context.userAgent || 'unknown');
      if (!constantTimeHexEquals(entry.userAgentHash, incomingUaHash)) {
        return null;
      }
    }

    entry.lastAccessedAt = now;
    if (now - entry.lastPersistedTouchAt >= TOUCH_PERSIST_INTERVAL_MS) {
      entry.lastPersistedTouchAt = now;
      scadaDb.touchSession(incomingHash, now).catch(() => {});
    }

    return {
      sessionId: verifiedSessionId,
      username: entry.username,
      role: entry.role,
      displayName: entry.displayName,
      ipAddress: entry.ipAddress,
      userAgent: entry.userAgent,
      userAgentHash: entry.userAgentHash,
      createdAt: entry.createdAt,
      lastAccessedAt: entry.lastAccessedAt,
      expiresAt: entry.expiresAt,
      csrfToken: entry.csrfToken,
    };
  }

  /**
   * Verify a signed session cookie (`<sessionId>.<hmac>`) and return the active session.
   * Rejects unsigned, empty, or tampered cookies fail-closed.
   */
  getSessionFromSignedCookie(
    signedCookie: string,
    context?: SessionValidationContext
  ): UserSession | null {
    if (
      !signedCookie ||
      typeof signedCookie !== 'string' ||
      signedCookie.length > 512 ||
      !signedCookie.includes('.')
    ) {
      return null;
    }

    const unsigned = cookie.unsign(signedCookie, env.SESSION_SECRET);
    if (!unsigned.valid || !unsigned.value) {
      return null;
    }

    return this.getSessionByVerifiedId(unsigned.value, context);
  }

  /**
   * Always requires a valid HMAC-signed cookie string; never accepts raw unsigned session IDs.
   */
  getSession(signedCookie: string, context?: SessionValidationContext): UserSession | null {
    return this.getSessionFromSignedCookie(signedCookie, context);
  }

  destroySessionById(verifiedSessionId: string): boolean {
    if (!verifiedSessionId || !SESSION_ID_PATTERN.test(verifiedSessionId)) {
      return false;
    }
    const sessionHash = hashSha256(verifiedSessionId);
    const deleted = this.sessions.delete(sessionHash);
    scadaDb.deleteSession(sessionHash).catch(() => {});
    return deleted;
  }

  /** Check the session behind an open socket without extending its idle timeout. */
  monitorSession(verifiedSessionId: string): () => boolean {
    const sessionHash = hashSha256(verifiedSessionId);
    return () => {
      const entry = this.sessions.get(sessionHash);
      const now = Date.now();
      return !!entry && now < entry.expiresAt && now - entry.lastAccessedAt <= this.idleTimeoutMs;
    };
  }

  /**
   * Destroy a session only after validating the signed cookie's HMAC signature.
   */
  destroySession(signedCookie: string): boolean {
    if (
      !signedCookie ||
      typeof signedCookie !== 'string' ||
      signedCookie.length > 512 ||
      !signedCookie.includes('.')
    ) {
      return false;
    }
    const unsigned = cookie.unsign(signedCookie, env.SESSION_SECRET);
    if (!unsigned.valid || !unsigned.value) {
      return false;
    }
    return this.destroySessionById(unsigned.value);
  }

  cleanup(now = Date.now()): void {
    for (const [id, session] of this.sessions.entries()) {
      if (now > session.expiresAt || now - session.lastAccessedAt > this.idleTimeoutMs) {
        this.sessions.delete(id);
      }
    }
    scadaDb.cleanupExpiredSessions(now, this.idleTimeoutMs).catch(() => {});
  }
}

export const sessionStore = new SessionStore();

// Run periodic cleanup every 15 minutes
setInterval(() => sessionStore.cleanup(), 15 * 60 * 1000).unref();

function extractUserAgent(request: FastifyRequest): string {
  const ua = request.headers['user-agent'];
  return typeof ua === 'string' && ua.length > 0 ? ua : 'unknown';
}

/**
 * Resolve the authenticated session fail-closed from the signed cookie (or verified request.user).
 */
export function resolveRequestSession(request: FastifyRequest): UserSession | null {
  const userAgent = extractUserAgent(request);
  const rawCookie = request.cookies?.dbl_scada_session;

  if (rawCookie) {
    return sessionStore.getSessionFromSignedCookie(rawCookie, { userAgent });
  }

  const attachedUser = (request as { user?: UserSession }).user;
  if (attachedUser && attachedUser.sessionId) {
    return sessionStore.getSessionByVerifiedId(attachedUser.sessionId, { userAgent });
  }

  return null;
}

/**
 * Ensure request has an active authenticated session, sending 401 fail-closed otherwise.
 */
export function requireAuthenticatedSession(
  request: FastifyRequest,
  reply: FastifyReply
): UserSession | null {
  const session = resolveRequestSession(request);
  if (!session) {
    reply.status(401).send({
      code: 'UNAUTHORIZED',
      message: 'Authentication session required',
    });
    return null;
  }
  return session;
}

/**
 * Enforce role-based access control on a verified session, sending 403 otherwise.
 */
export function requireRoles(
  session: UserSession,
  reply: FastifyReply,
  allowedRoles: readonly UserRole[]
): boolean {
  if (!allowedRoles.includes(session.role)) {
    reply.status(403).send({
      code: 'FORBIDDEN',
      message: 'Insufficient role permissions for this operation',
    });
    return false;
  }
  return true;
}
