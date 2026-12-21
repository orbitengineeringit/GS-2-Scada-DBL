// Run after pnpm build. Only the browser clock changes, after local demo login.
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  launchStack,
  login,
  noOverflow,
  playwright,
} = require('./verify_intake.cjs');
const output = path.resolve(__dirname, '../test-results/intake-night');

async function verify(browser, origin, width) {
  const mobile = width === 360;
  const page = await browser.newPage({
    timezoneId: 'America/New_York',
    viewport: { width, height: mobile ? 800 : 900 },
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: 'light',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(12000);
  await login(page, origin);
  // Use a prior date so advancing the browser doesn't age gateway samples.
  const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const ist = (hhmm) => new Date(date + 'T' + hhmm + ':00+05:30');
  await page.clock.install({ time: ist('12:00') });
  await page.goto(origin + '/intake');
  const scene = page.locator('.intake-viewport');
  await scene.locator('.intake-water-moving[data-percent]').waitFor();
  await page.evaluate(() => document.fonts.ready);

  async function capture(stage, theme, factor) {
    if (!(await page.locator('html.' + theme).count())) {
      await page
        .getByRole('button', { name: 'Switch to ' + theme + ' theme' })
        .focus();
      await page.keyboard.press('Enter');
      await page.locator('html.' + theme).waitFor();
      await page.evaluate(() => document.activeElement?.blur());
    }
    const view = stage === 'detail' ? page.locator('dialog[open]') : scene;
    const shade = view.locator('[data-well-night="' + factor + '"]').first();
    await shade.waitFor({ state: 'attached' });
    if (factor > 0) {
      assert.equal(
        await shade.evaluate((el) => Number(getComputedStyle(el).opacity)),
        factor,
      );
    }
    await view
      .locator('[data-vt-suction]')
      .first()
      .waitFor({ state: 'attached' });
    await page.waitForTimeout(550);
    await noOverflow(page);
    const name = 'intake-' + width + '-' + theme + '-' + stage;
    await page.screenshot({ path: path.join(output, name + '.png') });
    if (!mobile && theme === 'dark' && stage !== 'detail') {
      const box = await scene.locator('.intake-scene-svg').boundingBox();
      const height = Math.floor(box.height * 0.36);
      await page.screenshot({
        path: path.join(output, 'well-' + stage + '.png'),
        clip: {
          x: box.x,
          y: box.y + box.height - height,
          width: box.width,
          height,
        },
      });
    }
    console.log('Checked', name);
  }

  await capture('day', 'light', 0);
  await capture('day', 'dark', 0);
  // Simulate the next refresh tick without reloading the scene.
  await page.clock.setSystemTime(ist('18:29'));
  await page.clock.fastForward(60000);
  await capture('dusk', 'dark', 0.5);
  await page.clock.setSystemTime(ist('21:59'));
  await page.clock.fastForward(60000);
  await capture('night', 'light', 1);
  await capture('night', 'dark', 1);
  await page
    .locator(
      '.intake-pump-links button:visible, .intake-viewport .intake-anchor:visible',
    )
    .filter({ has: page.locator('[data-state="RUN"], [data-state="ON"]') })
    .first()
    .click();
  await capture('detail', 'dark', 1);
  await page.close();
  assert.deepEqual(errors, []);
}

(async () => {
  const prefix = 'qa/intake-night';
  const stack = await launchStack(300, {
    topic: prefix + '/demo/+/telemetry',
    env: {
      MQTT_TOPIC_PREFIX: prefix,
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      // Keep the same running pump across the day/night comparison.
      SIMULATOR_PUBLISH_INTERVAL_MS: '10000',
    },
  });
  let browser;
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    for (const width of [1440, 360]) await verify(browser, stack.origin, width);
  } finally {
    await browser?.close();
    await stack.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
