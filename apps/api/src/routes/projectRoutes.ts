import { FastifyPluginAsync } from 'fastify';
import { type ProjectIdentity } from '@dbl-scada/contracts';
import { env } from '../config/env.js';
import { liveTelemetryStore } from '../telemetry/liveStore.js';

export const projectRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', async (_request, reply) => {
    const isTlsBroker =
      env.MQTT_BROKER_URL.startsWith('mqtts://') || env.MQTT_BROKER_URL.startsWith('wss://');

    const identity: ProjectIdentity = {
      client: 'Dilip Buildcon Limited (DBL)',
      projectTitle: 'Gandhisagar Package',
      district: 'District Neemuch, Madhya Pradesh',
      systemName: 'DBL Gandhisagar SCADA',
      totalOhts: liveTelemetryStore.getOhtCount(),
      environment: env.NODE_ENV === 'production' ? 'production' : 'development',
      isDemo: env.ENABLE_DEMO_SIMULATOR,
      brokerType: isTlsBroker ? 'private-tls' : 'public-prototype',
    };

    return reply.send(identity);
  });
};
