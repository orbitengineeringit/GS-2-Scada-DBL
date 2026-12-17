const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const {
  IPS_STATION_IDS,
  ipsStationSignals,
} = require('../packages/contracts/dist/index.js');
async function main() {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  const deviceId = 'IPS-01',
    topic = 'local-acceptance/ips/IPS-01/telemetry';
  const stack = await launchStack(300, {
    deviceId,
    topic,
    tagPrefix: '',
    env: { MQTT_IPS01_TOPIC: topic, IPS01_TAG_MAP: 'contract-ids' },
  });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(8000);
    await login(p, stack.origin);
    await p.goto(stack.origin + '/ips/' + deviceId);
    const nav = p.locator('.ips-assets'),
      links = nav.locator('a'),
      search = p.getByPlaceholder('Search');
    await search.waitFor();
    assert.deepEqual(
      await links.evaluateAll((nodes) => nodes.map((a) => a.pathname)),
      IPS_STATION_IDS.map((id) => '/ips/' + id),
    );
    const live = p.locator('.ips-filter button').last();
    await live.filter({ hasText: 'Live Only (0)' }).click();
    await nav.getByText('No IPS stations currently live').waitFor();
    stack.fixture.publish(
      Object.fromEntries(
        ipsStationSignals(deviceId).map((id) => [
          id,
          /_(run|trip)$/.test(id) ? false : 0,
        ]),
      ),
    );
    await live.filter({ hasText: 'Live Only (1)' }).waitFor();
    assert.equal(await links.count(), 1);
    await p.locator('.ips-filter button').first().click();
    for (const [width, height] of [
      [1536, 728],
      [1280, 640],
      [1024, 720],
      [901, 650],
      [360, 800],
      [320, 640],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(300);
      const sizes = await p.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect();
        const n = document.querySelector('.ips-assets');
        return [
          document.documentElement.scrollWidth - innerWidth,
          n.scrollWidth - n.clientWidth,
          rect('.ips-panel').bottom - innerHeight,
          rect('.ips-tabs').top - rect('.ips-assets').bottom,
        ];
      });
      console.log(width, sizes);
      if ([1536, 360].includes(width))
        await p.screenshot({
          path: 'docs/evidence/ips/switcher-' + width + '.png',
        });
      assert.ok(
        sizes[0] <= 1 &&
          sizes[3] >= 8 &&
          (width <= 900 || (sizes[1] <= 1 && sizes[2] <= 1)),
      );
    }
    await search.fill('OHT');
    assert.equal(await links.count(), 0);
    for (const term of ['IPS-7.1', 'IPS-07.1', 'ips 7.1']) {
      await search.fill(term);
      assert.equal(await links.count(), 1);
    }
    await links.first().click();
    await p.locator('[data-ips-id="IPS-07.1"]').waitFor();
    await p.goto(stack.origin + '/oht/OHT-01');
    await p.locator('#detail-oht-filter-input[placeholder="Search"]').waitFor();
    assert.equal(
      await p.locator('.oht-station-links a[href^="/ips"]').count(),
      0,
    );
    console.log('PASS');
  } finally {
    await stack.close();
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
