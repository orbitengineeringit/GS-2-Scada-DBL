// Run after pnpm build. Only the local simulator is used.
const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const path = require('node:path');
const {
  launchStack,
  login,
  noOverflow,
  playwright,
} = require('./verify_intake.cjs');
const results = path.resolve(__dirname, '../test-results/navigation-perf');

async function verify(browser, origin) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  const requests = [];
  let streams = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('websocket', (ws) => {
    if (ws.url().endsWith('/api/v1/live')) streams++;
  });
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.route('https://**', (r) => r.abort());
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { saveData: true, effectiveType: '2g' },
    });
  });

  // The card remains usable even while the entire photo response is stalled.
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/login_bg_sunset.jpg', async (r) => {
    await held;
    await r.abort();
  });
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#username-input').fill('offline-check');
  await page.locator('#password-input').focus();
  assert.equal(
    await page.locator('#username-input').inputValue(),
    'offline-check',
  );
  assert.equal(streams, 0);
  assert.ok(!requests.some((p) => /AppLayout-|DashboardPage-/.test(p)));
  await page.screenshot({
    path: path.join(results, 'login-slow.png'),
    timeout: 5000,
  });
  release();
  await page.waitForLoadState('load');
  await page.unroute('**/login_bg_sunset.jpg');
  await login(page, origin);
  requests.length = 0;
  await page.goto(origin + '/dashboard');
  await page.locator('.network-card').first().waitFor();
  await page
    .locator('.network-card[href^="/oht"] .network-state')
    .filter({ hasText: /DEMO/ })
    .waitFor();
  await page.waitForFunction(() =>
    ['dam', 'stations'].every((name) =>
      document
        .querySelector('.network-home')
        .style.getPropertyValue('--home-' + name)
        .includes('blob:'),
    ),
  );
  await page.evaluate(async () => {
    for (const name of ['dam', 'stations']) {
      const img = new Image();
      const url = document
        .querySelector('.network-home')
        .style.getPropertyValue('--home-' + name);
      img.src = url.slice(5, -2);
      await img.decode();
      if (!img.naturalWidth) throw Error('Home photo did not decode');
    }
  });
  for (const theme of ['light', 'dark']) {
    await page.screenshot({
      path: path.join(results, 'home-' + theme + '.png'),
    });
    await page
      .getByRole('button', {
        name:
          theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme',
      })
      .click();
    await page.waitForTimeout(300);
  }
  const nav = (url) =>
    page.locator('nav.app-primary-nav a[href^="/' + url + '"]').first();
  await nav('wtp').focus();
  await page.waitForTimeout(500);
  assert.ok(
    !requests.some((p) =>
      /login_bg|WtpPage-|IntakePage-|intake-.*\.webp|IpsPage-|OHTDetailPage-|HistoryPage-|ReportEmailPanel-/.test(
        p,
      ),
    ),
  );
  console.log(
    'Login with stalled then failed photo, direct links and data saver passed',
  );

  // Simulate a tab after a release whose old WTP bundle has disappeared.
  await page.route('**/WtpPage-*.js', (r) => r.abort());
  await nav('wtp').press('Enter');
  await page.getByRole('button', { name: 'Reload view' }).waitFor();
  await page.unroute('**/WtpPage-*.js');
  await nav('ips').click();
  await page.locator('.ips-stage svg').first().waitFor();
  assert.equal(streams, 1);
  await nav('wtp').click();
  await page.getByRole('button', { name: 'Reload view' }).click();
  await page.getByTestId('wtp-scene').first().waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-water-layers] path').length > 0,
  );
  const activeWaves = () =>
    Array.from(document.querySelectorAll('[data-water-layers] path')).some(
      (el) => el.getAnimations().some((a) => a.playState === 'running'),
    );
  await page.waitForFunction(activeWaves);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('[data-water-layers] path')).every(
      (el) => !el.getAnimations().length,
    ),
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(activeWaves);
  assert.equal(streams, 2);
  console.log(
    'Missing chunk, navigation recovery, reload and reduced motion passed',
  );

  // The initial overview is independent of the optional dialog bundle.
  const detailLoads = () =>
    requests.filter((p) => /\/WtpDetail-.*\.js$/.test(p)).length;
  const detailStyles = () =>
    requests.filter((p) => /\/WtpDetail-.*\.css$/.test(p)).length;
  assert.equal(detailLoads(), 0);
  assert.equal(detailStyles(), 0);
  const modal = page.locator('dialog.wtp-detail[open]');
  for (const zone of ['clf', 'chemical', 'filter', 'blower', 'cwr', 'sludge']) {
    await page.locator('.wtp-zones button[data-zone="' + zone + '"]').click();
    await modal.getByTestId('wtp-scene').first().waitFor();
    assert.equal(new URL(page.url()).searchParams.get('section'), zone);
    await noOverflow(page);
    if (zone === 'filter' || zone === 'clf') {
      const percent = modal.getByLabel('Zoom percentage');
      await percent.fill('300');
      await percent.press('Enter');
      assert.equal(await percent.inputValue(), '300');
      await page.waitForFunction(() =>
        document.querySelector('.wtp-fit[data-zoomed="true"]'),
      );
      await page.screenshot({
        path: path.join(results, 'wtp-' + zone + '-300.png'),
      });
      await modal.getByLabel('Fit process').click();
      assert.equal(await percent.inputValue(), '100');
    }
    if (zone === 'filter') {
      await modal.getByRole('button', { name: 'Filter demo' }).click();
      await page.locator('dialog[open] dialog[open]').waitFor();
      await page.keyboard.press('Escape');
      await page
        .locator('dialog[open] dialog[open]')
        .waitFor({ state: 'hidden' });
    }
    if (zone === 'cwr') {
      await modal.getByRole('button', { name: 'MFM-1' }).click();
      await modal.getByRole('heading', { name: 'CWR MFM-1' }).waitFor();
    }
    await modal.getByRole('button', { name: 'Close WTP details' }).click();
    await modal.waitFor({ state: 'hidden' });
    await page.getByTestId('wtp-scene').first().waitFor();
  }
  assert.equal(detailLoads(), 1);
  assert.equal(detailStyles(), 1);
  assert.equal(streams, 2);
  console.log(
    'WTP deferred equipment, all six sections, filter guide and MFM passed',
  );

  await page.evaluate(() => {
    for (const name of ['ips', 'intake', 'oht', 'wtp', 'ips']) {
      document
        .querySelector('nav.app-primary-nav a[href^="/' + name + '"]')
        .click();
    }
  });
  await page.locator('.ips-stage svg').first().waitFor();
  const clientLoads = () =>
    requests.filter((path) => /\/RecordClient-.*\.js$/.test(path)).length;
  assert.equal(
    clientLoads(),
    0,
    'Mimics should not download the record provider',
  );
  for (const plant of ['ips', 'intake', 'wtp']) {
    await nav(plant).click();
    const tab = (name) =>
      page
        .locator('nav.detail-views')
        .getByRole('button', { name, exact: true })
        .first();
    await tab('Historical Records').click();
    await page.locator('.process-report').waitFor();
    assert.equal(clientLoads(), 1, 'Load the record provider only once');
    const report = page.locator('.process-report');
    await report.getByRole('button',{name:'Filters',exact:true}).click();
    const group = report
      .locator('button[aria-pressed]')
      .filter({ hasText: /\d+ signals/ })
      .first();
    const all = report.locator('div.grid > button[aria-pressed]').filter({ hasText: /^All Assets$/ });
    await group.click();
    assert.equal(await group.getAttribute('aria-pressed'), 'true');
    assert.equal(await all.getAttribute('aria-pressed'), 'false');
    await all.click();
    assert.equal(await all.getAttribute('aria-pressed'), 'true');
    await tab('Alarms').click();
    await page.locator('.trip-feedback').waitFor();
    await tab('Process Mimic & Instrumentation').click();
    await page
      .locator(
        '.ips-stage svg, [data-testid="intake-scene"] svg, [data-testid="wtp-scene"]',
      )
      .first()
      .waitFor();
    await noOverflow(page);
    const controls = page.locator('.process-zoom:visible').first();
    if (plant !== 'wtp' || (await controls.isVisible())) {
      const percent = controls.getByLabel('Zoom percentage');
      await percent.fill('160');
      await percent.press('Enter');
      assert.equal(await percent.inputValue(), '160');
      await controls.getByLabel('Fit process').click();
      assert.equal(await percent.inputValue(), '100');
    }
    if (plant === 'intake') {
      const last = page.locator('.intake-instruments button').last();
      await last.scrollIntoViewIfNeeded();
      await last.waitFor();
      await noOverflow(page);
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: 'instant' }),
      );
    }
  }
  assert.equal(
    streams,
    2,
    'Client-side navigation should reuse the current authenticated stream',
  );
  assert.deepEqual(errors, []);
  console.log(
    'Rapid switch, all three sets of record/alarms tabs and socket reuse passed',
  );
  for (const [width, height] of [
    [768, 1024],
    [720, 450],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    await noOverflow(page);
    await page.screenshot({
      path: path.join(results, 'wtp-' + width + '.png'),
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await nav('oht').click();
  await page.locator('#main-content a[href="/oht/OHT-01"]').first().click();
  const tabs = page.locator('nav.detail-views');
  await tabs.getByRole('button', { name: 'Historical Records' }).click();
  await page
    .getByRole('button', { name: 'Refresh historical records' })
    .waitFor();
  await tabs.getByRole('button', { name: 'Alarms' }).click();
  await page.getByRole('heading', { name: /Alarm History/ }).waitFor();
  await tabs.getByRole('button', { name: /Process Mimic/ }).click();
  await page.locator('.oht-mimic-fit [role="region"]').first().waitFor();
  assert.equal(streams, 2);
  assert.deepEqual(errors, []);
  console.log('OHT detail, history, alarms and return to process passed');
  // Direct equipment links also work when no overview has been mounted.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(origin + '/wtp?section=filter');
  // Portrait includes a full view and a scrollable equipment close-up.
  await modal.locator('.wtp-fit').getByTestId('wtp-scene').waitFor();
  await modal.locator('.wtp-lens').getByTestId('wtp-scene').waitFor();
  assert.equal(
    await page.getByTestId('wtp-viewport').getByTestId('wtp-scene').count(),
    0,
  );
  await noOverflow(page);
  await modal.getByRole('button', { name: 'Close WTP details' }).click();
  await modal.waitFor({ state: 'hidden' });
  await page.locator('.wtp-viewport [data-testid=wtp-scene]').waitFor();
  await noOverflow(page);
  assert.deepEqual(errors, []);
  console.log(
    'Direct equipment entry and return to mobile WTP overview passed',
  );
}

(async () => {
  await mkdir(results, { recursive: true });
  const prefix = 'qa/navigation-recovery';
  const stack = await launchStack(300, {
    topic: prefix + '/demo/+/telemetry',
    env: {
      MQTT_TOPIC_PREFIX: prefix,
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '3000',
    },
  });
  let browser;
  try {
    browser = await playwright.chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    await verify(browser, stack.origin);
  } finally {
    await browser?.close();
    await stack.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
