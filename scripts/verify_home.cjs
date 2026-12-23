const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function main() {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    for (const demo of [true, false]) {
      const stack = await launchStack(300, {
        env: demo
          ? {
              MQTT_INTAKE_TOPIC: undefined,
              INTAKE_TAG_MAP: undefined,
              ENABLE_DEMO_SIMULATOR: String(demo),
              SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
            }
          : {},
      });
      try {
        const p = await browser.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('response', (r) => {
          if (r.request().resourceType() === 'image' && !r.ok())
            errors.push(r.url());
        });
        await login(p, stack.origin);
        await p.goto(stack.origin + '/dashboard');
        await p.locator('.network-card').first().waitFor();
        await p.evaluate(async () => {
          const pictures = document.querySelectorAll(
            '.network-hero, .network-picture',
          );
          if (pictures.length !== 5)
            throw new Error('Expected five network scenes');
          const backgrounds = new Set();
          for (const el of pictures) {
            const css = getComputedStyle(el);
            const url = css.backgroundImage.match(/url\("([^"]+)"\)/)?.[1];
            if (!url) throw new Error('Missing dashboard artwork');
            backgrounds.add(url + css.backgroundPosition);
            const image = new Image();
            image.src = url;
            await image.decode();
          }
          if (backgrounds.size !== 5)
            throw new Error('Duplicate network scenes');
        });
        await p.waitForTimeout(1550);
        assert.deepEqual(
          await p
            .locator('.network-card')
            .evaluateAll((a) => a.map((n) => n.pathname)),
          ['/intake', '/wtp', '/ips/IPS-01', '/oht'],
        );
        console.log(await p.locator('.network-state').allTextContents());
        if (demo)
          assert.equal(
            await p
              .locator('.network-card:nth-child(-n+3) .network-state')
              .filter({ hasText: 'DEMO' })
              .count(),
            3,
          );
        else
          assert.equal(
            await p.locator('.network-card dd').first().textContent(),
            '—',
          );
        for (const width of demo
          ? [1440, 1280, 1051, 1024, 768, 375, 360, 320]
          : [1366]) {
          await p.setViewportSize({ width, height: width > 800 ? 820 : 880 });
          await p.waitForTimeout(170);
          const overflow = await p.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          );
          console.log(width, overflow);
          if ([1440, 360, 1366, 320].includes(width))
            await p.screenshot({
              path: 'docs/evidence/home-' + width + '.png',
            });
          if (width === 360) {
            await p.setViewportSize({ width, height: 1100 });
            await p.screenshot({
              path: 'docs/evidence/home-mobile-overview.png',
            });
          }
          assert.ok(overflow <= 1);
        }
        if (demo) {
          await p.getByLabel('Switch to dark theme').click();
          for (const width of [360, 1440]) {
            await p.setViewportSize({ width, height: 840 });
            await p.waitForTimeout(350);
            await p.screenshot({
              path: 'docs/evidence/home-dark-' + width + '.png',
            });
          }
        }
        assert.deepEqual(errors, []);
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
