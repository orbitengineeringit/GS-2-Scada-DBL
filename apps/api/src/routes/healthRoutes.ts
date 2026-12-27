import { FastifyPluginAsync } from 'fastify';
import { scadaDb } from '../storage/db.js';

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/live', async (_request, reply) => {
    return reply.send({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  fastify.get('/ready', async (_request, reply) => {
    const isReady = scadaDb.isHealthy;
    const meta = scadaDb.getHealthMeta();
    return reply.status(isReady ? 200 : 503).send({
      ready: isReady,
      status: isReady ? 'ready' : 'degraded',
      spoolPending: meta.spoolPending,
      spoolBytes: meta.spoolBytes,
      registeredOhts: meta.registeredOhts,
      compactTablesAvailable: meta.compactTablesAvailable,
      timestamp: new Date().toISOString(),
    });
  });
};
