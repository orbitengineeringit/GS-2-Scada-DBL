import crypto from 'crypto';
import { FastifyInstance, FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { resolveRequestSession } from './session.js';

const CSRF_COMPARE_KEY = crypto.randomBytes(32);
const CSRF_HOOK_REGISTERED = Symbol('dbl.scada.csrfHookRegistered');

function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const providedMac = crypto.createHmac('sha256', CSRF_COMPARE_KEY).update(provided, 'utf8').digest();
  const expectedMac = crypto.createHmac('sha256', CSRF_COMPARE_KEY).update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(providedMac, expectedMac);
}

/**
 * Validate x-csrf-token header against active verified user session using constant-time comparison.
 */
export async function verifyCsrfToken(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const method = request.method;

  // Safe HTTP methods do not require CSRF protection
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return;
  }

  const session = resolveRequestSession(request);
  if (!session) {
    return reply.status(401).send({
      code: 'UNAUTHORIZED',
      message: 'Authentication session required',
    });
  }

  const csrfHeader = request.headers['x-csrf-token'];
  const expectedToken = session.csrfToken;

  if (
    !csrfHeader ||
    typeof csrfHeader !== 'string' ||
    !expectedToken ||
    typeof expectedToken !== 'string' ||
    !constantTimeTokenMatch(csrfHeader, expectedToken)
  ) {
    return reply.status(403).send({
      success: false,
      code: 'INVALID_CSRF_TOKEN',
      error: 'Invalid or missing CSRF token',
      message: 'Invalid or missing CSRF token',
    });
  }
}

/**
 * Fastify plugin enforcing CSRF protection across all mutating /api/v1/* endpoints
 * except /api/v1/auth/login (including /api/v1/auth/logout).
 */
const csrfPlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const instance = fastify as FastifyInstance & { [CSRF_HOOK_REGISTERED]?: boolean };
  if (instance[CSRF_HOOK_REGISTERED]) {
    return;
  }
  instance[CSRF_HOOK_REGISTERED] = true;

  fastify.addHook('preValidation', async (request: FastifyRequest, reply: FastifyReply) => {
    const method = request.method;
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return;
    }

    const pathname = request.url.split('?')[0];

    // Only login is exempt (user does not yet have a session/CSRF token)
    if (pathname === '/api/v1/auth/login') {
      return;
    }

    if (!pathname.startsWith('/api/v1/')) {
      return;
    }

    await verifyCsrfToken(request, reply);
  });
};

// Set skip-override so this plugin's hooks apply globally to the parent Fastify instance
(csrfPlugin as unknown as Record<symbol, boolean>)[Symbol.for('skip-override')] = true;

export const csrfProtectionPlugin = csrfPlugin;
