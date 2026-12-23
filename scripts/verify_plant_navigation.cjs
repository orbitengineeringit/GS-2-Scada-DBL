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
        path: 'docs/evidence/dashboard/' + name + '.png',
      });
    };
    const requests = [];
    p.on('request', (r) => {
      if (r.url().includes('/api/v1/'))
        requests.push(new URL(r.url()).pathname);
    });
    const heading = p.locator(
      '.intake-records h2,.process-report h1,.process-alarms h1',
    );
    const nav = async (page) => {
      const selector =
        p.viewportSize().width < 768
          ? 'Mobile bottom navigation'
          : 'Primary navigation';
      await p
        .locator('nav[aria-label="' + selector + '"] a[href^="/' + page + '"]')
        .click();
    };
    const checkFit = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        p.url() + ' overflow ' + p.viewportSize().width,
      );
    const selectPlant = async (name) =>
      p
        .locator('main [role=group]')
        .first()
        .getByRole('button', { name, exact: true })
        .click();
    if (process.env.INTAKE_UNKNOWN) {
      await p.goto(stack.origin + '/intake');
      await nav('alarms');
      await heading.waitFor();
      stack.fixture.publish({ p03_run: false, p03_trip: true, flow_m3h: 0 });
      const trip = p.locator('.trip-list [data-alert=true]');
      await trip.waitFor();
      await trip.click();
      await p.locator('.process-alarms summary').click();
      await p
        .locator('.intake-records button')
        .filter({ hasText: 'Refresh' })
        .click();
      await p
        .locator('.intake-record-table')
        .getByText(/^(Trip asserted|TRIP)$/)
        .first()
        .waitFor();
      assert.equal(
        await p.getByLabel('Equipment', { exact: true }).inputValue(),
        'p03_trip',
      );
      await snap('intake-trip');
      const tripCsv = p.waitForEvent('download');
      await p.getByRole('button', { name: 'Export CSV' }).click();
      const tripFile = await tripCsv;
      assert.equal(tripFile.suggestedFilename(), 'intake-trips.csv');
      const tripLines = require('fs')
        .readFileSync(await tripFile.path(), 'utf8')
        .trim()
        .split('\n');
      assert.ok(!tripLines[0].includes('Quality'));
      const trips = tripLines.slice(1);
      assert.ok(
        trips.length &&
          trips.every((r) => r.includes(',Pump 03 Trip,TRIP,raw,RTU,INTAKE')),
      );

      stack.fixture.publish({ p03_run: true, p03_trip: true });
      await p.getByText('CONFLICT', { exact: true }).waitFor();
      stack.fixture.publish({ p03_trip: { value: true, quality: 'bad' } });
      await trip.waitFor({ state: 'hidden' });
      await selectPlant('WTP');
      await p.getByText(/Trip feedback has not been configured/).waitFor();
      assert.equal(await trip.count(), 0);
      await nav('history');
      await selectPlant('Intake');
      await p.getByLabel('Signal', { exact: true }).selectOption('flow_m3h');
      await p.locator('.report-grid tbody td').filter({hasText:/^0$/}).first().waitFor();
      console.log(
        'MQTT asserted, filtered history, conflict, bad quality, unmapped and valid zero passed',
      );
    } else {
      await p.goto(stack.origin + '/ips/IPS-04');
      await p.locator('.ips-tabs').waitFor();
      await p.locator('.ips-tabs button').last().click();
      await heading.waitFor();
      assert.equal(await p.locator('.trip-list button').count(), 5);
      await nav('history');
      await heading.waitFor();
      assert.match(await heading.innerText(), /IPS-4/);
      const station = p
        .locator('main label')
        .filter({ hasText: 'Station' })
        .locator('select')
        .first();
      await station.selectOption('IPS-07.1');
      await heading.filter({ hasText: 'IPS-7.1' }).waitFor();
      const signal = p.getByLabel('Signal', { exact: true });
      assert.equal(await signal.locator('option[value=p05_trip]').count(), 0);
      await signal.selectOption('flow_m3h');
      await p.getByLabel('Refresh historical records').click();
      await p.locator('.process-report tbody tr').first().waitFor();
      await p.getByRole('button', { name: /Full Historical/ }).click();
      await p.getByRole('button', { name: 'CSV', exact: true }).click();
      const csv = p.waitForEvent('download');
      await p.getByRole('button', { name: 'Generate & Download' }).click();
      const file = await csv;
      assert.match(file.suggestedFilename(), /^ips-IPS-07.1-demo-history/);
      const csvLines = require('fs')
        .readFileSync(await file.path(), 'utf8')
        .trim()
        .split('\n');
      assert.ok(!csvLines[0].includes('Quality'));
      const rows = csvLines.slice(1);
      assert.ok(
        rows.length &&
          csvLines[0].includes('Flow (m³/h)') &&
          rows.every((r) => r.includes(',IPS-07.1,DEMO / SIMULATION')),
      );
      await snap('ips-report');
      await nav('alarms');
      await heading.filter({ hasText: 'IPS-7.1' }).waitFor();
      assert.equal(await p.locator('.trip-list button').count(), 2);
      await nav('dashboard');
      await p.locator('.plant-values').waitFor();
      assert.equal(
        await p.getByLabel('IPS station', { exact: true }).inputValue(),
        'IPS-07.1',
      );
      await nav('history');
      await selectPlant('WTP');
      await signal.selectOption('inlet_flow_m3h');
      await p.locator('.process-report tbody tr').first().waitFor();
      assert.ok((await signal.locator('optgroup').count()) > 6);
      await snap('wtp-report');
      await p.getByRole('button',{name:'Filters',exact:true}).click();
      await p.getByRole('button', { name: /^custom$/i }).click();
      await p.locator('input[type=date]').first().fill('2000-01-01');
      await p.getByText(/valid range/).waitFor();
      await p.keyboard.press('Escape');
      await nav('alarms');
      await heading.filter({ hasText: 'WTP' }).waitFor();
      await snap('wtp-alarms');
      await p.locator('.trip-area select').selectOption('Chemical house');
      await p.getByText(/Show all .* signals/).click();
      assert.ok((await p.locator('.trip-list button').count()) > 6);
      await p.locator('.trip-area select').selectOption('');

      await selectPlant('Intake');
      await heading.filter({ hasText: 'Intake' }).waitFor();
      assert.equal(await p.locator('.trip-list button').count(), 4);
      assert.ok(
        !requests.some((path) =>
          /^\/api\/v1\/(history|alarms|trends)(\/|$)/.test(path),
        ),
        JSON.stringify(requests.slice(-20)),
      );
      await selectPlant('OHTs');
      await p.getByText('Acknowledge All', { exact: true }).first().waitFor();
      assert.equal(await heading.count(), 0);
      await nav('history');
      await p.locator('[aria-label="Report source"]').waitFor();
      assert.equal(await heading.count(), 0);
      await selectPlant('IPS');
      assert.equal(await station.inputValue(), 'IPS-07.1');
      const stations = await station
        .locator('option')
        .evaluateAll((opts) => opts.map((o) => o.value));
      assert.equal(stations.length, 10);
      for (const id of stations) {
        await station.selectOption(id);
        await heading.filter({ hasText: id.replace('-0', '-') }).waitFor();
        const count =
          id === 'IPS-04'
            ? 5
            : ['IPS-01', 'IPS-03', 'IPS-06', 'IPS-08'].includes(id)
              ? 3
              : 2;
        assert.equal(
          await signal.locator('option[value$="_trip"]').count(),
          count,
        );
        assert.ok(requests.includes('/api/v1/ips/' + id + '/history'));
      }
      await station.selectOption('IPS-04');
      for (const width of [320, 360, 375, 768, 1024, 1440]) {
        await p.setViewportSize({ width, height: 850 });
        await checkFit();
        if (width === 360) {
          await snap('ips-report360');
          await nav('alarms');
          await heading.filter({ hasText: 'IPS-4' }).waitFor();
          await checkFit();
          await snap('ips-alarms360');
          await nav('history');
          await heading.waitFor();
        }
      }
      for (const path of ['/wtp', '/ips/IPS-04', '/intake']) {
        await p.goto(stack.origin + path);
        const tabs = p
          .locator('.wtp-panels,.ips-tabs,nav[aria-label="Intake views"]')
          .first();
        await tabs.waitFor();
        await tabs.getByRole('button', { name: 'Alarms', exact: true }).click();
        await heading.waitFor();
        for (const width of [320, 360, 375, 768, 1024, 1280, 1440, 1672]) {
          await p.setViewportSize({ width, height: 840 });
          await checkFit();
          if (width === 360 || width === 1440)
            await snap(path.split('/')[1] + '-embedded' + width);
        }
      }
      await p.goto(stack.origin + '/history?plant=wtp');
      await heading.waitFor();
      await p.getByRole('button', { name: 'Switch to dark theme' }).click();
      await p.setViewportSize({ width: 360, height: 850 });
      await signal.selectOption('inlet_flow_m3h');
      await p.locator('.process-report tbody tr').first().waitFor();
      await checkFit();
      await snap('wtp-report-dark360');
      await nav('alarms');
      await heading.filter({ hasText: 'WTP' }).waitFor();
      await p.setViewportSize({ width: 1440, height: 900 });
      await checkFit();
      await snap('wtp-alarms-dark');
      await p.goto(stack.origin + '/alarms?oht=OHT-06');
      await p.getByText('Acknowledge OHT-06', { exact: true }).waitFor();
      await nav('history');
      await p.locator('[aria-label="Report source"]').waitFor();
      assert.match(p.url(), /oht=OHT-06/);
      assert.equal(
        (
          await p.request.get(
            stack.origin + '/api/v1/ips/IPS-07.1/history?signal=p05_trip',
          )
        ).status(),
        400,
      );
      assert.equal(
        (
          await p.request.get(
            stack.origin + '/api/v1/intake/alarms?signal=flow_m3h',
          )
        ).status(),
        400,
      );
      console.log(
        'Desktop/mobile plant selection, scoped IPS CSV, alarms, Home, OHT isolation, date limits and tabs passed',
      );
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
