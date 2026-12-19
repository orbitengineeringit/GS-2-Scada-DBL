const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');

// Keep the same dialog open through resizes, including phone rotation.
async function checkWtpFit(page, snap) {
  await page.getByLabel('Expand mimic', { exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Expanded mimic' });
  const canvas = modal.locator('.diagram-scroll');
  const percent = modal.getByLabel('Zoom percentage');
  await modal.locator('svg.wtp-scene').waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [1536, 729],
    [1440, 800],
    [1024, 550],
    [768, 1024],
    [360, 800],
    [844, 390],
    [568, 320],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    const checkBounds = async () => {
      assert.equal(await percent.inputValue(), '100');
      const fits = await canvas.evaluate(async (el) => {
        await new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        );
        const dialog = el.closest('dialog');
        const area = el.getBoundingClientRect();
        const scene = el.querySelector('svg.wtp-scene').getBoundingClientRect();
        const nav = dialog.querySelector('.wtp-zones').getBoundingClientRect();
        // Check the actual drawing as well as scrollbars to catch hidden clipping.
        return (
          [el, dialog].every(
            (node) =>
              node.scrollWidth === node.clientWidth &&
              node.scrollHeight === node.clientHeight,
          ) &&
          scene.width > 0 &&
          scene.top >= area.top &&
          scene.bottom <= area.bottom &&
          scene.left >= area.left &&
          scene.right <= area.right &&
          nav.top >= 0 &&
          nav.bottom <= innerHeight &&
          nav.left >= 0 &&
          nav.right <= innerWidth
        );
      });
      assert.ok(fits, 'WTP does not fit ' + width + 'x' + height);
    };
    await checkBounds();
    await snap('unified-wtp-focus-' + width);
    await modal.getByLabel('Zoom in', { exact: true }).click();
    assert.equal(await percent.inputValue(), '105');
    await percent.fill('300');
    await percent.press('Enter');
    assert.ok(
      await canvas.evaluate(
        (el) =>
          el.scrollLeft > 0 &&
          (el.scrollHeight <= el.clientHeight || el.scrollTop > 0),
      ),
      '300% zoom should start within the plant at ' + width + 'x' + height,
    );
    await modal.getByLabel('Fit process').click();
    await checkBounds();
  }
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
}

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
      viewport: { width: 1440, height: 729 },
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

    if (process.argv.includes('--wtp-fit')) {
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await p.goto(stack.origin + '/wtp');
      await checkWtpFit(p, snap);
      assert.deepEqual(errors, []);
      console.log(
        'PASS expanded WTP at Fit, zoom and reset across 8 viewport sizes',
      );
      return;
    }

    const nav = p.locator('nav.detail-views');
    const tabs = nav.getByRole('button');
    const widths = [1440, 1024, 768, 375, 360, 320];
    const fit = async (label) => {
      for (const width of widths) {
        await p.setViewportSize({ width, height: width < 500 ? 800 : 900 });
        if (label.endsWith('-home'))
          await p
            .locator('.plant-summary')
            .evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await p.waitForTimeout(150);
        const problems = await p.evaluate(() => {
          const n = document.querySelector('nav.detail-views');
          const bad = [];
          const content = document.querySelector('.detail-content');
          if (
            n &&
            content &&
            n.getBoundingClientRect().bottom >
              content.getBoundingClientRect().top + 1
          )
            bad.push('tabs below panel');
          if (document.documentElement.scrollWidth > innerWidth + 1)
            bad.push('page ' + document.documentElement.scrollWidth);
          if (n)
            for (const b of n.children) {
              const r = b.getBoundingClientRect();
              if (
                r.right > innerWidth + 1 ||
                r.left < 0 ||
                b.scrollWidth > b.clientWidth + 1 ||
                r.height < 38 ||
                r.width < 44
              )
                bad.push(
                  b.title + ' ' + [r.x, r.width, r.height, b.scrollWidth],
                );
            }
          return bad;
        });
        if (problems.length) errors.push([label, width, problems]);
        if (width === 360 || width === 1440)
          await snap('unified-' + label + '-' + width);
      }
    };
    for (const path of ['oht/OHT-01', 'ips/IPS-04', 'wtp', 'intake']) {
      const name = path.split('/')[0];
      await p.goto(stack.origin + '/' + path);
      await nav.waitFor();
      assert.deepEqual(await tabs.evaluateAll((bs) => bs.map((b) => b.title)), [
        'Process Mimic & Instrumentation',
        'Realtime & Historical Trends',
        'Historical Records',
        'Alarms',
      ]);
      for (const [i, tab] of [
        'process',
        'trends',
        'history',
        'alarms',
      ].entries()) {
        console.log(name, tab);
        if (i) {
          await tabs.nth(i).click();
          await p.locator('.detail-content').waitFor();
          await p.waitForTimeout(250);
          assert.equal(new URL(p.url()).searchParams.get('tab'), tab);
        }
        await p.evaluate(() => scrollTo(0, 0));
        await fit(name + '-' + tab);
        if (tab === 'trends') {
          const heading = p.locator('.detail-content h1').first();
          assert.ok(
            await heading.evaluate(
              (h) =>
                parseFloat(
                  getComputedStyle(h.querySelector('span') ?? h).fontSize,
                ) >= 18,
            ),
            name + ' trend heading',
          );
        }
        if (!i && name === 'wtp') {
          await checkWtpFit(p, snap);
        } else if (!i && name !== 'intake') {
          for (const width of [360, 1440]) {
            await p.setViewportSize({ width, height: 800 });
            await p
              .getByRole('button', { name: 'Expand mimic', exact: true })
              .click();
            const modal = p.getByRole('dialog', { name: 'Expanded mimic' });
            await modal.getByRole('button', { name: /^Zoom in/ }).click();
            await p.waitForTimeout(180);
            assert.ok(
              await modal.evaluate(
                (el) => el.scrollWidth <= el.clientWidth + 1,
              ),
            );
            if (name !== 'oht')
              assert.equal(await modal.locator('output').textContent(), '150%');
            if (width === 360 && name !== 'oht') {
              await modal
                .locator('.diagram-scroll')
                .evaluate((el) => (el.scrollLeft = el.scrollWidth));
              await p.waitForTimeout(100);
              const controls = modal.locator('.ips-values');
              assert.ok(
                await controls.evaluate((el) => {
                  const r = el.getBoundingClientRect();
                  return r.left >= 0 && r.right <= innerWidth + 1;
                }),
                name + ' mobile details should remain visible',
              );
            }
            await snap('unified-' + name + '-focus-' + width);
            await modal.getByRole('button', { name: /^Reset/ }).click();
            await p.keyboard.press('Escape');
            await modal.waitFor({ state: 'hidden' });
          }
        }
      }
      await p.reload();
      await nav.waitFor();
      assert.equal(await tabs.nth(3).getAttribute('aria-pressed'), 'true');
      await tabs.first().focus();
      await p.keyboard.press('Enter');
      await p.waitForURL(stack.origin + '/' + path);
      await p.goBack();
      await p.locator('.detail-content').waitFor();
      if (name === 'ips') {
        await p.locator('.ips-assets a').filter({ hasText: 'IPS-7.1' }).click();
        await p.waitForURL('**/ips/IPS-07.1?tab=alarms');
      }
      if (name === 'oht') {
        await p.goto(stack.origin + '/oht/OHT-03?tab=trends');
        await p.getByRole('heading', { name: 'OHT-03 Trends' }).waitFor();
        assert.equal(
          await p
            .getByRole('button', { name: /Measured Flow|Totalizer Volume/ })
            .count(),
          0,
        );
        await tabs.nth(2).click();
        await p.locator('#history-interval').waitFor();
        assert.equal(await p.locator('#history-interval').inputValue(), '5m');
        assert.doesNotMatch(
          await p.locator('.detail-content').innerText(),
          /Average Flow|Latest Totalizer/,
        );
      }
    }

    for (const plant of ['intake', 'wtp', 'ips', 'oht']) {
      console.log(plant, 'dashboard');
      await p.goto(stack.origin + '/dashboard?plant=' + plant);
      await p.locator('.plant-summary').waitFor();
      assert.equal(await p.locator('.plant-values>div').count(), 5);
      if (plant === 'oht') {
        await p
          .getByLabel('Overhead tank', { exact: true })
          .selectOption('OHT-06');
        await p
          .locator('.plant-summary h2')
          .filter({ hasText: 'OHT-06' })
          .waitFor();
      }
      await fit(plant + '-home');
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.getByLabel('Switch to dark theme').click();
    await p.goto(stack.origin + '/oht/OHT-06?tab=history');
    await p.locator('.detail-content').waitFor();
    // Emulate a 1440 x 900 display at 200% using the responsive CSS viewport.
    // CSS zoom alone would leave the desktop media queries active.
    const tablet = await browser.newPage({
      viewport: { width: 720, height: 450 },
      deviceScaleFactor: 2,
    });
    await login(tablet, stack.origin);
    await tablet.goto(stack.origin + '/oht/OHT-06?tab=history');
    await tablet.locator('.detail-content').waitFor();
    await tablet.getByLabel('Switch to dark theme').click();
    await tablet.getByLabel('Open navigation menu').waitFor();
    await tablet.waitForTimeout(350);
    await tablet.screenshot({
      path: 'docs/evidence/dashboard/unified-dark-zoom.png',
      animations: 'disabled',
    });
    assert.ok(
      await tablet.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    const phone = await browser.newPage({
      viewport: { width: 360, height: 800 },
      hasTouch: true,
      isMobile: true,
    });
    await login(phone, stack.origin);
    phone.setDefaultTimeout(7000);
    phone.on('pageerror', (e) => errors.push(e.message));
    for (const path of ['oht/OHT-06', 'ips/IPS-04', 'wtp', 'intake']) {
      console.log('touch', path);
      await phone.goto(stack.origin + '/' + path);
      const views = phone.locator('nav.detail-views button');
      await views.first().waitFor();
      await phone
        .getByLabel(
          path === 'intake' ? 'Expand process view' : 'Expand mimic',
          { exact: true },
        )
        .tap();
      await phone.getByRole('button', { name: /^Zoom in/ }).tap();
      if (path === 'intake') {
        await phone.waitForTimeout(200);
        await phone.screenshot({
          path: 'docs/evidence/dashboard/unified-intake-focus-360.png',
        });
        const positions = await phone
          .locator(
            '.intake-viewport,.intake-pump-links,.intake-tools,.intake-kpi:not(.intake-title):not(.intake-update)',
          )
          .evaluateAll((els) =>
            els.map((el) => el.getBoundingClientRect().toJSON()),
          );
        for (const a of positions)
          for (const b of positions)
            if (a !== b)
              assert.ok(
                a.right <= b.left + 1 ||
                  a.left >= b.right - 1 ||
                  a.bottom <= b.top + 1 ||
                  a.top >= b.bottom - 1,
                'Intake controls overlap',
              );
      }
      await phone
        .getByRole('button', {
          name: path === 'wtp' ? 'Fit process' : /^Reset/,
        })
        .first()
        .tap();
      await phone
        .getByLabel(
          path === 'intake' ? 'Exit expanded view' : 'Exit expanded mimic',
          { exact: true },
        )
        .tap();
      for (const i of [1, 2, 3, 0]) {
        await views.nth(i).tap();
        await phone
          .locator(
            'nav.detail-views button[aria-pressed=true]:nth-child(' +
              (i + 1) +
              ')',
          )
          .waitFor();
        assert.ok(
          await phone.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS four detail views, mobile, Back, refresh, keyboard, station and unavailable flow',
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
