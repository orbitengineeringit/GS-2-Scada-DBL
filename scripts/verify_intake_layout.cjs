const { launchStack, login, playwright } = require('./verify_intake.cjs');
const assert = require('node:assert/strict');
async function run() {
  const stack = await launchStack(300, {
    env: process.env.INTAKE_UNKNOWN
      ? {}
      : {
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
      viewport: { width: 1536, height: 729 },
      deviceScaleFactor: 1,
    });
    await login(p, stack.origin);
    p.setDefaultTimeout(6000);
    await p.goto(stack.origin + '/intake');
    const scene = p.locator('.intake-viewport');
    await scene.waitFor();
    for (const [width, height] of [
      [1536, 729],
      [1366, 640],
      [1280, 520],
      [1920, 910],
      [1051, 740],
      [768, 1024],
      [360, 800],
      [320, 680],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(450);
      const bounds = await scene.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const clipped = [...el.querySelectorAll('.intake-anchor')].filter(
          (node) => {
            if (!node.getClientRects().length) return false;
            const b = node.getBoundingClientRect();
            return (
              b.top < box.top ||
              b.bottom > box.bottom ||
              b.left < box.left ||
              b.right > box.right
            );
          },
        );
        return {
          width: box.width,
          bottom: box.bottom,
          clipped: clipped.map((n) => n.dataset.intakeSignal),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      console.log(width, bounds);
      await p.screenshot({
        path:
          'docs/evidence/intake/layout-' +
          (process.env.INTAKE_UNKNOWN ? 'unknown-' : '') +
          width +
          '.png',
      });
      assert.ok(bounds.overflow <= 1);
      assert.deepEqual(bounds.clipped, []);
      if (width > 1050) assert.ok(bounds.bottom <= height + 1);

      const percent = p.getByLabel('Zoom percentage', { exact: true });
      await p.getByLabel('Zoom in', { exact: true }).click();
      assert.equal(await percent.inputValue(), '105');
      await percent.fill('177');
      await percent.press('Enter');
      assert.equal(await p.getByLabel('Zoom slider').inputValue(), '177');
      const offsets = () => scene.evaluate((el) => [el.scrollLeft, el.scrollTop]);
      const [left, top] = await offsets();
      assert.ok(left > 0 && top > 0, 'Zoom should center the drawing');
      const box = await scene.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x - 24, y - 16, { steps: 4 });
      await p.mouse.up();
      const [afterLeft, afterTop] = await offsets();
      assert.ok(afterLeft > left && afterTop > top, 'Drag should pan both axes');
      await p.getByLabel('Fit process', { exact: true }).click();
      assert.equal(await percent.inputValue(), '100');
      assert.deepEqual(await offsets(), [0, 0]);
    }
  } finally {
    await stack.close();
    await browser?.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
