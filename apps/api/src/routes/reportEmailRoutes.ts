import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  CreateReportEmailScheduleSchema,
  ReportEmailGlobalSettingsSchema,
  ReportEmailManualSendSchema,
  ReportEmailTestSendSchema,
  ReportEmailUnlockSchema,
  UpdateReportEmailScheduleSchema,
} from '@dbl-scada/contracts';
import { requireAuthenticatedSession, requireRoles, type UserSession } from '../auth/session.js';
import { verifyCsrfToken } from '../auth/csrf.js';
import { reportEmailService, SmtpNotConfiguredError } from '../email/reportEmailService.js';
import { reportEmailStore } from '../email/reportEmailStore.js';

const UuidParamSchema = z.object({
  id: z.string().uuid(),
});

async function requireMutationSession(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<UserSession | null> {
  const session = requireAuthenticatedSession(request, reply);
  if (!session) return null;
  if (!requireRoles(session, reply, ['operator', 'admin'])) return null;
  await verifyCsrfToken(request, reply);
  if (reply.sent) return null;
  return session;
}

function requireUnlocked(session: UserSession, reply: FastifyReply): boolean {
  if (!reportEmailService.isLockConfigured()) {
    reply.status(503).send({
      code: 'LOCK_NOT_CONFIGURED',
      message: 'Report email lock passcode is not configured on this server.',
    });
    return false;
  }
  if (!reportEmailService.isUnlocked(session.sessionId)) {
    reply.status(423).send({
      code: 'LOCKED',
      message: 'Report email settings are locked. Unlock with the passcode first.',
    });
    return false;
  }
  return true;
}

function requireSmtpConfigured(reply: FastifyReply): boolean {
  if (!reportEmailService.isSmtpConfigured()) {
    reply.status(503).send({
      code: 'SMTP_NOT_CONFIGURED',
      message: 'SMTP mail server is not configured on this server.',
    });
    return false;
  }
  return true;
}

export const reportEmailRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/status', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;
    try {
      return await reportEmailService.getStatus(session.sessionId);
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Report email configuration store is temporarily unavailable.',
      });
    }
  });

  fastify.post('/unlock', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session) return;

    const parsed = ReportEmailUnlockSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Valid passcode (4–128 characters) is required.',
      });
    }

    const result = await reportEmailService.unlock(
      session.sessionId,
      parsed.data.passcode,
      request.ip || '127.0.0.1',
      session.username,
    );

    if (!result.ok) {
      return reply.status(result.status).send({
        code: result.code,
        message: result.message,
      });
    }

    return reply.send({
      unlocked: true,
      unlockExpiresAt: result.unlockExpiresAt,
    });
  });

  fastify.post('/lock', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;
    await verifyCsrfToken(request, reply);
    if (reply.sent) return;

    await reportEmailService.lock(session.sessionId, session.username);
    return reply.send({
      unlocked: false,
      unlockExpiresAt: null,
    });
  });

  fastify.patch('/global', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session || !requireUnlocked(session, reply)) return;

    const parsed = ReportEmailGlobalSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Invalid global email settings payload.',
      });
    }

    try {
      return await reportEmailService.setGlobalAutoEnabled(
        parsed.data.autoEnabled,
        session.username,
        session.sessionId,
      );
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Unable to update global report email setting.',
      });
    }
  });

  fastify.post('/schedules', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session || !requireUnlocked(session, reply)) return;

    const parsed = CreateReportEmailScheduleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Invalid report email schedule.',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    try {
      const schedule = await reportEmailService.createSchedule(
        parsed.data,
        session.username,
        session.sessionId,
      );
      return reply.status(201).send(schedule);
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Unable to create report email schedule.',
      });
    }
  });

  fastify.patch('/schedules/:id', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session || !requireUnlocked(session, reply)) return;

    const params = UuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({
        code: 'INVALID_SCHEDULE_ID',
        message: 'Schedule ID must be a valid UUID.',
      });
    }

    const parsed = UpdateReportEmailScheduleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Invalid schedule update payload.',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    try {
      const result = await reportEmailService.updateSchedule(
        params.data.id,
        parsed.data,
        session.username,
        session.sessionId,
      );
      if (!result.ok) {
        return reply.status(result.status).send({
          code: result.status === 404 ? 'SCHEDULE_NOT_FOUND' : 'VALIDATION_ERROR',
          message: result.message,
        });
      }
      return reply.send(result.schedule);
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Unable to update report email schedule.',
      });
    }
  });

  fastify.delete('/schedules/:id', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session || !requireUnlocked(session, reply)) return;

    const params = UuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({
        code: 'INVALID_SCHEDULE_ID',
        message: 'Schedule ID must be a valid UUID.',
      });
    }

    try {
      const deleted = await reportEmailService.deleteSchedule(
        params.data.id,
        session.username,
        session.sessionId,
      );
      if (!deleted) {
        return reply.status(404).send({
          code: 'SCHEDULE_NOT_FOUND',
          message: 'Report schedule not found.',
        });
      }
      return reply.send({ deleted: true, id: params.data.id });
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Unable to delete report email schedule.',
      });
    }
  });

  fastify.post('/schedules/:id/send-now', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session || !requireUnlocked(session, reply) || !requireSmtpConfigured(reply)) return;

    const params = UuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({
        code: 'INVALID_SCHEDULE_ID',
        message: 'Schedule ID must be a valid UUID.',
      });
    }

    try {
      const schedule = await reportEmailStore.getSchedule(params.data.id);
      if (!schedule) {
        return reply.status(404).send({
          code: 'SCHEDULE_NOT_FOUND',
          message: 'Report schedule not found.',
        });
      }
      const delivery = await reportEmailService.enqueueScheduleSend(
        schedule,
        'manual',
        session.username,
      );
      return reply.status(202).send(delivery);
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Unable to queue report email delivery.',
      });
    }
  });

  fastify.post('/send-now', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session || !requireUnlocked(session, reply) || !requireSmtpConfigured(reply)) return;

    const parsed = ReportEmailManualSendSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Invalid manual report email payload.',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    try {
      const delivery = await reportEmailService.enqueueManualSend(parsed.data, session.username);
      return reply.status(202).send(delivery);
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Unable to queue manual report email delivery.',
      });
    }
  });

  fastify.post('/test', async (request, reply) => {
    const session = await requireMutationSession(request, reply);
    if (!session || !requireUnlocked(session, reply) || !requireSmtpConfigured(reply)) return;

    const parsed = ReportEmailTestSendSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Valid recipient email address is required.',
      });
    }

    try {
      const delivery = await reportEmailService.sendTestEmail(
        parsed.data.recipient,
        session.username,
      );
      if (delivery.status === 'failed') {
        return reply.status(502).send(delivery);
      }
      return reply.send(delivery);
    } catch (err) {
      if (
        err instanceof SmtpNotConfiguredError ||
        (typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: unknown }).code === 'SMTP_NOT_CONFIGURED')
      ) {
        return reply.status(503).send({
          code: 'SMTP_NOT_CONFIGURED',
          message: 'SMTP mail server is not configured on this server.',
        });
      }
      throw err;
    }
  });

  fastify.get('/deliveries/:id', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const params = UuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({
        code: 'INVALID_DELIVERY_ID',
        message: 'Delivery ID must be a valid UUID.',
      });
    }

    try {
      const delivery = await reportEmailStore.getDelivery(params.data.id);
      if (!delivery) {
        return reply.status(404).send({
          code: 'DELIVERY_NOT_FOUND',
          message: 'Report delivery record not found.',
        });
      }
      return reply.send(delivery);
    } catch {
      return reply.status(503).send({
        code: 'REPORT_EMAIL_UNAVAILABLE',
        message: 'Unable to read report delivery record.',
      });
    }
  });
};
