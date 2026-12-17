const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const dir = 'docs/evidence/wtp/cwr-';
async function main() {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    for (const demo of [true, false]) {
      const topic = 'local-acceptance/cwr';
      const temp = 'cwr_temp_500kw_p2_winding_c',
        meter = 'cwr_mfm_incom1_current_r_a';
      const stack = await launchStack(
        demo ? 300 : 3,
        demo
          ? {
              env: {
                MQTT_INTAKE_TOPIC: undefined,
                INTAKE_TAG_MAP: undefined,
                ENABLE_DEMO_SIMULATOR: 'true',
                SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
              },
            }
          : {
              topic,
              deviceId: 'WTP-01',
              env: {
                MQTT_WTP_TOPIC: topic,
                WTP_TAG_MAP: JSON.stringify({
                  [temp]: 'fixture_' + temp,
                  [meter]: 'fixture_' + meter,
                }),
              },
            },
      );
      try {
        const p = await browser.newPage({
          viewport: { width: 1366, height: 640 },
        });
        p.setDefaultTimeout(8500);
        await login(p, stack.origin);
        await p.goto(stack.origin + '/wtp?section=cwr');
        const tab = (name) =>
          p.locator('.cwr-nav').getByText(name, { exact: true }).click();
        await tab('MFM-1');
        const cell = (id) => p.locator('[data-signal="' + id + '"]');
        if (!demo) {
          await cell(meter)
            .filter({
              hasText: /UNKNOWN|WAITING|OFFLINE|MISSING|UNMAPPED|NO_DATA/,
            })
            .waitFor();
          const ids =
            require('../packages/contracts/dist/index.js').WTP_SIGNAL_IDS;
          const full = Object.fromEntries(ids.map((id) => [id, 0]));
          stack.fixture.publish({ ...full, [meter]: 0, [temp]: 41.5 });
          await cell(meter).filter({ hasText: '0.00' }).waitFor();
          await tab('Pump Temperature');
          await cell(temp).filter({ hasText: '41.50' }).waitFor();
          await cell(temp).filter({ hasText: 'STALE' }).waitFor();
          stack.fixture.publish({ [temp]: 43 });
          await cell(temp).filter({ hasText: '43.00' }).waitFor();
          stack.fixture.disconnect();
          await cell(temp).filter({ hasText: 'OFFLINE' }).waitFor();
          console.log('MQTT zero, temp, stale, resume, offline passed');
          continue;
        }
        const results = [];
        for (const [view, title, count] of [
          ['mfm', 'MFM-1', 96],
          ['temperature', 'Pump Temperature', 12],
        ]) {
          await tab(title);
          const buttons = p.locator('.cwr-value');
          await buttons.first().locator('span').waitFor();
          assert.equal(await buttons.count(), count);
          assert.equal(await buttons.locator('span').count(), count);
          const first = await buttons.allTextContents();
          await p.waitForTimeout(1550);
          assert.notDeepEqual(first, await buttons.allTextContents());
          for (const [width, height] of [
            [1366, 640],
            [1440, 900],
            [1280, 520],
            [1024, 600],
            [360, 800],
            [320, 568],
            [768, 1024],
          ]) {
            await p.setViewportSize({ width, height });
            await p.waitForTimeout(180);
            const size = await p
              .locator('dialog')
              .evaluate((d) =>
                [d, ...d.querySelectorAll('.cwr-thermal,.cwr-electric')].map(
                  (e) => [
                    e.scrollWidth - e.clientWidth,
                    e.scrollHeight - e.clientHeight,
                  ],
                ),
              );
            if ([1366, 360, 1280].includes(width))
              await p.screenshot({ path: dir + view + '-' + width + '.png' });
            console.log(view, width, size);
            results.push({ view, width, height, size });
            if (width === 360 && view === 'mfm') {
              for (const feeder of await p
                .locator('.cwr-electric nav button')
                .all()) {
                await feeder.click();
                assert.equal(await p.locator('.cwr-value:visible').count(), 16);
              }
            }
          }
          await p.setViewportSize({ width: 1366, height: 640 });
        }
        fs.writeFileSync(
          dir + 'results.json',
          JSON.stringify(results, null, 2),
        );
        await cell(temp).click();
        await p.locator('dialog').waitFor({ state: 'hidden' });
        assert.ok(
          results.every((r) =>
            r.size.every(([x, y]) => x <= 1 && (r.width <= 960 || y <= 1)),
          ),
        );
      } finally {
        await stack.close();
      }
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
