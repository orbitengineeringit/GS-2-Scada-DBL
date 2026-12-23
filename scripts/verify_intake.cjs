/**
 * Browser acceptance for Intake. Run pnpm build, then node scripts/verify_intake.cjs.
 * Optional env: PLAYWRIGHT_MODULE_PATH, CHROME_PATH, INTAKE_QA_ENGINES,
 * INTAKE_QA_OUTPUT and INTAKE_QA_REFERENCE (the original design image).
 * Operates exclusively on ephemeral loopback listeners and in-memory storage.
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createRequire } = require('node:module');
const { setTimeout: delay } = require('node:timers/promises');
const root = path.resolve(__dirname, '..');
const fromApi = createRequire(path.join(root, 'apps/api/package.json'));
const fromWeb = createRequire(path.join(root, 'apps/web/package.json'));
const mqttPacket = createRequire(fromApi.resolve('mqtt'))('mqtt-packet');
const playwright = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const output = path.resolve(
  process.env.INTAKE_QA_OUTPUT || path.join(root, 'docs/evidence/intake'),
);
const topic = 'local-acceptance/intake';
const defaultValues = {
  p01_flow_m3h: 0,
  p02_flow_m3h: 0,
  p03_flow_m3h: 0,
  p04_flow_m3h: 0,
  flow_m3h: 132.75,
  totalizer_m3: 85462,
  header_pressure_bar: 3.4,
  well_level_pct: 58,
  p01_run: false,
  p02_run: false,
  p03_run: false,
  p04_run: false,
  pt01_bar: 0,
  pt02_bar: 0,
  pt03_bar: 2.5,
  pt04_bar: 0,
  p01_trip: false,
  p02_trip: false,
  p03_trip: false,
  p04_trip: false,
};
const devices = [
  [320, 568],
  [360, 800],
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1672, 941],
  [1920, 1080],
  [2560, 1440],
  [800, 360],
];
const username = 'qa-intake';
const password = crypto.randomBytes(24).toString('hex');
const report = {
  source:
    'Isolated loopback MQTT fixture and gateway, in-memory storage. Browser emulation.',
  browsers: {},
  failures: [],
};
const listen = (server) =>
  new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });

async function until(check, message, timeout = 12000) {
  const start = Date.now();
  let cause;
  while (Date.now() - start < timeout) {
    try {
      if (await check()) return;
    } catch (error) {
      cause = error;
    }
    await delay(100);
  }
  throw new Error(message, { cause });
}

function createMqttFixture(
  fixtureTopic = topic,
  deviceId = 'INTAKE-01',
  tagPrefix = 'fixture_',
  relayOhtDemo = false,
) {
  const sockets = new Set();
  const subscribers = new Set();
  let seq = 0;
  const server = net.createServer((socket) => {
    sockets.add(socket);
    const parser = mqttPacket.parser();
    const respond = (packet) => socket.write(mqttPacket.generate(packet));
    socket.on('data', (data) => parser.parse(data));
    socket.on('close', () => {
      sockets.delete(socket);
      subscribers.delete(socket);
    });
    socket.on('error', () => socket.destroy());
    parser.on('error', () => socket.destroy());
    parser.on('packet', (packet) => {
      if (packet.cmd === 'connect') respond({ cmd: 'connack', returnCode: 0 });
      if (packet.cmd === 'subscribe') {
        if (packet.subscriptions.some((s) => s.topic === fixtureTopic))
          subscribers.add(socket);
        respond({
          cmd: 'suback',
          messageId: packet.messageId,
          granted: packet.subscriptions.map(() => 0),
        });
      }
      if (packet.cmd === 'pingreq') respond({ cmd: 'pingresp' });
      // Optional loopback for the project's OHT simulator. Only relay its
      // /demo/+/telemetry subscription, never any field topic.
      if (
        relayOhtDemo &&
        packet.cmd === 'publish' &&
        packet.topic.replace(
          /\/demo\/[^/]+\/telemetry$/,
          '/demo/+/telemetry',
        ) === fixtureTopic
      ) {
        if (packet.qos === 1)
          respond({ cmd: 'puback', messageId: packet.messageId });
        const message = mqttPacket.generate({
          cmd: 'publish',
          qos: 0,
          topic: packet.topic,
          payload: packet.payload,
        });
        for (const subscriber of subscribers) subscriber.write(message);
      }
    });
  });
  return {
    server,
    subscribers,
    publish(values) {
      assert.ok(
        subscribers.size > 0,
        'Intake gateway subscribed to the configured topic',
      );
      const signals = Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          tagPrefix + key,
          value !== null && typeof value === 'object'
            ? value
            : { value, quality: 'good' },
        ]),
      );
      const payload = JSON.stringify({
        device_id: deviceId,
        boot_id: 'acceptance',
        seq: ++seq,
        ts: new Date().toISOString(),
        signals,
      });
      for (const socket of subscribers)
        socket.write(
          mqttPacket.generate({
            cmd: 'publish',
            qos: 0,
            topic: fixtureTopic,
            payload,
          }),
        );
    },
    close() {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
    disconnect() {
      for (const socket of subscribers) socket.destroy();
    },
  };
}

async function launchStack(staleSeconds = 300, options = {}) {
  const fixture = createMqttFixture(
    options.topic,
    options.deviceId,
    options.tagPrefix,
    options.env?.ENABLE_DEMO_SIMULATOR === 'true' &&
      options.topic?.endsWith('/demo/+/telemetry'),
  );
  const brokerPort = await listen(fixture.server);
  const availablePort = net.createServer();
  const port = await listen(availablePort);
  await new Promise((resolve) => availablePort.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const passwordHash = await fromApi('hash-wasm').argon2id({
    password,
    salt: crypto.randomBytes(16),
    parallelism: 1,
    iterations: 2,
    memorySize: 16384,
    hashLength: 32,
    outputType: 'encoded',
  });
  const runtime = await fs.mkdtemp(
    path.join(os.tmpdir(), 'intake-acceptance-'),
  );
  const gateway = spawn(
    process.execPath,
    [path.join(root, 'apps/api/dist/index.js')],
    {
      cwd: runtime,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        LOAD_DOTENV_IN_TEST: 'false',
        HOST: '127.0.0.1',
        PORT: String(port),
        STORAGE_MODE: 'memory',
        SERVE_STATIC_WEB: 'true',
        WEB_DIST_DIR: path.join(root, 'apps/web/dist'),
        ENABLE_DEMO_SIMULATOR: 'false',
        CORS_ORIGIN: origin,
        COOKIE_SECURE: 'false',
        SCADA_USERNAME: username,
        SCADA_PASSWORD_HASH: passwordHash,
        SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
        MQTT_ALLOW_INSECURE_PROTOTYPE: 'true',
        MQTT_BROKER_URL: 'mqtt://127.0.0.1:' + brokerPort,
        MQTT_INTAKE_TOPIC: topic,
        INTAKE_TAG_MAP: JSON.stringify(
          Object.fromEntries(
            Object.keys(defaultValues).map((id) => [id, 'fixture_' + id]),
          ),
        ),
        INTAKE_FLOW_DIRECTION: 'toward_wtp',
        INTAKE_MANIFOLD_CONFIRMED: 'true',
        FRESHNESS_STALE_SECONDS: String(staleSeconds),
        FRESHNESS_OFFLINE_SECONDS: '600',
        ...options.env,
      },
    },
  );
  let stderr = '';
  gateway.stderr.on('data', (chunk) => {
    if (process.env.INTAKE_QA_DEBUG) process.stderr.write(chunk);
    stderr = (stderr + chunk.toString()).slice(-2500);
  });
  const close = async () => {
    gateway.kill();
    fixture.close();
    await until(
      () => gateway.exitCode !== null || gateway.signalCode !== null,
      'gateway cleanup',
      5000,
    ).catch(() => {});
    await fs.rm(runtime, { recursive: true, force: true });
  };
  try {
    if (options.env?.ENABLE_DEMO_SIMULATOR !== 'true') {
      await until(
        () => fixture.subscribers.size > 0,
        'Intake gateway did not subscribe on loopback',
      );
    }
    await until(
      async () => (await fetch(origin + '/health/live')).ok,
      'Gateway health failed',
    );
  } catch (error) {
    await close();
    throw new Error(error.message + '\n' + stderr);
  }
  return { fixture, origin, close };
}

async function login(page, origin) {
  const [sessionProbe] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === origin + '/api/v1/auth/session' &&
        response.request().method() === 'GET',
    ),
    page.goto(origin + '/login'),
  ]);
  assert.equal(await sessionProbe.finished(), null);
  const authenticated = await page.evaluate(
    async (body) => {
      const reply = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return (await reply.json()).authenticated;
    },
    { username, password },
  );
  assert.equal(authenticated, true);
}
async function noOverflow(page) {
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  assert.ok(
    widths[0] <= widths[1] + 1,
    'Horizontal overflow ' + widths.join(' > '),
  );
}
const reading = (page, signal) =>
  page.locator('[data-intake-signal="' + signal + '"]').first();
const scene = (page) => page.getByTestId('intake-scene');
const screenshot = (page, file) =>
  page.screenshot({
    path: path.join(output, file + '.png'),
    animations: 'disabled',
  });
async function setTheme(page, theme) {
  const current = await page.evaluate(() =>
    document.documentElement.classList.contains('dark'),
  );
  if (current !== (theme === 'dark')) {
    await page.evaluate(
      (t) => localStorage.setItem('dbl_scada_theme', t),
      theme,
    );
    await page.reload();
    await scene(page).waitFor();
  }
}
async function compareReference() {
  const reference = process.env.INTAKE_QA_REFERENCE;
  if (!reference) return;
  const sharp = fromWeb('sharp');
  const render = path.join(output, 'desktop-reference-state.png');
  const r = await sharp(reference).metadata();
  assert.equal(r.width, 1672);
  assert.equal(r.height, 941);
  const rendered = await sharp(render).ensureAlpha(0.5).raw().toBuffer();
  for (let i = 3; i < rendered.length; i += 4) rendered[i] = 128;
  const overlay = await sharp(reference)
    .composite([
      {
        input: rendered,
        raw: { width: r.width, height: r.height, channels: 4 },
      },
    ])
    .png()
    .toBuffer();
  await fs.writeFile(path.join(output, 'reference-overlay.png'), overlay);
  const sides = await Promise.all(
    [reference, render].map((file) =>
      sharp(file).resize({ width: 836 }).png().toBuffer(),
    ),
  );
  const comparison = await sharp({
    create: { width: 1672, height: 471, channels: 3, background: 'white' },
  })
    .composite(sides.map((input, i) => ({ input, left: 836 * i, top: 0 })))
    .png()
    .toBuffer();
  await fs.writeFile(path.join(output, 'reference-comparison.png'), comparison);
  // Native-resolution equipment details, reference at left and render at right.
  for (const [name, region] of [
    ['toolbar', { left: 16, top: 52, width: 1007, height: 158 }],
    ['shed-support', { left: 12, top: 329, width: 142, height: 244 }],
    ['central-shed-post', { left: 591, top: 321, width: 147, height: 303 }],
    ['header-elbow', { left: 251, top: 385, width: 164, height: 146 }],
    ['walkway', { left: 12, top: 565, width: 625, height: 342 }],
    ['rear-pump-deck', { left: 490, top: 583, width: 712, height: 135 }],
    ['discharge-branches', { left: 592, top: 394, width: 453, height: 306 }],
    ['coupling-guards', { left: 386, top: 535, width: 402, height: 124 }],
    ['wet-well', { left: 250, top: 728, width: 505, height: 190 }],
    ['vt-pump', { left: 881, top: 475, width: 238, height: 432 }],
    ['pressure-transmitters', { left: 861, top: 278, width: 216, height: 205 }],
    ['flow-meter', { left: 1260, top: 374, width: 239, height: 96 }],
    ['flow-meter-support', { left: 1265, top: 365, width: 380, height: 300 }],
  ]) {
    const crops = await Promise.all(
      [reference, render].map((file) =>
        sharp(file).extract(region).png().toBuffer(),
      ),
    );
    const detail = await sharp({
      create: {
        width: region.width * 2,
        height: region.height,
        channels: 3,
        background: 'white',
      },
    })
      .composite(
        crops.map((input, i) => ({ input, left: i * region.width, top: 0 })),
      )
      .png()
      .toBuffer();
    await fs.writeFile(path.join(output, name + '-comparison.png'), detail);
  }
}

async function recordMotion(browser, origin, fixture) {
  const recordingDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'intake-video-'),
  );
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'no-preference',
    recordVideo: { dir: recordingDir, size: { width: 1440, height: 900 } },
  });
  try {
    const page = await context.newPage();
    await login(page, origin);
    await page.goto(origin + '/intake');
    await scene(page).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const video = page.video();
    await page.evaluate(() => {
      const label = document.createElement('div');
      label.textContent = 'LOCAL MQTT VERIFICATION';
      Object.assign(label.style, {
        position: 'fixed',
        bottom: '8px',
        left: '12px',
        zIndex: '9999',
        background: '#102e3b',
        color: 'white',
        padding: '4px 10px',
        borderRadius: '4px',
        font: 'bold 12px system-ui',
      });
      document.body.append(label);
    });
    const frames = [
      { run: false, flow: 0, level: 20, pressure: 0 },
      { run: true, flow: 0, level: 20, pressure: 0 },
      { run: true, flow: 132, level: 80, pressure: 4.1 },
      { run: true, flow: -37, level: 40, pressure: 1.5 },
      { run: false, flow: 0, level: 0, pressure: 0 },
    ];
    for (const frame of frames) {
      fixture.publish({
        ...defaultValues,
        p03_run: frame.run,
        flow_m3h: frame.flow,
        p03_flow_m3h: frame.flow,
        well_level_pct: frame.level,
        pt03_bar: frame.pressure,
      });
      await until(
        async () =>
          (await page
            .locator('[data-water-level]')
            .getAttribute('data-percent')) === String(frame.level),
        'Recording missed level update ' + frame.level,
      );
      await delay(1000);
    }
    await reading(page, 'p03_run').click();
    const detailScene = page.getByTestId('intake-closeup-scene');
    await detailScene.waitFor();
    fixture.publish({ p03_run: true, well_level_pct: 20 });
    await detailScene.locator('.intake-impeller.spinning').waitFor();
    await delay(1800);
    await context.close();
    await video.saveAs(path.join(output, 'intake-motion.webm'));
    assert.ok(
      (await fs.stat(path.join(output, 'intake-motion.webm'))).size > 20000,
      'Motion recording is empty',
    );
  } finally {
    await context.close();
    await fs.rm(recordingDir, { recursive: true, force: true });
  }
}

async function runBrowser(stack, engine) {
  const { origin, fixture } = stack;
  const browser = await playwright[engine].launch(
    engine === 'chromium' && process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {},
  );
  const checks = (report.browsers[engine] = {
    version: browser.version(),
    checks: [],
    viewports: [],
  });
  const context = await browser.newContext({
    viewport: { width: 1672, height: 941 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const crashes = [];
  page.on('pageerror', (error) => crashes.push(error.message));
  page.setDefaultTimeout(8000);
  async function navigateWithOhtMetadata(navigate) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (candidate) =>
          candidate.url() === origin + '/api/v1/ohts' &&
          candidate.request().method() === 'GET',
      ),
      navigate(),
    ]);
    assert.equal(response.status(), 200);
    assert.equal((await response.json()).length, 12);
  }
  async function record(name, check) {
    try {
      await check();
      checks.checks.push({ name, passed: true });
    } catch (error) {
      checks.checks.push({ name, passed: false, error: error.message });
      report.failures.push(engine + ': ' + name + ': ' + error.message);
      await screenshot(
        page,
        'failure-' + engine + '-' + checks.checks.length,
      ).catch(() => {});
    }
  }
  try {
    await page.goto(origin + '/intake');
    await page.waitForURL('**/login');
    await login(page, origin);
    await navigateWithOhtMetadata(() => page.goto(origin + '/dashboard'));
    await page.locator('main a[href="/intake"]').first().click();
    await scene(page).waitFor();
    await page.evaluate(() => document.fonts.ready);
    fixture.publish(defaultValues);
    await record(
      'MQTT → gateway → WebSocket → rendered pump, count and isolated pressure',
      async () => {
        const pump = reading(page, 'p03_run');
        const pressure = reading(page, 'pt02_bar');
        const kpi = page.getByTestId('intake-pump-count');
        await until(
          async () =>
            /OFF/.test(await pump.textContent()) &&
            /0\s*running/i.test(await kpi.textContent()),
          'Expected all four pumps OFF',
        );
        const ptBefore = await pressure.textContent();
        fixture.publish({ p03_run: true });
        await until(
          async () =>
            /\b(ON|RUN)\b/.test(await pump.textContent()) &&
            /1\s*running/i.test(await kpi.textContent()),
          'Pump 3 and running count did not change together',
        );
        assert.equal((await pressure.textContent()).trim(), ptBefore.trim());
        fixture.publish({ pt02_bar: 7.1 });
        await until(
          async () => /7\.1/.test(await pressure.textContent()),
          'Independent PT-02 reading did not arrive',
        );
        assert.match(await pump.textContent(), /\b(ON|RUN)\b/);
        assert.match(await kpi.textContent(), /1\s*running/i);
        assert.match(await reading(page, 'pt01_bar').textContent(), /0/);
      },
    );
    await record(
      'VT impeller, wet-well level and signed flow through pump elbow',
      async () => {
        const rotor = page.locator('.intake-impeller.spinning');
        const coupling = scene(page).locator(
          '[data-coupling-running="true"] .intake-coupling-spin',
        );
        const pierReflection = scene(page).locator(
          '[data-water-reflection="concrete"] image',
        );
        const wallReflection = scene(page).locator(
          '[data-water-reflection="right-wall"]',
        );
        const leftReturn = scene(page).locator(
          '[data-water-reflection="left-return"]',
        );
        const levelMarker = scene(page).locator('[data-well-level-marker]');
        const waterlineOffset = (reflection) =>
          reflection.evaluate(
            (path) =>
              new DOMMatrixReadOnly(
                getComputedStyle(path.parentElement).transform,
              ).f,
          );
        const branch = page.locator('[data-branch="P-03"]');
        const level = page.locator('[data-water-level]');
        const interiors = scene(page).locator('[data-pipe-interior]');
        const paths = () =>
          interiors
            .locator('path:first-child')
            .evaluateAll((nodes) =>
              nodes.map((node) => node.getAttribute('d')),
            );
        const stationaryDrawing = await paths();
        assert.equal(
          stationaryDrawing.length,
          5,
          'Expected four branch interiors and the connected header',
        );
        const publish = (rate, pct) =>
          fixture.publish({
            flow_m3h: rate,
            p01_flow_m3h: 0,
            p02_flow_m3h: 0,
            p03_flow_m3h: rate,
            p04_flow_m3h: 0,
            well_level_pct: pct,
          });
        assert.equal(await rotor.count(), 1);
        assert.equal(await coupling.count(), 1);
        assert.equal(
          await branch.locator('path[d*="a"].intake-flow-motion').count(),
          0,
        );
        publish(132.75, 80);
        await until(
          async () => (await level.getAttribute('data-percent')) === '80',
          'Expected 80% waterline',
        );
        const elbow = branch.locator('path[d*="a"].intake-flow-motion');
        assert.equal(await elbow.count(), 1);
        assert.ok(stationaryDrawing.includes(await elbow.getAttribute('d')));
        assert.deepEqual(await paths(), stationaryDrawing);
        const forwardChevron = await elbow
          .locator('..')
          .locator('.intake-flow-chevron')
          .getAttribute('transform');
        assert.equal(await page.locator('.intake-water-moving').count(), 1);
        assert.match(
          await pierReflection.getAttribute('class'),
          /intake-pier-reflections/,
        );
        const wallWaterlineAt80 = await waterlineOffset(wallReflection);
        assert.ok(wallWaterlineAt80 > 0);
        assert.equal(await waterlineOffset(leftReturn), wallWaterlineAt80);
        assert.equal(
          await levelMarker.getAttribute('data-well-level-marker'),
          '80',
        );
        const waterGlints = level.locator(
          '[href="/assets/intake-water-glints.webp"]',
        );
        const waterCaustics = level.locator(
          '[data-water-reflection="specular"]',
        );
        const waterlineGlints = level.locator(
          '[data-water-reflection="waterline"] image',
        );
        const foregroundGlints = level.locator(
          '[data-water-reflection="foreground"] image',
        );
        const pumpWakes = scene(page).locator(
          '[data-water-reflection="pump-wakes"] image',
        );
        assert.equal(await waterGlints.count(), 4);
        assert.equal(await waterCaustics.count(), 4);
        assert.equal(await waterlineGlints.count(), 8);
        assert.equal(await foregroundGlints.count(), 4);
        assert.equal(await pumpWakes.count(), 4);
        const missingPaint = await level.evaluate((element) =>
          Array.from(
            element.querySelectorAll(
              '[fill^="url(#"], [mask^="url(#"], [clip-path^="url(#"], [filter^="url(#"]',
            ),
          ).flatMap((node) =>
            ['fill', 'mask', 'clip-path', 'filter'].flatMap((attribute) => {
              const target = /^url\(#(.+)\)$/.exec(
                node.getAttribute(attribute) ?? '',
              )?.[1];
              return target && !document.getElementById(target) ? [target] : [];
            }),
          ),
        );
        assert.deepEqual(
          missingPaint,
          [],
          'Every water paint, mask and filter must resolve',
        );
        const upstream = page.locator(
          '[data-branch="P-02"] [data-flow-direction]',
        );
        assert.equal(
          await upstream.count(),
          0,
          'A stationary upstream segment must not travel',
        );
        const downstream = page.locator(
          '[data-branch="P-04"] [data-flow-direction]',
        );
        assert.equal(
          await downstream.getAttribute('data-flow-direction'),
          'forward',
        );
        assert.equal(
          await page
            .locator('[data-branch="P-01"] .intake-flow-motion')
            .count(),
          0,
        );
        publish(-10, 20);
        await until(
          async () =>
            await elbow.evaluate((el) => el.classList.contains('reverse')),
          'Expected reverse branch flow',
        );
        assert.equal(await level.getAttribute('data-percent'), '20');
        assert.equal(
          await levelMarker.getAttribute('data-well-level-marker'),
          '20',
        );
        assert.ok(
          (await waterlineOffset(wallReflection)) > wallWaterlineAt80,
          'The projected waterline on the right wall must move down',
        );
        assert.equal(
          await waterlineOffset(leftReturn),
          await waterlineOffset(wallReflection),
        );
        assert.notEqual(
          await elbow
            .locator('..')
            .locator('.intake-flow-chevron')
            .getAttribute('transform'),
          forwardChevron,
        );
        assert.equal(
          await downstream.getAttribute('data-flow-direction'),
          'reverse',
        );
        publish(0, 0);
        await until(
          async () => (await page.locator('.intake-flow-motion').count()) === 0,
          'Measured zero must stop travel',
        );
        assert.equal(await level.getAttribute('data-percent'), '0');
        assert.equal(
          await levelMarker.getAttribute('data-well-level-marker'),
          '0',
        );
        assert.equal(await pierReflection.count(), 0);
        assert.equal(await wallReflection.count(), 0);
        assert.equal(await leftReturn.count(), 0);
        assert.equal(await waterGlints.count(), 0);
        assert.equal(await waterCaustics.count(), 0);
        assert.equal(await waterlineGlints.count(), 0);
        assert.equal(await foregroundGlints.count(), 0);
        assert.equal(await pumpWakes.count(), 0);
        assert.deepEqual(
          await paths(),
          stationaryDrawing,
          'Zero flow erased the static pipe interior',
        );
        assert.equal(await page.locator('.intake-water-moving').count(), 0);
        assert.equal(await rotor.count(), 1);
        publish(132.75, 58);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await elbow.waitFor();
        await page.waitForFunction(() => {
          const paths = document.querySelectorAll(
            '[data-branch="P-03"] .intake-flow-motion',
          );
          return (
            paths.length === 2 &&
            Array.from(paths).every((path) =>
              path
                .getAnimations()
                .some(
                  (animation) =>
                    animation.playState === 'running' && !animation.pending,
                ),
            )
          );
        });
        const mismatch = await branch
          .locator('.intake-flow-motion')
          .evaluateAll(([riser, header]) => {
            const offset = (path) =>
              parseFloat(getComputedStyle(path).strokeDashoffset);
            const difference =
              offset(riser) + riser.getTotalLength() - offset(header);
            return Math.abs(difference - Math.round(difference / 37) * 37);
          });
        assert.ok(
          mismatch < 1,
          'P-03 tee phase error in scene units: ' + mismatch,
        );
        await rotor.locator('animateTransform').waitFor({ state: 'attached' });
        await until(
          () =>
            rotor.evaluate((element) => {
              const transforms = element.transform.animVal;
              if (transforms.numberOfItems !== 1) return false;
              const { matrix } = transforms.getItem(0);
              return (
                Math.abs(matrix.b) > 0.3 &&
                Math.abs(matrix.b + matrix.c) < 0.02 &&
                Math.abs(matrix.e) < 0.02 &&
                Math.abs(matrix.f) < 0.02
              );
            }),
          'The impeller vanes must visibly turn around a fixed centre',
        );
        assert.equal(
          await coupling.evaluate((el) => getComputedStyle(el).animationName),
          'intake-shaft-turn',
        );
        assert.equal(
          await pierReflection.evaluate(
            (el) => getComputedStyle(el).animationName,
          ),
          'intake-ripples',
        );
        assert.equal(
          await waterGlints
            .first()
            .evaluate((el) => getComputedStyle(el).animationName),
          'intake-reflections',
        );
        assert.equal(
          await foregroundGlints
            .first()
            .evaluate((el) => getComputedStyle(el).animationName),
          'intake-reflections',
        );
        assert.equal(
          await pumpWakes
            .first()
            .evaluate((el) => getComputedStyle(el).animationName),
          'intake-reflections',
        );
        assert.ok(
          (await waterGlints.evaluateAll(
            (images) =>
              new Set(
                images.map((image) => getComputedStyle(image).animationDelay),
              ).size,
          )) === 4,
          'All four water reflections should move independently',
        );
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(
          await pierReflection.evaluate(
            (el) => getComputedStyle(el).animationName,
          ),
          'none',
        );
        assert.equal(
          await waterGlints
            .first()
            .evaluate((el) => getComputedStyle(el).animationName),
          'none',
        );
        assert.equal(
          await foregroundGlints
            .first()
            .evaluate((el) => getComputedStyle(el).animationName),
          'none',
        );
        assert.equal(
          await pumpWakes
            .first()
            .evaluate((el) => getComputedStyle(el).animationName),
          'none',
        );
        await rotor.locator('animateTransform').waitFor({ state: 'detached' });
        assert.equal(
          await coupling.evaluate((el) => getComputedStyle(el).animationName),
          'none',
        );
        for (const pump of ['01', '02', '03', '04']) {
          const branch = scene(page).locator(`[data-branch="P-${pump}"]`);
          const bend = branch.locator('path[d*="V189"].intake-flow-motion');
          for (const [rate, direction] of [
            [132.75, 'forward'],
            [-37, 'reverse'],
          ]) {
            fixture.publish({
              flow_m3h: rate,
              p01_flow_m3h: 0,
              p02_flow_m3h: 0,
              p03_flow_m3h: 0,
              p04_flow_m3h: 0,
              [`p${pump}_flow_m3h`]: rate,
            });
            await until(
              async () =>
                (await bend.count()) === 1 &&
                (await bend
                  .locator('..')
                  .getAttribute('data-flow-direction')) === direction,
              'P-' +
                pump +
                ' fitted elbow should show measured ' +
                direction +
                ' flow',
            );
            assert.ok(stationaryDrawing.includes(await bend.getAttribute('d')));
            if (pump === '04') {
              const joint = await bend.evaluate((path) => {
                const start = path.getPointAtLength(0);
                const end = path.getPointAtLength(path.getTotalLength());
                const tee = path.getPointAtLength(start.x - end.x);
                return [start.y, tee.x, tee.y, end.y].map(Math.round);
              });
              assert.deepEqual(joint, [407, 1116, 407, 189]);
              continue;
            }
            const deckEntry = await bend.evaluate((path) => {
              const clip =
                path.parentElement.parentElement.getAttribute('clip-path');
              const deck = Number(
                document
                  .getElementById(clip.slice(5, -1))
                  .querySelector('rect')
                  .getAttribute('height'),
              );
              const length = path.getTotalLength();
              const points = Array.from({ length: 241 }, (_, i) =>
                path.getPointAtLength((length * i) / 240),
              );
              const atDeck = points
                .filter(({ y }) => y < deck && y > deck - 5)
                .map(({ x }) => x);
              return {
                pairedPipes:
                  atDeck.length > 1 &&
                  Math.max(...atDeck) - Math.min(...atDeck) > 8,
                jointBelowDeck: points.some(({ y }) => y > deck + 3),
                returnsToHeader: Math.abs(points.at(-1).y - 189) < 0.01,
              };
            });
            assert.deepEqual(deckEntry, {
              pairedPipes: true,
              jointBelowDeck: true,
              returnsToHeader: true,
            });
          }
        }
        publish(132.75, 58);
      },
    );
    await record(
      'PT face and close-up follow the observation, with stable digits on repeat samples',
      async () => {
        const face = page.locator('[data-instrument-face="pt02_bar"]').first();
        fixture.publish({ pt02_bar: 4.2 });
        await until(
          async () => (await face.textContent()).includes('4.2'),
          'PT-02 instrument face failed to update',
        );
        const digits = await face.locator('text').elementHandle();
        const indicator = await face
          .locator('.intake-face-update')
          .elementHandle();
        fixture.publish({ pt02_bar: 4.2 });
        await until(
          () => indicator.evaluate((node) => !node.isConnected),
          'The repeated PT-02 sample did not refresh the update indicator',
        );
        assert.equal(
          await digits.evaluate((node) => node.isConnected && node.textContent),
          await face.locator('text').textContent(),
          'Repeated measurements must leave the instrument digits mounted',
        );
        await page
          .locator('[data-intake-signal="pt02_bar"]:visible')
          .first()
          .click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        const closeup = dialog.getByTestId('intake-closeup-scene');
        const closeupFace = closeup.locator(
          '[data-instrument-face="pt02_bar"]',
        );
        assert.equal(await closeup.getAttribute('data-signal'), 'pt02_bar');
        assert.match(await closeupFace.textContent(), /4\.2/);
        const wholeView = await scene(page)
          .locator('svg.intake-scene-svg')
          .getAttribute('viewBox');
        assert.notEqual(
          await closeup.locator('svg.intake-scene-svg').getAttribute('viewBox'),
          wholeView,
        );
        fixture.publish({ pt02_bar: 1.8 });
        await until(
          async () => /1\.8/.test(await closeupFace.textContent()),
          'PT close-up stopped receiving readings',
        );
        if (engine === 'chromium') await screenshot(page, 'instrument-closeup');
        await dialog
          .getByRole('button', { name: 'Close instrument details' })
          .click();
        await dialog.waitFor({ state: 'hidden' });
      },
    );
    await record(
      'flanged flow meter and side card open the live instrument',
      async () => {
        const meter = scene(page).locator('[data-select-signal="flow_m3h"]');
        await meter.locator('[data-instrument-face="flow_m3h"]').click();
        const dialog = page.getByRole('dialog');
        const face = dialog.locator('[data-instrument-face="flow_m3h"]');
        fixture.publish({ flow_m3h: -37 });
        await until(
          async () => /-37/.test(await face.textContent()),
          'Meter face missed reverse reading',
        );
        if (engine === 'chromium') await screenshot(page, 'flow-meter-closeup');
        await dialog
          .getByRole('button', { name: 'Close instrument details' })
          .click();
        await dialog.waitFor({ state: 'hidden' });
        const card = page.locator('.intake-kpi[data-kpi="flow_m3h"]');
        await card.click();
        await dialog.waitFor();
        assert.match(await face.textContent(), /-37/);
        await dialog
          .getByRole('button', { name: 'Close instrument details' })
          .click();
        await dialog.waitFor({ state: 'hidden' });
        fixture.publish({ flow_m3h: 0 });
        await until(
          async () => (await card.locator('b').textContent()) === '0 m³/h',
          'A valid zero must retain the flow unit',
        );
        fixture.publish({ flow_m3h: { value: 1, quality: 'bad' } });
        await until(
          async () => (await card.locator('b').textContent()) === '—',
          'Bad-quality flow must show an unavailable reading without a unit',
        );
        fixture.publish({ flow_m3h: 132.75 });
        await until(
          async () => /132.75/.test(await meter.textContent()),
          'Meter face did not recover',
        );
      },
    );
    await record('responsive page widths and screenshot evidence', async () => {
      for (const [width, height] of devices) {
        await page.setViewportSize({ width, height });
        await noOverflow(page);
        await scene(page).waitFor();
        checks.viewports.push([width, height]);
      }
      await page.setViewportSize({ width: 1672, height: 941 });
      await page.evaluate(() => {
        document.documentElement.style.zoom = '200%';
      });
      await noOverflow(page);
      await page.getByRole('button', { name: 'Zoom in', exact: true }).focus();
      assert.equal(
        await page.evaluate(() =>
          document.activeElement?.getAttribute('aria-label'),
        ),
        'Zoom in',
      );
      await page.evaluate(() => {
        document.documentElement.style.zoom = '';
        window.scrollTo(0, 0);
      });
      await page.waitForFunction(() => window.scrollY === 0);
      if (process.env.INTAKE_QA_REFERENCE) {
        await until(async () => {
          const svg = await scene(page)
            .locator('svg.intake-scene-svg')
            .boundingBox();
          if (!svg) return false;
          return (
            svg.width > 0 &&
            svg.y + svg.height <= page.viewportSize().height + 1
          );
        }, 'Intake reference layout did not settle after zoom reset');
        const sceneFrame = await scene(page)
          .locator('svg.intake-scene-svg')
          .boundingBox();
        assert.ok(sceneFrame, 'Intake drawing must be visible');
        checks.referenceFrame = {
          width: sceneFrame.width,
          top: sceneFrame.y,
          bottom: sceneFrame.y + sceneFrame.height,
        };
        // Compare artwork coordinates independently of toolbar height and browser gutters.
        const refX = (box) =>
          16 +
          ((box.x + box.width / 2 - sceneFrame.x) * 1640) / sceneFrame.width;
        const refY = (box) =>
          220 +
          ((box.y + box.height / 2 - sceneFrame.y) * 703) / sceneFrame.height;
        const referenceCentres = [
          [
            'intake-ref-motor.webp',
            [
              [444, 542],
              [735, 542],
              [994, 542],
              [1257, 542],
            ],
          ],
          ['intake-flow-meter-housing.webp', [[1380, 415]]],
          ['intake-meter-spools.webp', [[1375, 422]]],
          ['intake-ref-stairs.webp', [[83, 756]]],
          ['intake-discharge-tee.webp', [[619, 453]]],
          ['intake-discharge-tee-p03.webp', [[891, 453]]],
          ['intake-discharge-tee-p04.webp', [[1160, 453]]],
          ['intake-gallery-return-elbow.webp', [[304, 668]]],
        ];
        checks.referenceOffsetsPx = {};
        for (const [asset, centres] of referenceCentres) {
          const elements = scene(page).locator(
            `image[href="/assets/${asset}"]`,
          );
          assert.equal(
            await elements.count(),
            centres.length,
            asset + ' count',
          );
          for (const [index, [x, y]] of centres.entries()) {
            const box = await elements.nth(index).boundingBox();
            assert.ok(box, asset + ' should be visible');
            const dx = Math.round(refX(box) - x);
            const dy = Math.round(refY(box) - y);
            checks.referenceOffsetsPx[asset + ':' + (index + 1)] = [dx, dy];
            assert.ok(
              Math.max(Math.abs(dx), Math.abs(dy)) <= 8,
              asset + ' reference offset: ' + [dx, dy],
            );
          }
        }
        for (const [number, x] of [436, 731, 994, 1260].entries()) {
          const signal = `p0${number + 1}_run`;
          const tag = await scene(page)
            .locator(`.intake-anchor[data-intake-signal="${signal}"]`)
            .boundingBox();
          assert.ok(tag, `${signal} placard must be visible`);
          const dx = Math.round(refX(tag) - x);
          const dy = Math.round(refY(tag) - 699);
          checks.referenceOffsetsPx[signal + ':placard'] = [dx, dy];
          assert.ok(
            Math.max(Math.abs(dx), Math.abs(dy)) <= 8,
            `${signal} placard reference offset: ${dx},${dy}`,
          );
          const inset = await scene(page)
            .locator(`.intake-anchor[data-intake-signal="${signal}"]`)
            .evaluate((el) => parseFloat(getComputedStyle(el, '::after').top));
          assert.ok(
            tag.height - 2 * inset >= 44,
            `${signal} placard hit target`,
          );
        }
        const runPill = scene(page).locator(
          '.intake-anchor[data-intake-signal="p03_run"] [data-state="ON"], .intake-anchor[data-intake-signal="p03_run"] [data-state="RUN"]',
        );
        const pill = await runPill.evaluate((el) => {
          const style = getComputedStyle(el);
          return [style.color, style.borderTopLeftRadius];
        });
        assert.equal(pill[0], 'rgb(255, 255, 255)');
        assert.ok(parseFloat(pill[1]) >= 15, 'The run badge must be rounded');
      }
      await screenshot(
        page,
        engine === 'chromium' ? 'desktop-light' : 'desktop-' + engine,
      );
      if (engine === 'chromium') {
        if (process.env.INTAKE_QA_REFERENCE) {
          // Align the waterline in the artwork and the local comparison capture.
          const level = page.locator('[data-water-level]').first();
          fixture.publish({ well_level_pct: 73 });
          await until(
            async () => (await level.getAttribute('data-percent')) === '73',
            'Comparison waterline did not settle at 73%',
          );
          await screenshot(page, 'desktop-reference-state');
          await compareReference();
          fixture.publish({ well_level_pct: defaultValues.well_level_pct });
          await until(
            async () =>
              (await level.getAttribute('data-percent')) ===
              String(defaultValues.well_level_pct),
            'Normal fixture waterline did not recover',
          );
        }
        await setTheme(page, 'dark');
        await screenshot(page, 'desktop-dark');
        await page.setViewportSize({ width: 360, height: 800 });
        await screenshot(page, 'mobile-dark');
        await setTheme(page, 'light');
        await screenshot(page, 'mobile-light');
        await page.setViewportSize({ width: 800, height: 360 });
        await screenshot(page, 'mobile-landscape');
      }
    });
    await record(
      'phone instrument detail, rotation, history and export',
      async () => {
        await page.setViewportSize({ width: 360, height: 800 });
        await navigateWithOhtMetadata(() => page.goto(origin + '/dashboard'));
        await page.locator('main a[href="/intake"]').first().click();
        const pump = page
          .locator('[data-intake-signal="p03_run"]:visible')
          .last();
        await pump.click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        assert.match(await dialog.innerText(), /(Pump 03|P-03)/i);
        assert.equal(
          await dialog
            .getByTestId('intake-closeup-scene')
            .getAttribute('data-signal'),
          'p03_run',
        );
        if (engine === 'chromium')
          await screenshot(page, 'mobile-pump-closeup');
        await page.setViewportSize({ width: 800, height: 360 });
        assert.ok(await dialog.isVisible());
        await noOverflow(page);
        await page.setViewportSize({ width: 360, height: 800 });
        await dialog.getByRole('button', { name: 'Close instrument details' }).click();
        const history = page
          .getByText('Historical Records', { exact: true })
          .first();
        await history.click();
        const downloaded = page.waitForEvent('download');
        await page
          .getByText(/export csv|download csv/i)
          .first()
          .click();
        const download = await downloaded;
        const data = await fs.readFile(await download.path(), 'utf8');
        assert.match(data, /Resolution,Source/i);
        assert.doesNotMatch(data, /,Quality,/i);
        assert.match(data, /(Pump 03|p03_run),ON/);
        await noOverflow(page);
        await page
          .getByRole('navigation', { name: 'Intake views' })
          .getByRole('button', { name: 'Alarms', exact: true })
          .click();
        await page.getByRole('heading', { name: 'Intake Alarms' }).waitFor();
        await noOverflow(page);
      },
    );
    await record(
      'zoom, reset, fullscreen/expanded view, deep links and 12-OHT regression',
      async () => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await navigateWithOhtMetadata(() => page.goto(origin + '/intake'));
        await scene(page).locator('[data-well-level-readout]').click();
        const levelDialog = page.getByRole('dialog');
        await levelDialog.waitFor();
        assert.equal(
          await levelDialog
            .getByTestId('intake-closeup-scene')
            .getAttribute('data-signal'),
          'well_level_pct',
        );
        await page.keyboard.press('Escape');
        await levelDialog.waitFor({ state: 'hidden' });
        await page
          .getByRole('button', { name: 'Zoom in', exact: true })
          .click();
        const percent = page.getByLabel('Zoom percentage', { exact: true });
        const slider = page.getByLabel('Zoom slider', { exact: true });
        assert.equal(await percent.inputValue(), '105');
        await percent.fill('173');
        await percent.press('Enter');
        assert.equal(await slider.inputValue(), '173');
        await slider.press('ArrowRight');
        assert.equal(await percent.inputValue(), '174');
        await page
          .getByTestId('intake-scene')
          .evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollHeight));
        await page
          .getByRole('button', { name: 'Fit process', exact: true })
          .click();
        assert.equal(await percent.inputValue(), '100');
        await page
          .getByRole('button', { name: 'Expand process view', exact: true })
          .click();
        await page.keyboard.press('Escape');
        await page
          .getByRole('link', { name: /to wtp/i })
          .first()
          .click();
        await page.waitForURL('**/wtp');
        await page.getByTestId('wtp-scene').waitFor();
        assert.equal(
          await page.getByTestId('wtp-status').textContent(),
          '—',
        );
        await page.goBack();
        await scene(page).waitFor();
        await navigateWithOhtMetadata(() => page.reload());
        await scene(page).waitFor();
        await navigateWithOhtMetadata(() => page.goto(origin + '/ips'));
        assert.match(await page.locator('main').innerText(), /planned/i);
        await navigateWithOhtMetadata(() => page.goto(origin + '/oht'));
        const links = page.locator('main a[href^="/oht/OHT-"]');
        await links.first().waitFor();
        const hrefs = await links.evaluateAll((nodes) => [
          ...new Set(nodes.map((el) => el.getAttribute('href'))),
        ]);
        assert.equal(hrefs.length, 12);
        assert.deepEqual(crashes, []);
      },
    );
    await record(
      'isolated stale tag, conflicting pump signals, disconnect and fresh snapshot',
      async () => {
        await navigateWithOhtMetadata(() => page.goto(origin + '/intake'));
        await scene(page).waitFor();
        fixture.publish({ p03_run: true, p03_trip: true });
        await until(
          async () =>
            /CONFLICT/.test(await reading(page, 'p03_run').textContent()),
          'Conflicting feedback was hidden',
        );
        assert.match(
          await page.getByTestId('intake-pump-count').textContent(),
          /1 unavailable/,
        );
        fixture.disconnect();
        await until(
          async () =>
            /OFFLINE/.test(await reading(page, 'p03_run').textContent()),
          'Stale pump appeared active after broker loss',
        );
        await until(
          () => fixture.subscribers.size > 0,
          'Gateway did not resubscribe',
        );
        fixture.publish({ pt02_bar: 0 });
        await until(
          async () =>
            /0\.0 bar/.test(await reading(page, 'pt02_bar').textContent()),
          'Measured zero failed to recover',
        );
        assert.match(await reading(page, 'p03_run').textContent(), /OFFLINE/);
        await navigateWithOhtMetadata(() => page.reload());
        await until(
          async () =>
            /0\.0 bar/.test(await reading(page, 'pt02_bar').textContent()),
          'Reload did not restore snapshot',
        );
        assert.match(await reading(page, 'p03_run').textContent(), /OFFLINE/);
      },
    );
    if (engine === 'chromium') {
      await record(
        'PT-02 and water level age independently of P-03',
        async () => {
          const isolated = await launchStack(3);
          const tab = await context.newPage();
          let refresh;
          try {
            await login(tab, isolated.origin);
            await tab.goto(isolated.origin + '/intake');
            await scene(tab).waitFor();
            isolated.fixture.publish({
              ...defaultValues,
              pt02_bar: 5,
              p03_run: true,
              well_level_pct: 65,
            });
            refresh = setInterval(
              () =>
                isolated.fixture.publish({
                  p03_run: true,
                  p03_trip: false,
                  flow_m3h: 50,
                }),
              500,
            );
            const badge = reading(tab, 'pt02_bar');
            await until(
              async () => /STALE.*\d+s ago/.test(await badge.textContent()),
              'Pressure stale age missing',
            );
            assert.equal(
              await tab
                .locator('[data-instrument-face="pt02_bar"]')
                .getAttribute('data-status'),
              'STALE',
            );
            assert.equal(
              await tab
                .locator('[data-water-level]')
                .getAttribute('data-percent'),
              '65',
            );
            assert.equal(await tab.locator('.intake-water-moving').count(), 0);
            assert.equal(
              await tab.locator('.intake-impeller.spinning').count(),
              1,
            );
            clearInterval(refresh);
            refresh = setInterval(
              () => isolated.fixture.publish({ p03_run: true }),
              500,
            );
            await until(
              async () =>
                (await tab.locator('.intake-impeller.spinning').count()) === 0,
              'Stale mapped trip feedback left the impeller spinning',
            );
          } finally {
            clearInterval(refresh);
            await tab.close();
            await isolated.close();
          }
        },
      );
      await record('normal-motion operator recording', () =>
        recordMotion(browser, origin, fixture),
      );
    }
    if (engine !== 'firefox') {
      await record(
        engine === 'webkit'
          ? 'iPhone Safari emulation'
          : 'Android Chrome emulation',
        async () => {
          const profile = engine === 'webkit' ? 'iPhone 13' : 'Pixel 7';
          const mobile = await browser.newContext({
            ...playwright.devices[profile],
            reducedMotion: 'reduce',
          });
          try {
            const tab = await mobile.newPage();
            await login(tab, origin);
            await tab.goto(origin + '/intake');
            await scene(tab).waitFor();
            await noOverflow(tab);
            await reading(tab, 'p03_run')
              .first()
              .waitFor({ state: 'attached' });
          } finally {
            await mobile.close();
          }
        },
      );
    }
  } finally {
    await browser.close();
  }
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  const stack = await launchStack();
  try {
    for (const engine of (
      process.env.INTAKE_QA_ENGINES || 'chromium,firefox,webkit'
    ).split(',')) {
      try {
        await runBrowser(stack, engine.trim());
      } catch (error) {
        report.failures.push(engine + ': ' + error.message);
      }
    }
  } finally {
    await stack.close();
    await fs.writeFile(
      path.join(output, 'browser-results.json'),
      JSON.stringify(report, null, 2) + '\n',
    );
  }
  if (report.failures.length) throw new Error(report.failures.join('\n'));
  console.log('Intake browser acceptance passed. Evidence:', output);
}
// Exercise the visible form with the same ephemeral local credentials, without
// exporting those credentials to callers or saving them to a test artifact.
async function submitLocalLogin(page) {
  assert.equal(new URL(page.url()).hostname, '127.0.0.1');
  await page.locator('#username-input').fill(username);
  await page.locator('#password-input').fill(password);
  await page.locator('#login-card button[type=submit]').click();
}

module.exports = { launchStack, login, submitLocalLogin, until, noOverflow, devices, playwright };
if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
