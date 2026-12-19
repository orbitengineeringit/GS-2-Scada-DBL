const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function main() {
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
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await login(p, stack.origin);
    const nav = p.locator('.app-primary-nav');
    const shot = (name) =>
      p.screenshot({ path: 'docs/evidence/nav-' + name + '.png' });
    const fits = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        p.url(),
      );
    let baseline;
    for (const path of [
      'dashboard',
      'intake',
      'wtp',
      'ips/IPS-04',
      'oht',
      'history',
      'alarms',
    ]) {
      await p.goto(stack.origin + '/' + path);
      await nav
        .locator('a[aria-current="page"]')
        .waitFor({ state: 'attached' });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(350);
      const shape = await nav
        .locator('a')
        .evaluateAll((links) =>
          links.map((a) => [
            a.pathname.replace(/^\/ips\/IPS-[\d.]+$/, '/ips'),
            Math.round(a.getBoundingClientRect().x),
            a.offsetHeight,
          ]),
        );
      assert.equal(shape.length, 7);
      console.log(
        path,
        shape.map((a) => a[1]),
      );
      baseline ??= shape;
      assert.deepEqual(shape, baseline);
      await fits();
      if (['intake', 'wtp'].includes(path)) await shot(path);
    }
    await p.goto(stack.origin + '/history');
    const select = (name) =>
      p
        .getByRole('group', { name: 'Report source' })
        .getByText(name, { exact: true })
        .click();
    for (const plant of ['Intake', 'WTP', 'IPS']) {
      await select(plant);
      if (plant === 'IPS') {
        const station = p.getByLabel('Station', { exact: true });
        await station.waitFor({ state: 'attached' });
        assert.equal(await station.locator('option').count(), 10);
        await station.selectOption('IPS-04');
      }
      const signal = p.getByLabel('Signal', { exact: true });
      await signal.waitFor({ state: 'attached' });
      console.log(plant, await signal.locator('option').count());
      await fits();
    }
    await p.reload();
    await p
      .getByLabel('Signal', { exact: true })
      .waitFor({ state: 'attached' });
    assert.equal(
      await p.getByLabel('Station', { exact: true }).inputValue(),
      'IPS-04',
    );
    for (const width of [360, 320]) {
      await p.setViewportSize({ width, height: 740 });
      for (const name of ['WTP', 'Intake', 'IPS', 'OHTs']) {
        await select(name);
        await (
          name === 'OHTs'
            ? p.locator('#history-interval')
            : p.locator('.process-report')
        ).waitFor({ state: 'attached' });
        await fits();
        if (width === 360) await shot(name + '-mobile');
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS');
  } finally {
    await browser.close();
    await stack.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
