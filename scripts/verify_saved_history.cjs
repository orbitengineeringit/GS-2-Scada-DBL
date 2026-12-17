// From the repository root after pnpm build. Uses the configured Postgres
// adapter for reads only. No simulator, MQTT connection or file export.
const { scadaDb } = require('../apps/api/dist/storage/db.js');
const {
  historyService: h,
} = require('../apps/api/dist/history/historyService.js');
const {
  intakeHistory,
  wtpHistory,
  ipsHistory,
} = require('../apps/api/dist/history/intakeHistory.js');
const assert = require('node:assert/strict');
const pool = scadaDb.getIntakePool();
const missing = [];
(async () => {
  console.log(
    (
      await pool.query(
        "select oht_id,max(bucket_at) last from telemetry_minute where bucket_at>now()-interval '15 minutes' group by oht_id order by oht_id",
      )
    ).rows,
  );
  console.log(
    (
      await pool.query(
        "select pg_size_pretty(pg_database_size(current_database())) as db,pg_size_pretty(pg_total_relation_size('wtp_observations')) wtp,min(sampled_at),max(sampled_at) from wtp_observations",
      )
    ).rows,
  );
  const normalizeRun = (row) =>
    row.signal.endsWith('_run') && typeof row.value === 'boolean'
      ? { ...row, value: row.value ? 'ON' : 'OFF' }
      : row;
  const to = new Date(Date.now() - 15000).toISOString(),
    from = new Date(Date.parse(to) - 120000).toISOString();
  for (const [station, history] of Object.entries({
    intake: intakeHistory,
    wtp: wtpHistory,
    ...ipsHistory,
  })) {
    const sql = station.toLowerCase().replace(/[.-]/g, '') + '_observations';
    const expected = (
      await pool.query(
        'SELECT sampled_at,signal,value,quality FROM ' +
          sql +
          ' WHERE sampled_at >= $1 AND sampled_at < $2 ORDER BY sampled_at DESC,signal',
        [from, to],
      )
    ).rows;
    const actual = [];
    let cursor;
    do {
      const result = await history.read(
        { from, to, resolution: 'raw', cursor, limit: 500 },
        false,
      );
      actual.push(...result.records);
      cursor = result.nextCursor;
    } while (cursor);
    if (!actual.length) missing.push(station);
    const exported = [];
    for await (const row of history.exportRows(
      { from, to, resolution: 'raw', limit: 500 },
      false,
      false,
    ))
      exported.push(row);
    assert.deepEqual(exported, actual);
    assert.deepEqual(
      actual,
      expected.map(({ sampled_at, ...r }) =>
        normalizeRun({
          ...r,
          sampledAt: sampled_at.toISOString(),
        }),
      ),
    );
    console.log(
      station,
      actual.length,
      new Set(actual.filter((x) => x.quality === 'good').map((x) => x.signal))
        .size,
    );
  }
  for (const [start, end] of [
    ['00:00', '23:59'],
    ['17:00', '19:00'],
    ['22:00', '18:30'],
  ]) {
    const q = {
      from,
      to,
      resolution: '1d',
      timeOfDayStart: start,
      timeOfDayEnd: end,
      limit: 500,
    };
    const r = await wtpHistory.read(q, false);

    const ref = await pool.query(
      "select distinct on(ist_date,signal) (sampled_at at time zone 'Asia/Kolkata')::date AS ist_date,signal,value,quality from wtp_observations where sampled_at >= $1 and sampled_at < $2 and (to_char(sampled_at at time zone 'Asia/Kolkata','HH24:MI') >= $3 " +
        (start <= end ? 'AND' : 'OR') +
        " to_char(sampled_at at time zone 'Asia/Kolkata','HH24:MI') <= $4) order by ist_date desc,signal,sampled_at desc",
      [from, to, start, end],
    );
    assert.deepEqual(
      r.records.map(({ sampledAt, ...r }) => r),
      ref.rows.map(({ ist_date, ...row }) => normalizeRun(row)),
    );
    console.log('IST', start, end, r.records.length);
  }
  for (const resolution of ['1m', '5m', '15m', '1h', '1d']) {
    const q = {
      from: resolution === '1d' ? new Date(Date.parse(to) - 1826 * 86400000).toISOString() : from,
      to,
      resolution,
      limit: 500,
      summary: '1',
    };
    const r = await wtpHistory.read(q, false);
    console.log(resolution, r.records.length, r.summary.length);
    if (resolution !== '1d') {
      const ref = await wtpHistory.read(
        { ...q, timeOfDayStart: '00:00', timeOfDayEnd: '23:59' },
        false,
      );
      assert.deepEqual(r.records, ref.records);
    }
    const oht = await h.getHistory({
      preset: 'custom',
      from:
        resolution === '1d'
          ? q.from
          : new Date(Date.parse(to) - 3600000).toISOString(),
      to,
      resolution,
      limit: 100,
    });
    const good = await h.getHistory({
      preset: 'custom',
      from:
        resolution === '1d'
          ? q.from
          : new Date(Date.parse(to) - 3600000).toISOString(),
      to,
      resolution,
      limit: 100,
      quality: 'good',
    });
    assert(good.records.every((x) => x.quality === 'good'));
    if (oht.totalEstimated <= 100)
      assert.deepEqual(
        good.records,
        oht.records.filter((x) => x.quality === 'good'),
      );
    console.log('oht', oht.totalEstimated, good.totalEstimated);
  }
  if (missing.length)
    throw new Error('No recent records: ' + missing.join(','));
})()
  .catch((e) => {
    console.error(
      'Report check failed',
      e.code || e.name,
      e.stack?.split('\n').find((x) => x.includes('verify_saved_history.cjs')),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
    process.exit();
  });
