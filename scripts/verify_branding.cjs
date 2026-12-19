const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const prefix = 'qa/branding';
  const s = await launchStack(300, {
    topic: prefix + '/demo/+/telemetry',
    env: {
      MQTT_TOPIC_PREFIX: prefix,
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
    },
  });
  const b = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  const errors = [];
  try {
    for (const width of [1440, 360, 320, 375, 640, 768, 1024, 1280, 1366]) {
      const mobile = width < 768;
      const p = await b.newPage({
        viewport: { width, height: mobile ? 800 : 900 },
        hasTouch: mobile,
        isMobile: mobile,
      });
      p.setDefaultTimeout(12000);
      p.on('request', (r) => {
        if (r.url().includes('/api/v1/trends')) errors.push(r.url());
      });
      p.on('pageerror', (e) => errors.push(e.message));
      await login(p, s.origin);
      const routes = ['/dashboard'];
      if ([1440, 360].includes(width))
        routes.push(
          '/intake?tab=trends',
          '/wtp?tab=trends',
          '/ips/IPS-07.1?tab=trends',
          '/oht/OHT-02?tab=trends',
          '/oht',
          '/history',
          '/alarms',
          '/trends',
        );
      for (const route of routes) {
        await p.goto(s.origin + route);
        await p.locator('.orbit-credit img').waitFor();
        if (route.includes('?tab')) {
          await p.locator('nav.detail-views button').first().waitFor();
          assert.equal(await p.locator('nav.detail-views button').count(), 3);
          assert.equal(
            await p
              .locator('nav.detail-views button')
              .first()
              .getAttribute('aria-pressed'),
            'true',
          );
        }
        if (route === '/trends') await p.waitForURL('**/dashboard*');
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(350);
        const check = await p.evaluate(() => {
          const row = document.querySelector('.app-header-row');
          const credit = row.querySelector('.orbit-credit');
          return [
            document.documentElement.scrollWidth - innerWidth,
            row.scrollWidth - row.clientWidth,
            credit.textContent.trim(),
            credit.getBoundingClientRect().bottom <=
              row.getBoundingClientRect().bottom + 1 &&
              credit.querySelector('img').naturalWidth,
            document.querySelectorAll('a[href*="trends"]').length,
            /\btrends?\b/i.test(document.body.innerText),
          ];
        });
        console.log(width, route, JSON.stringify(check));
        if (
          check[0] > 1 ||
          check[1] > 1 ||
          check[2] !== 'Powered By Orbit Engineering Solutions' ||
          !check[3] ||
          check[4] ||
          check[5]
        )
          errors.push([width, route, check]);
        if (route === '/dashboard')
          await p.screenshot({
            path: path.resolve(
              __dirname,
              '../test-results/branding',
              width + '.png',
            ),
          });
      }
      await p.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
    await s.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
