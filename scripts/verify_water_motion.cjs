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
      ...['03', '06', '08', '12', '17', '18', '20'].map(
        (id) => 'ips/IPS-' + id,
      ),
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
        ',.process-eddy,.process-vanes,.process-meter-glint,.ips-water-swirl,.ips-vortex-wave,.water-reflection,.water-pulse,.wtp-travel,.ips-branch-motion,.intake-flow-motion';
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
      if (path === 'wtp') {
        assert(animations.includes('process-vanes'));
        assert.equal(await p.locator('[data-running="false"] [data-pump-window]').count(),0);
      }
      if (path === 'intake') {
        assert(animations.includes('process-eddy'));
        assert.equal(await p.locator('[data-vt-pump]:has([data-running="false"]) [data-vt-water]').count(),0);
      }
      if (path.startsWith('ips/')) {
        assert(animations.includes('ips-water-swirl'), path);
        assert(animations.includes('ips-vortex-wave'), path);
        assert.equal(
          await p.locator('[data-impeller-water]').count(),
          await p.locator('.ips-impeller-motion').count(),
        );
      }
      if (path === 'ips/IPS-07.1') {
        await p
          .locator('[data-water-route="header"]')
          .first()
          .waitFor({ state: 'attached' });
        const wavePath = p.locator('.ips-branch-motion,.water-pulse').first();
        assert.equal(
          (await p.locator('[data-water-layers] > .water-reflection').count()) >
            0,
          true,
        );
        const shape = () =>
          wavePath.evaluate((node) => getComputedStyle(node).d);
        const first = await shape();
        assert(first.startsWith('path(') && first.includes('Z'));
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
