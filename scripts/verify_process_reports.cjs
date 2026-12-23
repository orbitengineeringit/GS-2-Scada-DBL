const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function run() {
  require('node:fs').mkdirSync('test-results/report-sheets', {
    recursive: true,
  });
  const prefix = 'qa/report-sheets';
  const stack = await launchStack(300, {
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
    const p = await browser.newPage({
      viewport: { width: 1536, height: 729 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    await p.route('https://**', (route) => route.abort());
    await login(p, stack.origin);
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('response', (r) => {
      if (r.url().includes('/history?') && r.status() >= 400)
        errors.push(r.status() + ' ' + r.url());
    });

    const snap = async (name) => {
      await p.screenshot({
        animations: 'disabled',
        path: 'test-results/report-sheets/' + name + '.png',
      });
    };

    const excel = require('node:module').createRequire(
      require('node:path').resolve('apps/api/package.json'),
    )('exceljs');
    const rows = p.locator('.process-report tbody tr');
    async function fit(label) {
      for (const width of [320, 360, 375, 768, 1024, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        await p.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => resolve()),
                ),
              ),
            ),
        );
        const limit = await p.evaluate(
          () => document.documentElement.scrollWidth,
        );
        assert.ok(
          limit <= width + 1,
          label + ' overflow ' + limit + ' at ' + width,
        );
        if (width === 360 || width === 1440 || width === 320 || width === 768)
          await snap('report-' + label + '-' + width);
      }
    }
    const button = (name) => p.getByRole('button', { name, exact: true });
    const sheet = (name) =>
      p
        .getByRole('group', { name: 'Report sections' })
        .getByRole('button', { name, exact: true });
    const eventTimes = () =>
      rows
        .locator('time')
        .evaluateAll((nodes) => nodes.map((node) => node.dateTime));
    for (const plant of ['wtp', 'intake', 'ips']) {
      await p.goto(
        stack.origin +
          '/history?plant=' +
          plant +
          (plant === 'ips' ? '&station=IPS-04' : ''),
      );
      await rows.first().waitFor();
      assert.equal(await p.locator('#history-interval').inputValue(), '5m');

      const group = plant === 'wtp' ? 'Filter Bed' : 'Pump 1';
      await sheet(group).click();
      await rows.first().waitFor();
      const headers = p.locator('.report-grid thead th');
      if (plant === 'wtp') {
        assert.equal(await headers.count(), 17);
        assert.match(await headers.last().innerText(), /Bed 16/);
        await sheet('Pump 1').click();
        await headers.filter({ hasText: 'Frequency' }).waitFor();
        assert.equal(await headers.count(), 17);
        await p.locator('#history-interval').selectOption('raw');
        // Accumulate real simulator samples instead of faking the cursor.
        const ready = button('Next');
        await p.getByLabel('Rows per page').selectOption('10');
        for (let n = 0; n < 16 && (await ready.isDisabled()); n++) {
          await p.waitForTimeout(1050);
          await button('Refresh historical records').click();
          await rows.first().waitFor();
        }
        assert.ok(await ready.isEnabled(), 'expected 11 sample times');
        await snap('pump-1');
        await sheet(group).click();
      } else {
        await p.locator('#history-interval').selectOption('raw');
        await p.getByLabel('Rows per page').selectOption('10');
      }
      await rows.first().waitFor();
      assert.equal(await rows.count(), 10);
      const first = await eventTimes();
      assert.equal(new Set(first).size, 10);
      await button('Next').click();
      await p.getByText('Page 2', { exact: true }).waitFor();
      await rows.first().waitFor();
      assert.ok(
        (await eventTimes()).every((stamp) => stamp < first.at(-1)),
        'page repeats a timestamp',
      );
      await button('Previous').click();
      await rows.first().waitFor();
      await p.getByLabel('Rows per page').selectOption('25');
      await rows.first().waitFor();
      await fit(plant);
      await p.setViewportSize({ width: 1440, height: 900 });
      if (plant === 'wtp') {
        await p.mouse.move(3, 3);
        const grid = p.locator('.report-grid');
        assert.ok(
          await grid.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          'Bed 16 clipped',
        );
        await p.emulateMedia({ media: 'print' });
        assert.ok(await grid.isVisible());
        assert.equal(await p.locator('.report-actions').isVisible(), false);
        await p.pdf({
          path: 'test-results/report-sheets/filter-page.pdf',
          preferCSSPageSize: true,
          landscape: true,
        });
        await p.emulateMedia({ media: 'screen' });
        await button('Switch to dark theme').click();
        await snap('beds-dark');
        await p.setViewportSize({ width: 360, height: 800 });
        const selected = sheet(group);
        await p.waitForFunction(() => {
          const r = document
            .querySelector('.report-sections [aria-pressed=true]')
            .getBoundingClientRect();
          return r.x > 0 && r.right < innerWidth;
        });
        await grid.evaluate((el) => {
          el.scrollLeft = el.scrollWidth;
          el.scrollTop = el.querySelector('tbody tr').offsetHeight;
        });
        await snap('beds-mobile');
        const time = await rows.first().locator('time').boundingBox();
        assert.ok(time.x > 0 && time.x < 40, 'timestamp must stay pinned');
        assert.equal(await selected.getAttribute('aria-pressed'), 'true');
        await p.setViewportSize({ width: 1440, height: 900 });
        await button('Switch to light theme').click();
        await sheet('Flow').click();
        await rows.first().waitFor();
        await snap('flow');
        await sheet('Pump Status').click();
        await rows.first().waitFor();
        await snap('status');
        await sheet('Chemical Tank').click();
        await rows.first().waitFor();
        await snap('chemical');
      }
      await button('Filters').click();
      await p.getByLabel('Search equipment').fill(group);
      await p
        .locator('.process-report button')
        .filter({ hasText: group })
        .filter({ hasText: /signals/ })
        .first()
        .click();
      await button('7 Days').click();
      await p.getByLabel('Time of day start (IST)').fill('00:00');
      await p.getByLabel('Time of day end (IST)').fill('23:59');
      await button('Apply').click();
      await p.locator('#history-interval').selectOption('15m');
      await rows.first().waitFor();
      const columnCount = await headers.count();
      const firstCell = await rows.first().locator('td').first().innerText();
      await p.getByRole('button', { name: /Full Historical/ }).click();
      const dl = p.waitForEvent('download');
      await button('Generate & Download').click();
      const book = new excel.Workbook();
      await book.xlsx.readFile(await (await dl).path());
      assert.deepEqual(
        book.worksheets.map((s) => s.name),
        ['Overview', 'Data', 'Definitions'],
      );
      const meta = book
        .getWorksheet('Overview')
        .getSheetValues()
        .flat()
        .join(' ');
      for (const item of ['15m', '00:00', '23:59', 'DEMO'])
        assert.ok(meta.includes(item), meta);
      const data = book.getWorksheet('Data');
      assert.equal(data.columnCount, columnCount + 4);
      assert.equal(data.rowCount, (await rows.count()) + 1);
      assert.equal(data.getCell(2, columnCount + 2).value, '15m');
      assert.equal(
        data.getCell(2, columnCount + 3).value,
        plant === 'ips' ? 'IPS-04' : plant.toUpperCase(),
      );
      assert.ok(!data.getRow(1).values.includes('Quality'));
      if (plant !== 'wtp') assert.equal(data.getCell(2, 2).value, firstCell);
      await p.getByRole('button', { name: /Full Historical/ }).click();
      await button('CSV').click();
      const csv = p.waitForEvent('download');
      await button('Generate & Download').click();
      const text = require('node:fs').readFileSync(
        await (await csv).path(),
        'utf8',
      );
      assert.match(text, /Time \(IST\)/);
      assert.match(text, /DEMO/);
      assert.equal(text.trim().split('\n').length, data.rowCount);
      console.log(
        plant,
        'pagination, mobile, print, filtered XLSX/CSV',
        data.columnCount,
        'columns including audit',
      );
      await button('Filters').click();
      await p.getByRole('button', { name: 'Reset', exact: true }).click();
      await rows.first().waitFor();
      await p.goto(
        stack.origin + '/' + plant + (plant === 'ips' ? '/IPS-04' : ''),
      );
      const tabs = p
        .locator('.wtp-panels,.ips-tabs,nav[aria-label="Intake views"]')
        .first();
      await tabs
        .getByRole('button', { name: /Historical Records|^Records$/ })
        .click();
      await rows.first().waitFor();
      await fit(plant + '-embedded');
    }
    assert.deepEqual(errors, []);
    console.log('Report pagination, filters, XLSX and mobile layouts OK');
  } finally {
    await stack.close();
    await browser?.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
