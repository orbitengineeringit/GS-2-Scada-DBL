import { buildServer } from './server.js';
import { env } from './config/env.js';
import { mqttGateway } from './ingest/mqttGateway.js';
import { freshnessWatchdog } from './telemetry/freshnessWatchdog.js';
import { telemetrySimulator } from './simulator/telemetrySimulator.js';
import { alarmEngine } from './alarms/alarmEngine.js';
import { scadaDb } from './storage/db.js';
import { intakeStore, createIntakeDemoPacket } from './telemetry/intakeStore.js';
import { ipsStations, createIpsDemoPacket } from './telemetry/ipsStore.js';
import { intakeHistory, wtpHistory, ipsHistory } from './history/intakeHistory.js';
import { wtpStore, createWtpDemoPacket } from './telemetry/wtpStore.js';
import { wsManager } from './live/wsServer.js';

async function main(): Promise<void> {
  // Hydrate persisted alarms & active 5-minute telemetry buckets before accepting traffic
  await alarmEngine.hydrateFromDb();
  await mqttGateway.hydrateActiveBuckets();
  scadaDb.startSpoolReplayLoop();

  const server = await buildServer();
  let demoTick = 0;
  let nextDemoAt = 0;
  const intakeTimer = setInterval(() => {
    const now = Date.now();
    for (const {store} of Object.values(ipsStations)) {
      if (store.state.isDemo && now >= nextDemoAt) {
        const id = store.state.stationId;
        const records = store.ingest(createIpsDemoPacket(id, demoTick + 1, now), false, now);
        wsManager.broadcastIps(store.state);
        ipsHistory[id].append(records, true);
      } else if (store.refresh(now)) wsManager.broadcastIps(store.state);
    }
    if (wtpStore.state.isDemo && now >= nextDemoAt) {
      const records = wtpStore.ingest(createWtpDemoPacket(demoTick + 1, now), false, now);
      wsManager.broadcastWtp();
      wtpHistory.append(records, true);
    } else if (wtpStore.refresh(now)) wsManager.broadcastWtp();
    if (intakeStore.state.isDemo && now >= nextDemoAt) {
      const records = intakeStore.ingest(createIntakeDemoPacket(++demoTick,now),false,now);
      nextDemoAt = now + env.SIMULATOR_PUBLISH_INTERVAL_MS;
      wsManager.broadcastIntake();
      intakeHistory.append(records,true);
    } else if (intakeStore.refresh(now)) wsManager.broadcastIntake();
  },1000).unref();
  let isShuttingDown = false;

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`[API] Received ${signal}; draining telemetry writes and shutting down...`);

    const forceExitTimer = setTimeout(() => {
      console.error('[API] Graceful shutdown timed out after 10s; forcing exit');
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    try {
      telemetrySimulator.stop();
      clearInterval(intakeTimer);
      freshnessWatchdog.stop();
      await mqttGateway.stop();
      await intakeHistory.drain();
      await wtpHistory.drain();
      await Promise.all(Object.values(ipsHistory).map(history => history.drain()));
      await server.close();
      await scadaDb.flushAndClose();
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (err) {
      clearTimeout(forceExitTimer);
      console.error('[API] Error during graceful shutdown:', err);
      process.exit(1);
    }
  };

  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });

  try {
    // Start HTTP & WS server
    await server.listen({ port: env.PORT, host: env.HOST });
    console.log(`[API] DBL Gandhisagar SCADA API running on http://${env.HOST}:${env.PORT}`);

    // Start MQTT gateway subscriber
    mqttGateway.start();
    console.log(`[MQTT] Gateway starting for ${new URL(env.MQTT_BROKER_URL).hostname}`);

    // Start freshness watchdog (1-second evaluation)
    freshnessWatchdog.start();

    // Start simulator if enabled for development verification
    if (env.ENABLE_DEMO_SIMULATOR) {
      telemetrySimulator.start();
      console.log('[Simulator] DEMO Telemetry Simulator active for 12 OHTs');
    }
  } catch (err) {
    console.error('[API] Fatal startup error:', err);
    await scadaDb.flushAndClose();
    process.exit(1);
  }
}

main();
