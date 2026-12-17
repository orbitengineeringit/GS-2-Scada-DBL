const {
  launchStack,
  login,
  playwright,
  noOverflow,
} = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'docs/evidence/';

const overview = process.argv.includes('--overview');
const desktop = overview || process.argv.includes('--desktop');
async function check() {
  const stack = await launchStack(300, {
    env: {
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
    },
  });
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: overview
        ? { width: 1366, height: 640 }
        : desktop
          ? { width: 1672, height: 942 }
          : { width: 360, height: 800 },
      deviceScaleFactor: desktop ? 1 : 1.5,
      hasTouch: !overview,
    });
    await login(page, stack.origin);

    const sections =
      (!overview && desktop) || process.argv.includes('--sections');
    for (const id of sections ? ['wtp'] : ['intake', 'wtp']) {
      await page.goto(stack.origin + '/' + id);
      await page.locator('.' + id + '-viewport').waitFor();
      await page
        .getByText('DEMO / SIMULATION', { exact: true })
        .first()
        .waitFor({ timeout: 5000 });
      if (overview) {
        await page.waitForTimeout(650);
        await page.mouse.move(1, 1);
        await page.screenshot({ path: dir + id + '/overview-fit.png' });
        const scene = page.locator('.' + id + '-viewport');
        const bounds = await scene.boundingBox();
        assert.ok(bounds.y + bounds.height <= 640 && bounds.y >= 0);
        const animations = await scene.evaluate(
          (el) =>
            el
              .getAnimations({ subtree: true })
              .filter(
                (a) =>
                  a.playState === 'running' &&
                  a.effect.getTiming().iterations === Infinity,
              ).length,
        );
        assert.ok(animations > 0);
        if (id === 'wtp') {
          const rows = page.locator('.wtp-filter-summary button');
          assert.equal(await rows.count(), 32);
          assert.ok(await rows.last().isVisible());
          assert.ok(
            await rows
              .last()
              .evaluate((el) => el.getBoundingClientRect().bottom <= 640),
          );
        }
        console.log(id, bounds, animations);
      }
      const frames = [];
      const session = await page.context().newCDPSession(page);
      session.on('Page.screencastFrame', ({ data, sessionId }) => {
        frames.push(Buffer.from(data, 'base64'));
        void session
          .send('Page.screencastFrameAck', { sessionId })
          .catch(() => {});
      });
      const capture = (ms) => page.waitForTimeout(ms);
      await session.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 90,
        everyNthFrame: desktop ? 2 : 1,
      });
      const started = Date.now();
      const inspect = async (name) => {
        if (!desktop) return;
        const scene = page.locator(
          name === 'overview'
            ? '.wtp-viewport .wtp-scene'
            : '.wtp-section .wtp-scene',
        );
        await scene.waitFor();
        await page.waitForTimeout(550);
        const evidence = await scene.evaluate(async (svg) => {
          const tracks = [
            ...svg.querySelectorAll('[data-wtp-drive], [data-wtp-flow]'),
          ].map((el) => {
            const active =
              el.dataset.running === 'true' ||
              ['forward', 'reverse'].includes(el.dataset.direction);
            const moving = [
              ...el.querySelectorAll(
                '.wtp-clarifier-motion,.wtp-coupling,.wtp-blower-motion,.wtp-travel,.wtp-mixer-motion',
              ),
            ].find(
              (node) => node.closest('[data-wtp-drive],[data-wtp-flow]') === el,
            );
            const sample = () =>
              moving
                ? getComputedStyle(moving).transform +
                  ' ' +
                  getComputedStyle(moving).strokeDashoffset
                : null;
            return {
              id: el.dataset.wtpDrive || el.dataset.wtpFlow,
              active,
              sample,
              before: sample(),
            };
          });
          await new Promise((r) => setTimeout(r, 165));
          return tracks.map(({ id, active, sample, before }) => ({
            id,
            active,
            moved: sample() !== before,
          }));
        });
        console.log(
          name,
          evidence.length,
          evidence.filter((x) => x.moved).length,
          evidence.filter((x) => x.active !== x.moved),
        );
        assert.ok(
          evidence.length && evidence.every((x) => x.active === x.moved),
          name + ' motion mismatch',
        );
        fs.writeFileSync(
          dir + 'wtp/' + name + '-motion.json',
          JSON.stringify(evidence, null, 2),
        );
        await page.screenshot({ path: dir + 'wtp/' + name + '-desktop.png' });
      };
      if (overview) {
        await capture(3200);
        if (id === 'wtp') {
          await page
            .locator('g[data-wtp-signal="filter16_flow_m3h"] text')
            .first()
            .hover();
          await page
            .locator('.wtp-preview')
            .filter({ hasText: 'Filter 16' })
            .waitFor({ timeout: 3000 });
          await capture(1900);
          await page.mouse.move(1, 1);
          await capture(1050);
          await page
            .locator('g[data-wtp-signal="inlet_flow_m3h"] text')
            .first()
            .hover();
          await capture(1900);
          await page.mouse.move(1, 1);
        }
        await capture(id === 'wtp' ? 1600 : 5200);
        assert.equal(await page.evaluate(() => scrollY), 0);
      } else {
        await inspect('overview');
        await capture(desktop ? 3400 : 2500);
        if (sections) {
          await page.locator('[data-zone="clf"]').first().tap();
          await inspect('clf');
          await capture(desktop ? 3900 : 2400);
          for (const label of [
            'Chemical',
            'Filter',
            'Blower',
            'CWR',
            'Sludge pump',
          ]) {
            await page
              .locator('.wtp-switch')
              .getByRole('button', { name: label, exact: true })
              .tap();
            await inspect(label.toLowerCase().split(' ')[0]);
            await capture(desktop ? 3900 : 2300);
            if (!desktop && label === 'Filter') {
              await page
                .locator(
                  '.wtp-bed button[data-wtp-signal="filter16_flow_m3h"]',
                )
                .tap();
              await capture(1500);
              await page.locator('.wtp-back').tap();
            }
          }
        } else if (id === 'intake') {
          await page
            .locator('.intake-pump-links button:has([data-state="RUN"])')
            .first()
            .tap({ timeout: 5000 });
          await capture(4500);
        } else {
          await page.locator('[data-zone="clf"]').first().tap();
          await capture(2400);
          await page.locator('.wtp-dismiss').tap();
          await page.locator('[data-zone="filter"]').first().tap();
          await capture(1600);
          await page.locator('.wtp-zone-readings button').last().tap();
          await page.locator('.wtp-detail-reading').waitFor({ timeout: 3000 });
          await page.waitForTimeout(200);
          assert.ok(
            await page
              .locator('dialog[open]')
              .evaluate((el) => el.scrollTop < 5),
          );
          await capture(2400);
        }
      }
      await session.send('Page.stopScreencast');
      const elapsed = (Date.now() - started) / 1000;
      await session.detach();
      console.log(id, frames.length, elapsed);
      require('node:child_process').execFileSync(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          String(frames.length / elapsed),
          '-vcodec',
          'mjpeg',
          '-i',
          'pipe:0',
          '-pix_fmt',
          'yuv420p',
          '-c:v',
          'libx264',
          '-crf',
          '16',
          '-movflags',
          '+faststart',
          dir +
            id +
            (overview
              ? '/overview-fit.mp4'
              : desktop
                ? '/sections-desktop.mp4'
                : sections
                  ? '/sections-mobile.mp4'
                  : '/mobile-demo.mp4'),
        ],
        { input: Buffer.concat(frames) },
      );
    }
  } finally {
    await browser.close();
    await stack.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
