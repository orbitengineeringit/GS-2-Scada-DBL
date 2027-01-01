/**
 * ============================================================================
 * DBL GANDHISAGAR WebSCADA - 37 OHT MQTT Telemetry Publisher
 * ============================================================================
 * 
 * Ye script MQTT broker pe 4 sensors ka telemetry data publish karti hai:
 *  1. Level (%)      - level_pct
 *  2. Chlorine (mg/L) - chlorine_mg_l
 *  3. Flow (m3/h)     - flow_m3h
 *  4. Totalizer (m3)  - totalizer_m3
 * 
 * Usage:
 *   node scripts/publish_oht_telemetry.cjs             (Sabhi 37 OHTs ka data continuously bhejne ke liye)
 *   node scripts/publish_oht_telemetry.cjs --once      (Sirf ek baar test data bhejne ke liye)
 *   node scripts/publish_oht_telemetry.cjs --oht OHT-01 (Sirf OHT-01 ke liye bhejne ke liye)
 *   node scripts/publish_oht_telemetry.cjs --interval 2000 (Har 2 second me bhejne ke liye)
 * ============================================================================
 */

const path = require('path');
// Locate mqtt module from monorepo dependencies
let mqtt;
try {
  mqtt = require('mqtt');
} catch (e) {
  try {
    mqtt = require('../apps/api/node_modules/mqtt');
  } catch (e2) {
    mqtt = require('../node_modules/.pnpm/mqtt@5.16.1_supports-color@8.1.1/node_modules/mqtt');
  }
}

// ============================================================================
// 1. MQTT BROKER CONFIGURATION (Read strictly from environment variables)
// ============================================================================
const MQTT_CONFIG = {
  brokerUrl: process.env.MQTT_BROKER_URL || null,
  host: process.env.MQTT_HOST || '127.0.0.1',
  port: Number(process.env.MQTT_PORT || 1883),
  protocol: process.env.MQTT_PROTOCOL || 'mqtt', // 'mqtt' for tcp, 'mqtts' for tls
  username: process.env.MQTT_USERNAME || undefined,
  password: process.env.MQTT_PASSWORD || undefined,
  clientId: `dbl-oht-publisher-${Math.random().toString(16).slice(2, 8)}`,
  connectTimeout: 5000,
  reconnectPeriod: 3000,
  clean: true,
  qos: 1, // Quality of Service 1 (at least once delivery)
};

// ============================================================================
// 2. LIVE TOPIC MAPPING FOR EACH OHT
// (Aap jab bhi live topic dein, yahan OHT-01 se OHT-37 tak topic replace kar sakte hain)
// ============================================================================
const OHT_TOPIC_MAP = {
  'OHT-01': 'dbl/gandhisagar/oht/v1/OHT-01/telemetry',
  'OHT-02': 'dbl/gandhisagar/oht/v1/OHT-02/telemetry',
  'OHT-03': 'dbl/gandhisagar/oht/v1/OHT-03/telemetry',
  'OHT-04': 'dbl/gandhisagar/oht/v1/OHT-04/telemetry',
  'OHT-05': 'dbl/gandhisagar/oht/v1/OHT-05/telemetry',
  'OHT-06': 'dbl/gandhisagar/oht/v1/OHT-06/telemetry',
  'OHT-07': 'dbl/gandhisagar/oht/v1/OHT-07/telemetry',
  'OHT-08': 'dbl/gandhisagar/oht/v1/OHT-08/telemetry',
  'OHT-09': 'dbl/gandhisagar/oht/v1/OHT-09/telemetry',
  'OHT-10': 'dbl/gandhisagar/oht/v1/OHT-10/telemetry',
  'OHT-11': 'dbl/gandhisagar/oht/v1/OHT-11/telemetry',
  'OHT-12': 'dbl/gandhisagar/oht/v1/OHT-12/telemetry',
  'OHT-13': 'dbl/gandhisagar/oht/v1/OHT-13/telemetry',
  'OHT-14': 'dbl/gandhisagar/oht/v1/OHT-14/telemetry',
  'OHT-15': 'dbl/gandhisagar/oht/v1/OHT-15/telemetry',
  'OHT-16': 'dbl/gandhisagar/oht/v1/OHT-16/telemetry',
  'OHT-17': 'dbl/gandhisagar/oht/v1/OHT-17/telemetry',
  'OHT-18': 'dbl/gandhisagar/oht/v1/OHT-18/telemetry',
  'OHT-19': 'dbl/gandhisagar/oht/v1/OHT-19/telemetry',
  'OHT-20': 'dbl/gandhisagar/oht/v1/OHT-20/telemetry',
  'OHT-21': 'dbl/gandhisagar/oht/v1/OHT-21/telemetry',
  'OHT-22': 'dbl/gandhisagar/oht/v1/OHT-22/telemetry',
  'OHT-23': 'dbl/gandhisagar/oht/v1/OHT-23/telemetry',
  'OHT-24': 'dbl/gandhisagar/oht/v1/OHT-24/telemetry',
  'OHT-25': 'dbl/gandhisagar/oht/v1/OHT-25/telemetry',
  'OHT-26': 'dbl/gandhisagar/oht/v1/OHT-26/telemetry',
  'OHT-27': 'dbl/gandhisagar/oht/v1/OHT-27/telemetry',
  'OHT-28': 'dbl/gandhisagar/oht/v1/OHT-28/telemetry',
  'OHT-29': 'dbl/gandhisagar/oht/v1/OHT-29/telemetry',
  'OHT-30': 'dbl/gandhisagar/oht/v1/OHT-30/telemetry',
  'OHT-31': 'dbl/gandhisagar/oht/v1/OHT-31/telemetry',
  'OHT-32': 'dbl/gandhisagar/oht/v1/OHT-32/telemetry',
  'OHT-33': 'dbl/gandhisagar/oht/v1/OHT-33/telemetry',
  'OHT-34': 'dbl/gandhisagar/oht/v1/OHT-34/telemetry',
  'OHT-35': 'dbl/gandhisagar/oht/v1/OHT-35/telemetry',
  'OHT-36': 'dbl/gandhisagar/oht/v1/OHT-36/telemetry',
  'OHT-37': 'dbl/gandhisagar/oht/v1/OHT-37/telemetry',
};

// OHTs without an installed flow meter / totalizer (OHMBR-01 Besala, OHT N03 Besla)
const NO_FLOW_OHTS = new Set(['OHT-03', 'OHT-15']);

// ============================================================================
// 3. PUBLISH SETTINGS & SENSOR BASELINES
// ============================================================================
const SETTINGS = {
  // Interval in milliseconds (default: 3000ms = 3 seconds)
  publishIntervalMs: 3000,

  // Payload format:
  // 'SCADA_STANDARD' -> Full Zod schema matching DBL WebSCADA backend
  // 'FLAT_JSON'      -> Simple flat JSON { level, chlorine, flow, totalizer }
  // 'BOTH'           -> Sends SCADA standard with flat fallback
  payloadFormat: 'SCADA_STANDARD',

  // Sensor micro-fluctuation enable karein ya fixed rakhein
  enableDynamicFluctuation: true,
};

// Har OHT ke initial baseline sensor values
const SENSOR_BASELINES = {
  'OHT-01': { level: 82.0, chlorine: 0.45, flow: 25.8, totalizer: 25400.0 },
  'OHT-02': { level: 75.0, chlorine: 0.42, flow: 20.0, totalizer: 19850.0 },
  'OHT-03': { level: 68.0, chlorine: 0.40, flow: null, totalizer: null },
  'OHT-04': { level: 91.0, chlorine: 0.48, flow: 24.2, totalizer: 31200.0 },
  'OHT-05': { level: 57.0, chlorine: 0.38, flow: 12.9, totalizer: 14100.0 },
  'OHT-06': { level: 73.0, chlorine: 0.44, flow: 20.8, totalizer: 22600.0 },
  'OHT-07': { level: 64.0, chlorine: 0.41, flow: 15.8, totalizer: 18350.0 },
  'OHT-08': { level: 88.0, chlorine: 0.46, flow: 25.4, totalizer: 28900.0 },
  'OHT-09': { level: 79.0, chlorine: 0.43, flow: 22.5, totalizer: 24150.0 },
  'OHT-10': { level: 61.0, chlorine: 0.39, flow: 15.0, totalizer: 15700.0 },
  'OHT-11': { level: 84.0, chlorine: 0.47, flow: 24.6, totalizer: 27800.0 },
  'OHT-12': { level: 70.0, chlorine: 0.42, flow: 18.3, totalizer: 21300.0 },
  'OHT-13': { level: 66.0, chlorine: 0.41, flow: 16.4, totalizer: 17200.0 },
  'OHT-14': { level: 77.0, chlorine: 0.43, flow: 21.2, totalizer: 23100.0 },
  'OHT-15': { level: 59.0, chlorine: 0.39, flow: null, totalizer: null },
  'OHT-16': { level: 81.0, chlorine: 0.45, flow: 23.1, totalizer: 26450.0 },
  'OHT-17': { level: 63.0, chlorine: 0.40, flow: 14.8, totalizer: 16900.0 },
  'OHT-18': { level: 74.0, chlorine: 0.44, flow: 19.6, totalizer: 20750.0 },
  'OHT-19': { level: 78.0, chlorine: 0.43, flow: 21.5, totalizer: 22400.0 },
  'OHT-20': { level: 71.0, chlorine: 0.42, flow: 18.8, totalizer: 19200.0 },
  'OHT-21': { level: 74.0, chlorine: 0.41, flow: 22.0, totalizer: 20400.0 },
  'OHT-22': { level: 67.0, chlorine: 0.40, flow: 17.2, totalizer: 18100.0 },
  'OHT-23': { level: 80.0, chlorine: 0.44, flow: 23.4, totalizer: 23800.0 },
  'OHT-24': { level: 76.0, chlorine: 0.42, flow: 23.7, totalizer: 21500.0 },
  'OHT-25': { level: 69.0, chlorine: 0.43, flow: 20.5, totalizer: 19600.0 },
  'OHT-26': { level: 72.0, chlorine: 0.41, flow: 14.2, totalizer: 13200.0 },
  'OHT-27': { level: 64.0, chlorine: 0.39, flow: 15.0, totalizer: 11800.0 },
  'OHT-28': { level: 60.0, chlorine: 0.38, flow: 14.0, totalizer: 10900.0 },
  'OHT-29': { level: 62.0, chlorine: 0.40, flow: 15.0, totalizer: 10400.0 },
  'OHT-30': { level: 65.0, chlorine: 0.41, flow: 16.0, totalizer: 9800.0 },
  'OHT-31': { level: 63.0, chlorine: 0.40, flow: 12.0, totalizer: 8500.0 },
  'OHT-32': { level: 61.0, chlorine: 0.39, flow: 18.0, totalizer: 7200.0 },
  'OHT-33': { level: 67.0, chlorine: 0.41, flow: 15.0, totalizer: 6400.0 },
  'OHT-34': { level: 64.0, chlorine: 0.40, flow: 14.0, totalizer: 5800.0 },
  'OHT-35': { level: 62.0, chlorine: 0.40, flow: 15.4, totalizer: 5200.0 },
  'OHT-36': { level: 60.0, chlorine: 0.39, flow: 12.3, totalizer: 4600.0 },
  'OHT-37': { level: 58.0, chlorine: 0.42, flow: 14.0, totalizer: 4100.0 },
};

// ============================================================================
// 4. RUNTIME STATE & CLI PARSING
// ============================================================================
const args = process.argv.slice(2);
const isOnce = args.includes('--once');
const ohtArgIdx = args.indexOf('--oht');
const targetOht = ohtArgIdx !== -1 && args[ohtArgIdx + 1] ? args[ohtArgIdx + 1].toUpperCase() : null;
const intervalArgIdx = args.indexOf('--interval');
const customInterval = intervalArgIdx !== -1 && args[intervalArgIdx + 1] ? parseInt(args[intervalArgIdx + 1], 10) : null;
if (customInterval !== null && (!Number.isFinite(customInterval) || customInterval < 500)) {
  console.error('[ERROR] --interval must be a number >= 500 ms');
  process.exit(1);
}
if (customInterval && customInterval >= 500) {
  SETTINGS.publishIntervalMs = customInterval;
}
if (targetOht && !Object.prototype.hasOwnProperty.call(OHT_TOPIC_MAP, targetOht)) {
  console.error(`[ERROR] Invalid --oht value "${targetOht}". Expected OHT-01 through OHT-37.`);
  process.exit(1);
}

const activeOhts = targetOht ? [targetOht] : Object.keys(OHT_TOPIC_MAP);
const bootId = `rtu-boot-${Date.now().toString(36)}`;
let seq = 1;

// Clone baselines into live states
const liveStates = {};
for (const ohtId of activeOhts) {
  const base = SENSOR_BASELINES[ohtId] || { level: 75.0, chlorine: 0.45, flow: 20.0, totalizer: 20000.0 };
  liveStates[ohtId] = {
    level: base.level,
    chlorine: base.chlorine,
    flow: base.flow,
    totalizer: base.totalizer,
    seq: 1,
  };
}

const brokerUrl = MQTT_CONFIG.brokerUrl || `${MQTT_CONFIG.protocol}://${MQTT_CONFIG.host}:${MQTT_CONFIG.port}`;

console.log('====================================================================');
console.log(' DBL GANDHISAGAR WebSCADA - MQTT Sensor Data Publisher');
console.log('====================================================================');
console.log(` Broker URL : ${brokerUrl}`);
console.log(` Auth       : ${MQTT_CONFIG.username ? 'configured' : 'anonymous'}`);
console.log(` Client ID  : ${MQTT_CONFIG.clientId}`);
console.log(` Target OHTs: ${activeOhts.join(', ')}`);
console.log(` Mode       : ${isOnce ? 'Single Shot (--once)' : `Continuous (every ${SETTINGS.publishIntervalMs}ms)`}`);
console.log('====================================================================\n');

// Connect to broker
const client = mqtt.connect(brokerUrl, {
  username: MQTT_CONFIG.username,
  password: MQTT_CONFIG.password,
  clientId: MQTT_CONFIG.clientId,
  connectTimeout: MQTT_CONFIG.connectTimeout,
  reconnectPeriod: MQTT_CONFIG.reconnectPeriod,
  clean: MQTT_CONFIG.clean,
});

client.on('connect', () => {
  console.log(`[MQTT] Successfully connected to broker`);
  console.log(`[MQTT] Starting telemetry publish...\n`);
  
  publishAll();

  if (isOnce) {
    setTimeout(() => {
      console.log('\n[MQTT] Single-shot publish complete. Disconnecting.');
      client.end(true);
      process.exit(0);
    }, 1000);
  } else {
    setInterval(publishAll, SETTINGS.publishIntervalMs);
  }
});

client.on('error', (err) => {
  console.error('[MQTT] Connection error:', err.message);
});

client.on('offline', () => {
  console.warn('[MQTT] Broker connection lost. Reconnecting...');
});

// ============================================================================
// 5. TELEMETRY GENERATOR & PUBLISHER FUNCTION
// ============================================================================
function publishAll() {
  const now = new Date();
  const tsIso = now.toISOString();

  console.log(`\n--- [Batch Seq #${seq} | ${now.toLocaleTimeString()} IST (${tsIso})] ---`);

  activeOhts.forEach((ohtId, idx) => {
    const topic = OHT_TOPIC_MAP[ohtId];
    if (!topic) {
      console.warn(`[WARN] No topic mapped for ${ohtId}, skipping.`);
      return;
    }

    const state = liveStates[ohtId];
    const hasFlowMeter = !NO_FLOW_OHTS.has(ohtId);
    state.seq = seq;

    // Simulate subtle natural industrial fluctuation
    if (SETTINGS.enableDynamicFluctuation) {
      const deltaSine = Math.sin((seq + idx * 3) * 0.1) * 0.2;
      const base = SENSOR_BASELINES[ohtId] || { level: 75.0, flow: 20.0, chlorine: 0.45 };
      
      // Level fluctuation (0 - 100%)
      state.level = Math.max(5.0, Math.min(99.5, parseFloat((base.level + deltaSine * 1.5).toFixed(1))));
      
      // Chlorine fluctuation (0.1 - 2.0 mg/L)
      state.chlorine = Math.max(0.1, Math.min(2.0, parseFloat((base.chlorine + deltaSine * 0.05).toFixed(3))));
      
      if (hasFlowMeter && base.flow !== null) {
        // Flow fluctuation (m3/h)
        state.flow = Math.max(0.0, parseFloat((base.flow + deltaSine * 1.2).toFixed(1)));
        
        // Totalizer accumulation: flow (m3/h) / 3600 * seconds
        const secondsPassed = SETTINGS.publishIntervalMs / 1000;
        state.totalizer = parseFloat((state.totalizer + (state.flow / 3600) * secondsPassed).toFixed(2));
      } else {
        state.flow = null;
        state.totalizer = null;
      }
    }

    // Prepare Payload
    let payloadStr;
    if (SETTINGS.payloadFormat === 'SCADA_STANDARD') {
      // 100% compliant with DBL Gandhisagar SCADA contracts & backend
      const metrics = {
        level_pct: state.level,
        chlorine_mg_l: state.chlorine,
      };
      const quality = {
        level_pct: 'good',
        chlorine_mg_l: 'good',
        flow_m3h: hasFlowMeter ? 'good' : 'missing',
        totalizer_m3: hasFlowMeter ? 'good' : 'missing',
      };
      if (hasFlowMeter) {
        metrics.flow_m3h = state.flow;
        metrics.totalizer_m3 = state.totalizer;
      }
      const payloadObj = {
        schema_version: 1,
        device_id: ohtId,
        boot_id: bootId,
        seq: state.seq,
        ts: tsIso,
        metrics,
        quality,
      };
      payloadStr = JSON.stringify(payloadObj);
    } else {
      // Flat payload format
      const flatObj = {
        device_id: ohtId,
        level: state.level,
        chlorine: state.chlorine,
        timestamp: tsIso,
        seq: state.seq,
      };
      if (hasFlowMeter) {
        flatObj.flow = state.flow;
        flatObj.totalizer = state.totalizer;
      }
      payloadStr = JSON.stringify(flatObj);
    }

    // Publish to MQTT Broker
    client.publish(topic, payloadStr, { qos: MQTT_CONFIG.qos }, (err) => {
      if (err) {
        console.error(` ❌ [${ohtId}] Publish FAILED on "${topic}":`, err.message);
      } else {
        const flowSummary = hasFlowMeter
          ? ` | Flow: ${state.flow} m3/h | Total: ${state.totalizer} m3`
          : ' | Flow/Total: N/A (no meter)';
        console.log(
          ` ✔️ [${ohtId}] -> Topic: "${topic}" | Level: ${state.level}% | Chlorine: ${state.chlorine} mg/L${flowSummary}`
        );
      }
    });
  });

  seq++;
}
