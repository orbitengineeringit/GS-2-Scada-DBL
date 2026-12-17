// Run after pnpm build. Both gateway instances use a loopback broker and memory storage.
const { launchStack, login, playwright, until } = require('./verify_intake.cjs');

const env = {
  MQTT_INTAKE_TOPIC: 'dbl/gandhisagar/intake/v1/INTAKE-01/telemetry',
  MQTT_WTP_TOPIC: 'dbl/gandhisagar/wtp/v1/WTP-01/telemetry',
  INTAKE_TAG_MAP: 'contract-ids',
  WTP_TAG_MAP: 'contract-ids',
  INTAKE_MANIFOLD_CONFIRMED: 'false',
  INTAKE_FLOW_DIRECTION: 'unconfirmed',
};

async function checkPlant(browser, plant) {
  const intake = plant === 'intake';
  const deviceId = intake ? 'INTAKE-01' : 'WTP-01';
  const topic = intake ? env.MQTT_INTAKE_TOPIC : env.MQTT_WTP_TOPIC;
  const signal = intake ? 'well_level_pct' : 'cwr_level_pct';
  const stack = await launchStack(300, { topic, deviceId, tagPrefix: '', env });
  try {
    const page = await browser.newPage();
    try {
      await login(page, stack.origin);
      await page.goto(stack.origin + '/' + plant);
      const gauge = page.locator(intake ? '[data-water-level]' : '[data-wtp-level="cwr_level_pct"]').first();
      await gauge.waitFor({ state: 'attached' });
      for (const percent of [27, 81, 0]) {
        stack.fixture.publish({ [signal]: percent });
        await until(
          async () => (await gauge.getAttribute(intake ? 'data-percent' : 'data-pct')) === String(percent),
          deviceId + ' waterline did not reach ' + percent,
        );
      }
      console.log(deviceId, topic, 'verified 27%, 81%, 0%');
    } finally {
      await page.close();
    }
  } finally {
    await stack.close();
  }
}

async function main() {
  const browser = await playwright.chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    await checkPlant(browser, 'intake');
    await checkPlant(browser, 'wtp');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
