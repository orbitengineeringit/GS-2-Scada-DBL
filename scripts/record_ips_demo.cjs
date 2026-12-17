const { launchStack, login, playwright } = require('./verify_intake.cjs');
const { execFileSync } = require('node:child_process');

const assert = require('node:assert/strict');
async function record(browser, id) {
  const stack = await launchStack(300, {
    env: {
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: undefined,
      ENABLE_DEMO_SIMULATOR: 'true',
      SIMULATOR_PUBLISH_INTERVAL_MS: '1000',
    },
  });
  const page = await browser.newPage({
    viewport: { width: 1672, height: 942 },
    reducedMotion: 'no-preference',
  });
  try {
    await login(page, stack.origin);
    await page.goto(stack.origin + '/ips/IPS-' + (id < 10 ? '0' : '') + id);
    await page
      .locator('[data-testid="ips-status"]')
      .filter({ hasText: 'DEMO' })
      .waitFor({ timeout: 9000 });
    const rotor = page.locator('.ips-impeller-motion');
    await rotor.first().waitFor({ timeout: 6000 });
    const frames = [],
      seen = new Set(),
      angles = new Set(),
      offsets = new Set();
    const start = Date.now();
    while (Date.now() - start < 12800) {
      if (id === 4) {
        const pumps = await page.evaluate(() =>
          Array.from(document.querySelectorAll('[data-ips-pump]'), (p) => {
            const flow = p.querySelector('.ips-branch-motion'),
              rotor = p.querySelector('.ips-impeller-motion');
            return {
              id: p.dataset.ipsPump,
              run: p.dataset.running === 'true',
              path: flow?.getAttribute('d'),
              angle: rotor && getComputedStyle(rotor).transform,
              offset: flow && getComputedStyle(flow).strokeDashoffset,
              fill: !!p.querySelector('path[stroke="#299ccd"]'),
              animations: p.getAnimations({ subtree: true }).length,
            };
          }),
        );
        const active = pumps.filter((p) => p.run).sort((a, b) => a.id - b.id);
        const stage = active.map((p) => p.id).join(',');
        if (stage !== '1,4' && stage !== '1,2,4') break;
        if (!seen.has(stage))
          console.log(
            stage,
            Date.now() - start,
            active.map((p) => p.path),
          );
        seen.add(stage);
        assert.equal(pumps.length, 5);
        for (const p of pumps) {
          assert.ok(p.fill);
          if (!p.run) {
            assert.equal(p.animations, 0);
            assert.ok(!p.path);
            continue;
          }
          assert.ok(p.angle && p.offset);
          angles.add(p.angle);
          offsets.add(p.offset);
          assert.ok(
            p.path.endsWith(
              {
                1: 'V444q0-24 24-24H1630',
                2: 'V420',
                4: 'V524q0-24 24-24H1630',
              }[p.id],
            ),
          );
          assert.equal(p.path.startsWith('M473 694'), p.id === '4');
        }
      } else {
        const state = await page.evaluate(() => {
          const p = document.querySelector(
            '[data-ips-pump][data-running="true"]',
          );
          const flow = p?.querySelector('.ips-branch-motion');
          return p && flow
            ? [
                p.dataset.ipsPump,
                flow.getAttribute('d'),
                getComputedStyle(p.querySelector('.ips-impeller-motion'))
                  .transform,
                getComputedStyle(flow).strokeDashoffset,
              ]
            : null;
        });
        if (state) {
          const [n, d, angle, offset] = state;
          angles.add(angle);
          offsets.add(offset);
          assert.ok(d.startsWith('M473 694'));
          assert.ok(
            d.endsWith(
              id === 4
                ? 'H1630'
                : [1, 3, 6, 8].includes(id)
                  ? 'H1545'
                  : 'H1560',
            ),
          );
          if (!seen.has(n)) {
            console.log(id, n, d);
            seen.add(n);
          }
        }
      }
      frames.push(
        await page.screenshot({
          type: 'jpeg',
          quality: 92,
          clip: { x: 0, y: 160, width: 1672, height: 648 },
        }),
      );
    }
    const fps = (frames.length * 1000) / (Date.now() - start);
    console.log(id, frames.length, fps);
    assert.ok(seen.size >= 2 && angles.size > 10 && offsets.size > 10);
    console.log(angles.size, offsets.size);
    execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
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
        'docs/evidence/ips/demo-' + id + (id === 4 ? '-multi' : '') + '.mp4',
      ],
      { input: Buffer.concat(frames) },
    );
  } finally {
    await page.close();
    await stack.close();
  }
}
(async () => {
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    for (const id of process.argv.includes('--multi') ? [4] : [1, 4, 7.1])
      await record(browser, id);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
