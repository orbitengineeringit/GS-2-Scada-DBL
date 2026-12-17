const {
  launchStack,
  login,
  playwright,
  noOverflow,
} = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'docs/evidence/ips/';
const sizes = [
  [320, 568],
  [360, 800],
  [375, 812],
  [568, 320],
  [800, 360],
  [768, 1024],
  [1024, 768],
  [1440, 900],
];
async function check() {
  const stack = await launchStack(300, {
    env: {
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
    },
  });
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 800 },
      hasTouch: true,
    });
    await login(page, stack.origin);
    const report = [];
    for (const id of [4, 1, 7.1, 3, 6, 8, 12, 17, 18, 20]) {
      await page.goto(stack.origin + '/ips/IPS-' + (id < 10 ? '0' : '') + id);
      await page
        .locator('[data-testid="ips-status"]')
        .filter({ hasText: 'DEMO' })
        .waitFor({ timeout: 6000 });
      await page
        .locator('.ips-impeller-motion')
        .first()
        .waitFor({ timeout: 6000 });
      const count = id === 4 ? 5 : [1, 3, 6, 8].includes(id) ? 3 : 2;
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.scrollTo(0, 0));
        await noOverflow(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const rect = await page.locator('.ips-stage>svg').boundingBox();
        assert.ok(
          rect.y + rect.height <= height - (width < 768 ? 56 : 0),
          JSON.stringify({ id, width, rect }),
        );
        if (width > 900) {
          const errors = await page.evaluate(() =>
            Array.from(
              document.querySelectorAll('.ips-pumps button'),
              (button, i) => {
                const a = button.getBoundingClientRect(),
                  b = document
                    .querySelector(
                      '[data-ips-pump="' +
                        (i + 1) +
                        '"] image[href*="ips-pump"]',
                    )
                    .getBoundingClientRect();
                return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2));
              },
            ),
          );
          assert.ok(
            errors.every((e) => e < 30),
            JSON.stringify({ id, width, errors }),
          );
        }
        const state = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll('.ips-stage [data-ips-pump]'),
            (p) => [
              p.dataset.running,
              p.querySelectorAll(
                '.ips-impeller-motion,.ips-branch-motion,.ips-shaft-motion',
              ).length,
              p
                .getAnimations({ subtree: true })
                .filter((a) => a.playState === 'running').length,
              !!p.querySelector('path[stroke="#299ccd"]'),
            ],
          ),
        );
        assert.equal(state.length, count);
        for (const [run, n, animations, fill] of state) {
          assert.ok(fill);
          assert.equal(n, run === 'true' ? 3 : 0);
          assert.equal(n, animations);
        }
        if (
          width === 360 ||
          ([320, 768, 1440, 568].includes(width) && [1, 4, 7.1].includes(id))
        )
          await page.screenshot({
            path: dir + 'demo-' + id + '-' + width + '.png',
          });
        if ([320, 360, 568].includes(width)) {
          const button = page.locator('.ips-pumps button').last();
          await button.tap({ timeout: 3000 });
          const dialog = page.getByRole('dialog');
          await dialog.waitFor({ timeout: 2000 });
          assert.ok(
            await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          );
          if (width === 360)
            await page.screenshot({ path: dir + 'demo-' + id + '-dialog.png' });
          await dialog
            .getByRole('button', { name: 'Close' })
            .tap({ timeout: 3000 });
          await dialog.waitFor({ state: 'detached' });
        }
      }
      console.log('passed', id);
      report.push({ id, count, sizes });
    }
    fs.writeFileSync(dir + 'demo-mobile.json', JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
    await stack.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
