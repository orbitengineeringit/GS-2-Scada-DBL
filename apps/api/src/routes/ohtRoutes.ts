import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { OhtIdSchema } from '@dbl-scada/contracts';
import { scadaDb } from '../storage/db.js';
import { liveTelemetryStore } from '../telemetry/liveStore.js';
import { requireAuthenticatedSession } from '../auth/session.js';

const OhtIdParamsSchema = z.object({
  id: OhtIdSchema,
});

export const ohtRoutes: FastifyPluginAsync = async (fastify) => {
  // Get all configured/registered OHTs
  fastify.get('/', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const ohts = scadaDb.getOhts();
    reply.header('Cache-Control', 'no-store');
    return reply.send(ohts);
  });

  // Get fleet-wide summary metrics
  fastify.get('/summary', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const summary = liveTelemetryStore.getFleetSummary();
    reply.header('Cache-Control', 'no-store');
    return reply.send(summary);
  });

  // Get single OHT authoritative snapshot
  fastify.get('/:id/snapshot', async (request, reply) => {
    const session = requireAuthenticatedSession(request, reply);
    if (!session) return;

    const parsedParams = OhtIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        code: 'INVALID_OHT_ID',
        message: 'Invalid OHT ID. Must be OHT-01 through OHT-9999.',
      });
    }

    const ohtId = parsedParams.data.id;
    const state = liveTelemetryStore.getOhtState(ohtId);
    const meta = scadaDb.getOhtById(ohtId);

    if (!state || !meta) {
      return reply.status(404).send({
        code: 'OHT_NOT_FOUND',
        message: 'OHT not found',
      });
    }

    reply.header('Cache-Control', 'no-store');
    return reply.send({
      ...state,
      metadata: meta,
    });
  });
};
