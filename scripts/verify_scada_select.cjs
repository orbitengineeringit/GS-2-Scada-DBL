const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function run() {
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

    const snap = async (name) => {
      await p.screenshot({
        animations: 'disabled',
        path: 'docs/evidence/dashboard/' + name + '.png',
      });
    };

    const list = p.locator('.scada-list');
    const menu = p.locator('.scada-options');
    async function fit(page) {
      const bounds = await page.locator('.scada-options').boundingBox();
      const { width, height } = page.viewportSize();
      assert.ok(
        bounds &&
          bounds.x >= 0 &&
          bounds.y >= 0 &&
          bounds.x + bounds.width <= width + 1 &&
          bounds.y + bounds.height <= height + 1,
        JSON.stringify({ width, height, bounds }),
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        'overflow ' + page.url() + ' ' + width,
      );
    }
    async function open(loc) {
      await p.locator(loc).first().click();
      await list.waitFor();
      await fit(p);
    }
    await p.goto(stack.origin + '/history?plant=ips&station=IPS-03');
    const signal = 'select[aria-label="Signal"]';
    await open(signal);
    await snap('select-ips');
    await p.keyboard.type('_flow');
    assert.equal(await list.getByRole('option').count(), 3);
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    assert.equal(await p.locator(signal).inputValue(), 'p02_flow_m3h');
    await open(signal);
    await p.keyboard.press('Escape');
    assert.equal(await p.locator(signal).inputValue(), 'p02_flow_m3h');
    await open('#history-interval');
    await p.locator('h1').first().click();
    await menu.waitFor({ state: 'hidden' });
    await open('main label select');
    await list.getByText('IPS-4', { exact: true }).click();
    await p.waitForURL(/station=IPS-04/);
    await p.locator('#history-interval').click();
    await list.getByText('1-Hour Rollups', { exact: true }).click();
    assert.equal(await p.locator('#history-interval').inputValue(), '1h');
    await p.goto(stack.origin + '/history?plant=wtp');
    await open(signal);
    await p.keyboard.type('winding');
    assert.equal(await list.getByRole('option').count(), 4);
    await snap('select-wtp');
    await p.keyboard.press('Escape');
    await p.getByRole('button', { name: 'Switch to dark theme' }).click();
    await open(signal);
    await snap('select-dark');
    await p.keyboard.press('Escape');
    for (const [path, loc] of [
      ['/dashboard', '#dash-level-range'],
      ['/wtp', '.wtp-plant select'],
      ['/oht', 'select[aria-label=Status]'],
      ['/history', '#history-interval'],
      ['/alarms?plant=wtp', '.trip-area select'],
      ['/trends?plant=intake', signal],
    ]) {
      await p.goto(stack.origin + path);
      await open(loc);
      if (path === '/oht') {
        await list.getByText('Status · Live', { exact: true }).click();
        assert.equal(await p.locator(loc).inputValue(), 'Live');
        await snap('select-grid');
      } else await p.keyboard.press('Escape');
    }
    await p.goto(stack.origin + '/oht/OHT-01?tab=history');
    const date = '#history-interval';
    await p.locator(date).waitFor();
    await open(date);
    await snap('select-oht-date');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    assert.equal(await p.locator(date).inputValue(), '1m');
    await p.locator(date).press('Space');
    await list.waitFor();
    await p.keyboard.press('Escape');
    assert.equal(await p.locator(date).inputValue(), '1m');
    const phone = await browser.newPage({
      viewport: { width: 360, height: 800 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    await login(phone, stack.origin);
    phone.setDefaultTimeout(5000);
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.goto(stack.origin + '/history?plant=ips&station=IPS-03');
    for (const width of [360, 320, 375, 768, 1024]) {
      await phone.setViewportSize({ width, height: width === 768 ? 415 : 800 });
      await phone.locator(signal).tap();
      await phone.locator('.scada-options').waitFor();
      await fit(phone);
      if (width === 360)
        await phone.screenshot({
          path: 'docs/evidence/dashboard/select-360.png',
        });
      await phone.locator('.scada-search input').fill('Pump 01');
      await phone
        .locator('.scada-list')
        .getByRole('option', { name: 'Pump 01', exact: true })
        .tap();
      assert.equal(await phone.locator(signal).inputValue(), 'p01_run');
    }
    assert.deepEqual(errors, []);
    console.log(
      'SCADA selects passed mouse, keyboard, search, outside dismiss, touch, dark theme and viewport checks',
    );
  } finally {
    await stack.close();
    await browser?.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
