const {
  launchStack,
  login,
  playwright,
  noOverflow,
} = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function check() {
  const stack = await launchStack(300, {
    env: {
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
    },
  });
  let browser;
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    const p = await browser.newPage();
    p.setDefaultTimeout(7000);
    await login(p, stack.origin);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    for (const path of [
      'wtp',
      'ips/IPS-07.1',
      'ips/IPS-01',
      'ips/IPS-04',
      'intake',
    ]) {
      await p.setViewportSize({ width: 1440, height: 760 });
      await p.goto(stack.origin + '/' + path);
      const wave =
        path === 'intake'
          ? '.intake-water-moving .intake-water-ripples'
          : '.water-crest';
      await p.locator(wave).first().waitFor({ state: 'attached' });
      await p.waitForTimeout(800);
      const sel =
        wave +
        ',.water-pulse,.wtp-travel,.ips-branch-motion,.intake-flow-motion';
      const running = () =>
        p
          .locator(sel)
          .evaluateAll((nodes) =>
            nodes
              .filter((n) =>
                n.getAnimations().some((a) => a.playState === 'running'),
              )
              .map((n) => n.getAttribute('class')),
          );
      const animations = await running();
      console.log(path, animations.length, Array.from(new Set(animations)));
      assert(animations.length);
      if (path === 'ips/IPS-07.1') {
        await p
          .locator('[data-water-route="header"]')
          .first()
          .waitFor({ state: 'attached' });
        const wavePath = p.locator('.ips-branch-motion,.water-pulse').first();
        const shape = () =>
          wavePath.evaluate((node) => getComputedStyle(node).d);
        const first = await shape();
        assert(first.startsWith('path('));
        await p.waitForTimeout(240);
        assert.notEqual(first, await shape());
      }
      for (const width of [1440, 360]) {
        await p.setViewportSize({ width, height: width === 360 ? 800 : 760 });
        await p.waitForTimeout(350);
        await noOverflow(p);
        await p.screenshot({
          path:
            'docs/evidence/water-' +
            path.split('/').at(-1) +
            '-' +
            width +
            '.png',
        });
      }
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await p.waitForTimeout(200);
      assert.deepEqual(await running(), []);
      await p.emulateMedia({ reducedMotion: 'no-preference' });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await stack.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
