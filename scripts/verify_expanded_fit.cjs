// Run after pnpm build. Only the loopback demo gateway and simulator are used.
const assert = require('node:assert/strict');
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const { launchStack, login, playwright } = require('./verify_intake.cjs');

const output = join(__dirname, '../test-results/plant-zoom');
const sizes = {
  desktop: [
    [1536, 729],
    [1440, 800],
    [1280, 440],
    [1024, 600],
  ],
  mobile: [
    [360, 800],
    [844, 390],
    [568, 320],
    [320, 568],
    [375, 667],
    [768, 1024],
  ],
};

// Bounds are measured against the drawing, not just the outer frame. Hiding
// the scrollbar or cropping an oversized image must not count as fitting.
async function inspectFit(root, plant) {
  await new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done)),
  );
  const area = root.querySelector('.diagram-scroll, .intake-viewport');
  const frame = root.querySelector('.oht-mimic-fit > [role="region"]') ?? area;
  const scene = frame.querySelector(
    plant === 'oht'
      ? ':scope > div'
      : plant === 'ips'
        ? '.ips-stage > svg'
        : '.intake-map > svg.intake-scene-svg',
  );
  const rect = scene.getBoundingClientRect();
  const view = frame.getBoundingClientRect();
  const problems = [];
  const inside = (r, bounds) =>
    r.left >= bounds.left - 0.5 &&
    r.right <= bounds.right + 0.5 &&
    r.top >= bounds.top - 0.5 &&
    r.bottom <= bounds.bottom + 0.5;
  const screen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  if (
    !rect.width ||
    !rect.height ||
    !inside(rect, view) ||
    !inside(rect, screen)
  )
    problems.push('Clipped drawing');
  for (const box of [root, area]) {
    if (
      box.scrollHeight > box.clientHeight ||
      box.scrollWidth > box.clientWidth ||
      box.scrollLeft ||
      box.scrollTop
    )
      problems.push('Overflow in ' + box.className);
  }
  const controls = root.querySelectorAll(
    '.diagram-bar > *, .ips-values button, .ips-pumps button, .ips-inlet, .intake-kpi, .intake-tools, .intake-pump-links button, .process-zoom, .process-zoom > *',
  );
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height && !inside(r, screen))
      problems.push('Offscreen control ' + el.textContent.trim());
  }
  const percent = root.querySelector('[aria-label="Zoom percentage"]');
  if (percent.value !== '100')
    problems.push('Unexpected zoom ' + percent.value);
  return {
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    problems,
  };
}

// Exercise real pointer/touch events. OHT uses a transformed stage, while IPS
// and Intake use scroll containers, so compare the drawing's actual position.
async function checkZoom(page, plant, key, mobile, expanded, save) {
  const press = (button) => (mobile ? button.tap() : button.click());
  const field = page.getByLabel('Zoom percentage', { exact: true });
  const range = page.getByLabel('Zoom slider', { exact: true });
  const fit = page.getByLabel('Fit process', { exact: true });
  const frame = page.locator(
    plant === 'oht'
      ? '.oht-mimic-fit > [role="region"]'
      : plant === 'intake'
        ? '.intake-viewport'
        : expanded
          ? '.diagram-scroll'
          : '.ips-inline',
  );
  const scene = frame.locator(':scope > div').first();
  const position = async () => {
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    const box = await frame.boundingBox(),
      image = await scene.boundingBox();
    return {
      x: image.x - box.x,
      y: image.y - box.y,
      width: image.width,
      height: image.height,
      box,
    };
  };
  await field.waitFor();
  assert.equal(await field.inputValue(), '100', key);
  const initial = await position();
  await press(range);
  assert.ok(
    Number(await range.inputValue()) > 100,
    'Slider did not move: ' + key,
  );
  assert.equal(await field.inputValue(), await range.inputValue(), key);
  await field.fill('217');
  await field.press('Enter');
  assert.equal(await range.inputValue(), '217', key);
  await frame.evaluate((el) =>
    el.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  const before = await position();
  const { box } = before;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const canDragY = before.height > box.height + 60;
  const dy = canDragY ? Math.min(36, box.height * 0.35) : 0;
  assert.ok(
    before.x < -20,
    'Horizontal zoom not centred: ' + key + JSON.stringify(before),
  );
  if (mobile) {
    const session = await page.context().newCDPSession(page);
    const touch = (type, touchPoints) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x, y }]);
    for (let i = 1; i <= 8; i++)
      await touch('touchMove', [{ x: x - 10 * i, y: y - (dy * i) / 8 }]);
    await touch('touchEnd', []);
    await page.waitForTimeout(150);
    await session.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 80, y - dy, { steps: 6 });
    await page.mouse.up();
  }
  const after = await position();
  assert.ok(
    after.x < before.x - 15,
    'Drag failed: ' + key + JSON.stringify({ before, after }),
  );
  if (canDragY)
    assert.ok(
      after.y < before.y - 5,
      'Vertical drag failed: ' + key + JSON.stringify({ before, after }),
    );
  assert.equal(
    await page.locator('.ips-dialog[open], .intake-detail[open]').count(),
    0,
    key,
  );
  if (save)
    await page.screenshot({
      path: join(output, key + '.png'),
      animations: 'disabled',
    });
  await press(fit);
  assert.equal(await field.inputValue(), '100', key);
  const reset = await position();
  // The normal Intake view crops spare roof space by design. Fit should
  // restore the original geometry, including this offset.
  assert.ok(
    ['x', 'y', 'width', 'height'].every(
      (k) => Math.abs(reset[k] - initial[k]) <= 1,
    ),
    'Fit failed: ' + key + JSON.stringify({ initial, reset }),
  );
}

async function run() {
  const { OHT_IDS, IPS_STATION_IDS } =
    await import('../packages/contracts/dist/index.js');
  const routes = [
    'intake',
    ...IPS_STATION_IDS.map((id) => 'ips/' + id),
    ...OHT_IDS.map((id) => 'oht/' + id),
  ];
  await mkdir(output, { recursive: true });
  const prefix = 'qa/plant-fit';
  const stack = await launchStack(300, {
    topic: prefix + '/demo/+/telemetry',
    env: {
      MQTT_TOPIC_PREFIX: prefix,
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
    },
  });
  const results = [];
  const zoomOnly = process.argv.includes('--zoom');
  const errors = [];
  let browser;
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    for (const [device, viewports] of Object.entries(sizes)) {
      const mobile = device === 'mobile';
      const page = await browser.newPage({
        isMobile: mobile,
        hasTouch: mobile,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(10000);
      page.on('pageerror', (e) => errors.push(e.message));
      await login(page, stack.origin);
      const press = (button) => (mobile ? button.tap() : button.click());
      for (const route of routes) {
        const [plant, station = plant] = route.split('/');
        const intake = plant === 'intake';
        const resize = ([width, height]) =>
          page.setViewportSize({ width, height });
        await resize(viewports[0]);
        await page.goto(stack.origin + '/' + route);
        const key = station + '-' + device;
        const save = ['intake', 'IPS-04', 'IPS-07.1', 'OHT-02'].includes(
          station,
        );
        if (zoomOnly) {
          await page.getByLabel('Zoom percentage', { exact: true }).waitFor();
          await page.evaluate(() => document.fonts.ready);
          await checkZoom(page, plant, key + '-inline', mobile, false, save);
        }
        await press(
          page.getByLabel(intake ? 'Expand process view' : 'Expand mimic', {
            exact: true,
          }),
        );
        const root = page.locator(
          intake ? '.intake-expanded' : '.diagram-focus[open]',
        );
        await root
          .locator(intake ? '.intake-update' : '.diagram-bar b')
          .filter({ hasText: 'DEMO' })
          .waitFor();
        await page.evaluate(() => document.fonts.ready);
        if (zoomOnly) {
          await checkZoom(page, plant, key + '-expanded', mobile, true, save);
          results.push({ station, device, views: ['inline', 'expanded'] });
        }
        for (const size of zoomOnly ? [] : viewports) {
          await resize(size);
          const [width, height] = size;
          const key = station + '-' + width;
          const fit = async () => {
            const check = await root.evaluate(inspectFit, plant);
            if (check.problems.length) {
              errors.push([key, check.problems]);
              await page.screenshot({
                path: join(output, 'issue-' + key + '.png'),
              });
            }
            return check;
          };
          const drawing = await fit();
          results.push({ station, width, height, drawing });
          if ([1536, 360, 844].includes(width)) {
            await page.screenshot({
              path: join(output, key + '.png'),
              animations: 'disabled',
            });
          }
          if (size === viewports[0]) {
            await press(root.getByRole('button', { name: /^Zoom in/ }));
            const percent = root.getByLabel('Zoom percentage');
            assert.equal(await percent.inputValue(), '105', key);
            await press(root.getByLabel('Fit process'));
            await fit();
          }
        }
        await press(
          root.getByLabel(
            intake ? 'Exit expanded view' : 'Exit expanded mimic',
            { exact: true },
          ),
        );
        await root.waitFor({ state: 'hidden' });
        console.log(device, station, errors.length + ' errors so far');
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      routes.length,
      'mimics,',
      results.length,
      zoomOnly
        ? 'devices × stations, inline and expanded zoom + drag'
        : 'fit checks plus zoom and reset',
    );
  } finally {
    await writeFile(
      join(output, zoomOnly ? 'zoom.json' : 'results.json'),
      JSON.stringify({ results, errors }, null, 2),
    );
    await browser?.close();
    await stack.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
