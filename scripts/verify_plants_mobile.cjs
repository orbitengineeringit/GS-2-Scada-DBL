const {
  launchStack,
  login,
  playwright,
  noOverflow,
} = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'docs/evidence/';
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

    for (const id of ['intake', 'wtp']) {
      await page.goto(stack.origin + '/' + id);
      await page.locator('.' + id + '-viewport').waitFor();
      await page.waitForTimeout(750);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: dir + id + '/phone-' + width + '.png' });
        await noOverflow(page);
        const scene = await page
          .locator(
            id === 'intake' ? '.intake-viewport' : '.wtp-viewport>.wtp-scene',
          )
          .boundingBox();
        if (
          width < 1051 &&
          scene.y + scene.height > height - (width < 768 ? 56 : 0) + 1
        )
          throw Error('Cropped ' + id + ' ' + width);

        const animated = await page
          .locator('.' + id + '-viewport')
          .evaluate(
            (el) =>
              el
                .getAnimations({ subtree: true })
                .filter((a) => a.playState === 'running').length,
          );
        const targets = page.locator(
          id === 'intake' ? '.intake-pump-links button' : '.wtp-zones button',
        );
        const checks = width <= 1050 ? await targets.count() : 0;
        for (let i = 0; i < checks; i++) {
          await targets.nth(i).tap({ timeout: 3000 });
          const dialog = page.locator('dialog[open]');
          await dialog.waitFor({ timeout: 2500 });
          if (width === 360 || (width === 320 && i === 0))
            await page.screenshot({
              path: dir + id + '/phone-' + width + '-detail-' + i + '.png',
            });
          assert.ok(
            await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
            id + ' dialog ' + width + ' ' + i,
          );
          if (id === 'wtp' && width === 360) {
            const readings = dialog.getByRole('button', { name: 'Readings', exact: true });
            if (await readings.isVisible()) await readings.tap();
            await dialog
              .locator('.wtp-zone-readings button')
              .last()
              .tap({ timeout: 3000 });
            await dialog
              .locator('.wtp-detail-reading')
              .waitFor({ timeout: 3000 });
            await page.waitForTimeout(150);
            assert.ok(await dialog.evaluate((el) => el.scrollTop < 5));
            assert.ok(
              await dialog.evaluate(
                (el) => el.scrollWidth <= el.clientWidth + 1,
              ),
            );
          }
          await dialog
            .locator(
              id === 'intake' ? '.intake-closeup-dismiss' : '.wtp-dismiss',
            )
            .tap({ timeout: 3000 });
          await dialog.waitFor({ state: 'hidden' });
        }
        assert.ok(animated > 0);
        if (width === 320 || width === 360) {
          const tabs = page.locator(
            id === 'wtp' ? '.wtp-panels button' : '.intake-toolbar nav button',
          );
          for (const index of [1, 2, 0]) {
            await tabs.nth(index).tap({ timeout: 4000 });
            await noOverflow(page);
            if (index !== 0 && width === 320)
              await page.screenshot({
                path: dir + id + '/mobile-panel-' + index + '.png',
              });
          }
        }
        console.log(id, width, checks, animated);
        report.push({ id, width, height, checks, animated, scene });
      }
    }
    fs.writeFileSync(
      dir + 'plants-mobile.json',
      JSON.stringify(report, null, 2),
    );
  } finally {
    await browser.close();
    await stack.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
