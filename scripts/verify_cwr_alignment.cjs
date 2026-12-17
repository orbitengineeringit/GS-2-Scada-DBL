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
      deviceScaleFactor: 2,
    });
    await login(p, stack.origin);
    p.setDefaultTimeout(6000);
    for (const section of [false, true]) {
      await p.goto(stack.origin + '/wtp' + (section ? '?section=cwr' : ''));
      const root = p
        .locator(section ? '.wtp-section .wtp-scene' : '.wtp-viewport > svg')
        .first();
      const pumps = root.locator(
        '[data-wtp-fitting^="cwr_p"] [data-wtp-drive], [data-wtp-fitting^="booster_p"] [data-wtp-drive]',
      );
      await pumps.first().waitFor();
      await p.waitForTimeout(1100);
      assert.equal(await pumps.count(), 6);
      for (const pump of await pumps.all()) {
        const straight = await pump.evaluate((el) => {
          const group = el.closest('[data-wtp-fitting]');
          return [...group.querySelectorAll('path')].some((p) =>
            /^M\d+ (677|685)V\d+$/.test(p.getAttribute('d')),
          );
        });
        assert.ok(straight);
      }
      const clip = await root.evaluate((el) => {
        const m = el.getScreenCTM();
        return {
          x: m.e + 70 * m.a,
          y: m.f + 523 * m.d,
          width: 755 * m.a,
          height: 225 * m.d,
        };
      });
      await p.screenshot({
        clip,
        path:
          'docs/evidence/wtp/cwr-alignment-' +
          (section ? 'detail' : 'overview') +
          '.png',
      });
      console.log(section, clip);
    }
    await p.setViewportSize({ width: 360, height: 800 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: 'docs/evidence/wtp/cwr-alignment-mobile.png' });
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
