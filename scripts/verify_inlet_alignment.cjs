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
      deviceScaleFactor: 3,
    });
    await login(p, stack.origin);
    p.setDefaultTimeout(6000);
    await p.goto(stack.origin + '/wtp');
    const root = p.locator('.wtp-viewport > svg').first();
    const pumps = root.locator(
      '[data-wtp-fitting="inlet-pump"] [data-wtp-drive]',
    );
    await pumps.first().waitFor();
    await p.waitForTimeout(1100);
    assert.equal(await pumps.count(), 4);
    const clip = await root.evaluate((el) => {
      const m = el.getScreenCTM();
      return { x: m.e, y: m.f, width: 425 * m.a, height: 377 * m.d };
    });
    await p.screenshot({
      clip,
      path: 'docs/evidence/wtp/inlet-alignment-overview.png',
    });
    await p.setViewportSize({ width: 360, height: 800 });
    await p.waitForTimeout(400);
    await p.screenshot({
      path: 'docs/evidence/wtp/inlet-alignment-mobile.png',
    });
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
