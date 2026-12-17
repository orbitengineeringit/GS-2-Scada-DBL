const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
async function main() {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  const stack = await launchStack(300, {
    env: {
      ENABLE_DEMO_SIMULATOR: 'true',
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
    },
  });
  const results = [];
  const stations =
    require('../packages/contracts/dist/index.js').IPS_STATION_IDS;
  try {
    const p = await browser.newPage();
    await login(p, stack.origin);
    for (const [path, selector] of [
      ['wtp', '.wtp-viewport'],
      ['intake', '.intake-viewport'],
      ...stations.map((id) => ['ips/' + id, '.ips-panel']),
      ['oht/OHT-01', '.oht-mimic-fit'],
    ]) {
      await p.goto(stack.origin + '/' + path);
      await p.locator(selector).waitFor({ timeout: 6000 });
      await p.evaluate(() => document.fonts.ready);
      const rows = [];
      for (const [width, height] of [
        [1536, 729],
        [1366, 640],
        [1920, 910],
        [1672, 941],
        [1280, 520],
        [1024, 600],
        [360, 800],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForTimeout(180);
        const row = await p.locator(selector).evaluate((e) => {
          const root = document.scrollingElement,
            main = document.querySelector('main');
          return {
            extra: root.scrollHeight - innerHeight,
            space: Math.round(innerHeight - e.getBoundingClientRect().bottom),
            padding: getComputedStyle(main).paddingBottom,
            after: [...main.querySelectorAll('*')]
              .filter(
                (n) =>
                  n.getBoundingClientRect().top >=
                    e.getBoundingClientRect().bottom && n.offsetHeight > 10,
              )
              .slice(0, 3)
              .map((n) => n.className.toString().slice(0, 30)),
          };
        });
        const fixed =
          path === 'wtp'
            ? width > 1050
            : path.startsWith('ips/') && width > 900;
        let wheel;
        if (width === 1536 || width === 360) {
          await p.mouse.move(5, 250);
          await p.mouse.wheel(0, 420);
          if (row.extra > 0) {
            await p.waitForFunction(() => window.scrollY > 0, undefined, { timeout: 3000 });
          } else {
            await p.waitForTimeout(180);
          }
          wheel = await p.evaluate(() => scrollY);
          await p.evaluate(() => scrollTo(0, 0));
          if (
            (width === 1536 && ['wtp', 'ips/IPS-01'].includes(path)) ||
            (width === 360 && path === 'intake')
          ) {
            await p.waitForTimeout(100);
            await p.screenshot({
              path:
                'docs/evidence/desktop-fit/scroll-' +
                path.replace('/', '-') +
                '-' +
                width +
                '.png',
            });
          }
        }
        rows.push([width, row.extra, row.space]);
        results.push({ path, width, height, fixed, wheel, ...row });
      }
      console.log(
        path,
        rows.map((r) => r[1]),
      );
    }
    fs.writeFileSync(
      'docs/evidence/desktop-fit/scroll.json',
      JSON.stringify(results, null, 2),
    );
    const failures = results.filter((r) =>
      r.fixed
        ? r.extra !== 0 || r.space < 0 || r.wheel > 0
        : r.extra > 0 && r.wheel === 0,
    );
    console.log('failures', failures);
    assert.equal(failures.length, 0);
  } finally {
    await browser.close();
    await stack.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
