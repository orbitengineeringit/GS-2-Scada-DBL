import { buildServer } from './server.js';
import { env } from './config/env.js';
import { mqttGateway } from './ingest/mqttGateway.js';
import { freshnessWatchdog } from './telemetry/freshnessWatchdog.js';
import { telemetrySimulator } from './simulator/telemetrySimulator.js';

async function main(): Promise<void> {
  const server = await buildServer();

  try {
    // Start HTTP & WS server
    await server.listen({ port: env.PORT, host: env.HOST });
    console.log(`[API] DBL Gandhisagar WebSCADA API running on http://${env.HOST}:${env.PORT}`);

    // Start MQTT gateway subscriber
    mqttGateway.start();
    console.log(`[MQTT] Gateway connected to broker: ${env.MQTT_BROKER_URL}`);

    // Start freshness watchdog (1-second evaluation)
    freshnessWatchdog.start();

    // Start simulator if enabled for development verification
    if (env.ENABLE_DEMO_SIMULATOR) {
      telemetrySimulator.start();
      console.log(`[Simulator] DEMO Telemetry Simulator active for 12 OHTs`);
    }
  } catch (err) {
    console.error('[API] Fatal startup error:', err);
    process.exit(1);
  }
}

main();
