import {IPS_STATION_IDS} from '@dbl-scada/contracts';
import fs from 'fs';
import path from 'path';
import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { sessionStore, type UserSession } from './auth/session.js';
import { wsManager } from './live/wsServer.js';
import { authRoutes } from './routes/authRoutes.js';
import { projectRoutes } from './routes/projectRoutes.js';
import { ohtRoutes } from './routes/ohtRoutes.js';
import { intakeRoutes, wtpRoutes, processRoutes } from './routes/intakeRoutes.js';
import { historyRoutes } from './routes/historyRoutes.js';
import { alarmRoutes } from './routes/alarmRoutes.js';
import { exportRoutes } from './routes/exportRoutes.js';
import { healthRoutes } from './routes/healthRoutes.js';
import { reportEmailRoutes } from './routes/reportEmailRoutes.js';
import { csrfProtectionPlugin } from './auth/csrf.js';

const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const HASHED_ASSET_REGEX = /^\/assets\/[^/]+-[^/]+\.[^/]+$/;

function resolveStaticDistRoot(): string {
  return path.resolve(
    env.WEB_DIST_DIR?.trim() || path.resolve(process.cwd(), '../../apps/web/dist')
  );
}
const DEV_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

const PUBLIC_EXACT_PATHS = new Set([
  '/health/live',
  '/health/ready',
  '/api/v1/auth/login',
  '/api/v1/auth/session',
  '/api/v1/project',
]);

export function buildCspPolicy(
  allowedOrigins: ReadonlySet<string>,
  nodeEnv: string = env.NODE_ENV
): string {
  let connectSrc = "'self' ws: wss:";
  if (nodeEnv === 'production') {
    const wsHosts = new Set<string>();
    for (const origin of allowedOrigins) {
      try {
        const parsed = new URL(origin);
        if (parsed.protocol === 'https:') {
          wsHosts.add(`wss://${parsed.host}`);
        } else if (parsed.protocol === 'http:') {
          wsHosts.add(`ws://${parsed.host}`);
        }
      } catch {
        // Skip invalid origin entries
      }
    }
    connectSrc = wsHosts.size > 0 ? `'self' ${Array.from(wsHosts).join(' ')}` : "'self'";
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    `connect-src ${connectSrc}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

function normalizeOrigin(origin: string): string | null {
  try {
    const parsed = new URL(origin.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function buildAllowedOriginSet(): Set<string> {
  const allowed = new Set<string>();
  for (const raw of env.CORS_ORIGIN.split(',')) {
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (!trimmed || trimmed === '*') continue;
    const normalized = normalizeOrigin(trimmed);
    if (normalized) {
      allowed.add(normalized);
    }
  }

  if (env.NODE_ENV !== 'production') {
    for (const devOrigin of DEV_ALLOWED_ORIGINS) {
      allowed.add(devOrigin);
    }
  }

  return allowed;
}

function extractUserAgent(headers: Record<string, string | string[] | undefined>): string {
  const ua = headers['user-agent'];
  return typeof ua === 'string' && ua.length > 0 ? ua : 'unknown';
}

export async function buildServer(): Promise<FastifyInstance> {
  await sessionStore.hydrateFromDb();

  const server = Fastify({
    logger: false, // Clean test/runtime logs; errors logged explicitly without secrets
    bodyLimit: 1_048_576, // 1 MiB payload ceiling
    trustProxy: env.TRUST_PROXY_LOOPBACK ? ['127.0.0.1', '::1'] : false,
  });

  const allowedOrigins = buildAllowedOriginSet();
  const cspPolicy = buildCspPolicy(allowedOrigins, env.NODE_ENV);

  const isOriginAllowed = (rawOrigin: string | string[] | undefined): boolean => {
    const candidate = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    if (!candidate) return false;
    const normalized = normalizeOrigin(candidate);
    return normalized !== null && allowedOrigins.has(normalized);
  };

  // Explicit CORS allowlist (never wildcard with credentials)
  await server.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        // Non-browser / same-origin requests without Origin header: omit CORS headers
        cb(null, false);
        return;
      }
      if (isOriginAllowed(origin)) {
        const normalized = normalizeOrigin(origin);
        cb(null, normalized ?? false);
        return;
      }
      cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept', 'x-csrf-token'],
  });

  // Security headers across all API responses
  server.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    reply.header('Content-Security-Policy', cspPolicy);
    if (env.NODE_ENV === 'production' || request.protocol === 'https') {
      reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    return payload;
  });

  // Cookie parsing with signature support
  await server.register(cookie, {
    secret: env.SESSION_SECRET,
  });

  // WebSockets setup
  await server.register(websocket);

  // Origin enforcement + Auth Guard Hook for protected REST & WS endpoints
  server.addHook('onRequest', async (request, reply) => {
    const pathname = request.url.split('?')[0];
    const rawOrigin = request.headers.origin;

    // Enforce explicit Origin allowlist for any browser request carrying an Origin header
    if (rawOrigin !== undefined && !isOriginAllowed(rawOrigin)) {
      return reply.status(403).send({
        code: 'CORS_ORIGIN_DENIED',
        message: 'Cross-origin request denied',
      });
    }

    // Prevent Cross-Site WebSocket Hijacking (CSWSH) in production when Origin is omitted
    if (pathname === '/api/v1/live' && env.NODE_ENV === 'production' && rawOrigin === undefined) {
      return reply.status(403).send({
        code: 'ORIGIN_REQUIRED',
        message: 'Origin header is required for WebSocket upgrade',
      });
    }

    // Exact-path public endpoints whitelist
    if (PUBLIC_EXACT_PATHS.has(pathname)) {
      return;
    }

    // Allow CORS preflight for allowed origins
    if (request.method === 'OPTIONS') {
      return;
    }

    // Let the /api/v1/live WebSocket handler reject unauthenticated/expired upgrades
    // with explicit WS close code 4401 (instead of HTTP 401 -> browser 1006)
    if (
      pathname === '/api/v1/live' &&
      typeof request.headers.upgrade === 'string' &&
      request.headers.upgrade.toLowerCase() === 'websocket'
    ) {
      return;
    }

    // Protect all /api/v1 endpoints (including /api/v1/auth/logout and /api/v1/live)
    if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) {
      const rawCookie = request.cookies.dbl_scada_session;
      if (!rawCookie) {
        return reply.status(401).send({
          code: 'UNAUTHORIZED',
          message: 'Authentication session required to access SCADA endpoints',
        });
      }

      const userAgent = extractUserAgent(request.headers);
      const session = sessionStore.getSessionFromSignedCookie(rawCookie, { userAgent });
      if (!session) {
        reply.clearCookie('dbl_scada_session', {
          path: '/',
          httpOnly: true,
          secure: env.COOKIE_SECURE,
          sameSite: 'lax',
        });
        return reply.status(401).send({
          code: 'SESSION_EXPIRED',
          message: 'Session has expired or is invalid',
        });
      }

      (request as { user?: UserSession }).user = session;
    }
  });

  // Authenticated WebSocket endpoint (PRD §3, §5.5, A01)
  server.get('/api/v1/live', { websocket: true }, (connection: any, req) => {
    const socket = connection?.socket ?? connection;
    const rawOrigin = req.headers.origin;

    if (
      (rawOrigin !== undefined && !isOriginAllowed(rawOrigin)) ||
      (env.NODE_ENV === 'production' && rawOrigin === undefined)
    ) {
      socket.close(4403, 'Forbidden: invalid WebSocket origin');
      return;
    }

    const rawCookie = req.cookies?.dbl_scada_session;
    if (!rawCookie) {
      socket.close(4401, 'Unauthorized: session cookie required');
      return;
    }

    const userAgent = extractUserAgent(req.headers);
    const session = sessionStore.getSessionFromSignedCookie(rawCookie, { userAgent });
    if (!session) {
      socket.close(4401, 'Unauthorized: session expired or invalid');
      return;
    }

    wsManager.addClient(socket, sessionStore.monitorSession(session.sessionId));
  });

  // Global CSRF Protection across mutating SCADA operations
  await server.register(csrfProtectionPlugin);

  // Register REST routes
  await server.register(healthRoutes, { prefix: '/health' });
  await server.register(authRoutes, { prefix: '/api/v1/auth' });
  await server.register(projectRoutes, { prefix: '/api/v1/project' });
  await server.register(ohtRoutes, { prefix: '/api/v1/ohts' });
  await server.register(intakeRoutes, { prefix: '/api/v1/intake' });
  for (const id of IPS_STATION_IDS) await server.register(processRoutes(id), { prefix: '/api/v1/ips/' + id });
  await server.register(wtpRoutes, { prefix: '/api/v1/wtp' });
  await server.register(historyRoutes, { prefix: '/api/v1/history' });
  await server.register(alarmRoutes, { prefix: '/api/v1/alarms' });
  await server.register(exportRoutes, { prefix: '/api/v1/exports' });
  await server.register(reportEmailRoutes, { prefix: '/api/v1/report-email' });

  // Sanitized global error handler (never leak stack traces, SQL, or config details)
  server.setErrorHandler((error, request, reply) => {
    const statusCode =
      typeof (error as { statusCode?: unknown })?.statusCode === 'number' &&
      (error as { statusCode: number }).statusCode >= 400 &&
      (error as { statusCode: number }).statusCode < 600
        ? (error as { statusCode: number }).statusCode
        : 500;

    if (error instanceof ZodError || error?.name === 'ZodError') {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        requestId: request.id,
      });
    }

    if (statusCode === 413) {
      return reply.status(413).send({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds maximum allowed size',
        requestId: request.id,
      });
    }

    if (statusCode >= 400 && statusCode < 500) {
      return reply.status(statusCode).send({
        code: 'BAD_REQUEST',
        message: statusCode === 400 ? 'Malformed request payload' : 'Request could not be processed',
        requestId: request.id,
      });
    }

    console.error(
      `[API] Unhandled internal error (${request.id}):`,
      error instanceof Error ? error.message : 'Unknown error'
    );

    return reply.status(500).send({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred',
      requestId: request.id,
    });
  });

  server.setNotFoundHandler((request, reply) => {
    const rawUrl = request.raw.url || request.url || '/';
    const rawPath = rawUrl.split('?')[0];

    if (
      !env.SERVE_STATIC_WEB ||
      rawPath === '/api' ||
      rawPath.startsWith('/api/') ||
      rawPath === '/health' ||
      rawPath.startsWith('/health/')
    ) {
      return reply.status(404).send({
        code: 'NOT_FOUND',
        message: 'Endpoint not found',
        requestId: request.id,
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return reply.status(405).send({
        code: 'METHOD_NOT_ALLOWED',
        message: 'Method not allowed',
        requestId: request.id,
      });
    }

    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      return reply.status(400).send({
        code: 'BAD_REQUEST',
        message: 'Malformed request path',
        requestId: request.id,
      });
    }

    if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
      return reply.status(403).send({
        code: 'FORBIDDEN',
        message: 'Path traversal denied',
        requestId: request.id,
      });
    }

    const segments = decodedPath.split('/').filter(Boolean);
    if (segments.some((seg) => seg === '.' || seg === '..')) {
      return reply.status(403).send({
        code: 'FORBIDDEN',
        message: 'Path traversal denied',
        requestId: request.id,
      });
    }

    const distRoot = resolveStaticDistRoot();
    const distPrefix = distRoot.endsWith(path.sep) ? distRoot : `${distRoot}${path.sep}`;
    let targetPath =
      segments.length === 0
        ? path.resolve(distRoot, 'index.html')
        : path.resolve(distRoot, ...segments);

    if (targetPath !== distRoot && !targetPath.startsWith(distPrefix)) {
      return reply.status(403).send({
        code: 'FORBIDDEN',
        message: 'Path traversal denied',
        requestId: request.id,
      });
    }

    try {
      const hasFile = fs.existsSync(targetPath) && fs.statSync(targetPath).isFile();
      if (!hasFile) {
        const stationRoute = IPS_STATION_IDS.some(id => segments.join('/') === 'ips/' + id);
        if (!stationRoute && path.extname(targetPath) !== '') {
          return reply.status(404).send({
            code: 'NOT_FOUND',
            message: 'Static asset not found',
            requestId: request.id,
          });
        }
        targetPath = path.resolve(distRoot, 'index.html');
      }

      const realDistRoot = fs.realpathSync(distRoot);
      const realDistPrefix = realDistRoot.endsWith(path.sep)
        ? realDistRoot
        : `${realDistRoot}${path.sep}`;
      const realTarget = fs.realpathSync(targetPath);

      if (realTarget !== realDistRoot && !realTarget.startsWith(realDistPrefix)) {
        return reply.status(403).send({
          code: 'FORBIDDEN',
          message: 'Path traversal denied',
          requestId: request.id,
        });
      }

      const ext = path.extname(realTarget).toLowerCase();
      const contentType = STATIC_MIME_TYPES[ext] ?? 'application/octet-stream';
      const isHtml = ext === '.html';
      const isHashedAsset = !isHtml && HASHED_ASSET_REGEX.test(decodedPath);
      const cacheControl = isHtml
        ? 'no-store'
        : isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600';

      const data = fs.readFileSync(realTarget);
      reply.header('Content-Type', contentType);
      reply.header('Cache-Control', cacheControl);
      reply.header('Content-Length', String(data.length));

      if (request.method === 'HEAD') {
        return reply.status(200).send();
      }
      return reply.status(200).send(data);
    } catch {
      return reply.status(404).send({
        code: 'NOT_FOUND',
        message: 'Static resource not found',
        requestId: request.id,
      });
    }
  });

  return server;
}
