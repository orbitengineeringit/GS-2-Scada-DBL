import { CONFIGURED_OHTS } from '@dbl-scada/contracts';
import { buildServer } from './server.js';
import { env } from './config/env.js';
import { mqttGateway } from './ingest/mqttGateway.js';
import { freshnessWatchdog } from './telemetry/freshnessWatchdog.js';
import { telemetrySimulator } from './simulator/telemetrySimulator.js';
import { alarmEngine } from './alarms/alarmEngine.js';
import { scadaDb } from './storage/db.js';
import { liveTelemetryStore } from './telemetry/liveStore.js';
import { intakeStore, createIntakeDemoPacket } from './telemetry/intakeStore.js';
import { ipsStations, createIpsDemoPacket } from './telemetry/ipsStore.js';
import { intakeHistory, wtpHistory, ipsHistory } from './history/intakeHistory.js';
import { wtpStore, createWtpDemoPacket } from './telemetry/wtpStore.js';
import { wsManager } from './live/wsServer.js';
import { reportEmailService } from './email/reportEmailService.js';

async function main(): Promise<void> {
  let isShuttingDown = false;
  let server: Awaited<ReturnType<typeof buildServer>> | null = null;
  let intakeTimer: NodeJS.Timeout | null = null;
  let rollupInitialTimer: NodeJS.Timeout | null = null;
  let rollupIntervalTimer: NodeJS.Timeout | null = null;

  const closeServerWithCap = async (target: Awaited<ReturnType<typeof buildServer>>): Promise<void> => {
    const wsClients = target.websocketServer?.clients;
    if (wsClients) {
      for (const client of wsClients) {
        try {
          client.close(1001, 'Server shutting down');
        } catch {
          // Ignore close error on broken socket
        }
      }
    }
    let capTimer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        target.close(),
        new Promise<void>((resolve) => {
          capTimer = setTimeout(() => {
            if (wsClients) {
              for (const client of wsClients) {
                try {
                  client.terminate();
                } catch {
                  // Ignore terminate error
                }
              }
            }
            console.warn('[API] HTTP/WS server.close() exceeded 3s cap; continuing shutdown flush');
            resolve();
          }, 3_000);
          capTimer.unref();
        }),
      ]);
    } finally {
      if (capTimer) clearTimeout(capTimer);
    }
  };

  const shutdown = async (reason: string, exitCode = 0): Promise<void> => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`[API] Received ${reason}; draining telemetry writes and shutting down...`);

    const forceExitTimer = setTimeout(() => {
      console.error('[API] Graceful shutdown timed out after 25s; forcing exit');
      process.exit(1);
    }, 25_000);
    forceExitTimer.unref();

    try {
      telemetrySimulator.stop();
      reportEmailService.stop();
      if (intakeTimer) {
        clearInterval(intakeTimer);
        intakeTimer = null;
      }
      if (rollupInitialTimer) {
        clearTimeout(rollupInitialTimer);
        rollupInitialTimer = null;
      }
      if (rollupIntervalTimer) {
        clearInterval(rollupIntervalTimer);
        rollupIntervalTimer = null;
      }
      freshnessWatchdog.stop();
      if (server) {
        await closeServerWithCap(server);
      }
      let emailDrainTimer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          reportEmailService.waitForIdle(),
          new Promise<void>((resolve) => {
            emailDrainTimer = setTimeout(() => {
              console.warn('[API] Report email drain exceeded 4s cap; continuing shutdown flush');
              resolve();
            }, 4_000);
            emailDrainTimer.unref();
          }),
        ]);
      } finally {
        if (emailDrainTimer) clearTimeout(emailDrainTimer);
      }
      await mqttGateway.stop();
      await intakeHistory.drain();
      await wtpHistory.drain();
      await Promise.all(Object.values(ipsHistory).map((history) => history.drain()));
      await scadaDb.flushAndClose();
      clearTimeout(forceExitTimer);
      process.exit(exitCode);
    } catch (err) {
      clearTimeout(forceExitTimer);
      console.error('[API] Error during graceful shutdown:', err);
      process.exit(1);
    }
  };

  process.once('SIGTERM', () => {
    void shutdown('SIGTERM', 0);
  });
  process.once('SIGINT', () => {
    void shutdown('SIGINT', 0);
  });
  process.once('uncaughtException', (err) => {
    console.error('[API] Fatal uncaughtException:', err);
    void shutdown('uncaughtException', 1);
  });
  process.once('unhandledRejection', (reason) => {
    console.error('[API] Fatal unhandledRejection:', reason);
    void shutdown('unhandledRejection', 1);
  });

  // Best-effort spool replay before loading registry, alarms & active one-minute buckets
  await scadaDb.replaySpoolNow();
  let registeredOhtIds: string[] = CONFIGURED_OHTS.map((o) => o.id);
  const registryLastData = new Map<string, string>();
  try {
    const registry = await scadaDb.getOhtRegistry();
    if (registry.length > 0) {
      liveTelemetryStore.registerOhts(registry);
      mqttGateway.registerOhtRegistry(registry);
      registeredOhtIds = registry.map((o) => o.id);
      for (const row of registry) {
        if (row.lastDataAt) {
          registryLastData.set(row.id, row.lastDataAt);
        }
      }
      console.log(`[API] Loaded dynamic OHT registry (${registry.length} active OHTs)`);
    }
  } catch (err) {
    console.warn('[API] Dynamic OHT registry load failed; falling back to configured OHTs:', (err as Error).message);
  }
  await alarmEngine.hydrateFromDb();
  await mqttGateway.hydrateActiveBuckets();
  try {
    if (registryLastData.size > 0) {
      liveTelemetryStore.hydrateLastDataTimes(registryLastData);
    }
    const missingLastDataIds = registeredOhtIds.filter((id) => !registryLastData.has(id));
    let fallbackCount = 0;
    if (missingLastDataIds.length > 0) {
      const lastTimes = await scadaDb.getLatestOhtBucketTimes(missingLastDataIds);
      liveTelemetryStore.hydrateLastDataTimes(lastTimes);
      fallbackCount = lastTimes.size;
    }
    const hydratedTotal = registryLastData.size + fallbackCount;
    if (hydratedTotal > 0) {
      console.log(
        `[API] Hydrated lastDataAt for ${hydratedTotal}/${registeredOhtIds.length} OHTs (registry=${registryLastData.size}, fallback=${fallbackCount})`
      );
    }
  } catch (err) {
    console.warn('[API] Failed to hydrate OHT lastDataAt on boot:', (err as Error).message);
  }
  scadaDb.startSpoolReplayLoop();

  const runHourRollup = () => {
    scadaDb
      .rollupCompletedHours()
      .then((rows) => {
        if (rows > 0) {
          console.log(`[Rollup] Upserted ${rows} completed UTC telemetry_hour rows`);
        }
      })
      .catch((err) => {
        console.warn('[Rollup] telemetry_hour rollup warning:', (err as Error).message);
      });
  };
  rollupInitialTimer = setTimeout(() => {
    rollupInitialTimer = null;
    runHourRollup();
  }, 60_000);
  rollupInitialTimer.unref();
  rollupIntervalTimer = setInterval(runHourRollup, 15 * 60 * 1000);
  rollupIntervalTimer.unref();

  server = await buildServer();
  let demoTick = 0;
  let nextDemoAt = 0;
  intakeTimer = setInterval(() => {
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

  try {
    // Start HTTP & WS server
    await server.listen({ port: env.PORT, host: env.HOST });
    console.log(`[API] DBL Gandhisagar SCADA API running on http://${env.HOST}:${env.PORT}`);

    // Start MQTT gateway subscriber
    mqttGateway.start();
    console.log(`[MQTT] Gateway starting for ${new URL(env.MQTT_BROKER_URL).hostname}`);

    // Start freshness watchdog (1-second evaluation)
    freshnessWatchdog.start();

    // Start automated report email scheduler (60-second tick, respects global auto_enabled toggle)
    reportEmailService.start();

    // Start simulator if enabled for development verification
    if (env.ENABLE_DEMO_SIMULATOR) {
      telemetrySimulator.start();
      console.log('[Simulator] DEMO Telemetry Simulator active for 37 OHTs');
    }
  } catch (err) {
    console.error('[API] Fatal startup error:', err);
    await shutdown('startupError', 1);
  }
}

main();
