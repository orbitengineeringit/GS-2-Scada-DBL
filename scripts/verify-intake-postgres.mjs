// Run after the API build, with INTAKE_TEST_DATABASE_URL set to a local test DB.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const apiRequire = createRequire(
  new URL('../apps/api/package.json', import.meta.url),
);
const { Client } = apiRequire('pg');
const Fastify = apiRequire('fastify');
const isWtp = process.argv.includes('--wtp');
const moduleName = isWtp ? 'wtp' : 'intake';
const numericSignal = isWtp ? 'cwr_level_pct' : 'pt02_bar';
const runSignal = isWtp ? 'clf01_run' : 'p03_run';
const url = new URL(
  isWtp
    ? process.env.WTP_TEST_DATABASE_URL
    : process.env.INTAKE_TEST_DATABASE_URL,
);
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname),
  'Use a loopback test database',
);
const client = new Client({ connectionString: url.href });
const schema = moduleName + '_test_' + randomUUID().replaceAll('-', '');
const spool = await mkdtemp(join(tmpdir(), 'intake-test-spool-'));
const server = Fastify();
let store;

try {
  await client.connect();
  await client.query('CREATE SCHEMA ' + schema);
  await client.query('SET search_path TO ' + schema);
  await client.query(
    await readFile(
      new URL(
        '../db/migrations/' +
          (isWtp ? '006_wtp_observations.sql' : '005_intake_observations.sql'),
        import.meta.url,
      ),
      'utf8',
    ),
  );
  url.searchParams.set('options', '-c search_path=' + schema);
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    NODE_ENV: 'test',
    STORAGE_MODE: 'postgres',
    SPOOL_DIR: spool,
    ENABLE_DEMO_SIMULATOR: 'false',
    LOAD_DOTENV_IN_TEST: 'false',
  });
  const { scadaDb } = await import('../apps/api/dist/storage/db.js');
  store = scadaDb;
  const histories = await import('../apps/api/dist/history/intakeHistory.js');
  const routes = await import('../apps/api/dist/routes/intakeRoutes.js');
  const history = isWtp ? histories.wtpHistory : histories.intakeHistory;
  await server.register(isWtp ? routes.wtpRoutes : routes.intakeRoutes, {
    prefix: '/api/v1/' + moduleName,
  });
  const base = Date.parse('2026-12-08T18:30:00Z'); // Midnight IST
  const time = (seconds) => new Date(base + seconds * 1000).toISOString();
  for (const [seconds, value] of [
    [-1, 9],
    [0, 0],
    [15, 2],
    [60, 4],
    [120, 10],
  ]) {
    history.append(
      [
        {
          sampledAt: time(seconds),
          signal: numericSignal,
          value,
          quality: 'good',
        },
        {
          sampledAt: time(seconds),
          signal: runSignal,
          value: value > 0,
          quality: 'good',
        },
      ],
      false,
    );
  }
  await history.drain();
  const baseQuery = {
    from: time(0),
    to: time(120),
    signal: numericSignal,
    limit: '1',
  };
  async function read(path, query) {
    const route =
      '/api/v1/' + moduleName + '/' + path + '?' + new URLSearchParams(query);
    const res = await server.inject({ url: route });
    assert.equal(res.statusCode, 200, res.body);
    return res.body;
  }
  for (const [resolution, expected] of [
    ['raw', [4, 2, 0]],
    ['1m', [4, 2]],
  ]) {
    const query = { ...baseQuery, resolution };
    let cursor;
    const rows = [];
    do {
      const page = JSON.parse(
        await read('history', cursor ? { ...query, cursor } : query),
      );
      rows.push(...page.records);
      cursor = page.nextCursor;
    } while (cursor);
    assert.deepEqual(
      rows.map((row) => row.value),
      expected,
    );
    const csv = (await read('export', query)).trimEnd().split('\r\n').slice(1);
    assert.deepEqual(
      csv,
      rows.map((row) =>
        [
          row.sampledAt,
          row.signal,
          row.value,
          row.quality,
          resolution,
          'RTU',
        ].join(','),
      ),
    );
  }
  const demo = {
    sampledAt: time(20),
    signal: numericSignal,
    value: 99,
    quality: 'good',
  };
  history.append([demo], true);
  const { rows } = await client.query(
    'SELECT count(*) AS n FROM ' + moduleName + '_observations',
  );
  assert.equal(Number(rows[0].n), 10);
  scadaDb.setMaintenancePause(true);
  const paused = await server.inject({
    url: '/api/v1/' + moduleName + '/history',
  });
  assert.equal(paused.statusCode, 503);
  history.append([{ ...demo, sampledAt: time(130) }], false);
  await history.drain();
  assert.ok(scadaDb.getSpoolPendingCount() > 0);
  scadaDb.setMaintenancePause(false);
  await scadaDb.replaySpoolBatch();
  assert.equal(
    (
      await client.query(
        'SELECT count(*) AS n FROM ' + moduleName + '_observations',
      )
    ).rows[0].n,
    '11',
  );
  console.log(
    'PASS PostgreSQL ' +
      moduleName +
      ' migration, async persistence, IST bounds, pagination, latest bucket, CSV parity and demo isolation',
  );
} finally {
  await server.close();
  if (store) await store.flushAndClose();
  if (client.readyForQuery)
    await client.query('DROP SCHEMA ' + schema + ' CASCADE');
  await client.end();
  await rm(spool, { recursive: true, force: true });
}
