import crypto from 'crypto';
import { FastifyPluginAsync } from 'fastify';
import { LoginRequestSchema } from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import {
  verifyPassword,
  isValidArgon2idHash,
  getDummyArgon2idHash,
} from '../auth/password.js';
import {
  sessionStore,
  getSessionFingerprint,
  resolveRequestSession,
  requireAuthenticatedSession,
} from '../auth/session.js';
import { loginRateLimiter } from '../auth/rateLimiter.js';
import { auditService } from '../auth/audit.js';
import { csrfProtectionPlugin } from '../auth/csrf.js';

const USERNAME_COMPARE_KEY = crypto.randomBytes(32);
const MAX_USERNAME_LENGTH = 128;
const MAX_PASSWORD_LENGTH = 256;

function constantTimeEquals(a: string, b: string): boolean {
  const macA = crypto.createHmac('sha256', USERNAME_COMPARE_KEY).update(a, 'utf8').digest();
  const macB = crypto.createHmac('sha256', USERNAME_COMPARE_KEY).update(b, 'utf8').digest();
  return crypto.timingSafeEqual(macA, macB);
}

function getSessionCookieClearOptions() {
  return {
    path: '/',
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax' as const,
  };
}

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  // Register global CSRF protection hook across mutating SCADA endpoints (idempotent)
  await fastify.register(csrfProtectionPlugin);

  // Login endpoint with IP + username rate limiting and constant-time Argon2id verification
  fastify.post('/login', async (request, reply) => {
    const ip = request.ip || '127.0.0.1';
    const ipLockStatus = loginRateLimiter.isLocked(ip);

    if (ipLockStatus.locked) {
      return reply.status(429).send({
        code: 'RATE_LIMITED',
        message: `Too many failed login attempts. Try again in ${ipLockStatus.remainingSeconds} seconds.`,
      });
    }

    const parseResult = LoginRequestSchema.safeParse(request.body);
    if (
      !parseResult.success ||
      parseResult.data.username.length > MAX_USERNAME_LENGTH ||
      parseResult.data.password.length > MAX_PASSWORD_LENGTH
    ) {
      return reply.status(400).send({
        code: 'INVALID_CREDENTIALS_PAYLOAD',
        message: 'Username and password must be provided within length bounds',
      });
    }

    const { username, password } = parseResult.data;

    const userLockStatus = loginRateLimiter.isLocked(ip, username);
    if (userLockStatus.locked) {
      return reply.status(429).send({
        code: 'RATE_LIMITED',
        message: `Too many failed login attempts. Try again in ${userLockStatus.remainingSeconds} seconds.`,
      });
    }

    const configuredUsername = env.SCADA_USERNAME;
    const configuredHash = env.SCADA_PASSWORD_HASH;
    const isAuthConfigured =
      typeof configuredUsername === 'string' &&
      configuredUsername.length > 0 &&
      isValidArgon2idHash(configuredHash);

    const isUsernameMatch =
      isAuthConfigured && constantTimeEquals(username, configuredUsername);

    // Always run full Argon2id verification to mitigate timing user-enumeration
    const targetHash =
      isUsernameMatch && isAuthConfigured
        ? configuredHash
        : await getDummyArgon2idHash();

    const isPasswordValid = await verifyPassword(password, targetHash);

    if (!isAuthConfigured) {
      await auditService.log('system', 'AUTH_MISCONFIGURED', {
        reason: 'INVALID_OR_PLACEHOLDER_PASSWORD_HASH',
        ip,
      });
    }

    if (!isAuthConfigured || !isUsernameMatch || !isPasswordValid) {
      loginRateLimiter.recordFailedAttempt(ip, username);
      await auditService.log(username, 'LOGIN_FAILED', {
        reason: 'INVALID_CREDENTIALS',
        ip,
      });
      return reply.status(401).send({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid username or password',
      });
    }

    // Success: reset rate limiter and create bound session
    loginRateLimiter.recordSuccessfulLogin(ip, username);
    const role: 'admin' | 'operator' = configuredUsername.toLowerCase().includes('admin')
      ? 'admin'
      : 'operator';
    const displayName =
      role === 'admin' ? 'SCADA System Administrator' : 'SCADA Control Room Operator';

    const session = sessionStore.createSession(
      configuredUsername,
      role,
      displayName,
      ip,
      typeof request.headers['user-agent'] === 'string'
        ? request.headers['user-agent']
        : 'unknown'
    );

    const sessionRef = getSessionFingerprint(session.sessionId);
    await auditService.log(
      configuredUsername,
      'LOGIN_SUCCESS',
      { sessionRef, ip },
      sessionRef
    );

    // Set signed HttpOnly session cookie
    reply.setCookie('dbl_scada_session', session.sessionId, {
      path: '/',
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'lax',
      signed: true,
      maxAge: 12 * 3600, // 12 hours
    });

    return reply.send({
      authenticated: true,
      user: {
        username: session.username,
        role: session.role,
        displayName: session.displayName,
      },
      csrfToken: session.csrfToken,
      sessionExpiresAt: new Date(session.expiresAt).toISOString(),
    });
  });

  // Logout endpoint (requires active authenticated session + valid CSRF token)
  fastify.post('/logout', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const sessionRef = getSessionFingerprint(session.sessionId);
    await auditService.log(
      session.username,
      'LOGOUT',
      { sessionRef, ip: request.ip || '127.0.0.1' },
      sessionRef
    );

    sessionStore.destroySessionById(session.sessionId);
    reply.clearCookie('dbl_scada_session', getSessionCookieClearOptions());

    return reply.send({ success: true, message: 'Logged out successfully' });
  });

  // Session check
  fastify.get('/session', async (request, reply) => {
    const hasCookie = Boolean(request.cookies?.dbl_scada_session);
    const session = resolveRequestSession(request);

    if (!session) {
      if (hasCookie) {
        reply.clearCookie('dbl_scada_session', getSessionCookieClearOptions());
      }
      return reply.send({
        authenticated: false,
        user: null,
        sessionExpiresAt: null,
      });
    }

    return reply.send({
      authenticated: true,
      user: {
        username: session.username,
        role: session.role,
        displayName: session.displayName,
      },
      csrfToken: session.csrfToken,
      sessionExpiresAt: new Date(session.expiresAt).toISOString(),
    });
  });
};
