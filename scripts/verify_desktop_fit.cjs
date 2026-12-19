const { launchStack, login, playwright } = require('./verify_intake.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dir = 'docs/evidence/desktop-fit/';
fs.mkdirSync(dir, { recursive: true });
const baseline = process.argv.includes('--before');
async function verify() {
  const stack = await launchStack(300, {
    env: {
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
    },
  });
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 640 },
    });
    await login(page, stack.origin);
    const checks = [];
    const routes = [
      ['wtp', '.wtp-viewport > svg'],
      ['intake', '.intake-map'],
      ...['01', '04', '07.1'].map((id) => [
        'ips/IPS-' + id,
        '.ips-stage > svg',
      ]),
      ['oht/OHT-01', '[aria-label^="Interactive process mimic"]'],
      ...['clf', 'chemical', 'filter', 'blower', 'cwr', 'sludge'].map(
        (zone) => ['wtp?section=' + zone, '.wtp-section .wtp-scene'],
      ),
    ];
    for (const [path, selector] of routes) {
      await page.goto(stack.origin + '/' + path);
      const scene = page.locator(selector);
      await scene.waitFor({ timeout: 5500 });
      await page.evaluate(() => document.fonts.ready);
      if (!baseline && path === 'intake') {
        await page
          .getByRole('button', { name: 'Zoom in', exact: true })
          .click();
        assert.equal(await scene.getAttribute('data-zoomed'), 'true');
        await page
          .getByRole('button', { name: 'Fit process', exact: true })
          .click();
        assert.equal(await scene.getAttribute('data-zoomed'), 'false');
      }
      const name = path.split('=').pop().split('/').pop();
      for (const [width, height] of baseline
        ? [
            [1366, 640],
            [1920, 910],
          ]
        : [
            [1366, 640],
            [1280, 600],
            [1440, 720],
            [1536, 730],
            [1920, 910],
            [1920, 1080],
            [2560, 1080],
            [1024, 600],
            [1280, 800],
            [1366, 768],
            [1672, 941],
            [1280, 520],
          ]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(260);
        const check = await scene.evaluate((el) => {
          const { top, bottom, left, right, width, height } =
            el.getBoundingClientRect();
          const dialog = el.closest('dialog');
          const header = (dialog || document).querySelector('header');
          const hidden = el.closest('.intake-viewport');
          const nav = document.querySelector('.ips-stations');
          return {
            top: Math.round(top),
            bottom: Math.round(bottom),
            over: Math.ceil(bottom - innerHeight),
            diagramWidth: Math.round(width),
            fit:
              width > 0 &&
              height > 0 &&
              top >= header.getBoundingClientRect().bottom - 1 &&
              left >= -1 &&
              right <= innerWidth + 1 &&
              bottom <= innerHeight + 1 &&
              (!hidden || hidden.scrollHeight <= hidden.clientHeight + 1) &&
              (!dialog || dialog.scrollHeight <= dialog.clientHeight + 1),
            stations: nav
              ? Math.round(nav.getBoundingClientRect().bottom)
              : undefined,
          };
        });
        checks.push({ name, width, height, ...check });
        if (!check.fit || check.stations > height)
          console.log(name, width, height, check);
        if (
          (width === 1280 && height === 520) ||
          (width === 1366 && height === 640) ||
          (!baseline && width === 1920 && height === 910)
        )
          await page.screenshot({
            path:
              dir + name + '-' + width + (baseline ? '-before' : '') + '.png',
          });
      }
      if (!baseline) {
        await page.setViewportSize({ width: 360, height: 800 });
        await page.waitForTimeout(200);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= 361,
          ),
          name + ' mobile width',
        );
        if (['intake', 'wtp'].includes(name))
          await page.screenshot({ path: dir + name + '-360.png' });
      }
    }
    fs.writeFileSync(
      dir + (baseline ? 'before' : 'results') + '.json',
      JSON.stringify(checks, null, 2),
    );
    console.log(checks.filter((x) => x.fit).length, 'of', checks.length);
    if (!baseline)
      assert.ok(checks.every((x) => x.fit && !(x.stations > x.height)));
  } finally {
    await browser.close();
    await stack.close();
  }
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
