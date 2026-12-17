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

    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(4500);
    for (const zone of [
      'chemical',
      'filter',
      'clf',
      'blower',
      'cwr',
      'sludge',
    ]) {
      await page.goto(stack.origin + '/wtp?section=' + zone);
      const area = page.locator('.wtp-section');
      await area.waitFor();
      assert.equal(await area.locator('.wtp-zone-readings').isVisible(),false);
      await area
        .getByText(/DEMO \/ SIMULATION/)
        .first()
        .waitFor();
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await area.evaluate((e) => (e.scrollTop = 0));
        if ([360, 1440, 568].includes(width))
          await page.screenshot({
            path: dir + 'wtp/' + zone + '-' + width + '.png',
          });
        assert.ok(
          await area.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
          zone + width,
        );
        await noOverflow(page);
        assert.ok(await area.evaluate(e=>e.scrollHeight<=e.clientHeight+1),zone+width);
        if(width===360) assert.ok(await area.locator('.wtp-lens').isVisible());
      }
      const active = await area.evaluate(
        (e) =>
          e
            .getAnimations({ subtree: true })
            .filter((a) => a.playState === 'running').length,
      );
      console.log(zone, active);
      assert.ok(active > 0);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(
        await area.evaluate(
          (e) =>
            e
              .getAnimations({ subtree: true })
              .filter(
                (a) =>
                  a.playState === 'running' &&
                  a.effect.getTiming().iterations === Infinity,
              ).length,
        ),
        0,
      );
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      if (zone === 'filter')
        assert.equal(await area.locator('[data-bed]').count(), 16);
      await page.setViewportSize({ width: 360, height: 800 });
      await area.getByRole('button',{name:'Readings',exact:true}).tap();
      await area.locator('.wtp-zone-readings button').last().tap();
      await page.locator('.wtp-detail-reading').waitFor();
      await page.locator('.wtp-back').tap();
      await area.waitFor();
      await area.locator('.wtp-dismiss').tap();
      await page.locator('.wtp-viewport .wtp-scene').waitFor();
      await page.locator('.wtp-zones button[data-zone="' + zone + '"]').tap();
      await area.waitFor();
      assert.ok(page.url().endsWith('section=' + zone));
      report.push({ zone, active, sizes });
    }
    const topic = 'local-acceptance/wtp-section';
    const live = await launchStack(3, {
      topic,
      deviceId: 'WTP-01',
      env: {
        MQTT_WTP_TOPIC: topic,
        WTP_TAG_MAP: JSON.stringify({
          filter16_flow_m3h: 'fixture_filter16_flow_m3h',
          filter16_inlet_level_pct: 'fixture_filter16_inlet_level_pct',
        }),
      },
    });
    try {
      const tab = await browser.newPage();
      tab.setDefaultTimeout(9000);
      await login(tab, live.origin);
      await tab.goto(live.origin + '/wtp?section=filter');
      const path = tab.locator('[data-bed="16"] .wtp-travel');
      const panel = tab.locator(
        '.wtp-bed button[data-wtp-signal="filter16_flow_m3h"]',
      );
      await panel.waitFor();
      assert.equal(await path.count(), 0);
      live.fixture.publish({
        filter16_flow_m3h: 2,
        filter16_inlet_level_pct: 40,
      });
      await path.waitFor({ state: 'attached' });
      assert.ok(
        await path.evaluate(
          (p) =>
            p.getTotalLength() > 0 &&
            p.getAnimations().some((a) => a.playState === 'running') &&
            Number(getComputedStyle(p).strokeWidth.replace('px', '')) > 0,
        ),
      );
      assert.equal(await tab.locator('.wtp-travel').count(), 1);
      await panel.filter({ hasText: 'STALE' }).waitFor();
      await path.waitFor({ state: 'detached' });
      live.fixture.publish({ filter16_flow_m3h: -3 });
      await tab
        .locator('[data-bed="16"] .wtp-travel.reverse')
        .waitFor({ state: 'attached' });
      live.fixture.disconnect();
      await panel.filter({ hasText: 'OFFLINE' }).waitFor();
      await path.waitFor({ state: 'detached' });
      console.log('Filter 16: isolated, stale, reverse and disconnected');
      await tab.close();
    } finally {
      await live.close();
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      dir + 'wtp/sections.json',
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
