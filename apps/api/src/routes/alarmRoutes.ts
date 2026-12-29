import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  AlarmFilterSchema,
  AcknowledgeAlarmRequestSchema,
  BulkAcknowledgeRequestSchema,
} from '@dbl-scada/contracts';
import { alarmEngine } from '../alarms/alarmEngine.js';
import { requireAuthenticatedSession, requireRoles } from '../auth/session.js';
import { verifyCsrfToken } from '../auth/csrf.js';

const AlarmIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const AckBodySchema = AcknowledgeAlarmRequestSchema.extend({
  note: z.string().max(500).optional(),
});

const BulkAckBodySchema = BulkAcknowledgeRequestSchema.extend({
  note: z.string().max(500).optional(),
});

export const alarmRoutes: FastifyPluginAsync = async (fastify) => {
  // Get summary counters (Today, Unack, High, Low)
  fastify.get('/summary', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const filter = AlarmFilterSchema.pick({ohtId: true}).safeParse(request.query);
    if (!filter.success) return reply.code(400).send({ message: 'Invalid OHT' });
    const summary = alarmEngine.getSummary(filter.data.ohtId);
    reply.header('Cache-Control', 'no-store');
    return reply.send(summary);
  });

  // Query alarms list
  fastify.get('/', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const parsedFilter = AlarmFilterSchema.safeParse(request.query ?? {});
    if (!parsedFilter.success) {
      return reply.status(400).send({
        code: 'INVALID_ALARM_FILTER',
        message: 'Invalid alarm query parameters',
      });
    }

    const { from, to } = parsedFilter.data;
    if (from && to && Date.parse(from) > Date.parse(to)) {
      return reply.status(400).send({
        code: 'INVALID_ALARM_FILTER',
        message: 'Invalid date range bounds in alarm filter',
      });
    }

    const alarms = alarmEngine.getAlarms(parsedFilter.data);
    reply.header('Cache-Control', 'no-store');
    return reply.send(alarms);
  });

  // Acknowledge single alarm (operator/admin only, CSRF required)
  fastify.post('/:id/ack', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    if (!requireRoles(session, reply, ['operator', 'admin'])) return;

    await verifyCsrfToken(request, reply);
    if (reply.sent) return;

    const parsedParams = AlarmIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        code: 'INVALID_ALARM_ID',
        message: 'Alarm ID must be a valid UUID',
      });
    }

    const parsedBody = AckBodySchema.safeParse(request.body ?? {});
    if (!parsedBody.success) {
      return reply.status(400).send({
        code: 'INVALID_ACK_PAYLOAD',
        message: 'Invalid alarm acknowledgement payload',
      });
    }

    const actor = session.username;
    const updated = alarmEngine.acknowledgeAlarm(
      parsedParams.data.id,
      actor,
      parsedBody.data.note
    );

    if (!updated) {
      return reply.status(404).send({
        code: 'ALARM_NOT_FOUND',
        message: 'Alarm event not found',
      });
    }

    return reply.send(updated);
  });

  // Bulk acknowledge alarms (operator/admin only, CSRF required)
  fastify.post('/ack-bulk', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    if (!requireRoles(session, reply, ['operator', 'admin'])) return;

    await verifyCsrfToken(request, reply);
    if (reply.sent) return;

    const parsedBody = BulkAckBodySchema.safeParse(request.body ?? {});
    if (!parsedBody.success) {
      return reply.status(400).send({
        code: 'INVALID_BULK_ACK_PAYLOAD',
        message: 'Invalid bulk acknowledgement payload',
      });
    }

    const actor = session.username;
    const count = alarmEngine.bulkAcknowledge(actor, {
      ohtId: parsedBody.data.ohtId,
      severity: parsedBody.data.severity,
    });

    return reply.send({
      success: true,
      acknowledgedCount: count,
    });
  });
};
