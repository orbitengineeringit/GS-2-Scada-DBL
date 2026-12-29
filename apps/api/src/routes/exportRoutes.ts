import { FastifyPluginAsync } from 'fastify';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { CreateExportRequestSchema } from '@dbl-scada/contracts';
import { exportWorker } from '../exports/exportWorker.js';
import {
  getSessionFingerprint,
  requireAuthenticatedSession,
  requireRoles,
} from '../auth/session.js';
import { verifyCsrfToken } from '../auth/csrf.js';

interface ExportJobOwnership {
  ownerUsername: string;
  ownerSessionHash: string;
  expiresAtMs: number;
}

const ExportJobIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const MAX_OWNED_JOBS = 5000;
const exportJobOwners = new Map<string, ExportJobOwnership>();

function pruneExportJobOwners(now = Date.now()): void {
  for (const [jobId, owner] of exportJobOwners.entries()) {
    if (now > owner.expiresAtMs) {
      exportJobOwners.delete(jobId);
    }
  }
  while (exportJobOwners.size >= MAX_OWNED_JOBS) {
    const oldestKey = exportJobOwners.keys().next().value;
    if (!oldestKey) break;
    exportJobOwners.delete(oldestKey);
  }
}

function isAuthorizedJobOwner(
  jobOwnerUsername: string | undefined,
  jobId: string,
  username: string,
  sessionHash: string
): boolean {
  if (jobOwnerUsername && jobOwnerUsername !== username) {
    return false;
  }
  const ownership = exportJobOwners.get(jobId);
  if (!ownership) {
    return false;
  }
  if (Date.now() > ownership.expiresAtMs) {
    exportJobOwners.delete(jobId);
    return false;
  }
  return (
    ownership.ownerUsername === username &&
    ownership.ownerSessionHash === sessionHash
  );
}

export const exportRoutes: FastifyPluginAsync = async (fastify) => {
  // Request export generation (Requires operator/admin session & valid CSRF token)
  fastify.post('/', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    if (!requireRoles(session, reply, ['operator', 'admin'])) return;

    await verifyCsrfToken(request, reply);
    if (reply.sent) return;

    const parseResult = CreateExportRequestSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        code: 'INVALID_EXPORT_REQUEST',
        message: 'Invalid export query parameters',
        details: parseResult.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const { query } = parseResult.data;
    if (query.preset === 'custom') {
      const fromMs = query.from ? Date.parse(query.from) : Number.NaN;
      const toMs = query.to ? Date.parse(query.to) : Number.NaN;
      if (Number.isNaN(fromMs) || Number.isNaN(toMs) || fromMs > toMs) {
        return reply.status(400).send({
          code: 'INVALID_EXPORT_REQUEST',
          message: 'Custom export range requires valid from and to timestamps with from <= to',
        });
      }
    }

    const job = await exportWorker.createExportJob(parseResult.data, session.username);
    pruneExportJobOwners();
    exportJobOwners.set(job.id, {
      ownerUsername: session.username,
      ownerSessionHash: getSessionFingerprint(session.sessionId),
      expiresAtMs: job.expiresAt
        ? new Date(job.expiresAt).getTime()
        : Date.now() + 2 * 3600 * 1000,
    });

    return reply.status(202).send(job);
  });

  // Check job progress / status (Requires operator/admin session + IDOR ownership verification)
  fastify.get('/:id', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    if (!requireRoles(session, reply, ['operator', 'admin'])) return;

    const parsedParams = ExportJobIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        code: 'INVALID_EXPORT_JOB_ID',
        message: 'Export job ID must be a valid UUID',
      });
    }

    const { id } = parsedParams.data;
    const job = exportWorker.getJob(id);
    if (!job) {
      return reply.status(404).send({
        code: 'EXPORT_JOB_NOT_FOUND',
        message: 'Export job not found',
      });
    }

    const sessionHash = getSessionFingerprint(session.sessionId);
    if (!isAuthorizedJobOwner(job.ownerUsername, id, session.username, sessionHash)) {
      return reply.status(403).send({
        code: 'FORBIDDEN',
        message: 'You are not authorized to access this export job',
      });
    }

    reply.header('Cache-Control', 'no-store');
    return reply.send(job);
  });

  // Download export file (Requires operator/admin session, IDOR ownership, and strict path confinement)
  fastify.get('/:id/file', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    if (!requireRoles(session, reply, ['operator', 'admin'])) return;

    const parsedParams = ExportJobIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        code: 'INVALID_EXPORT_JOB_ID',
        message: 'Export job ID must be a valid UUID',
      });
    }

    const { id } = parsedParams.data;
    const job = exportWorker.getJob(id);
    if (!job) {
      return reply.status(404).send({
        code: 'EXPORT_JOB_NOT_FOUND',
        message: 'Export job not found',
      });
    }

    const sessionHash = getSessionFingerprint(session.sessionId);
    if (!isAuthorizedJobOwner(job.ownerUsername, id, session.username, sessionHash)) {
      return reply.status(403).send({
        code: 'FORBIDDEN',
        message: 'You are not authorized to download this export file',
      });
    }

    if (
      job.status !== 'COMPLETED' ||
      (job.expiresAt && Date.now() > new Date(job.expiresAt).getTime())
    ) {
      return reply.status(404).send({
        code: 'FILE_NOT_READY',
        message: 'Export file is not ready or has expired',
      });
    }

    // Sanitize filename and verify strict containment within exportDir
    const safeFilename = path.basename(job.filename).replace(/["\r\n\\]/g, '_');
    const filePath = exportWorker.getFilePath(id);
    if (!filePath || !fs.existsSync(filePath)) {
      return reply.status(404).send({
        code: 'FILE_NOT_FOUND',
        message: 'File does not exist on disk',
      });
    }

    const resolvedPath = path.resolve(filePath);
    const normalizedExportDir = path.resolve(exportWorker.getExportDir()) + path.sep;
    if (!resolvedPath.startsWith(normalizedExportDir)) {
      return reply.status(403).send({
        code: 'FORBIDDEN',
        message: 'Access to file path outside export directory is denied',
      });
    }

    const contentType =
      job.format === 'csv'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    reply.header('Content-Type', contentType);
    reply.header('Content-Disposition', `attachment; filename="${safeFilename}"`);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'no-store');
    return reply.send(fs.createReadStream(resolvedPath));
  });
};
