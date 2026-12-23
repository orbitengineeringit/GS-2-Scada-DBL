// Browser walkthrough on the loopback demo, after pnpm build.
const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdir } = require('node:fs/promises');
const {
  launchStack,
  submitLocalLogin,
  playwright,
  noOverflow,
} = require('./verify_intake.cjs');
const out = path.resolve(__dirname, '../test-results/inspection');
async function run(browser, origin, mobile) {
  const { OHT_IDS, IPS_STATION_IDS } =
    await import('../packages/contracts/dist/index.js');
  const mode = mobile ? 'phone' : 'desktop';
  const p = await browser.newPage({
    viewport: mobile
      ? { width: 360, height: 800 }
      : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
    timezoneId: 'Asia/Kolkata',
  });
  p.setDefaultTimeout(11000);
  // Drop the real local connection once, without changing any telemetry.
  await p.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    window.WebSocket = class extends NativeSocket {
      constructor(...args) {
        super(...args);
        if (this.url.endsWith('/api/v1/live')) window.qaLiveSocket = this;
      }
    };
  });
  const errors = [];
  const times = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('response', (r) => {
    const route = new URL(r.url()).pathname;
    if (
      r.url().startsWith(origin) &&
      r.status() >= 400 &&
      !(r.status() === 401 && route.endsWith('/session'))
    )
      errors.push(route + ' ' + r.status());
  });
  await p.route('https://**', (r) => r.abort());
  const button = (name) => p.getByRole('button', { name, exact: true });
  const press = async (el) => (mobile ? el.tap() : el.click());
  const check = async (name, save = true) => {
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(240);
    await noOverflow(p);
    const bad = await p.evaluate(() =>
      Array.from(document.images)
        .filter((i) => i.offsetWidth && i.complete && !i.naturalWidth)
        .map((i) => i.pathname || i.alt),
    );
    assert.deepEqual(bad, [], name);
    const text = await p.locator('body').innerText();
    assert.doesNotMatch(
      text,
      /\b(?:null|undefined|NaN|Partial|Infinity|Trends)\b|Something went wrong|Application Error/i,
      name,
    );
    if (save)
      await p.screenshot({ path: path.join(out, mode + '-' + name + '.png') });
    console.log(mode, name);
  };
  const nav = async (dest, selector) => {
    const primary =
      !mobile || ['history', 'alarms', 'dashboard'].includes(dest);
    if (!primary) await press(button('Open navigation menu'));
    const label = !mobile
      ? 'Primary navigation'
      : primary
        ? 'Mobile bottom navigation'
        : 'Drawer navigation';
    const link = p
      .locator('nav[aria-label="' + label + '"] a[href^="/' + dest + '"]')
      .first();
    await link.waitFor();
    const start = Date.now();
    await press(link);
    await p.waitForURL((u) => u.pathname.startsWith('/' + dest));
    await p.locator(selector).first().waitFor();
    times.push(Date.now() - start);
  };
  try {
    await p.goto(origin + '/login');
    await p.locator('#username-input').waitFor();
    await check('login');
    await press(button('Show password'));
    assert.equal(
      await p.locator('#password-input').getAttribute('type'),
      'text',
    );
    await press(button('Hide password'));
    await submitLocalLogin(p);
    await p.locator('.network-card').first().waitFor();
    await p
      .locator('.network-state')
      .filter({ hasText: 'DEMO' })
      .first()
      .waitFor();
    await check('home');
    await press(button('Switch to dark theme'));
    await check('home-dark');
    await p.reload();
    await button('Switch to light theme').waitFor();
    await press(button('Switch to light theme'));
    await nav('intake', '[data-testid=intake-scene]');
    await check('intake');
    await nav('wtp', '[data-testid=wtp-scene]');
    await check('wtp');
    for (const zone of [
      'clf',
      'chemical',
      'filter',
      'blower',
      'cwr',
      'sludge',
    ]) {
      await press(
        p
          .locator('.wtp-zones button[data-zone="' + zone + '"]:visible')
          .first(),
      );
      const dialog = p.locator('dialog.wtp-detail[open]');
      await dialog.getByTestId('wtp-scene').first().waitFor();
      assert.equal(new URL(p.url()).searchParams.get('section'), zone);
      await check(zone);
      await press(dialog.getByRole('button', { name: 'Close WTP details' }));
      await dialog.waitFor({ state: 'hidden' });
    }
    await nav('ips', '.ips-stage svg');
    const ips = p.locator('.ips-assets a');
    assert.equal(await ips.count(), IPS_STATION_IDS.length);
    const search = p.getByPlaceholder('Search').first();
    await search.fill('7.1');
    assert.equal(await ips.count(), 1);
    await press(ips.first());
    await p.waitForURL('**/ips/IPS-07.1');
    await search.fill('');
    await check('ips');
    await p.goBack();
    await p.locator('.ips-stage svg').first().waitFor();
    await p.goForward();
    await p.waitForURL('**/ips/IPS-07.1');
    await nav('oht', '#main-content a[href^="/oht/OHT-"]');
    const cards = p.locator('#main-content a[href^="/oht/OHT-"]');
    assert.equal(await cards.count(), OHT_IDS.length);
    const demoButton = button('Demo ' + OHT_IDS.length);
    await demoButton.waitFor();
    await press(button('Live 0'));
    await p.waitForFunction(
      () => !document.querySelector('#main-content a[href^="/oht/OHT-"]'),
    );
    await press(demoButton);
    await cards.last().waitFor();
    assert.equal(await cards.count(), OHT_IDS.length);
    await press(button('All ' + OHT_IDS.length));
    await p.evaluate(() => window.qaLiveSocket.close());
    await button('Offline ' + OHT_IDS.length).waitFor();
    await button('Live 0').waitFor();
    await demoButton.waitFor();
    console.log(mode, 'PASS disconnected grid and recovery on fresh snapshot');
    await press(button('Switch to dark theme'));
    await check('tanks-dark');
    await press(button('Switch to light theme'));
    await check('tanks');
    if (mobile) {
      await press(p.getByRole('button', { name: /Filter & Sort/ }));
      await press(button('Reset Filters'));
      await press(button('Show ' + OHT_IDS.length + ' OHTs'));
    }
    const query = p.getByLabel(
      'Search Overhead Tanks by ID, name, zone, or site',
    );
    await query.fill('no-such-tank');
    await p.waitForFunction(
      () => !document.querySelector('#main-content a[href^="/oht/OHT-"]'),
    );
    await press(button('Clear search query'));
    await cards.first().waitFor();
    await query.fill('OHT-02');
    await p.waitForFunction(
      () =>
        document.querySelectorAll('#main-content a[href^="/oht/OHT-"]')
          .length === 1,
    );
    await press(cards.first());
    await p.waitForURL('**/oht/OHT-02');
    await p.locator('.oht-mimic-fit [role=region]').first().waitFor();
    await check('tank');
    await nav('history', 'select[aria-label="Sort records"]');
    assert.equal(new URL(p.url()).searchParams.get('oht'), 'OHT-02');
    await check('reports');
    await nav('alarms', '#alarm-sort-select');
    assert.equal(new URL(p.url()).searchParams.get('oht'), 'OHT-02');
    await check('alarms');
    await nav('dashboard', '.network-card');
    await press(button(mobile ? 'Open navigation menu' : 'Operator menu'));
    await press(
      p.getByText(mobile ? 'Logout' : 'Sign Out', { exact: true }).last(),
    );
    await p.locator('#username-input').waitFor();
    await p.goBack();
    await p.locator('#username-input').waitFor();
    await p.goto(origin + '/history');
    await p.locator('#username-input').waitFor();
    assert.equal(await p.locator('.report-sheet').count(), 0);
    assert.deepEqual(errors, []);
    times.sort((a, b) => a - b);
    console.log(
      mode,
      'PASS logout, back and direct URL. Navigation elapsed ms including browser input',
      times,
      'median',
      times[3],
      'p95',
      times.at(-1),
    );
  } catch (e) {
    console.log(mode, new URL(p.url()).pathname, errors);
    await p
      .screenshot({ path: path.join(out, mode + '-failure.png') })
      .catch(() => {});
    throw e;
  } finally {
    await p.close();
  }
}
async function main() {
  await mkdir(out, { recursive: true });
  const prefix = 'qa/client';
  const s = await launchStack(300, {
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
    for (const mobile of [false, true]) {
      try {
        await run(browser, s.origin, mobile);
      } catch (e) {
        console.error(e);
        process.exitCode = 1;
      }
    }
  } finally {
    await browser?.close();
    await s.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
