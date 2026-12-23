// Compare the real production diagrams against a saved web build. Disconnect
// telemetry in both contexts so a different sample cannot change the picture.
const {
  launchStack,
  login,
  playwright,
  noOverflow,
} = require('./verify_intake.cjs');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = path.resolve(__dirname, '../test-results/navigation-perf');
const before = path.resolve(
  process.env.NAV_WEB_DIST || path.join(output, 'latest-web'),
);
const cases = [
  ['intake', 'intake', '.intake-viewport', '[data-testid="intake-scene"] svg'],
  ['ips', 'ips/IPS-01', '.ips-inline', '.ips-stage svg'],
  ['ips-pair', 'ips/IPS-07.1', '.ips-inline', '.ips-stage svg'],
  ['wtp', 'wtp', '[data-testid="wtp-scene"]'],
  [
    'filter',
    'wtp?section=filter',
    '.wtp-fit',
    '.wtp-fit [data-testid="wtp-scene"]',
  ],
  ['oht', 'oht/OHT-01', '.oht-mimic-fit [role="region"]'],
];

async function capture(browser, build, when) {
  const stack = await launchStack(300, {
    env: { WEB_DIST_DIR: build, ENABLE_DEMO_SIMULATOR: 'false' },
  });
  const frames = new Map();
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.routeWebSocket(/.*/, () => {});
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === stack.origin)
        return route.continue();
      return route.abort();
    });
    await login(page, stack.origin);
    await page.clock.setFixedTime(when);
    for (const width of [1440, 360]) {
      await page.setViewportSize({ width, height: width === 360 ? 800 : 900 });
      for (const [name, route, target, ready] of cases) {
        await page.goto(stack.origin + '/' + route);
        const scene = page.locator(target).first();
        await page
          .locator(ready ?? target)
          .first()
          .waitFor({ timeout: 12000 });
        await page.waitForLoadState('networkidle');
        await noOverflow(page);
        const shot = async () =>
          scene.screenshot({ animations: 'disabled', timeout: 10000 });
        frames.set(width + '-' + name, await shot());
        if (width === 1440 && name !== 'wtp') {
          const field = page
            .getByLabel('Zoom percentage', { exact: true })
            .last();
          await field.fill('300');
          await field.press('Enter');
          assert.equal(await field.inputValue(), '300');
          frames.set(width + '-' + name + '-300', await shot());
        }
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
    return frames;
  } finally {
    await stack.close();
  }
}

async function differences([a, b]) {
  const decode = async (src) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  };
  const [x, y] = await Promise.all([decode(a), decode(b)]);
  if (x.width !== y.width || x.height !== y.height)
    throw Error('Scene changed dimensions');
  let changed = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    for (let c = i; c < i + 4; c++) {
      if (Math.abs(x.data[c] - y.data[c]) > 8) {
        changed++;
        break;
      }
    }
  }
  return changed / (x.width * y.height);
}

(async () => {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
    // Avoid comparing a GPU tile on one pass with a software tile on another.
    // The separate interaction and timing runs use the browser defaults.
    args: [
      '--disable-gpu',
      '--disable-threaded-animation',
      '--disable-threaded-scrolling',
    ],
  });
  try {
    const when = new Date();
    when.setUTCHours(7, 0, 0, 0);
    const initial = await capture(browser, before, when);
    const final = await capture(
      browser,
      path.resolve(__dirname, '../apps/web/dist'),
      when,
    );
    const page = await browser.newPage();
    await mkdir(path.join(output, 'visuals'), { recursive: true });
    const rows = [];
    for (const [id, a] of initial) {
      const b = final.get(id);
      const changed = a.equals(b)
        ? 0
        : await page.evaluate(
            differences,
            [a, b].map((v) => v.toString('base64')),
          );
      rows.push({ id, identical: a.equals(b), changed });
      await writeFile(path.join(output, 'visuals', id + '-before.png'), a);
      await writeFile(path.join(output, 'visuals', id + '-after.png'), b);
    }
    console.table(rows);
    await writeFile(
      path.join(output, 'visuals', 'comparison.json'),
      JSON.stringify(rows, null, 2),
    );
    // Allow edge antialiasing. Save both captures for inspection on any change.
    assert.ok(
      rows.every((row) => row.changed < 0.001),
      'Inspect the changed captures',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
