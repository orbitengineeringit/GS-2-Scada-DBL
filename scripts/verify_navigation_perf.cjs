// After pnpm build, run node scripts/verify_navigation_perf.cjs --baseline
// before a change, then without --baseline after rebuilding.
// Optional NAV_WEB_DIST selects a saved dist, NAV_MBPS=30 tests faster links.
// NAV_ENTRY=wtp opens WTP first. NAV_ROUNDS=1 skips repeat cycles.
// NAV_PROFILE=1 profiles the desktop WTP click. NAV_PROFILE_ROUTE=ips selects IPS.
// Fastify serves the files directly. These are not Nginx or production timings.
// Uses only loopback, an ephemeral operator and the labelled demo simulator.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');
const { launchStack, noOverflow, playwright } = require('./verify_intake.cjs');
const fromApi = createRequire(
  path.resolve(__dirname, '../apps/api/package.json'),
);
const mbps = Number(process.env.NAV_MBPS || 2);
assert(Number.isFinite(mbps) && mbps > 0);
const label =
  process.env.NAV_SERIES ||
  (process.argv.includes('--baseline') ? 'before' : 'after');
assert(/^[a-z0-9-]+$/.test(label));
const probe = process.env.NAV_PROBE === '1';
const record = process.env.NAV_RECORD === '1';
const wtpFirst = process.env.NAV_ENTRY === 'wtp';
const profile = process.env.NAV_PROFILE === '1';
const profileRoute = process.env.NAV_PROFILE_ROUTE === 'ips' ? 'ips' : 'wtp';
const rounds = Number(process.env.NAV_ROUNDS || 5);
assert(Number.isInteger(rounds) && rounds >= 1 && rounds <= 10);
assert(!record || !wtpFirst);
const dir = path.resolve(
  __dirname,
  '../test-results/navigation-perf',
  label + '-' + mbps + 'mbps',
);
const latency = mbps >= 30 ? 35 : 120;
const routes = [
  ['intake', '[data-testid="intake-scene"] svg'],
  ['wtp', '[data-testid="wtp-scene"]'],
  ['ips', '.ips-stage svg'],
  ['oht', '#main-content a[href="/oht/OHT-01"]'],
  ['oht/OHT-01', '.oht-mimic-fit [role="region"]'],
];
if (wtpFirst) {
  [routes[0], routes[1]] = [routes[1], routes[0]];
  if (rounds === 1) routes.length = 1;
}

function summary(samples) {
  const sorted = samples.map((s) => s.frameMs).sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.ceil(p * sorted.length) - 1];
  return { n: sorted.length, p50: percentile(0.5), p95: percentile(0.95) };
}

// Capture the time from a real click to a visible scene plus one animation
// frame. This excludes Playwright polling time, and excludes route spinners.
function observe(selector) {
  const immediate = selector === '#login-card';
  const start = () => {
    const at = immediate ? 0 : performance.now();
    const ready = () => {
      const scene = document.querySelector(selector);
      if (!scene?.getBoundingClientRect().width)
        return requestAnimationFrame(ready);
      requestAnimationFrame(() => {
        window.measuredFrame = {
          at,
          frameMs: Math.round(performance.now() - at),
        };
      });
    };
    requestAnimationFrame(ready);
  };
  window.measuredFrame = null;
  if (immediate) start();
  else window.addEventListener('click', start, { once: true, capture: true });
}

async function benchmark(browser, origin, credentials, width) {
  const mobile = width === 360;
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 800 : 900 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  const abandonedDashboardImages = [];
  const releasedIntakeImages = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (req) => {
    if (
      req.failure()?.errorText === 'net::ERR_ABORTED' &&
      /^\/assets\/intake-.*\.webp$/.test(new URL(req.url()).pathname) &&
      /^\/(wtp|ips|oht)(\/|$)/.test(new URL(page.url()).pathname)
    ) {
      releasedIntakeImages.push(new URL(req.url()).pathname);
      return;
    }
    // Leaving Home can cancel its CSS photos. Count these separately, only
    // after navigation and only for the two off-screen dashboard requests.
    if (
      req.failure()?.errorText === 'net::ERR_ABORTED' &&
      /^\/assets\/network-(dam|stations)\.webp$/.test(
        new URL(req.url()).pathname,
      ) &&
      routes.some(([name]) =>
        new URL(page.url()).pathname.startsWith('/' + name),
      )
    ) {
      abandonedDashboardImages.push(new URL(req.url()).pathname);
      return;
    }
    if (req.url().startsWith(origin + '/assets/'))
      errors.push([req.url(), req.failure()?.errorText]);
  });
  page.on('response', (res) => {
    if (res.url().startsWith(origin + '/') && res.status() >= 400)
      errors.push([res.url().split('?')[0], res.status()]);
  });
  const cdp = await page.context().newCDPSession(page);
  let sockets = 0;
  page.on('websocket', (ws) => {
    if (ws.url().endsWith('/api/v1/live')) sockets++;
  });
  await cdp.send('Network.enable');
  // Keep the HTTP cache enabled. Playwright route interception disables it.
  await cdp.send('Network.setBlockedURLs', { urls: ['https://*'] });
  const throughput = (mbps * 1e6) / 8;
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency,
    downloadThroughput: throughput,
    uploadThroughput: throughput,
  });
  const capture = async (name) => {
    await noOverflow(page);
    await page.screenshot({
      path: path.join(dir, width + '-' + name.replace('/', '-') + '.png'),
    });
  };
  async function frame() {
    await page.waitForFunction(() => Boolean(window.measuredFrame));
    return page.evaluate(() => window.measuredFrame);
  }
  async function click(target, selector) {
    await page.evaluate(observe, selector);
    if (mobile) await target.tap();
    else await target.click();
    return frame();
  }
  // Image request completion is separate from first scene render. In particular
  // the original login uses a CSS backdrop that arrives after the card paints.
  await page.addInitScript(observe, '#login-card');
  await page.addInitScript(() => performance.setResourceTimingBufferSize(1200));
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' });
  const { frameMs: cardMs } = await frame();
  const backdrop = 'login[-_](bg|background|sunset)|sunset';
  await page.waitForFunction(
    (pattern) =>
      performance
        .getEntriesByType('resource')
        .some((r) => new RegExp(pattern, 'i').test(r.name)),
    backdrop,
  );
  await page.waitForFunction(() =>
    Array.from(document.images).every(
      (img) => img.complete && img.naturalWidth,
    ),
  );
  const login = await page.evaluate(
    ({ cardMs, backdrop }) => {
      const resources = performance
        .getEntriesByType('resource')
        .filter(
          (r) =>
            r.name.startsWith(location.origin + '/assets/') ||
            r.name === location.origin + '/startup.js',
        );
      const bg = resources.find((r) => new RegExp(backdrop, 'i').test(r.name));
      return {
        cardMs,
        backgroundStartMs: Math.round(bg.startTime),
        backgroundEndMs: Math.round(bg.responseEnd),
        backgroundLagMs: Math.max(0, Math.round(bg.responseEnd) - cardMs),
        bytes: resources.reduce((sum, r) => sum + r.encodedBodySize, 0),
      };
    },
    { cardMs, backdrop },
  );
  await page.waitForTimeout(250); // Let the image fade finish after timing the first paint.
  await capture('login-light');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await page.locator('html.dark').waitFor();
  await page.waitForTimeout(250);
  await capture('login-dark');
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await page.fill('#username-input', credentials.username);
  await page.fill('#password-input', credentials.password);
  const dashboard = await click(
    page.locator('button[type="submit"]'),
    '.network-card',
  );
  // Optional recording is separate from benchmark runs because screencasting
  // itself uses CPU. Start only once the sign-in form has gone away.
  const camera =
    record && (await require('./record_navigation.cjs')(cdp, page, dir));
  await page.waitForTimeout(1000);
  const first = [],
    warm = [];
  let repeatStart;
  for (let round = 0; round < (record ? 2 : rounds); round++) {
    if (round === 1) repeatStart = await page.evaluate(() => performance.now());
    if (record && round === 1) await camera.start();
    for (const [name, selector] of routes) {
      const detail = name.includes('/');
      if (mobile && !detail)
        await page.getByRole('button', { name: 'Open navigation menu' }).tap();
      const nav = mobile
        ? 'nav[aria-label="Drawer navigation"]'
        : 'nav[aria-label="Primary navigation"]';
      const link = page
        .locator((detail ? '#main-content' : nav) + ' a[href^="/' + name + '"]')
        .first();
      const trace = profile && name === profileRoute && !round;
      if (trace) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.start');
      }
      const { frameMs, at } = await click(link, selector);
      const sample = { name, frameMs };
      if (trace) {
        const { profile } = await cdp.send('Profiler.stop');
        await fs.writeFile(
          path.join(dir, width + '-' + name + '.cpuprofile'),
          JSON.stringify(profile),
        );
      }
      if (name === 'wtp' && !round) {
        const perf = await page.evaluate(
          (start) => ({
            nodes: document.querySelectorAll('[data-testid="wtp-scene"] *')
              .length,
            downloads: performance
              .getEntriesByType('resource')
              .filter(
                (r) =>
                  r.name.includes('/assets/') &&
                  (/\.(js|css)$/.test(r.name) || r.responseEnd >= start - 1500),
              )
              .map((r) => [
                new URL(r.name).pathname.slice(8),
                Math.round(r.startTime - start),
                Math.round(r.responseStart - start),
                Math.round(r.responseEnd - start),
                r.encodedBodySize,
              ]),
          }),
          at,
        );
        await fs.writeFile(
          path.join(dir, width + '-wtp.json'),
          JSON.stringify({ sample, ...perf }, null, 2),
        );
      }
      if (round && mobile && name === 'intake' && !process.env.NAV_WEB_DIST) {
        assert.equal(
          await page.evaluate(() => window.scrollY),
          0,
          'Intake must start at the top',
        );
      }
      if (record && round === 1) {
        if (name === 'intake') camera.mark(at);
        await page.waitForTimeout(1250);
      }
      if (round === 0) {
        // Wait for actual in-scene raster references, including SVG textures.
        const sceneImages = await page.evaluate(async (selector) => {
          const scene = document.querySelector(selector);
          const root =
            scene.closest('.oht-mimic-fit') ?? scene.closest('main') ?? scene;
          // Chromium may leave currentSrc empty until the selected srcset
          // candidate completes. Never wait for an unrequested fallback URL.
          await Promise.all(
            [...root.querySelectorAll('img[srcset]')].map((img) =>
              img.decode(),
            ),
          );
          return [
            ...new Set(
              [...root.querySelectorAll('img, image[href]')]
                .map(
                  (el) =>
                    el.currentSrc ||
                    el.getAttribute('src') ||
                    el.getAttribute('href'),
                )
                .filter((url) => url && !url.startsWith('data:'))
                .map((url) => new URL(url, location.href).href),
            ),
          ];
        }, selector);
        await page.waitForFunction((urls) => {
          const entries = performance.getEntriesByType('resource');
          return urls.every((url) => entries.some((e) => e.name === url));
        }, sceneImages);
        const end = await page.evaluate(
          (urls) =>
            Math.max(
              0,
              ...performance
                .getEntriesByType('resource')
                .filter((e) => urls.includes(e.name))
                .map((e) => e.responseEnd),
            ),
          sceneImages,
        );
        sample.withImagesMs = Math.max(frameMs, Math.round(end - at));
        if (name === 'intake') {
          assert.equal(
            sceneImages.filter((url) => url.includes('/assets/intake-')).length,
            25,
          );
          const timing = await page.evaluate(
            (at) => ({
              connection: navigator.connection?.effectiveType,
              entries: performance
                .getEntriesByType('resource')
                .filter(
                  (r) =>
                    r.responseEnd > at - 2500 &&
                    r.name.startsWith(location.origin + '/assets/'),
                )
                .map((r) => [
                  new URL(r.name).pathname.slice(8),
                  Math.round(r.startTime - at),
                  Math.round(r.responseStart - at),
                  Math.round(r.responseEnd - at),
                  r.encodedBodySize,
                ]),
            }),
            at,
          );
          await fs.writeFile(
            path.join(dir, width + '-intake.json'),
            JSON.stringify({ sample, ...timing }, null, 2),
          );
          if (record) {
            camera.mark(at);
            await page.waitForTimeout(
              Math.max(
                0,
                at + 8200 - (await page.evaluate(() => performance.now())),
              ),
            );
            await camera.finish('intake', 8000);
          }
          if (probe) {
            console.log(sample, timing.connection);
            await page.close();
            assert.deepEqual(errors, []);
            return { width, login, sample };
          }
        }
        if (detail) {
          const requests = await page.evaluate(
            (start) =>
              performance
                .getEntriesByType('resource')
                .filter(
                  (r) =>
                    r.name.includes('/assets/') &&
                    (r.responseEnd > start - 1500 || /OHT|tank-/.test(r.name)),
                )
                .map((r) => [
                  new URL(r.name).pathname.slice(8),
                  Math.round(r.startTime - start),
                  Math.round(r.responseStart - start),
                  Math.round(r.responseEnd - start),
                  r.encodedBodySize,
                ]),
            at,
          );
          await fs.writeFile(
            path.join(dir, width + '-oht.json'),
            JSON.stringify({ sample, requests }, null, 2),
          );
        }
        await capture(name + '-light');
        first.push(sample);
      } else warm.push(sample);
      if (round === 4) await capture(name + '-dark');
    }
    if (round === 3)
      await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  }
  if (record) await camera.finish('switching');
  const repeatImageBytes = await page.evaluate(
    (start) =>
      performance
        .getEntriesByType('resource')
        .filter(
          (r) =>
            r.startTime >= start &&
            r.name.includes('/assets/intake-') &&
            r.name.endsWith('.webp'),
        )
        .reduce((sum, r) => sum + r.transferSize, 0),
    repeatStart,
  );
  assert.equal(sockets, 1, 'Switching views should reuse a single live socket');
  await page.close();
  assert.deepEqual(errors, []);
  const result = {
    width,
    login,
    repeatImageBytes,
    dashboardMs: dashboard.frameMs,
    abandonedDashboardImages,
    releasedIntakeImages,
    first,
    firstStats: summary(first),
    warmStats: summary(warm),
  };
  console.log(JSON.stringify(result));
  return { ...result, warm };
}

(async () => {
  await fs.mkdir(dir, { recursive: true });
  const credentials = {
    username: 'qa-navigation',
    password: randomBytes(24).toString('hex'),
  };
  const passwordHash = await fromApi('hash-wasm').argon2id({
    password: credentials.password,
    salt: randomBytes(16),
    parallelism: 1,
    iterations: 2,
    memorySize: 16384,
    outputType: 'encoded',
    hashLength: 32,
  });
  const prefix = 'qa/navigation';
  const stack = await launchStack(300, {
    topic: prefix + '/demo/+/telemetry',
    env: {
      ...(process.env.NAV_WEB_DIST && {
        WEB_DIST_DIR: path.resolve(process.env.NAV_WEB_DIST),
      }),
      SCADA_USERNAME: credentials.username,
      SCADA_PASSWORD_HASH: passwordHash,
      MQTT_TOPIC_PREFIX: prefix,
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '3000',
    },
  });
  let browser;
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    const report = {
      label,
      mbps,
      latency,
      chrome: browser.version(),
      results: [],
    };
    for (const width of probe || record || profile ? [1440] : [1440, 360]) {
      report.results.push(
        await benchmark(browser, stack.origin, credentials, width),
      );
      await fs.writeFile(
        path.join(dir, 'results.json'),
        JSON.stringify(report, null, 2) + '\n',
      );
    }
  } finally {
    await browser?.close();
    await stack.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
