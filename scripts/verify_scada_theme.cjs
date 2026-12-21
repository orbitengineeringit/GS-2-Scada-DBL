// Run against the built app with the isolated local simulator, never site telemetry.
const {
  launchStack,
  login,
  playwright,
  noOverflow,
} = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const dir = path.resolve(__dirname, '../test-results/scada-theme');
const audit = process.argv.includes('--audit');
const routes = [
  ['home', '/dashboard'],
  ['oht', '/oht'],
  ['oht-detail', '/oht/OHT-01'],
  ['reports', '/history'],
  ['alarms', '/alarms'],
  ...['intake', 'ips', 'wtp'].flatMap((plant) =>
    ['dashboard', 'history', 'alarms'].map((section) => [
      section + '-' + plant,
      '/' + section + '?plant=' + plant,
    ]),
  ),
  ['intake', '/intake'],
  ['ips', '/ips/IPS-07.1'],
  ['wtp', '/wtp'],
  ...[
    'clf',
    'chemical',
    'blower',
    'sludge',
    'filter',
    'cwr',
    'cwr&view=mfm',
    'cwr&view=temperature',
  ].map((section) => [
    section.replace('&view=', '-'),
    '/wtp?section=' + section,
  ]),
  ...['/oht/OHT-02', '/intake', '/ips/IPS-01', '/wtp'].flatMap((url) =>
    ['history', 'alarms'].map((tab) => [
      url.split('/')[1] + '-' + tab,
      url + '?tab=' + tab,
    ]),
  ),
];

// Look at actual rendered HTML, not the metal, glass or white highlights inside SVG equipment.
function inspect() {
  const bright = new Set(),
    unreadable = new Set();
  const rgba = (value) => value.match(/[\d.]+/g)?.map(Number) || [];
  const solid = (c) => c.length === 3 || c[3] > 0.86;
  for (const el of document.querySelectorAll('body *')) {
    if (!(el instanceof HTMLElement) || !el.offsetWidth || !el.offsetHeight)
      continue;
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible' || style.opacity === '0') continue;
    const bg = rgba(style.backgroundColor);
    const name = (el.tagName + ' ' + el.className).slice(0, 85);
    if (
      solid(bg) &&
      Math.min(...bg.slice(0, 3)) >= 205 &&
      el.offsetWidth * el.offsetHeight > 1800
    )
      bright.add(name);
    if (
      !Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && /[a-z0-9]/i.test(n.textContent),
      )
    )
      continue;
    const color = rgba(style.color);
    if (
      Math.max(...color.slice(0, 3)) < 125 &&
      !style.backgroundImage.includes('gradient')
    ) {
      let ancestor = el;
      while (
        ancestor &&
        !solid(rgba(getComputedStyle(ancestor).backgroundColor)) &&
        getComputedStyle(ancestor).backgroundImage === 'none'
      )
        ancestor = ancestor.parentElement;
      if (
        ancestor &&
        Math.max(
          ...rgba(getComputedStyle(ancestor).backgroundColor).slice(0, 3),
        ) < 112
      )
        unreadable.add(name + ' ' + style.color);
    }
  }
  for (const panel of document.querySelectorAll('.wtp-reading-panel')) {
    if (
      panel.getBoundingClientRect().width > 0 &&
      Math.min(...rgba(getComputedStyle(panel).fill).slice(0, 3)) > 200
    )
      bright.add('WTP SVG panel');
  }
  return { bright: [...bright], unreadable: [...unreadable] };
}

async function verify(browser, origin, width) {
  const mobile = width === 360;
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 800 : 900 },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  page.setDefaultTimeout(10500);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://fonts.**', (r) => r.abort());
  const button = (name) => page.getByRole('button', { name, exact: true });
  async function toggle(theme) {
    await button('Switch to ' + theme + ' theme').focus();
    await page.keyboard.press('Enter');
    await page.locator('html.' + theme).waitFor();
    await page.evaluate(async () => {
      document.activeElement?.blur();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => a instanceof CSSTransition)
          .map((a) => a.finished),
      );
    });
  }
  async function check(name, theme = 'dark') {
    await page.locator('html.' + theme).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    await noOverflow(page);
    if (theme === 'dark') {
      const { bright, unreadable } = await page.evaluate(inspect);
      if (bright.length || unreadable.length) {
        console.log(width, name, JSON.stringify({ bright, unreadable }));
        if (!audit) errors.push([name, bright, unreadable]);
      }
    }
    await page.screenshot({
      path: path.join(dir, name + '-' + width + '-' + theme + '.png'),
      fullPage:
        name.startsWith('dashboard') ||
        ['home', 'oht', 'oht-detail', 'reports', 'alarms'].includes(name),
    });
  }
  await login(page, origin);
  await page.locator('#login-card').waitFor();
  await toggle('dark');
  await check('login');
  for (const [name, route] of routes) {
    await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
    await page
      .locator('#main-content > :not([role="status"])')
      .first()
      .waitFor({ state: 'attached' });
    if (route.includes('section='))
      await page.locator('.wtp-section').waitFor();
    if (route.includes('tab='))
      await page
        .locator('nav.detail-views button[aria-pressed=true]')
        .waitFor();
    await check(name);
    if (name === 'home') {
      await button(mobile ? 'Open navigation menu' : 'Operator menu').click();
      await check('menu');
    } else if (name === 'reports' || name === 'history-wtp') {
      await page
        .getByRole('button', { name: /^custom$/i })
        .first()
        .click();
      await check(name + '-dates');
    } else if (name === 'filter') {
      await page.locator('button.media-open').click();
      await page.locator('.media-guide[open]').waitFor();
      await check('filter-guide');
      await page.keyboard.press('Escape');
      await page.locator('.wtp-tools button[aria-expanded]').click();
      await check('filter-readings');
    } else if (name === 'ips' || name === 'wtp') {
      await button('Expand mimic').click();
      await page.locator('dialog.diagram-focus[open]').waitFor();
      await check(name + '-expanded');
      await button('Exit expanded mimic').click();
      if (name === 'ips') {
        const stations = await page
          .locator('.ips-assets a')
          .evaluateAll((links) => links.map((link) => link.pathname));
        assert.equal(stations.length, 10);
        await page.locator('.ips-pumps button:visible').first().focus();
        await page.keyboard.press('Enter');
        await page.locator('dialog.ips-dialog[open]').waitFor();
        await check('ips-closeup');
        for (const url of stations) {
          if (url === route) continue;
          await page.goto(origin + url, { waitUntil: 'domcontentloaded' });
          await page.locator('.ips-stage svg').first().waitFor();
          await check(url.split('/').pop());
        }
        console.log('IPS stations checked', width, stations.length);
      }
    } else if (name === 'oht') {
      if (width < 1024) {
        await page.locator('button[aria-controls="oht-filter-drawer"]').click();
        await page.locator('#oht-filter-drawer').waitFor();
      } else {
        await page.locator('select.scada-grid-filter:visible').first().focus();
        await page.keyboard.press('Enter');
        await page.locator('.scada-options').first().waitFor();
      }
      await check('tank-menu');
    }
  }
  console.log('Dark routes checked', width, routes.length);
  await toggle('light');
  await page.goto(origin + '/login');
  await page.locator('#login-card').waitFor();
  await check('login', 'light');
  if (!audit)
    for (const [name, route] of routes.slice(0, 17)) {
      await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
      await page
        .locator('#main-content > :not([role="status"])')
        .first()
        .waitFor({ state: 'attached' });
      await check(name, 'light');
    }
  await page.close();
  assert.deepEqual(errors, []);
}

(async () => {
  const prefix = 'qa/scada-theme';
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
    for (const width of [1440, 360]) await verify(browser, stack.origin, width);
  } finally {
    await browser?.close();
    await stack.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
