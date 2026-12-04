import mqtt, { type MqttClient } from 'mqtt';
import { OHT_IDS, ohtHasFlowMeter, type OhtId } from '@dbl-scada/contracts';
import { env } from '../config/env.js';

interface SimulatedTankState {
  level: number;
  isFilling: boolean;
  chlorine: number;
  flow: number;
  totalizer: number;
  seq: number;
  bootId: string;
}

export class TelemetrySimulator {
  private client: MqttClient | null = null;
  private timer: NodeJS.Timeout | null = null;
  private states = new Map<OhtId, SimulatedTankState>();
  public isRunning = false;

  constructor() {
    this.initTankStates();
  }

  private initTankStates(): void {
    const bootId = `sim-boot-${Date.now().toString(36)}`;

    // Target network baselines matching target_oht_overview.png (74% network avg, 510 KLD avg flow)
    const targetBaselines = [
      { id: 'OHT-01' as const, level: 82.0, flowM3h: 25.83 }, // 620 KLD
      { id: 'OHT-02' as const, level: 75.0, flowM3h: 20.00 }, // 480 KLD
      { id: 'OHT-03' as const, level: 68.0, flowM3h: 17.50 }, // 420 KLD
      { id: 'OHT-04' as const, level: 91.0, flowM3h: 24.17 }, // 580 KLD
      { id: 'OHT-05' as const, level: 57.0, flowM3h: 12.92 }, // 310 KLD
      { id: 'OHT-06' as const, level: 73.0, flowM3h: 20.83 }, // 500 KLD
      { id: 'OHT-07' as const, level: 64.0, flowM3h: 15.83 }, // 380 KLD
      { id: 'OHT-08' as const, level: 88.0, flowM3h: 25.42 }, // 610 KLD
      { id: 'OHT-09' as const, level: 79.0, flowM3h: 22.50 }, // 540 KLD
      { id: 'OHT-10' as const, level: 61.0, flowM3h: 15.00 }, // 360 KLD
      { id: 'OHT-11' as const, level: 84.0, flowM3h: 24.58 }, // 590 KLD
      { id: 'OHT-12' as const, level: 70.0, flowM3h: 18.33 }, // 440 KLD
    ];

    OHT_IDS.forEach((id, idx) => {
      const b = targetBaselines[idx];
      this.states.set(id, {
        level: b.level,
        isFilling: true,
        chlorine: 0.45,
        flow: b.flowM3h,
        totalizer: 25000 + idx * 1250.5,
        seq: 1000,
        bootId,
      });
    });
  }

  start(brokerUrl = env.MQTT_BROKER_URL): void {
    if (this.isRunning) return;
    if (env.NODE_ENV === 'production' || !env.ENABLE_DEMO_SIMULATOR) {
      console.warn('[Simulator] Refusing to start DEMO simulator when disabled or in production');
      return;
    }

    this.client = mqtt.connect(brokerUrl, {
      clientId: `dbl-scada-demo-simulator-${Math.random().toString(16).slice(2, 8)}`,
      reconnectPeriod: 3000,
      username: env.MQTT_USERNAME || undefined,
      password: env.MQTT_PASSWORD || undefined,
    });

    this.client.on('connect', () => {
      console.log('[Simulator] Connected to MQTT broker for DEMO simulation');
      this.isRunning = true;
      this.scheduleNextTick();
    });

    this.client.on('error', (err) => {
      console.warn('[Simulator] MQTT connection warning:', err.message);
    });
  }

  stop(): void {
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.client) {
      this.client.end(true);
      this.client = null;
    }
  }

  private scheduleNextTick(): void {
    if (!this.isRunning) return;

    this.timer = setTimeout(() => {
      this.tick();
      this.scheduleNextTick();
    }, env.SIMULATOR_PUBLISH_INTERVAL_MS);
    this.timer.unref();
  }

  public tick(): void {
    if (env.NODE_ENV === 'production') {
      return;
    }
    const nowIso = new Date().toISOString();

    const targetBaselines: Record<string, { level: number; flowM3h: number }> = {
      'OHT-01': { level: 82.0, flowM3h: 25.83 },
      'OHT-02': { level: 75.0, flowM3h: 20.00 },
      'OHT-03': { level: 68.0, flowM3h: 17.50 },
      'OHT-04': { level: 91.0, flowM3h: 24.17 },
      'OHT-05': { level: 57.0, flowM3h: 12.92 },
      'OHT-06': { level: 73.0, flowM3h: 20.83 },
      'OHT-07': { level: 64.0, flowM3h: 15.83 },
      'OHT-08': { level: 88.0, flowM3h: 25.42 },
      'OHT-09': { level: 79.0, flowM3h: 22.50 },
      'OHT-10': { level: 61.0, flowM3h: 15.00 },
      'OHT-11': { level: 84.0, flowM3h: 24.58 },
      'OHT-12': { level: 70.0, flowM3h: 18.33 },
    };

    OHT_IDS.forEach((id, idx) => {
      const state = this.states.get(id);
      if (!state) return;

      state.seq += 1;
      const b = targetBaselines[id] || { level: 74.0, flowM3h: 21.25 };

      // Micro-fluctuation around target baseline
      const fluctuation = Math.sin((state.seq + idx * 5) * 0.05) * 0.15;
      state.level = parseFloat((b.level + fluctuation).toFixed(1));
      state.flow = parseFloat((b.flowM3h + (Math.cos((state.seq + idx * 3) * 0.05) * 0.05)).toFixed(1));
      state.totalizer += (state.flow / 3600) * (env.SIMULATOR_PUBLISH_INTERVAL_MS / 1000);

      // Construct verified JSON payload
      const supportsFlowMeter = ohtHasFlowMeter(id);
      const payload = {
        schema_version: 1,
        device_id: id,
        boot_id: state.bootId,
        seq: state.seq,
        ts: nowIso,
        metrics: {
          level_pct: parseFloat(state.level.toFixed(1)),
          chlorine_mg_l: 0.45,
          flow_m3h: supportsFlowMeter ? parseFloat(state.flow.toFixed(1)) : null,
          totalizer_m3: supportsFlowMeter ? parseFloat(state.totalizer.toFixed(1)) : null,
        },
        quality: {
          level_pct: 'good',
          chlorine_mg_l: 'good',
          flow_m3h: supportsFlowMeter ? 'good' : 'missing',
          totalizer_m3: supportsFlowMeter ? 'good' : 'missing',
        },
      };

      const topic = `${env.MQTT_TOPIC_PREFIX}/demo/${id}/telemetry`;
      if (this.client?.connected) {
        this.client.publish(topic, JSON.stringify(payload), { qos: 1 });
      }
    });
  }
}

export const telemetrySimulator = new TelemetrySimulator();
