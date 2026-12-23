// Preload only in the loopback, simulated stack for verify_oht_sort.cjs.
if (
  process.env.NODE_ENV !== 'test' ||
  process.env.ENABLE_DEMO_SIMULATOR !== 'true' ||
  process.env.STORAGE_MODE !== 'memory' ||
  process.env.HOST !== '127.0.0.1'
) {
  throw new Error('Requires local demo test mode');
}

const { scadaDb } = await import('../../apps/api/dist/storage/db.js');
const { OHT_IDS } = await import('../../packages/contracts/dist/index.js');
const start =
  Math.floor((Date.now() + 19800000) / 86400000) * 86400000 -
  19800000 -
  86400000;
// 2,987 rows yesterday IST, including tied timestamps, zero and missing data.
for (let bucket = 0; bucket < 288; bucket++) {
  const at = new Date(start + bucket * 300000).toISOString();
  for (const [i, id] of OHT_IDS.slice(0, bucket < 107 ? 11 : 10).entries()) {
    const level = (bucket + i) % 101;
    const flow = bucket === 0 && i === 0 ? 501 : (bucket + i) % 100;
    const chlorine = bucket % 13 === 0 ? null : i / 10;
    scadaDb.minuteRecords.push({
      bucket_at: at,
      oht_id: id,
      created_at: at,
      level_pct_avg: level,
      level_pct_min: level,
      level_pct_max: level,
      chlorine_mg_l_avg: chlorine,
      chlorine_mg_l_min: chlorine,
      chlorine_mg_l_max: chlorine,
      flow_m3h_avg: flow,
      flow_m3h_min: flow,
      flow_m3h_max: flow,
      last_totalizer_m3: bucket + i,
      sample_count: 1,
      quality_coverage: 'good',
    });
  }
}
