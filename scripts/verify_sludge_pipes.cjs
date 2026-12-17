const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function run() {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  const stack = await launchStack(300, {
    env: {
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
    },
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1536, height: 729 },
      deviceScaleFactor: 1.5,
    });
    await login(p, stack.origin);
    p.setDefaultTimeout(6000);
    for (const section of [false, true]) {
      await p.goto(stack.origin + '/wtp' + (section ? '?section=sludge' : ''));
      const root = p
        .locator(section ? '.wtp-section .wtp-scene' : '.wtp-viewport > svg')
        .first();
      const header = root.locator('[data-wtp-fitting="open-channel-header"]');
      await header.waitFor();
      await p.waitForTimeout(1100);
      assert.equal(
        await root.locator('[data-wtp-fitting="sludge-bed"]').count(),
        8,
      );
      assert.equal(
        await root
          .locator('[data-wtp-fitting="sludge-pump"] [data-wtp-drive]')
          .count(),
        2,
      );
      const gallery = await header.evaluate((el) => {
        const m = el.getScreenCTM();
        return {
          x: m.e + 954 * m.a,
          y: m.f + 623 * m.d,
          width: 660 * m.a,
          height: 102 * m.d,
        };
      });
      await p.screenshot({
        clip: gallery,
        path:
          'docs/evidence/wtp/sludge-gallery-' +
          (section ? 'detail' : 'overview') +
          '.png',
      });
      const pumps = root.locator('[data-wtp-fitting$="_run"] [data-wtp-drive]');
      assert.equal(await pumps.count(), 4);
      for (const pump of await pumps.all()) {
        assert.equal(
          await pump.locator('.wtp-coupling').count(),
          (await pump.getAttribute('data-running')) === 'true' ? 1 : 0,
        );
      }
      const clip = await header.evaluate((el) => {
        const m = el.getScreenCTM();
        return {
          x: m.e + 1040 * m.a,
          y: m.f + 728 * m.d,
          width: 518 * m.a,
          height: 100 * m.d,
        };
      });
      await p.screenshot({
        clip,
        path:
          'docs/evidence/wtp/return-' +
          (section ? 'detail' : 'overview') +
          '.png',
      });
      console.log(section, clip);
    }
    await p.setViewportSize({ width: 360, height: 800 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: 'docs/evidence/wtp/return-mobile.png' });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  } finally {
    await stack.close();
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
