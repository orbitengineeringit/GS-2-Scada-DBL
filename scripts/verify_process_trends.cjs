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

    const snap = async (name) => {
      await p.screenshot({
        animations: 'disabled',
        fullPage: true,
        path: 'docs/evidence/dashboard/' + name + '.png',
      });
    };

    const view = p.locator('.process-trends');
    const buttons = view
      .getByRole('group', { name: 'Compare signals' })
      .getByRole('button');
    const button = (name) => view.getByRole('button', { name, exact: true });
    const counts = view.locator('[data-count]');
    async function checkWidths(label, capture = false) {
      for (const width of [320, 360, 375, 768, 1024, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        await p.waitForTimeout(180);
        const overflow = await p.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        assert.ok(
          overflow <= 1,
          label + ' overflow ' + overflow + ' at ' + width,
        );
        if (capture && (width === 360 || width === 1440))
          await snap('trends-' + label + '-' + width);
      }
    }
    if (process.env.INTAKE_UNKNOWN) {
      await p.goto(stack.origin + '/trends?plant=intake');
      await view.getByText(/No valid samples/).waitFor();
      stack.fixture.publish({
        flow_m3h: 0,
        p01_flow_m3h: 0,
        p02_flow_m3h: 0,
        p03_flow_m3h: 0,
        p04_flow_m3h: 0,
      });
      await button('Compare Live (5)').click();
      await view.getByText('0 m³/h', { exact: true }).first().waitFor();
      assert.equal(await counts.count(), 5);
      await button('Pause').click();
      stack.fixture.publish({ flow_m3h: 12.34 });
      await p.waitForTimeout(800);
      assert.equal(
        await view.getByText('12.34 m³/h', { exact: true }).count(),
        0,
      );
      await button('Resume').click();
      await view.getByText('12.34 m³/h', { exact: true }).waitFor();
      await p.goto(stack.origin + '/trends?plant=wtp');
      await view.getByText(/No valid samples/).waitFor();
      assert.equal(await counts.first().textContent(), '0 pts');
      assert.deepEqual(errors, []);
      console.log(
        'PASS loopback zero, live comparison, paused sample, resume, unmapped WTP',
      );
      return;
    }
    for (const plant of ['intake', 'wtp', 'ips']) {
      console.log(plant);
      const api = plant === 'ips' ? 'ips/IPS-04' : plant;
      await p.goto(
        stack.origin +
          '/trends?plant=' +
          plant +
          (plant === 'ips' ? '&station=IPS-04' : ''),
      );
      await view.getByRole('heading', { level: 1 }).waitFor();
      await view
        .locator('[data-count]:not([data-count="0"])')
        .first()
        .waitFor();
      await buttons.nth(1).click();
      await buttons.nth(2).click();
      assert.equal(await counts.count(), 3);
      await p.waitForTimeout(2100);
      await view.locator('canvas').first().waitFor();
      await button('Pause').click();
      const frozen = await counts.allTextContents();
      await p.waitForTimeout(1300);
      assert.deepEqual(await counts.allTextContents(), frozen);
      await button('Resume').click();
      await checkWidths(plant, true);
      const response = p.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/' + api + '/history?') &&
          new URL(r.url()).searchParams.get('signals')?.split(',').length === 3,
      );
      await button('Historical').click();
      assert.equal((await response).status(), 200);
      await view.getByLabel('Resolution').selectOption('raw');
      await view
        .locator('[data-count]:not([data-count="0"])')
        .first()
        .waitFor();
      await button('7d').click();
      await button('Custom').click();
      const dates = view.locator('input[type=date]');
      await dates.first().fill('2025-01-01');
      await view.getByText(/Select a valid IST/).waitFor();
      await button('Live').click();
      await view
        .getByRole('button', {
          name: /^(Pump \/ Motor State \(ON \/ OFF\)|Run feedback)$/,
        })
        .click();
      await view.getByRole('searchbox').fill('no matches');
      await button('Show all').click();
      if (plant === 'wtp') {
        for (let i = 1; i <= 6; i++) await buttons.nth(i).click();
        await view.getByText(/Compare up to six/).waitFor();
        assert.equal(await counts.count(), 6);
        await view
          .getByLabel('Signal', { exact: true })
          .selectOption('filter16_flow_m3h');
        assert.equal(await buttons.count(), 16);
        await view
          .getByLabel('Signal', { exact: true })
          .selectOption('cwr_mfm_pump1_voltage_ry_v');
        await view.getByRole('heading', { name: /Voltage/ }).waitFor();
        await p.getByRole('button', { name: 'Switch to dark theme' }).click();
        await checkWidths('wtp-voltage', true);
        await p.getByRole('button', { name: 'Switch to light theme' }).click();
      }
      if (plant === 'ips') {
        await p
          .getByRole('combobox', { name: 'Station' })
          .selectOption('IPS-07.1');
        await view.getByRole('heading', { name: 'IPS-7.1 Trends' }).waitFor();
        assert.equal(await buttons.count(), 3);
        assert.equal(await counts.count(), 1);
      }
      await p.goto(stack.origin + '/' + api);
      await p
        .locator('.wtp-panels,.ips-tabs,nav[aria-label="Intake views"]')
        .first()
        .getByRole('button', { name: /Trends/ })
        .click();
      await view.getByRole('heading', { level: 1 }).waitFor();
      await checkWidths(plant + '-embedded');
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS process trends, comparison, pause, IST ranges, scoped station and embedded layouts',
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
