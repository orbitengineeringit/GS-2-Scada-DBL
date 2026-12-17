const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function run() {
  const stack = await launchStack(300, {
    env: process.env.INTAKE_UNKNOWN
      ? {}
      : {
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
    const p = await browser.newPage({
      viewport: { width: 1536, height: 729 },
      deviceScaleFactor: 1,
    });
    await login(p, stack.origin);
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('response', (r) => {
      if (r.url().includes('/history?') && r.status() >= 400)
        errors.push(r.status() + ' ' + r.url());
    });
    await p.goto(stack.origin + '/dashboard');
    const group = p.getByRole('group', { name: 'Dashboard overview' });
    await group.waitFor();
    for (const width of [1440, 360, 320]) {
      await p.setViewportSize({ width, height: 900 });
      for (const name of ['Intake', 'WTP', 'IPS', 'OHTs']) {
        await group.getByRole('button', { name, exact: true }).click();
        if (name === 'OHTs') {
          await p.getByText('OHT Overview', { exact: true }).waitFor();
          continue;
        }
        if (name === 'IPS') {
          const select = p.getByLabel('IPS station', { exact: true });
          assert.equal(await select.locator('option').count(), 10);
          await select.selectOption('IPS-07.1');
          await p.locator('a[href="/ips/IPS-07.1"]').first().waitFor();
        }
        await p.locator('.plant-chart select').first().selectOption('1');
        await p.waitForTimeout(500);
        if (!process.env.INTAKE_UNKNOWN && width === 1440) {
          await p.waitForFunction(
            () =>
              document.querySelectorAll('.plant-chart:first-child circle')
                .length >= 3,
          );
        }
        assert.equal(await p.locator('.plant-values strong').count(), 5);
        assert.equal(await p.locator('.plant-chart').count(), 4);
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        const mode = process.env.INTAKE_UNKNOWN ? 'empty' : 'demo';
        const values = await p
          .locator('.plant-values strong')
          .allTextContents();
        console.log(mode, width, name, values);
        if (mode === 'empty') assert.equal(values[0], '—');
        await group.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        if (width === 1440) await p.evaluate(() => window.scrollBy(0, 280));
        else await p.evaluate(() => window.scrollTo(0, 0));
        if (width !== 320)
          await p.screenshot({
            path:
              'docs/evidence/dashboard/' + mode + '-' + name + width + '.png',
            fullPage: width === 360,
          });
      }
    }
    if (process.env.INTAKE_UNKNOWN) {
      await group.getByRole('button', { name: 'Intake', exact: true }).click();
      stack.fixture.publish({ well_level_pct: 0, flow_m3h: 0, pt01_bar: 0 });
      await p.getByText('0 %', { exact: true }).first().waitFor();
      assert.equal(
        await p.locator('.plant-values strong').nth(1).textContent(),
        '0 m³/h',
      );
      stack.fixture.publish({ well_level_pct: 75, flow_m3h: -12.5 });
      await p.waitForFunction(
        () =>
          document.querySelector('.plant-values strong').textContent === '75 %',
      );
      assert.equal(
        await p.locator('.plant-values strong').nth(1).textContent(),
        '-12.5 m³/h',
      );
      stack.fixture.publish({ flow_m3h: { value: 55, quality: 'bad' } });
      await p.waitForFunction(
        () =>
          document.querySelectorAll('.plant-values strong')[1].textContent ===
          '—',
      );
      await p.locator('.plant-chart select').first().selectOption('6');
      await p.locator('.plant-chart:first-child circle').first().waitFor();
      console.log('MQTT zero, reverse, bad quality and history reload passed');
    }
    assert.deepEqual(errors, []);
  } finally {
    await stack.close();
    await browser?.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
