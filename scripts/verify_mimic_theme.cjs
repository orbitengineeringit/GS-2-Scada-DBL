const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const output = path.resolve(__dirname, '../test-results/mimic-theme');
const oht = '.oht-mimic-fit [role=region]';
const intake = '.intake-viewport';
async function verify(page, width, station, mode, stage = 'fit') {
  const tank = station.startsWith('OHT');
  const scene = page.locator(tank ? oht : intake);
  await scene.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const dark = mode === 'dark';
  assert.equal(await page.locator('html.dark').count(), Number(dark));
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  if (tank) {
    assert.equal(
      await scene.locator('img[src*="mimic_base"]').count(),
      Number(!dark),
    );
    if (dark) {
      assert.equal(
        await scene.locator('[data-oht-zoom="ft"]').count(),
        Number(station !== 'OHT-03'),
      );
      for (const piece of ['tower', 'pipes', 'cl', 'cage', 'ladder'])
        assert.equal(
          await scene.locator('[data-oht-zoom="' + piece + '"]').count(),
          1,
          piece,
        );
      assert.ok(
        await scene
          .locator('h1')
          .evaluate(
            (el) => parseInt(getComputedStyle(el).color.slice(4)) > 210,
          ),
      );
    }
  } else {
    const shades = scene.locator('.intake-night');
    assert.ok((await shades.count()) >= 2);
    assert.equal(await shades.first().isVisible(), dark);
  }
  const name = station + '-' + width + '-' + mode + '-' + stage;
  await page.screenshot({ path: path.join(output, name + '.png') });
  console.log('Checked', name);
}

(async () => {
  const prefix = 'qa/mimic-theme';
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
  let browser;
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    const errors = [];
    const fast = process.argv.includes('--quick');
    for (const width of fast ? [1440] : [1440, 360, 768, 720]) {
      const mobile = width === 360 || width === 768;
      const p = await browser.newPage({
        viewport: {
          width,
          height: width === 720 ? 450 : width === 360 ? 800 : 900,
        },
        hasTouch: mobile,
        isMobile: mobile,
        deviceScaleFactor: width === 720 ? 2 : 1,
      });
      p.setDefaultTimeout(9500);
      p.on('pageerror', (e) => errors.push(e.message));
      await login(p, s.origin);
      const button = (name) => p.getByRole('button', { name, exact: true });
      async function toggle(theme) {
        const control = button('Switch to ' + theme + ' theme');
        await control.focus();
        await p.keyboard.press('Enter');
        await p.locator('html.' + theme).waitFor();
        await p.evaluate(async () => {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          await Promise.allSettled(
            document
              .getAnimations()
              .filter((a) => a instanceof CSSTransition)
              .map((a) => a.finished),
          );
        });
        await p.evaluate(() => document.activeElement?.blur());
      }
      for (const station of ['OHT-01', 'intake']) {
        const tank = station !== 'intake';
        await p.goto(s.origin + (tank ? '/oht/' + station : '/intake'));
        await p.locator(tank ? oht : intake).waitFor();
        await toggle('dark');
        await verify(p, width, station, 'dark');
        await button(tank ? 'Expand mimic' : 'Expand process view').click();
        await button(
          tank ? 'Exit expanded mimic' : 'Exit expanded view',
        ).waitFor();
        await verify(p, width, station, 'dark', 'expanded');
        const field = p.getByLabel('Zoom percentage', { exact: true });
        await field.fill('300');
        await field.press('Enter');
        assert.equal(await field.inputValue(), '300');
        await verify(p, width, station, 'dark', 'zoom');
        await button(
          tank ? 'Exit expanded mimic' : 'Exit expanded view',
        ).click();
        if (tank) {
          if (width === 1440 && !fast) {
            for (let i = 1; i <= 12; i++) {
              const id = 'OHT-' + String(i).padStart(2, '0');
              await p
                .locator('.oht-station-links button[title^="' + id + '"]')
                .click();
              await p.waitForURL('**/oht/' + id);
              await p.locator(oht + ' [data-oht-zoom="tower"]').waitFor();
              assert.equal(
                await p.locator(oht + ' [data-oht-zoom="ft"]').count(),
                Number(i !== 3),
              );
              assert.equal(
                await p.locator(oht + ' img[src*="mimic_base"]').count(),
                0,
              );
            }
            console.log('12 dark station mimics checked');
          }
          await p.goto(s.origin + '/oht/OHT-03');
          await verify(p, width, 'OHT-03', 'dark');
          await p.goto(s.origin + '/oht/OHT-01');
          await p.locator(oht).waitFor();
        } else {
          await p.reload();
          await p.locator(intake).waitFor();
          const pump = p
            .locator(
              '.intake-pump-links button:visible, .intake-viewport button[data-intake-signal="p01_run"]:visible',
            )
            .first();
          if (width !== 720) {
            await pump.click();
            await p.locator('dialog[open] .intake-night').first().waitFor();
            await p.screenshot({
              path: path.join(output, station + '-' + width + '-detail.png'),
            });
            await button('Close instrument details').click();
          }
        }
        await toggle('light');
        await verify(p, width, station, 'light');
      }
      await p.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await s.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
