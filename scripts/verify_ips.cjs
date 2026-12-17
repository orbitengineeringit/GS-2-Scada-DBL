// Build first. Each loopback gateway subscribes to all ten stations and receives
// samples for only one, so any signal on the other route is a leakage failure.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');
const {
  devices,
  launchStack,
  login,
  noOverflow,
  playwright,
  until,
} = require('./verify_intake.cjs');

const output = path.resolve(
  process.env.IPS_QA_OUTPUT || path.join(__dirname, '../docs/evidence/ips'),
);
const env = {};
const desktop = { width: 1672, height: 941 };
const mobile = { width: 360, height: 800 };

async function capture(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await noOverflow(page);
  await page.screenshot({
    path: path.join(output, name + '.png'),
    fullPage: true,
    animations: 'disabled',
  });
}

const numbers = [4, 7.1, 12, 17, 18, 20, 1, 3, 6, 8];
const stationId = (n) => 'IPS-' + (n < 10 ? '0' : '') + n;
const code = (n) => stationId(n).replace(/[-.]/g, '');
for (const n of numbers) {
  env['MQTT_' + code(n) + '_TOPIC'] =
    'local-acceptance/ips/' + stationId(n) + '/telemetry';
  env[code(n) + '_TAG_MAP'] = 'contract-ids';
}
async function verifyStation(browser, engine, number) {
  const deviceId = stationId(number);
  const count = number === 4 ? 5 : [1, 3, 6, 8].includes(number) ? 3 : 2;
  const peer = number === 1 ? 3 : 1;
  const topic = env['MQTT_' + code(number) + '_TOPIC'];
  const stack = await launchStack(300, { deviceId, topic, tagPrefix: '', env });
  const checks = [];
  const viewports = [];
  const errors = [];
  const artifacts = engine === 'chromium';
  const route = '/ips/' + deviceId;
  try {
    const page = await browser.newPage({
      viewport: desktop,
      reducedMotion: 'reduce',
    });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (
        response.status() >= 400 &&
        response.request().resourceType() === 'image'
      )
        errors.push(response.url());
    });
    await login(page, stack.origin);
    await page.goto(stack.origin + route);
    const station = page.getByTestId('ips-page');
    const nav = page.getByRole('navigation', { name: 'IPS stations' });
    async function expectStation(id) {
      await until(
        async () =>
          (await station.getAttribute('data-ips-id', { timeout: 500 })) === id,
        'Expected ' + id,
      );
    }
    async function expectScene(level, flow, running) {
      await until(
        async () =>
          station.evaluate(
            (root, expected) => {
              const tank = root.querySelector('[data-ips-level]');
              const inlet = root.querySelector('[data-ips-flow]');
              const pumps = Array.from(
                root.querySelectorAll('[data-ips-pump]'),
              );
              return (
                tank?.dataset.ipsLevel === String(expected.level) &&
                inlet?.dataset.ipsFlow === String(expected.flow) &&
                pumps.length === expected.running.length &&
                pumps.every(
                  (pump) =>
                    pump.dataset.running ===
                    String(expected.running[Number(pump.dataset.ipsPump) - 1]),
                )
              );
            },
            { level, flow, running },
          ),
        deviceId +
          ' missing expected scene ' +
          JSON.stringify({ level, flow, running }),
      );
    }
    const unavailable = Array(count).fill('unknown');
    await expectStation(deviceId);
    await expectScene('unknown', 'unknown', unavailable);
    assert.equal(await nav.locator('a[href*="IPS-02"]').count(), 0);
    const unbuilt = nav.locator('button[title="Not built"]').first();
    await unbuilt.waitFor();
    assert.ok(await unbuilt.isDisabled());
    assert.match(await unbuilt.textContent(), /^IPS-2\s*Not built$/i);
    checks.push('Unknown before telemetry, IPS-2 unavailable');
    const samples = {
      flow_m3h: 0,
      totalizer_m3: 85429,
      header_pressure_bar: 5.2,
      level_m: 2.67,
      level_pct: 70,
      p01_run: false,
      p01_trip: false,
      p01_flow_m3h: 0,
      pt01_bar: 0,
      p02_run: false,
      p02_trip: false,
      p02_flow_m3h: 0,
      pt02_bar: 0,
      p03_run: false,
      p03_trip: false,
      p03_flow_m3h: 0,
      pt03_bar: 0,
      ...(count === 5
        ? {
            p04_run: false,
            p04_trip: false,
            p04_flow_m3h: 0,
            pt04_bar: 0,
            p05_run: false,
            p05_trip: false,
            p05_flow_m3h: 0,
            pt05_bar: 0,
            header2_pressure_bar: 2.4,
          }
        : {}),
    };
    stack.fixture.publish(samples);
    await expectScene(70, 0, Array(count).fill(false));
    assert.equal(await station.getByTestId('ips-status').textContent(), 'LIVE');
    assert.equal(
      await station
        .locator('.ips-impeller-motion, .ips-shaft-motion, .ips-inlet-motion')
        .count(),
      0,
    );
    assert.match(
      await station
        .locator('[data-ips-signal="flow_m3h"]')
        .first()
        .textContent(),
      /0/,
    );
    checks.push('Good zero, independent level and stopped pumps');
    assert.equal(await nav.locator('button:disabled').count(), 10);
    const second = station.locator('[data-ips-signal="header2_pressure_bar"]');
    assert.equal(await second.count(), count === 5 ? 1 : 0);
    if (count === 5) assert.match(await second.textContent(), /2[.]4 bar/);
    const params = new URLSearchParams({
      signal: 'level_pct',
      resolution: 'raw',
      from: new Date(Date.now() - 60000).toISOString(),
      to: new Date(Date.now() + 1).toISOString(),
    });
    for (const id of [deviceId, 'IPS-0' + peer]) {
      const base = stack.origin + '/api/v1/ips/' + id;
      const history = await page.request.get(base + '/history?' + params);
      assert.ok(history.ok());
      const rows = (await history.json()).records;
      assert.equal(rows.length, id === deviceId ? 1 : 0);
      const csv = await page.request.get(base + '/export?' + params);
      assert.ok(csv.ok());
      assert.equal(
        (await csv.text()).trim().split('\n').length,
        rows.length + 1,
      );
    }
    checks.push('Station history and CSV stay isolated');
    await station.locator('[data-ips-signal="header_pressure_bar"]').click();
    const header = page.getByRole('dialog');
    await header.waitFor();
    assert.match(await header.textContent(), /5\.2 bar/);
    if (artifacts && number === 8) await capture(page, 'ips-8-header');
    await header.getByRole('button', { name: 'Close' }).click();
    await header.waitFor({ state: 'detached' });
    if (artifacts && number === 1) await capture(page, 'ips-1-desktop');
    const pump = number === 1 ? 1 : count;
    const running = Array(count).fill(false);
    running[pump - 1] = true;
    const active = 'p0' + pump;
    stack.fixture.publish({
      flow_m3h: 132.75,
      level_pct: 81,
      [active + '_run']: true,
      [active + '_flow_m3h']: 67,
      ['pt0' + pump + '_bar']: 3.75,
    });
    await expectScene(81, 132.75, running);
    const motion = station.locator(
      '.ips-impeller-motion, .ips-shaft-motion, .ips-inlet-motion, .ips-branch-motion',
    );
    assert.equal(await motion.count(), 4);
    assert.equal(
      await station
        .locator('[data-running="true"] .ips-impeller-motion')
        .count(),
      1,
    );
    const animated = () =>
      motion.evaluateAll(
        (nodes) =>
          nodes.length === 4 &&
          nodes.every((node) =>
            node
              .getAnimations()
              .some((animation) => animation.playState === 'running'),
          ),
      );
    assert.equal(
      await motion.evaluateAll((nodes) =>
        nodes.every((node) => node.getAnimations().length === 0),
      ),
      true,
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await until(animated, 'Expected live motion with fresh feedback');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (artifacts && number !== 1)
      await capture(page, 'ips-' + number + '-desktop');
    await page.setViewportSize(mobile);
    await station.locator('[data-ips-signal="pt0' + pump + '_bar"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.match(await dialog.textContent(), /3\.75 bar/);
    if (artifacts) await capture(page, 'ips-' + number + '-closeup');
    stack.fixture.publish({ ['pt0' + pump + '_bar']: 4.25 });
    await until(
      async () => /4\.25 bar/.test(await dialog.textContent()),
      'Pressure did not update in the open close-up',
    );
    await dialog.getByRole('button', { name: 'Close' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.setViewportSize(desktop);
    checks.push('360px pressure close-up responds to a new sample');
    checks.push('Fresh signed inlet flow, one pump running, motion preference');
    stack.fixture.publish({ flow_m3h: -22, level_pct: 20 });
    await expectScene(20, -22, running);
    assert.equal(
      await station
        .locator('[data-direction="reverse"] .ips-inlet-motion')
        .count(),
      1,
    );
    assert.equal(
      await station
        .locator('[data-direction="forward"] .ips-branch-motion')
        .count(),
      1,
    );
    stack.fixture.publish({ flow_m3h: 0, level_pct: 0 });
    await expectScene(0, 0, running);
    assert.equal(await station.locator('.ips-inlet-motion').count(), 0);
    assert.equal(await station.locator('.ips-shaft-motion').count(), 1);
    stack.fixture.publish({ flow_m3h: { quality: 'bad', value: 8 } });
    await expectScene(0, 'unknown', running);
    stack.fixture.publish({ [active + '_trip']: true });
    await expectScene(
      0,
      'unknown',
      running.map((value) => (value ? 'unknown' : false)),
    );
    await station.getByText(/P-0[1-5] · TRIP/).waitFor();
    checks.push(
      'Reverse flow, zero flow during RUN, empty tank, isolated bad flow, trip',
    );
    await nav.locator('a[href="/ips/IPS-0' + peer + '"]').click();
    await expectStation('IPS-0' + peer);
    await expectScene('unknown', 'unknown', Array(3).fill('unknown'));
    stack.fixture.publish({ ...samples, level_pct: 52 });
    await nav.locator('a[href="' + route + '"]').click();
    await expectStation(deviceId);
    await expectScene(52, 0, Array(count).fill(false));
    await page.reload();
    await expectScene(52, 0, Array(count).fill(false));
    checks.push(
      'Station isolation, navigation and authoritative snapshot on refresh',
    );
    for (const [width, height] of devices) {
      await page.setViewportSize({ width, height });
      await noOverflow(page);
      viewports.push([width, height]);
      if (artifacts && width === 360)
        await capture(page, 'ips-' + number + '-mobile');
      if (artifacts && width === 800 && height === 360)
        await capture(page, 'ips-' + number + '-landscape');
    }
    if (artifacts && number === 1) {
      await page.setViewportSize(desktop);
      await page.getByRole('button', { name: 'Switch to dark theme' }).click();
      await page.locator('html.dark').waitFor();
      await capture(page, 'ips-1-desktop-dark');
      await page.setViewportSize(mobile);
      await capture(page, 'ips-1-mobile-dark');
    }
    checks.push('Responsive viewport sweep');
    stack.fixture.disconnect();
    await expectScene('unknown', 'unknown', unavailable);
    await until(
      () => stack.fixture.subscribers.size > 0,
      'MQTT resubscription',
    );
    stack.fixture.publish(samples);
    await expectScene(70, 0, Array(count).fill(false));
    checks.push('Broker disconnect, resubscription and fresh telemetry');
    assert.deepEqual(errors, []);
    await page.close();
    return { deviceId, checks, viewports };
  } finally {
    await stack.close();
  }
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  const report = {
    source: 'Authenticated browser, loopback MQTT, in-memory gateway',
    browsers: {},
    failures: [],
  };
  for (const engine of (
    process.env.IPS_QA_ENGINES || 'chromium,firefox,webkit'
  ).split(',')) {
    const browser = await playwright[engine].launch(
      engine === 'chromium' && process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : {},
    );
    const stations = [];
    report.browsers[engine] = { version: browser.version(), stations };
    try {
      for (const number of numbers) {
        stations.push(await verifyStation(browser, engine, number));
        console.log(engine, 'IPS-' + number, 'passed');
      }
    } catch (error) {
      report.failures.push(engine + ' ' + error.message);
      console.error(error);
    } finally {
      await browser.close();
    }
  }
  await fs.writeFile(
    path.join(output, 'browser-results.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  assert.deepEqual(report.failures, []);
  if (process.env.IPS_QA_REFERENCE && report.browsers.chromium) {
    const sharp = createRequire(
      path.resolve(__dirname, '../apps/web/package.json'),
    )('sharp');
    const actual = path.join(output, 'ips-1-desktop.png');
    const { width, height } = await sharp(actual).metadata();
    await sharp({
      create: {
        width: width * 2,
        height: Math.max(height, desktop.height),
        channels: 3,
        background: '#fff',
      },
    })
      .composite([
        { input: process.env.IPS_QA_REFERENCE, left: 0, top: 0 },
        { input: actual, left: width, top: 0 },
      ])
      .png()
      .toFile(path.join(output, 'reference-comparison.png'));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
