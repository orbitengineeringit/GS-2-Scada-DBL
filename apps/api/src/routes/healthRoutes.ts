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
    return reply.status(isReady ? 200 : 503).send({
      ready: isReady,
      status: isReady ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
    });
  });
};
