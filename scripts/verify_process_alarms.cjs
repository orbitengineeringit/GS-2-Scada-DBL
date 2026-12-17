const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function run() {
  const stack = await launchStack(300, {
    env: {},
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
    await p.goto(stack.origin + '/alarms?plant=intake');
    await p.locator('.process-alarms h1').waitFor();
    const publish = () =>
      stack.fixture.publish({ p02_trip: true, p03_trip: true, p03_run: false });
    publish();
    const table = p.locator('.process-alarms table');
    await table.locator('tbody tr').nth(1).waitFor();
    publish();
    await p.getByLabel('Refresh alarms').click();
    await table.getByText('ACTIVE UNACK', { exact: true }).first().waitFor();
    assert.equal(await table.locator('tbody tr').count(), 2);
    await p.setViewportSize({ width: 1440, height: 980 });
    await snap('alarm-events-intake');
    await p
      .locator('.trip-list button')
      .filter({ hasText: /Pump 03|P-03/ })
      .click();
    await table.locator('tbody tr').nth(1).waitFor({ state: 'hidden' });
    await table
      .getByRole('button', { name: 'Acknowledge', exact: true })
      .click();
    await p.keyboard.press('Escape');
    const ack = table.getByRole('button', { name: 'Acknowledge', exact: true });
    await ack.focus();
    await p.keyboard.press('Enter');
    await p.locator('#single-ack-note').fill('Loopback QA');
    await p
      .getByRole('button', { name: 'Confirm Acknowledge', exact: true })
      .click();
    await table.getByText('ACTIVE ACK', { exact: true }).waitFor();
    await p.getByRole('button', { name: 'All Assets (4)' }).click();
    await table.getByText('ACTIVE UNACK', { exact: true }).waitFor();
    stack.fixture.publish({ p03_trip: false });
    await table.getByText('CLEARED ACK', { exact: true }).waitFor();
    await p.getByRole('button', { name: 'ACTIVE', exact: true }).click();
    await table.getByText('ACTIVE UNACK', { exact: true }).waitFor();
    await p
      .getByRole('button', { name: 'Acknowledge All', exact: true })
      .click();
    await p.getByRole('button', { name: 'Confirm Bulk Acknowledge' }).click();
    await table.getByText('ACTIVE ACK', { exact: true }).waitFor();
    await p.getByRole('button', { name: 'UNACK', exact: true }).click();
    await p.getByText('No matching alarm events').waitFor();
    await p.getByRole('button', { name: 'ACK', exact: true }).click();
    await table.locator('tbody tr').nth(1).waitFor();
    await p.getByRole('button', { name: 'HIGH', exact: true }).click();
    await p.getByText('No matching alarm events').waitFor();
    await p.getByRole('button', { name: 'UNASSIGNED', exact: true }).click();
    await table.locator('tbody tr').nth(1).waitFor();
    for (const width of [320, 360, 375, 768, 1024, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        'overflow ' + width,
      );
      if (width === 360) {
        await p
          .getByText('Recent Alarms', { exact: true })
          .scrollIntoViewIfNeeded();
        await snap('alarm-mobile-events');
        await p.getByRole('button', { name: 'Switch to dark theme' }).click();
        await snap('alarm-mobile-dark');
        await p.getByRole('button', { name: 'Switch to light theme' }).click();
      }
    }
    await p
      .locator('[aria-label="Report source"],[aria-label="Alarm source"]')
      .getByRole('button', { name: 'WTP' })
      .click();
    await p.getByText(/Trip feedback has not been configured/).waitFor();
    assert.equal(await p.locator('.process-alarms table').count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      'Trip deduplication, scoped single/bulk acknowledgement, clear, filters, mobile and unmapped plant OK',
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
