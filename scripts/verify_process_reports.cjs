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

    const excel = require('node:module').createRequire(
      require('node:path').resolve('apps/api/package.json'),
    )('exceljs');
    const rows = p.locator('.process-report tbody tr');
    async function fit(label) {
      for (const width of [320, 360, 375, 768, 1024, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        const limit = await p.evaluate(
          () => document.documentElement.scrollWidth,
        );
        assert.ok(
          limit <= width + 1,
          label + ' overflow ' + limit + ' at ' + width,
        );
        if (width === 360 || width === 1440)
          await snap('report-' + label + '-' + width);
      }
    }
    for (const plant of ['intake', 'wtp', 'ips']) {
      await p.goto(
        stack.origin +
          '/history?plant=' +
          plant +
          (plant === 'ips' ? '&station=IPS-04' : ''),
      );
      await rows.first().waitFor();
      assert.equal(await p.locator('#history-interval').inputValue(), '5m');
      await fit(plant);
      await p.getByRole('button', { name: 'Next', exact: true }).click();
      await p.getByText(/Page 2/).waitFor();
      await rows.first().waitFor();
      await p.getByRole('button', { name: 'Previous', exact: true }).click();
      await rows.first().waitFor();
      const group = plant === 'wtp' ? 'Filters' : 'Pump 01';
      await p.getByLabel('Search equipment').fill(group);
      await p
        .locator('.process-report button')
        .filter({ hasText: group })
        .first()
        .click();
      await rows.first().waitFor();
      const names = await rows.locator('td:nth-child(2)').allTextContents();
      assert.ok(
        names.length && names.every((v) => v === group),
        names.join(','),
      );
      await p.getByRole('button', { name: '7 Days' }).click();
      await p.getByLabel('Time of day start (IST)').fill('00:00');
      await p.getByLabel('Time of day end (IST)').fill('23:59');
      await p.getByRole('button', { name: 'Apply', exact: true }).click();
      await p.locator('#history-interval').selectOption('15m');
      await rows.first().waitFor();
      await p.getByRole('button', { name: /Full Historical/ }).click();
      const dl = p.waitForEvent('download');
      await p.getByRole('button', { name: 'Generate & Download' }).click();
      const book = new excel.Workbook();
      await book.xlsx.readFile(await (await dl).path());
      assert.deepEqual(
        book.worksheets.map((s) => s.name),
        ['Summary', 'Data', 'Definitions'],
      );
      const meta = book
        .getWorksheet('Summary')
        .getSheetValues()
        .flat()
        .join(' ');
      for (const item of ['15m', '00:00', '23:59', 'DEMO'])
        assert.ok(meta.includes(item), meta);
      const allowed = await p
        .locator('[aria-label=Signal] option')
        .evaluateAll((os) =>
          os.flatMap((o) => [o.value, o.textContent.trim()]),
        );
      const data = book.getWorksheet('Data');
      assert.ok(data.rowCount > 1);
      data.eachRow((r, i) => {
        if (i === 1) {
          assert.ok(!r.values.includes('Quality'), 'Quality column must be removed');
        } else {
          assert.ok(allowed.includes(r.getCell(2).value), String(r.getCell(2).value));
          const v = r.getCell(3).value;
          assert.notEqual(typeof v, 'boolean');
          assert.ok(v !== 'true' && v !== 'false', String(v));
          assert.equal(
            r.getCell(6).value,
            plant === 'ips' ? 'IPS-04' : plant.toUpperCase(),
          );
        }
      });
      console.log(plant, 'xlsx rows', data.rowCount - 1);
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
