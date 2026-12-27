import { env } from '../config/env.js';

interface RateLimitEntry {
  attempts: number;
  firstAttemptAt: number;
  lockedUntil: number | null;
}

const DEFAULT_MAX_ENTRIES = 10000;
const DEFAULT_MAX_USER_ATTEMPTS = 15;

export class LoginRateLimiter {
  private records = new Map<string, RateLimitEntry>();
  private readonly maxAttempts: number;
  private readonly maxUserAttempts: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;
  private readonly maxEntries: number;

  constructor(
    maxAttempts = 5,
    windowMinutes = 15,
    lockoutMinutes = 15,
    maxEntries = DEFAULT_MAX_ENTRIES,
    maxUserAttempts = DEFAULT_MAX_USER_ATTEMPTS
  ) {
    this.maxAttempts = Math.max(1, maxAttempts);
    this.maxUserAttempts = Math.max(this.maxAttempts, maxUserAttempts);
    this.windowMs = Math.max(1, windowMinutes) * 60 * 1000;
    this.lockoutMs = Math.max(1, lockoutMinutes) * 60 * 1000;
    this.maxEntries = Math.max(100, maxEntries);
  }

  private buildKeys(ip: string, username?: string): Array<{ key: string; limit: number }> {
    const cleanIp = (ip || 'unknown').slice(0, 64);
    const keys: Array<{ key: string; limit: number }> = [
      { key: `ip:${cleanIp}`, limit: this.maxAttempts },
    ];
    if (username && typeof username === 'string') {
      const cleanUser = username.trim().toLowerCase().slice(0, 128);
      if (cleanUser.length > 0) {
        keys.push({ key: `ip_user:${cleanIp}:${cleanUser}`, limit: this.maxAttempts });
        // Username-only limiter prevents rotating-IP brute force against one account
        keys.push({ key: `user:${cleanUser}`, limit: this.maxUserAttempts });
      }
    }
    return keys;
  }

  private isKeyLocked(key: string, now: number): { locked: boolean; remainingSeconds: number } {
    const entry = this.records.get(key);
    if (!entry) return { locked: false, remainingSeconds: 0 };

    if (entry.lockedUntil && now < entry.lockedUntil) {
      const remaining = Math.ceil((entry.lockedUntil - now) / 1000);
      return { locked: true, remainingSeconds: remaining };
    }

    if (entry.lockedUntil && now >= entry.lockedUntil) {
      this.records.delete(key);
      return { locked: false, remainingSeconds: 0 };
    }

    if (now - entry.firstAttemptAt > this.windowMs) {
      this.records.delete(key);
    }

    return { locked: false, remainingSeconds: 0 };
  }

  private enforceCapacity(now: number): void {
    if (this.records.size < this.maxEntries) return;

    this.cleanup(now);
    if (this.records.size < this.maxEntries) return;

    // Prefer evicting oldest non-locked entries first; fall back to oldest entry overall
    for (const [key, entry] of this.records.entries()) {
      if (!entry.lockedUntil || now >= entry.lockedUntil) {
        this.records.delete(key);
        if (this.records.size < this.maxEntries) return;
      }
    }

    while (this.records.size >= this.maxEntries) {
      const oldestKey = this.records.keys().next().value;
      if (!oldestKey) break;
      this.records.delete(oldestKey);
    }
  }

  private recordKeyFailure(
    key: string,
    now: number,
    limit = this.maxAttempts
  ): { locked: boolean; attemptsLeft: number } {
    let entry = this.records.get(key);

    if (!entry || now - entry.firstAttemptAt > this.windowMs) {
      if (!entry) {
        this.enforceCapacity(now);
      }
      entry = { attempts: 1, firstAttemptAt: now, lockedUntil: null };
      this.records.set(key, entry);
      if (entry.attempts >= limit) {
        entry.lockedUntil = now + this.lockoutMs;
        return { locked: true, attemptsLeft: 0 };
      }
      return { locked: false, attemptsLeft: limit - 1 };
    }

    entry.attempts += 1;
    if (entry.attempts >= limit) {
      entry.lockedUntil = now + this.lockoutMs;
      return { locked: true, attemptsLeft: 0 };
    }

    return { locked: false, attemptsLeft: limit - entry.attempts };
  }

  isLocked(ip: string, username?: string): { locked: boolean; remainingSeconds: number } {
    const now = Date.now();
    let maxRemaining = 0;
    let locked = false;

    for (const { key } of this.buildKeys(ip, username)) {
      const status = this.isKeyLocked(key, now);
      if (status.locked) {
        locked = true;
        maxRemaining = Math.max(maxRemaining, status.remainingSeconds);
      }
    }

    return { locked, remainingSeconds: maxRemaining };
  }

  recordFailedAttempt(ip: string, username?: string): { locked: boolean; attemptsLeft: number } {
    const now = Date.now();
    let locked = false;
    let minAttemptsLeft = this.maxAttempts;

    for (const { key, limit } of this.buildKeys(ip, username)) {
      const result = this.recordKeyFailure(key, now, limit);
      if (result.locked) locked = true;
      minAttemptsLeft = Math.min(minAttemptsLeft, result.attemptsLeft);
    }

    return { locked, attemptsLeft: minAttemptsLeft };
  }

  recordSuccessfulLogin(ip: string, username?: string): void {
    for (const { key } of this.buildKeys(ip, username)) {
      this.records.delete(key);
    }
  }

  cleanup(now = Date.now()): void {
    for (const [key, entry] of this.records.entries()) {
      const lockoutExpired = entry.lockedUntil !== null && now >= entry.lockedUntil;
      const windowExpired = entry.lockedUntil === null && now - entry.firstAttemptAt > this.windowMs;
      if (lockoutExpired || windowExpired) {
        this.records.delete(key);
      }
    }
  }

  getTrackedEntryCount(): number {
    return this.records.size;
  }
}

export const loginRateLimiter = new LoginRateLimiter(
  env.RATE_LIMIT_MAX_ATTEMPTS,
  env.RATE_LIMIT_WINDOW_MINUTES,
  env.RATE_LIMIT_WINDOW_MINUTES
);

setInterval(() => loginRateLimiter.cleanup(), 5 * 60 * 1000).unref();
