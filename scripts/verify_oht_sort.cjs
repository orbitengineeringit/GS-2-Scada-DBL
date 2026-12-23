// Run after pnpm build, with the same browser environment as verify_intake.cjs.
const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { launchStack, login, playwright } = require('./verify_intake.cjs');
const ExcelJS = require('node:module').createRequire(
  resolve(__dirname, '../apps/api/package.json'),
)('exceljs');

async function verify() {
  await mkdir('test-results/sort-qa', { recursive: true });
  const prefix = 'qa/history-sort';
  const stack = await launchStack(300, {
    topic: prefix + '/demo/+/telemetry',
    env: {
      MQTT_TOPIC_PREFIX: prefix,
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      NODE_OPTIONS:
        '--import=' +
        pathToFileURL(resolve(__dirname, 'fixtures/oht-history.mjs')).href,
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
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on('pageerror', (err) => errors.push(err.message));
    await p.route('https://**', (r) => r.abort());
    await login(p, stack.origin);
    const button = (name) => p.getByRole('button', { name, exact: true });
    const order = p.locator('select[aria-label="Sort records"]');
    const rows = p.locator('.report-grid tbody tr');
    const first = rows.first().locator('time');
    async function yesterday() {
      await button('Filters').click();
      await p.getByRole('button', { name: /^yesterday$/i }).click();
      await button('Apply').click();
      await first.filter({ hasText: '23:55:00' }).waitFor();
    }
    async function capture(name, width) {
      await p.setViewportSize({ width, height: width > 1000 ? 900 : 800 });
      await p.mouse.move(1, 1);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.waitForTimeout(220);
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        'page overflow at ' + width,
      );
      await p.screenshot({ path: 'test-results/sort-qa/' + name + '.png' });
    }
    async function checkExport(format) {
      await button('Full Historical Query & Export').click();
      await p
        .getByRole('button', {
          name: format === 'csv' ? /Fast CSV/ : /Excel \(\.xlsx\)/,
        })
        .click();
      const [download] = await Promise.all([
        p.waitForEvent('download', { timeout: 20000 }),
        button('Generate & Download').click(),
      ]);
      const file = await download.path();
      let times;
      if (format === 'csv') {
        const data = await readFile(file, 'utf8');
        times = data
          .trim()
          .split('\n')
          .slice(1)
          .map((line) => line.split(',')[0]);
      } else {
        const book = await new ExcelJS.Workbook().xlsx.readFile(file);
        times = book
          .getWorksheet('Historical Data')
          .getColumn(1)
          .values.slice(2);
      }
      assert.equal(times.length, 2987);
      assert.match(times[0], /00:00:00/);
      assert.match(times.at(-1), /23:55:00/);
      assert.deepEqual(times, [...times].sort());
      console.log(
        format,
        times.length,
        'ordered IST rows',
        times[0],
        times.at(-1),
      );
    }

    await p.goto(stack.origin + '/history');
    await yesterday();
    await p.getByText('2,987 records', { exact: true }).waitFor();
    await p
      .locator('.report-toolbar h2')
      .filter({ hasText: 'DEMO / SIMULATION' })
      .waitFor();
    await capture('oht-newest', 1440);
    await order.click();
    await p
      .getByRole('option', { name: 'Time (Oldest)', exact: true })
      .last()
      .click();
    await first.filter({ hasText: '00:00:00' }).waitFor();
    assert.equal(await order.inputValue(), 'time:asc');
    await p.getByText('1–10 of 2,987 records', { exact: true }).waitFor();
    await capture('oht-oldest', 1440);
    await checkExport('csv');
    await checkExport('xlsx');
    await p.getByLabel('Rows per page').selectOption('100');
    const ids = new Set();
    for (let page = 1; page <= 5; page++) {
      if (page === 3) {
        // The second batch fails once. Retrying must keep the previous rows
        // and fetch exactly the same next portion, without skipping a page.
        await p.route(
          '**/api/v1/history?*cursor=*',
          (r) => r.fulfill({ status: 503, body: 'unavailable' }),
          { times: 1 },
        );
        await button('Next page').click();
        await button('Retry Query').waitFor();
        await p.locator('[aria-current="page"][aria-label="Page 2"]').waitFor();
        await button('Retry Query').click();
      } else if (page > 1) await button('Next page').click();
      await p
        .locator('button[aria-current="page"][aria-label="Page ' + page + '"]')
        .waitFor();
      const pairs = await rows.evaluateAll((list) =>
        list.map(
          (r) =>
            r.querySelector('time').dateTime +
            '|' +
            r.querySelector('td').innerText.slice(0, 6),
        ),
      );
      assert.equal(pairs.length, 100);
      pairs.forEach((k) => ids.add(k));
    }
    assert.equal(ids.size, 500);
    assert.deepEqual([...ids], [...ids].sort());
    await button('Previous page').click();
    await p.locator('[aria-current="page"][aria-label="Page 4"]').waitFor();
    await p.locator('button[title="Sort records by Event time"]').click();
    await first.filter({ hasText: '23:55:00' }).waitFor();
    assert.equal(await order.inputValue(), 'time:desc');
    await order.selectOption('flow_m3h:desc');
    await rows.first().filter({ hasText: '501.0' }).waitFor();
    await button('Refresh historical records').click();
    await rows.first().filter({ hasText: '501.0' }).waitFor();
    await p.getByLabel('Rows per page').selectOption('10');
    // A late response must not undo a newer choice.
    let release;
    const paused = new Promise((r) => {
      release = r;
    });
    const intercepted = p.waitForRequest(
      '**/api/v1/history?*sortField=level_pct*',
    );
    await p.route(
      '**/api/v1/history?*sortField=level_pct*',
      async (r) => {
        await paused;
        await r.continue().catch(() => {});
      },
      { times: 1 },
    );
    await order.selectOption('level_pct:asc');
    await intercepted;
    await order.selectOption('time:desc');
    await first.filter({ hasText: '23:55:00' }).waitFor();
    release();
    await p.waitForTimeout(250);
    assert.match(await first.innerText(), /23:55:00/);
    await button('Switch to dark theme').click();
    await order.selectOption('time:asc');
    await first.filter({ hasText: '00:00:00' }).waitFor();
    for (const w of [320, 360, 375, 768, 1024, 1440])
      await capture('oht-dark-' + w, w);
    await p.goto(stack.origin + '/oht/OHT-03?tab=history');
    await yesterday();
    assert.equal(await order.locator('option[value^="flow_m3h"]').count(), 0);
    await order.selectOption('time:asc');
    await first.filter({ hasText: '00:00:00' }).waitFor();

    // Only the local test page receives this response. No acknowledgement is sent.
    await p.route('**/api/v1/alarms/summary?ohtId=OHT-01', (r) =>
      r.fulfill({
        json: {
          todayCount: 7,
          unacknowledgedCount: 7,
          highPriorityCount: 7,
          lowPriorityCount: 0,
          totalActiveCount: 7,
        },
      }),
    );
    await p.goto(stack.origin + '/alarms?oht=OHT-01');
    const today = p.getByText('Since 00:00 IST', { exact: true }).locator('..');
    await today.filter({ hasText: '7' }).waitFor();
    const failSummary = '**/api/v1/alarms/summary?ohtId=OHT-02';
    await p.route(failSummary, (r) => r.fulfill({ status: 503 }));
    await p.locator('button[title^="OHT-02"]').first().click();
    await today.filter({ hasText: '—' }).waitFor();
    await p.locator('button[aria-label="Refresh alarms"]:enabled').waitFor();
    assert.ok(await button('Acknowledge OHT-02').isDisabled());
    await p.unroute(failSummary);
    await button('Refresh alarms').click();
    await today.locator('div.font-mono').filter({ hasText: /^0$/ }).waitFor();
    console.log('PASS alarm counts on tank switch, summary failure and retry');
    assert.deepEqual(errors, []);
    console.log(
      'PASS OHT report and embedded history, sort changes, 500 unique rows, refresh, no-meter tank, light and dark layouts',
    );
  } finally {
    await browser?.close();
    await stack.close();
  }
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
