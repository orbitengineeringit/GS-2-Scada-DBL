const {
  launchStack,
  login,
  noOverflow,
  playwright,
} = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const paths = [
  'dashboard',
  'dashboard?plant=ips',
  'dashboard?plant=wtp',
  'dashboard?plant=intake',
  'intake',
  'wtp',
  'oht',
  'oht/OHT-01',
  ...['clf', 'chemical', 'filter', 'blower', 'cwr', 'sludge'].map(
    (z) => 'wtp?section=' + z,
  ),
  ...['01', '03', '04', '06', '07.1', '08', '12', '17', '18', '20'].map(
    (n) => 'ips/IPS-' + n,
  ),
  ...['intake', 'wtp', 'ips', 'oht'].flatMap((z) =>
    ['trends', 'history', 'alarms'].map((r) => r + '?plant=' + z),
  ),
];
const banned =
  /\b(partial|null|unknown|unmapped|undefined|NaN|N\/A|not built|not in plc|invalid date)\b/i;
(async () => {
  const stack = await launchStack(180);
  let browser;
  const errors = [];
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 820 },
    });
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 90)));
    await login(page, stack.origin);
    await page.goto(stack.origin + '/intake');
    await page.waitForTimeout(600);
    stack.fixture.publish({ flow_m3h: 123.45 });
    await page
      .getByText(/123\.45/)
      .first()
      .waitFor({ timeout: 5000 });
    await page.waitForTimeout(6600);
    assert.match(await page.locator('body').innerText(), /123\.45/);
    stack.fixture.publish({ flow_m3h: 234.56 });
    await page
      .getByText(/234\.56/)
      .first()
      .waitFor({ timeout: 2500 });
    console.log('delayed packet retained and replaced');
    for (const route of paths) {
      await page.goto(stack.origin + '/' + route);
      await page.waitForTimeout(470);
      for (const width of [1440, 360]) {
        await page.setViewportSize({ width, height: 820 });
        await page.waitForTimeout(200);
        const body = await page.evaluate(() =>
          [
            document.body.innerText,
            ...Array.from(
              document.querySelectorAll(
                'button[title],a[title],input[placeholder]',
              ),
              (e) => e.title || e.placeholder,
            ),
          ].join(' '),
        );
        if (body.length < 50 || page.url().includes('/login'))
          errors.push([route, width, 'page not ready']);
        const hit = body.match(banned);
        if (hit)
          errors.push([
            route,
            width,
            body.slice(Math.max(0, hit.index - 22), hit.index + 30),
          ]);
        try {
          await noOverflow(page);
        } catch (e) {
          errors.push([route, width, e.message]);
        }
        if (
          ['dashboard?plant=intake', 'ips/IPS-01', 'wtp', 'intake'].includes(
            route,
          )
        )
          await page.screenshot({
            path:
              'docs/evidence/labels-' +
              route.split(/[/?]/)[0] +
              '-' +
              width +
              '.png',
          });
      }
    }
    console.log(
      'screen checks',
      paths.length * 2,
      'issues',
      JSON.stringify(errors),
    );
    assert.equal(errors.length, 0);
  } finally {
    await browser?.close();
    await stack.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
