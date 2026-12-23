/** Run pnpm build first. Uses an isolated authenticated loopback demo only. */
const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const out = 'test-results/pump-hours';
async function run() {
  fs.mkdirSync(out, { recursive: true });
  const { IPS_STATION_IDS, ipsPumps } =
    await import('../packages/contracts/dist/index.js');
  const ExcelJS = require('node:module').createRequire(
    path.resolve('apps/api/package.json'),
  )('exceljs');
  const prefix = 'qa/pump-hours';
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
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    p.setDefaultTimeout(12000);
    await p.route('https://**', (r) => r.abort());
    for (const route of ['/pump-hours', '/pump-hours/export']) {
      const res = await p.request.get(stack.origin + '/api/v1/intake' + route);
      assert.equal(res.status(), 401);
    }
    await login(p, stack.origin);
    const errors = [];
    p.on('pageerror', (err) => errors.push(err.message));
    p.on('response', (r) => {
      if (r.url().includes('/pump-hours') && r.status() >= 400)
        errors.push(r.status() + ' ' + r.url());
    });
    const button = (name) => p.getByRole('button', { name, exact: true });
    const tab = (name) =>
      p
        .getByRole('group', { name: 'Report sections' })
        .getByRole('button', { name, exact: true });
    const rows = p.locator('.pump-hours tbody tr');
    const visible = () => rows.first().waitFor();
    const shot = async (name) =>
      p.screenshot({ path: out + '/' + name + '.png', animations: 'disabled' });
    const change = async (action) => {
      // A fresh snapshot can cancel the initial query after headers arrive.
      // Read the completed request that supplied the table.
      const pending = p.waitForEvent('requestfinished', (request) =>
        request.url().includes('/pump-hours?'),
      );
      await action();
      const response = await (await pending).response();
      assert.equal(response.status(), 200);
      const result = await response.json();
      await visible();
      return result;
    };
    const group = (value) =>
      change(() => p.getByLabel('Group run hours by').selectOption(value));
    for (const plant of ['intake', 'wtp', ...IPS_STATION_IDS]) {
      const ips = plant.startsWith('IPS-');
      await p.goto(
        stack.origin +
          '/history?plant=' +
          (ips ? 'ips&station=' + plant : plant),
      );
      const report = await change(() => tab('Pump Run Hours').press('Enter'));
      assert.equal(report.isDemo, true);
      assert.equal(
        report.pumps.length,
        ips ? ipsPumps(plant).length : plant === 'intake' ? 4 : 27,
      );
      assert.equal(await rows.count(), report.records.length);
      assert.ok(
        report.records.some((row) => row.runningMs !== null),
        'no sample for ' + plant,
      );
      for (const r of report.records)
        assert.equal(
          r.runningMs + r.stoppedMs + r.gapMs,
          Date.parse(r.periodEnd) - Date.parse(r.periodStart),
        );
      console.log(
        plant,
        report.pumps.length,
        'pumps; totals match elapsed day',
      );
      if (ips && plant !== 'IPS-04') continue;
      for (const width of [1440, 1024, 768, 375, 320, 360]) {
        await p.setViewportSize({ width, height: width < 640 ? 800 : 900 });
        await p.waitForTimeout(150);
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          plant + ' overflow at ' + width,
        );
        if ([320, 360, 1440].includes(width)) await shot(plant + '-' + width);
        assert.ok(
          await p
            .locator('.report-grid')
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          plant + ' daily columns need horizontal scrolling at ' + width,
        );
      }
      await p.setViewportSize({ width: 1440, height: 900 });
      if (plant === 'wtp') {
        const next = await change(() => button('Next').click());
        assert.equal(next.asOf, report.asOf);
        assert.ok(
          !report.records.some((r) => r.signal === next.records[0].signal),
        );
        await change(() => button('Previous').click());
        await change(() =>
          p.getByLabel('Pump', { exact: true }).selectOption('cwr_p02_run'),
        );
        await button('Filters').click();
        await button('7 Days').click();
        await change(() => button('Apply').click());
        const daily = await group('day');
        assert.equal(daily.records.length, 7);
        await shot('daily');
        await p.emulateMedia({ media: 'print' });
        assert.ok(await p.locator('.pump-hours').isVisible());
        assert.equal(await p.locator('.report-actions').isVisible(), false);
        await p.pdf({
          path: out + '/daily.pdf',
          preferCSSPageSize: true,
          landscape: true,
        });
        await p.emulateMedia({ media: 'screen' });
        for (const format of ['xlsx', 'csv']) {
          await p.getByRole('button', { name: /Full Historical/ }).click();
          if (format === 'csv') await button('CSV').click();
          const download = p.waitForEvent('download');
          await button('Generate & Download').click();
          const file = await (await download).path();
          if (format === 'xlsx') {
            const book = new ExcelJS.Workbook();
            await book.xlsx.readFile(file);
            const sheet = book.getWorksheet('Data');
            assert.equal(sheet.rowCount, 8);
            for (const [i, r] of daily.records.entries()) {
              assert.equal(sheet.getCell(i + 2, 8).value, r.signal);
              for (const [j, key] of [
                'runningMs',
                'stoppedMs',
                'gapMs',
              ].entries()) {
                const v = sheet.getCell(i + 2, j + 4).value;
                assert.equal(
                  v === null ? null : v.getTime() - Date.UTC(1899, 11, 30),
                  r[key],
                );
              }
            }
          } else {
            const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
            assert.equal(lines.length, 8);
            assert.ok(
              lines
                .slice(1)
                .every((s) => s.includes('cwr_p02_run') && s.includes('DEMO')),
            );
          }
        }
        await group('month');
        await group('year');
        await group('range');
        await change(() =>
          p.getByLabel('Pump', { exact: true }).selectOption(''),
        );
        await button('Switch to dark theme').click();
        await shot('wtp-dark');
        await p.setViewportSize({ width: 360, height: 800 });
        await p.waitForTimeout(300);
        await shot('mobile-dark');
        const grid = p.locator('.report-grid');
        await grid.evaluate((el) => (el.scrollLeft = el.scrollWidth));
        assert.ok((await rows.first().locator('th').boundingBox()).x >= 0);
        await shot('mobile-swipe');
        await p.setViewportSize({ width: 1440, height: 900 });
        await button('Switch to light theme').click();
      }
      await tab('Flow').click();
      await p.locator('#history-interval').waitFor();
      await p.goto(stack.origin + '/' + (ips ? 'ips/' + plant : plant));
      await p
        .locator('.wtp-panels,.ips-tabs,nav[aria-label="Intake views"]')
        .first()
        .getByRole('button', { name: /Historical Records|^Records$/ })
        .click();
      await tab('Pump Run Hours').click();
      await visible();
    }
    assert.deepEqual(errors, []);
    console.log(
      'Auth, all pump hours tabs, groups, paging, filtered Excel + CSV, print, responsive themes and station records passed',
    );
  } catch (error) {
    await browser
      ?.contexts()[0]
      ?.pages()[0]
      ?.screenshot({ path: out + '/failure.png' });
    throw error;
  } finally {
    await browser?.close();
    await stack.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
