// Run after pnpm build. All samples stay in the in-memory loopback gateway.
const assert = require('node:assert/strict');
const {
  launchStack,
  login,
  playwright,
  until,
} = require('./verify_intake.cjs');

async function verify(browser, plant, values, check) {
  const topic = 'local-acceptance/' + plant;
  const name = plant.toUpperCase();
  const tags = Object.fromEntries(
    Object.keys(values).map((key) => [key, 'fixture_' + key]),
  );
  const stack = await launchStack(300, {
    topic,
    deviceId: name + '-01',
    env: {
      ['MQTT_' + name + '_TOPIC']: topic,
      [name + '_TAG_MAP']: JSON.stringify(tags),
      INTAKE_FLOW_DIRECTION: 'unconfirmed',
      INTAKE_MANIFOLD_CONFIRMED: 'false',
    },
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 800 },
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await login(page, stack.origin);
    await page.goto(stack.origin + '/' + plant);
    await check(page, (changes) =>
      stack.fixture.publish({ ...values, ...changes }),
    );
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await stack.close();
  }
}

async function main() {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    await verify(
      browser,
      'intake',
      {
        flow_m3h: 124,
        totalizer_m3: 555,
        header_pressure_bar: 2,
        p01_run: false,
        p02_run: true,
        p03_run: false,
        p04_run: false,
        p01_trip: false,
        p02_trip: false,
        p03_trip: false,
        p04_trip: false,
      },
      async (page, publish) => {
        await page.getByLabel('Expand process view', { exact: true }).click();
        const scene = page
          .locator('.intake-expanded .intake-scene-svg')
          .first();
        await scene.waitFor();
        const totalizer = page
          .locator(
            '.intake-expanded .intake-meter-readings [data-intake-signal="totalizer_m3"]',
          )
          .first();
        const waves = scene.locator('[data-intake-header-motion="pump"]');
        publish({});
        await until(
          async () => (await waves.count()) === 4,
          'Wave from pump 2 to WTP via the flowmeter',
        );
        assert.equal(
          await scene
            .locator('[data-branch="P-01"] [data-water-layers]')
            .count(),
          0,
        );
        assert.match(await totalizer.innerText(), /555/);
        const motors = () =>
          scene
            .locator('[data-vt-motor]')
            .evaluateAll((nodes) => nodes.map((el) => el.dataset.motorState));
        assert.deepEqual(await motors(), ['off', 'run', 'off', 'off']);
        publish({ p02_run: false, totalizer_m3: 556 });
        await until(
          async () =>
            (await waves.count()) === 0 &&
            (await totalizer.innerText()).includes('556'),
          'Header stops on loss of RUN',
        );
        assert.deepEqual(await motors(), Array(4).fill('off'));
        publish({ flow_m3h: 0, totalizer_m3: 557 });
        await until(
          async () => (await totalizer.innerText()).includes('557'),
          'Totalizer refreshes with zero flow',
        );
        assert.equal(await waves.count(), 0);
        console.log(
          'Intake passed. Unconfirmed manifold, P02 only, RUN off, zero flow and totalizer refresh.',
        );
      },
    );
    await verify(
      browser,
      'wtp',
      {
        ...Object.fromEntries(
          Array.from({ length: 16 }, (_, i) => [
            'filter' + String(i + 1).padStart(2, '0') + '_inlet_level_m',
            1.75,
          ]),
        ),
        inlet_flow_m3h: 100,
        aeration_ph: 7.4,
        aeration_turbidity_ntu: 1.5,
        filter01_flow_m3h: 0,
        filter12_flow_m3h: 4,
        cwr_level_m: 2.3,
        cwr_p01_run: true,
        cwr_p02_run: true,
        cwr_flow_m3h: 20,
        booster_p01_run: true,
        booster_flow_m3h: 0,
      },
      async (page, publish) => {
        const scene = page.getByTestId('wtp-scene').first();
        await scene.waitFor();
        const count = (s) => scene.locator(s).count();
        const branches = () =>
          scene
            .locator('[data-cwr-moving=true]')
            .evaluateAll((els) => els.map((el) => el.dataset.wtpFitting));
        const collector = '[data-wtp-route=clf-to-filters] [data-water-layers]';
        const feed = '[data-filter-feed] [data-water-layers]';
        publish({});
        await until(
          async () =>
            (await count('[data-cwr-inlet=filters]')) === 1 &&
            (await count(collector)) > 0,
          'Common inlet and bed 12 give schematic treatment path',
        );
        assert.equal(await count('[data-clf-inlet] [data-water-layers]'), 3);
        assert.equal(
          await count('[data-wtp-fitting=bypass-gate] [data-water-layers]'),
          0,
        );
        assert.equal(await count(feed), 1);
        assert.equal(
          await count('[data-filter-feed="12"] [data-water-layers]'),
          1,
        );
        assert.deepEqual(await branches(), ['cwr_p01', 'cwr_p02']);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const animations = () =>
          scene.evaluate(
            (el) =>
              el
                .getAnimations({ subtree: true })
                .filter((a) => a.effect.target.closest('[data-water-layers]'))
                .length,
          );
        await until(
          async () => (await animations()) === 0,
          'Reduced motion stops travel',
        );
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await until(async () => (await animations()) > 0, 'Motion resumes');
        publish({
          cwr_flow_m3h: 0,
          booster_flow_m3h: 8,
          filter12_flow_m3h: 0,
          inlet_flow_m3h: 0,
        });
        await until(
          async () =>
            (await count('[data-cwr-inlet=filters]')) === 0 &&
            (await branches()).includes('booster_p01'),
          'Small line independent of stopped big line',
        );
        assert.deepEqual(await branches(), ['booster_p01']);
        assert.equal(await count(feed), 0);
        assert.equal(await count(collector), 0);
        assert.equal(await count('[data-clf-inlet] [data-water-layers]'), 0);
        assert.equal(await count('[data-bed] [data-pct="50"]'), 16);
        await page.goto(new URL('/dashboard?plant=wtp', page.url()).href);
        const chart = page
          .locator('.plant-chart')
          .filter({ hasText: 'Filter inlet levels' });
        await chart.waitFor({ timeout: 10000 });
        const widths = () =>
          chart
            .locator('.plant-bars i')
            .evaluateAll((bars) => bars.map((b) => b.style.width));
        await until(
          async () => (await widths()).filter((v) => v === '50%').length === 16,
          '1.75 m is half full even if it is the highest sample',
        );
        publish({
          filter01_inlet_level_m: 0,
          filter02_inlet_level_m: 3.5,
          filter03_inlet_level_m: 3.8,
        });
        await until(
          async () => (await widths())[0] === '0%',
          'Dashboard updates on a new packet',
        );
        assert.deepEqual((await widths()).slice(0, 4), [
          '0%',
          '100%',
          '100%',
          '50%',
        ]);
        await page.goto(new URL('/wtp?section=filter', page.url()).href);
        const section = page.locator('.wtp-fit [data-bed]');
        await section.first().waitFor({ timeout: 10000 });
        // The diagram renders by column (01, 09, 02, 10, ...).
        const fills = () =>
          section.evaluateAll((beds) =>
            beds
              .sort((a, b) => Number(a.dataset.bed) - Number(b.dataset.bed))
              .map((b) => b.querySelector('[data-wtp-level]').dataset.pct),
          );
        await until(
          async () => (await fills())[2] === '100',
          'Filter section restores current levels',
        );
        assert.deepEqual(await fills(), [
          '0',
          '100',
          '100',
          ...Array(13).fill('50'),
        ]);
        const bed3 = page.locator('.wtp-fit [data-bed="3"]');
        assert.match(await bed3.textContent(), /3\.80/);
        publish({ filter03_inlet_level_m: 0.875 });
        await until(
          async () => (await fills())[2] === '25',
          'Filter section updates without a reload',
        );
        console.log(
          'All 16 filter beds and the WTP dashboard passed the fixed 3.5 m scale checks.',
        );
        console.log(
          'WTP passed. Raw inlet, unmetered clarifiers, lower bed 12, CWR inlet, two independent headers, zero flow and reduced motion.',
        );
      },
    );
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
