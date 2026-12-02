/**
 * ============================================================================
 * DBL GANDHISAGAR WebSCADA - MQTT Telemetry Live Listener / Monitor
 * ============================================================================
 * 
 * Ye script MQTT broker se live topics ko subscribe karke aane wale data ko
 * real-time me terminal pe display karti hai.
 * 
 * Usage:
 *   node scripts/mqtt_listener.cjs
 *   node scripts/mqtt_listener.cjs --topic "dbl/gandhisagar/oht/v1/+/telemetry"
 *   node scripts/mqtt_listener.cjs --topic "#" (Broker ke sabhi messages dekhne ke liye)
 * ============================================================================
 */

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

const MQTT_CONFIG = {
  brokerUrl: process.env.MQTT_BROKER_URL || null,
  host: process.env.MQTT_HOST || '127.0.0.1',
  port: Number(process.env.MQTT_PORT || 1883),
  protocol: process.env.MQTT_PROTOCOL || 'mqtt',
  username: process.env.MQTT_USERNAME || undefined,
  password: process.env.MQTT_PASSWORD || undefined,
  clientId: `dbl-oht-listener-${Math.random().toString(16).slice(2, 8)}`,
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_PAYLOAD_BYTES = 16 * 1024;

function safeJsonParse(raw) {
  let forbidden = null;
  const parsed = JSON.parse(raw, (key, value) => {
    if (FORBIDDEN_KEYS.has(key)) {
      forbidden = key;
      return undefined;
    }
    return value;
  });
  if (forbidden) {
    throw new Error(`Rejected forbidden key: ${forbidden}`);
  }
  return parsed;
}

const args = process.argv.slice(2);
const topicArgIdx = args.indexOf('--topic');
const subscribeTopic = topicArgIdx !== -1 && args[topicArgIdx + 1]
  ? args[topicArgIdx + 1].trim()
  : 'dbl/gandhisagar/oht/v1/+/telemetry';

if (!subscribeTopic) {
  console.error('[ERROR] Invalid --topic argument');
  process.exit(1);
}

const brokerUrl = MQTT_CONFIG.brokerUrl || `${MQTT_CONFIG.protocol}://${MQTT_CONFIG.host}:${MQTT_CONFIG.port}`;

console.log('====================================================================');
console.log(' DBL GANDHISAGAR WebSCADA - Live MQTT Listener');
console.log('====================================================================');
console.log(` Broker URL : ${brokerUrl}`);
console.log(` Auth       : ${MQTT_CONFIG.username ? 'configured' : 'anonymous'}`);
console.log(` Subscribing: ${subscribeTopic}`);
console.log('====================================================================\n');

const client = mqtt.connect(brokerUrl, {
  username: MQTT_CONFIG.username,
  password: MQTT_CONFIG.password,
  clientId: MQTT_CONFIG.clientId,
});

client.on('connect', () => {
  console.log(`[CONNECTED] Listening for incoming messages on "${subscribeTopic}"...\n`);
  client.subscribe(subscribeTopic, { qos: 1 }, (err) => {
    if (err) {
      console.error('[SUBSCRIBE ERROR]:', err);
    }
  });
});

client.on('message', (topic, message) => {
  const ts = new Date().toLocaleTimeString();
  if (Buffer.isBuffer(message) && message.length > MAX_PAYLOAD_BYTES) {
    console.warn(`\n⚠️ [${ts}] Dropped oversized message (${message.length} bytes) on "${topic}"`);
    return;
  }
  const rawStr = message.toString('utf8');
  try {
    const data = safeJsonParse(rawStr);
    console.log(`\n📥 [${ts}] Topic: "${topic}"`);
    if (data && typeof data === 'object' && data.metrics) {
      console.log(`   Device   : ${data.device_id || 'N/A'} (Seq: ${data.seq || 0})`);
      console.log(`   Level    : ${data.metrics.level_pct}%`);
      console.log(`   Chlorine : ${data.metrics.chlorine_mg_l} mg/L`);
      console.log(`   Flow     : ${data.metrics.flow_m3h} m3/h`);
      console.log(`   Totalizer: ${data.metrics.totalizer_m3} m3`);
    } else {
      console.log('   Raw JSON :', JSON.stringify(data, null, 2));
    }
  } catch (e) {
    console.log(`\n📥 [${ts}] Topic: "${topic}" -> Non-JSON or rejected payload`);
  }
});

client.on('error', (err) => {
  console.error('[MQTT ERROR]:', err.message);
});
