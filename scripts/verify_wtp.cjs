// Run after pnpm build. Uses the loopback MQTT and authenticated gateway fixture.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createRequire } = require("node:module");
const { setTimeout: delay } = require("node:timers/promises");
const {
  launchStack,
  login,
  until,
  noOverflow,
  devices,
  playwright,
} = require("./verify_intake.cjs");

const output = path.resolve(__dirname, "../docs/evidence/wtp");
const referencePath = process.env.WTP_QA_REFERENCE;
const referenceCapture = "desktop-reference-state";
const sharp = createRequire(
  path.resolve(__dirname, "../apps/web/package.json"),
)("sharp");
const report = {
  source:
    "Authenticated loopback MQTT gateway, memory storage and browser emulation",
  browsers: {},
  failures: [],
};
const topic = "local-acceptance/wtp";

function fixtureValue(id, i) {
  if (id.endsWith("_run")) return i % 3 !== 0;
  if (id.endsWith("_trip")) return false;
  if (id.endsWith("_pct")) return 42 + (i % 41);
  if (id.endsWith("_level_m")) return +(1.45 + (i % 9) * 0.14).toFixed(2);
  if (id.endsWith("_ph")) return 7.14;
  if (id.endsWith("_m3")) return 462831 + i;
  if (id.endsWith("_m3h")) return 1280 + i;
  return +(1.2 + (i % 8) * 0.22).toFixed(2);
}

async function captureReferenceState(page, scene, fixture, values, snap) {
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await scene.waitFor();
  await page.evaluate(() => document.fonts.ready);

  // Pixel heights sampled from the supplied artwork at 1672 × 941. These
  // derive loopback display percentages from the rendered tank openings.
  const waterlines = {
    inlet_level_pct: 239,
    aeration_level_pct: 389,
    flash_level_pct: 374,
    backwash_level_pct: 157,

    cwr_level_pct: 873,
    sludge_level_pct: 782,
    recirc_level_pct: 892,
    drying_level_pct: 891,
  };
  for (const [port, rows] of [
    ["inlet", [440, 441, 441, 441, 440, 441, 441, 441]],
    ["outlet", [626, 627, 625, 625, 625, 627, 625, 625]],
  ]) {
    for (const [index, row] of rows.entries()) {
      waterlines[
        `filter${String(index + (port === "inlet" ? 1 : 9)).padStart(2, "0")}_inlet_level_pct`
      ] = row;
    }
  }
  const levels = await scene.evaluate((svg, rows) => {
    return Object.fromEntries(
      Object.entries(rows).map(([id, row]) => {
        const tank = Array.from(
          svg.querySelectorAll(`[data-wtp-level="${id}"] > rect`),
        ).at(-1);
        if (!tank) throw Error("Reference fixture tank missing: " + id);
        const bounds = tank.getBoundingClientRect();
        const percent = Math.round(
          ((bounds.bottom - row) / bounds.height) * 100,
        );
        return [id, Math.min(100, Math.max(0, percent))];
      }),
    );
  }, waterlines);
  Object.assign(levels, {
    clf01_level_pct: 100,
    clf02_level_pct: 100,
    clf03_level_pct: 100,
  });
  const running = new Set([
    "inlet_p02_run",
    "clf01_run",
    "clf02_run",
    "clf03_run",
    "flash_mixer_run",
    "wash_p02_run",
    "chlorine_p01_run",
    "chlorine_p03_run",
    "cwr_p01_run",
    "cwr_p02_run",
    "booster_p01_run",
  ]);
  const driveState = Object.fromEntries(
    Object.keys(values)
      .filter((id) => id.endsWith("_run"))
      .map((id) => [id, running.has(id)]),
  );
  fixture.publish({
    ...values,
    ...levels,
    ...driveState,
    filter05_flow_m3h: 0,
    filter08_flow_m3h: 0,
  });
  await until(
    () =>
      scene.evaluate(
        (svg, expected) =>
          Object.entries(expected.levels).every(
            ([id, percent]) =>
              svg
                .querySelector(`[data-wtp-level="${id}"]`)
                ?.getAttribute("data-pct") === String(percent),
          ) &&
          Array.from(svg.querySelectorAll("[data-wtp-drive]")).every(
            (motor) =>
              motor.getAttribute("data-running") ===
              String(expected.driveState[motor.getAttribute("data-wtp-drive")]),
          ),
        { levels, driveState },
      ),
    "WTP artwork comparison fixture did not reach the scene",
  );
  const outletOffsetsPx = {};
  for (const [asset, x, y] of [
    ["first-outlet", 476, 292],
    ["middle-tee", 659, 298.5],
    ["east-tee", 847.5, 291],
  ]) {
    const bounds = await scene
      .locator(`image[href="/assets/wtp-clarifier-${asset}.webp"]`)
      .boundingBox();
    assert.ok(bounds, `Clarifier ${asset} fitting must be visible`);
    const offset = [
      Math.round(bounds.x + bounds.width / 2 - x),
      Math.round(bounds.y + bounds.height / 2 - y),
    ];
    assert.ok(
      Math.max(...offset.map(Math.abs)) <= 4,
      `Clarifier ${asset} fitting offset ${offset.join(", ")} px`,
    );
    outletOffsetsPx[asset] = offset;
  }
  await snap(referenceCapture);
  report.referenceCapture = {
    viewport: [1672, 941],
    source: "Local MQTT visual fixture",
    levels,
    outletOffsetsPx,
  };
}

async function browserChecks(engine, stack, values) {
  const browser = await playwright[engine].launch(
    engine === "chromium" && process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {},
  );
  const record = engine === "chromium";
  const directory = record
    ? await fs.mkdtemp(path.join(os.tmpdir(), "wtp-video-"))
    : null;
  const context = await browser.newContext({
    viewport: { width: 1672, height: 941 },
  });
  const page = await context.newPage();
  const checked = (report.browsers[engine] = {
    version: browser.version(),
    checks: [],
    viewports: [],
  });
  const crashes = [];
  page.on("pageerror", (error) => crashes.push(error.message));
  const snap = async (name) => {
    if (record)
      await page.screenshot({ path: path.join(output, name + ".png") });
  };
  const scene = page.getByTestId("wtp-scene").first();
  const level = scene.locator('[data-wtp-level="cwr_level_pct"]').last();
  const drive = scene.locator('[data-wtp-drive="clf01_run"]').first();
  const flow = scene.locator('[data-wtp-flow="inlet_flow_m3h"]').first();
  const expectAttr = (el, key, value) =>
    until(async () => {
      const actual = await el.getAttribute(key);
      return value instanceof RegExp
        ? value.test(actual ?? "")
        : actual === value;
    }, key + " expected " + value);
  try {
    await page.addInitScript(() => {
      const NativeSocket = window.WebSocket;
      window.WebSocket = class extends NativeSocket {
        constructor(...args) {
          super(...args);
          if (new URL(this.url).pathname === "/api/v1/live")
            window.testOperatorSocket = this;
        }
      };
    });
    await login(page, stack.origin);
    await page.goto(stack.origin + "/wtp");
    await scene.waitFor();
    const plant = page.getByRole("combobox", { name: "Plant", exact: true });
    await plant.selectOption("/intake");
    await page.waitForURL("**/intake");
    await page
      .getByRole("heading", { name: "Intake Well", exact: true })
      .waitFor();
    await page.goto(stack.origin + "/wtp");
    await scene.waitFor();
    checked.checks.push("WTP plant selector opens Intake");
    stack.fixture.publish({
      ...values,
      clf01_run: true,
      cwr_level_pct: 62,
      inlet_flow_m3h: 1275,
    });
    await expectAttr(level, "data-pct", "62");
    await expectAttr(drive, "data-running", "true");
    await expectAttr(flow, "data-direction", "forward");
    assert.equal(
      (await fetch(stack.origin + "/api/v1/wtp/history")).status,
      401,
    );
    await page.evaluate(() => document.fonts.ready);
    await delay(650);
    assert.equal(await scene.locator("[data-wtp-filter]").count(), 8);
    assert.equal(await scene.locator("[data-wtp-lower-filter]").count(), 8);
    assert.equal(await scene.locator('[data-wtp-flow^="filter"]').count(), 16);
    const landmarks = [
      ["wtp-cwr-frame.webp", [[394, 886]]],
      ["wtp-inlet-frame.webp", [[209, 262]]],
      ["flash-mixer", [[657, 408]]],
      ["wtp-mixer-drive.webp", [[659, 349]]],
      ["wtp-weir-frame.webp", [[221, 416]]],
      ["wtp-cabinet.webp", [[191, 558]]],
      ["wtp-post-chlorine.webp", [[761, 819]]],
      [
        "wtp-blower-valve.webp",
        [
          [1242, 169],
          [1242, 294],
        ],
      ],
      [
        // Centre between the upper and lower flow displays (378 and 497 + viewport inset).
        "wtp-filter-column.webp",
        [
          [1016, 546],
          [1102, 546],
          [1187, 546],
          [1272, 546],
          [1357, 546],
          [1441, 546],
          [1525, 546],
          [1608, 546],
        ],
      ],
      [
        "wtp-clarifier-shell.webp",
        [
          [466, 213],
          [655, 213],
          [844, 213],
        ],
      ],
      [
        "wtp-blower.webp",
        [
          [1144, 175],
          [1144, 298],
        ],
      ],
    ];
    checked.referenceOffsetsPx = {};
    for (const [asset, centres] of landmarks) {
      const assetPaths =
        asset === "wtp-blower.webp"
          ? [asset, "wtp-blower-running.webp"]
          : [asset];
      const elements = scene.locator(
        asset === "flash-mixer"
          ? // The first path is the vessel outline. The group includes its cast shadow.
            '[data-wtp-signal="flash_level_pct"] > path:first-of-type'
          : assetPaths
              .map((file) => `image[href="/assets/${file}"]`)
              .join(", "),
      );
      assert.equal(await elements.count(), centres.length, asset + " count");
      for (const [i, [cx, cy]] of centres.entries()) {
        const box = await elements.nth(i).boundingBox();
        assert.ok(box, asset + " must be visible");
        const dx = Math.round(box.x + box.width / 2 - cx);
        const dy = Math.round(box.y + box.height / 2 - cy);
        checked.referenceOffsetsPx[asset + ":" + (i + 1)] = [dx, dy];
        assert.ok(
          Math.max(Math.abs(dx), Math.abs(dy)) <= 8,
          asset + " position: " + [dx, dy],
        );
      }
    }
    await snap("desktop");
    const inletFoam = scene.locator('[data-wtp-agitation="inlet-basin"]');
    await inletFoam.waitFor({ state: "attached" });
    stack.fixture.publish({ inlet_level_pct: 20 });
    await expectAttr(inletFoam, "height", "12");
    stack.fixture.publish({ inlet_level_pct: 0 });
    await inletFoam.waitFor({ state: "detached" });
    stack.fixture.publish({ inlet_level_pct: 80, inlet_flow_m3h: -42 });
    await expectAttr(flow, "data-direction", "reverse");
    assert.equal(await inletFoam.count(), 0);
    stack.fixture.publish({
      inlet_level_pct: values.inlet_level_pct,
      inlet_flow_m3h: 1275,
    });
    await inletFoam.waitFor({ state: "attached" });
    checked.checks.push(
      "Inlet basin foam follows the measured waterline and stops on empty basin or reverse flow",
    );
    const wake = scene.locator('[data-wtp-level="clf01_level_pct"] .wtp-wake');
    const wakePosition = () =>
      wake.first().evaluate((el) => getComputedStyle(el).transform);
    const beforeWake = await wakePosition();
    await until(
      async () => (await wakePosition()) !== beforeWake,
      "Clarifier wake must spread with the running arm",
    );
    const lime = scene.locator('[data-wtp-signal="lime_run"]');
    stack.fixture.publish({ lime_run: true, lime_trip: false });
    await expectAttr(lime, "aria-label", /^LIME DOSING · (ON|RUN)$/);
    stack.fixture.publish({ lime_run: false, lime_trip: true });
    await expectAttr(lime, "aria-label", "LIME DOSING · TRIP");
    await lime.click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    checked.checks.push(
      "Dosing feedback updates at the equipment and its detail opens from the scene",
    );
    const cascade = scene.locator("[data-wtp-cascade]");
    for (const rate of [0, -42, { value: 42, quality: "bad" }]) {
      stack.fixture.publish({ aeration_flow_m3h: rate });
      await until(
        async () => (await cascade.count()) === 0,
        "Inactive aeration cascade",
      );
      stack.fixture.publish({ aeration_flow_m3h: 42 });
      await cascade.waitFor();
    }
    stack.fixture.publish({ aeration_level_pct: 20 });
    await expectAttr(
      scene.locator('[data-wtp-level="aeration_level_pct"]'),
      "data-pct",
      "20",
    );
    const fall = cascade.locator(":scope > svg");
    const submerged = cascade.locator(":scope > g > svg");
    const longFall = Number(await fall.getAttribute("height"));
    assert.equal(await submerged.getAttribute("height"), "17");
    stack.fixture.publish({ aeration_level_pct: 50 });
    await expectAttr(
      scene.locator('[data-wtp-level="aeration_level_pct"]'),
      "data-pct",
      "50",
    );
    assert.ok(Number(await fall.getAttribute("height")) < longFall);
    assert.equal(await submerged.getAttribute("height"), "42.5");
    checked.checks.push(
      "Forward flow activates the weir, bad/zero/reverse flow removes it, measured level shortens the fall",
    );
    const recirc = scene.locator('[data-wtp-drive="recirc_p02_run"]');
    const drying = scene.locator('[data-wtp-drive="drying_p02_run"]');
    stack.fixture.publish({ recirc_p02_run: true, drying_p02_run: false });
    await expectAttr(
      recirc.locator("image"),
      "href",
      "/assets/wtp-pump-run.webp",
    );
    await expectAttr(
      drying.locator("image"),
      "href",
      "/assets/wtp-pump-idle.webp",
    );
    stack.fixture.publish({ recirc_p02_run: false, drying_p02_run: true });
    await expectAttr(
      recirc.locator("image"),
      "href",
      "/assets/wtp-pump-idle.webp",
    );
    await expectAttr(
      drying.locator("image"),
      "href",
      "/assets/wtp-pump-run.webp",
    );
    checked.checks.push(
      "Recirculation and drying bed pumps switch independently from their own feedback",
    );
    const filterSurface = scene.locator(
      '[data-wtp-level="filter01_inlet_level_pct"]',
    );
    const cwrTexture = level.locator("image");
    const transform = () =>
      cwrTexture.evaluate((el) => getComputedStyle(el).transform);
    const initialTransform = await transform();
    await until(
      async () => (await transform()) !== initialTransform,
      "Water texture failed to move",
    );
    const pump = scene.locator('[data-wtp-drive="cwr_p01_run"]');
    const header = scene.locator('[data-wtp-flow="cwr_flow_m3h"]').first();
    stack.fixture.publish({
      cwr_p01_run: true,
      cwr_p01_trip: false,
      cwr_flow_m3h: 0,
    });
    await expectAttr(header, "data-direction", "stopped");
    assert.equal(await level.locator(".wtp-surface-wave").count(), 0);
    const shaft = pump.locator(".wtp-coupling");
    const dashOffset = () =>
      shaft.evaluate((el) => getComputedStyle(el).strokeDashoffset);
    const startingOffset = await dashOffset();
    await until(
      async () => (await dashOffset()) !== startingOffset,
      "Running pump shaft must turn at zero header flow",
    );
    stack.fixture.publish({ cwr_p01_run: false, cwr_flow_m3h: -84 });
    await expectAttr(header, "data-direction", "reverse");
    await expectAttr(pump, "data-running", "false");
    assert.equal(await shaft.count(), 0);
    stack.fixture.publish({ cwr_p01_run: true, cwr_p01_trip: true });
    await until(
      async () => (await pump.locator("text").textContent()) === "CONFLICT",
      "Conflicting CWR motor feedback must be visible",
    );
    assert.equal(await shaft.count(), 0);
    await pump.click();
    const motorDetail = page.locator(".wtp-detail-reading > strong");
    assert.equal(await motorDetail.textContent(), "CONFLICT");
    await snap("pump-conflict");
    stack.fixture.publish({ cwr_p01_trip: false });
    await until(
      async () => /^(ON|RUN)$/.test((await motorDetail.textContent()) ?? ""),
      "Open pump detail must recover with the scene",
    );
    await page.keyboard.press("Escape");
    await expectAttr(pump, "data-running", "true");
    stack.fixture.publish({ cwr_flow_m3h: 1280 });
    await expectAttr(header, "data-direction", "forward");
    const wave = level.locator(".wtp-surface-wave");
    const wavePosition = () =>
      wave.evaluate((el) => getComputedStyle(el).transform);
    const firstPosition = await wavePosition();
    await until(
      async () => (await wavePosition()) !== firstPosition,
      "Surface wave motion with constant measured level",
    );
    checked.checks.push(
      "CWR shaft motion with zero header flow and a stationary pump with reverse header flow",
    );
    const filterColumn = scene.locator('[data-wtp-flow="filter01_flow_m3h"]');
    stack.fixture.publish({ filter01_flow_m3h: -1.2 });
    await expectAttr(filterColumn, "data-direction", "reverse");
    assert.equal(await filterColumn.locator(".wtp-travel.reverse").count(), 1);
    stack.fixture.publish({ filter01_flow_m3h: 0 });
    await expectAttr(filterColumn, "data-direction", "stopped");
    assert.equal(await filterColumn.locator(".wtp-travel").count(), 0);
    await until(
      async () => (await filterSurface.locator(".wtp-agitated").count()) === 0,
      "Zero filter flow must stop its ripples",
    );
    assert.equal(await level.locator(".wtp-agitated").count(), 1);
    checked.checks.push(
      "Surface motion visible at constant level, independent filter stops on zero flow",
    );
    const mixerFoam = scene.locator('[data-wtp-agitation="flash-mixer"]');
    stack.fixture.publish({ flash_level_pct: 62, flash_mixer_run: true });
    await mixerFoam.waitFor({ state: "attached" });
    stack.fixture.publish({ flash_level_pct: { value: 62, quality: "bad" } });
    await mixerFoam.waitFor({ state: "detached" });
    stack.fixture.publish({ flash_level_pct: 62 });
    await mixerFoam.waitFor({ state: "attached" });
    stack.fixture.publish({ flash_mixer_run: false });
    await mixerFoam.waitFor({ state: "detached" });
    checked.checks.push(
      "Flash mixer turbulence requires a valid submerged level and RUN feedback",
    );
    const washWater = scene.locator('[data-wtp-level="cwr_level_pct"]').first();
    const backwashWater = scene.locator(
      '[data-wtp-level="backwash_level_pct"]',
    );
    stack.fixture.publish({ cwr_level_pct: 60, backwash_level_pct: 75 });
    await expectAttr(washWater, "data-pct", "60");
    await expectAttr(level, "data-pct", "60");
    await expectAttr(backwashWater, "data-pct", "75");
    const washFinish = washWater.locator('image[href$="wtp-wash-water.webp"]');
    const backwashFinish = backwashWater.locator(
      'image[href$="wtp-backwash-water.webp"]',
    );
    await expectAttr(washFinish, "height", "31");
    await expectAttr(backwashFinish, "height", "28");
    stack.fixture.publish({ cwr_level_pct: 0 });
    await expectAttr(washWater, "data-pct", "0");
    await expectAttr(washWater.locator("svg"), "height", "0");
    await expectAttr(washFinish, "height", "31");
    await expectAttr(backwashWater, "data-pct", "75");
    stack.fixture.publish({ cwr_level_pct: 60 });
    checked.checks.push(
      "Wash and backwash water textures stay fixed-scale and clip independently at measured levels",
    );
    {
      await page.evaluate(() => document.documentElement.classList.add("dark"));
      const headerLinks = page.locator('nav[aria-label="Primary navigation"]');
      await until(
        async () =>
          (await headerLinks
            .locator('a[href="/dashboard"]')
            .evaluate((el) => getComputedStyle(el).color)) ===
          "rgb(216, 227, 240)",
        "Dark header navigation foreground",
      );
      await snap("desktop-dark");
      await page.evaluate(() =>
        document.documentElement.classList.remove("dark"),
      );
    }
    checked.checks.push(
      "Fresh independent level, motor and signed flow via MQTT and WebSocket",
    );
    stack.fixture.publish({ inlet_flow_m3h: 0, cwr_level_pct: 0 });
    await expectAttr(level, "data-pct", "0");
    await expectAttr(flow, "data-direction", "stopped");
    await expectAttr(drive, "data-running", "true");
    await delay(450);
    stack.fixture.publish({
      inlet_flow_m3h: -175,
      cwr_level_pct: 80,
      clf01_run: false,
    });
    await expectAttr(flow, "data-direction", "reverse");
    await expectAttr(level, "data-pct", "80");
    await expectAttr(drive, "data-running", "false");
    assert.equal(await wake.count(), 0);
    await delay(600);
    checked.checks.push(
      "True zero, reverse flow, stationary clarifier and independent tank movement",
    );
    stack.fixture.publish({ inlet_flow_m3h: { value: 300, quality: "bad" } });
    await expectAttr(flow, "data-direction", "unknown");
    await expectAttr(level, "data-pct", "80");
    checked.checks.push(
      "Bad flow quality stops travel independently of the tank reading",
    );
    await page.reload();
    await expectAttr(level, "data-pct", "80");
    stack.fixture.publish({
      ...values,
      clf01_run: true,
      cwr_level_pct: 64,
      inlet_flow_m3h: 1275,
    });
    await expectAttr(level, "data-pct", "64");
    const history = await page.request.get(
      stack.origin + "/api/v1/wtp/history?signal=cwr_level_pct&resolution=raw",
    );
    assert.ok(history.ok());
    const rows = (await history.json()).records;
    assert.ok(
      rows.some((row) => row.value === 0) &&
        rows.some((row) => row.value === 80),
    );
    const csv = await page.request.get(
      stack.origin + "/api/v1/wtp/export?signal=cwr_level_pct&resolution=raw",
    );
    assert.ok(csv.ok());
    const csvText = await csv.text();
    assert.ok(!csvText.split("\n")[0].includes("Quality"));
    assert.match(csvText, /(CWR level \(%\)|cwr_level_pct),0,/i);
    checked.checks.push(
      "Reloaded snapshot, filtered history and CSV with measured zero",
    );
    for (const [width, height] of [...devices, [1399, 900], [1400, 900]]) {
      await page.setViewportSize({ width, height });
      await noOverflow(page);
      if (width >= 1280) {
        const collisions = await page.evaluate(() => {
          const nav = document.querySelector(
            'nav[aria-label="Primary navigation"]',
          );
          const brand = document.querySelector(".app-wordmark");
          const controls = nav.nextElementSibling;
          if (!nav.getClientRects().length) {
            const menu = controls.querySelector(
              "button[aria-expanded][aria-controls]",
            );
            return (
              !menu?.getClientRects().length ||
              brand.getBoundingClientRect().right >
                controls.getBoundingClientRect().left
            );
          }
          return (
            brand.getBoundingClientRect().right >
              nav.getBoundingClientRect().left ||
            nav.getBoundingClientRect().right >
              controls.getBoundingClientRect().left
          );
        });
        assert.equal(collisions, false, "Header overlap at " + width);
      }
      checked.viewports.push([width, height]);
      if (width === 360) await snap("mobile");
      if (width === 800 && height === 360) await snap("landscape");
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await wake.first().evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    assert.equal(
      await wave.evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    stack.fixture.publish({ aeration_flow_m3h: 42, aeration_level_pct: 20 });
    assert.equal(
      await cascade
        .locator(".wtp-spray")
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    assert.equal(
      await cwrTexture.evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    assert.equal(
      await drive
        .locator(".wtp-clarifier-motion")
        .evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    await page.evaluate(() => scrollTo(0, 0));
    await scene
      .locator('[data-wtp-signal="clf01_run"]')
      .first()
      .click({ force: true });
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 5000 });
    await noOverflow(page);
    await snap("mobile-closeup");
    await page.keyboard.press("Escape");
    await pump.click();
    const enlarged = page
      .getByRole("dialog")
      .locator('[data-wtp-drive="cwr_p01_run"]');
    const bounds = await enlarged.boundingBox();
    assert.ok(
      bounds && bounds.width >= 65,
      "Mobile close-up must enlarge the selected motor",
    );
    await snap("mobile-pump");
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Filter 8 underdrain flow", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByText("filter08_flow_m3h", { exact: true })
      .waitFor();
    await page.keyboard.press("Escape");
    const outlet = scene.locator(
      '[data-wtp-signal="filter16_inlet_level_pct"]',
    );
    await scene
      .locator('[data-wtp-filter="8"] [data-wtp-signal="filter08_flow_m3h"]')
      .last()
      .focus();
    await page.keyboard.press("Tab");
    assert.equal(
      await outlet.evaluate((el) => el === document.activeElement),
      true,
    );
    assert.equal(
      await outlet
        .locator(":scope > rect:first-of-type")
        .evaluate((el) => getComputedStyle(el).stroke),
      "rgb(233, 144, 10)",
      "Keyboard focus must follow the actual outlet frame",
    );
    await page.keyboard.press("Enter");
    await dialog
      .getByText("filter16_inlet_level_pct", { exact: true })
      .waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await scene.locator('[data-wtp-signal="drying_p02_run"]').first().click();
    const dryingDetail = dialog.getByTestId("wtp-scene");
    await dryingDetail.waitFor();
    const [dryingFrame, dryingReturn] = await Promise.all([
      dryingDetail.boundingBox(),
      dryingDetail.locator('[data-wtp-fitting="drying-return"]').boundingBox(),
    ]);
    assert.ok(
      dryingFrame &&
        dryingReturn &&
        dryingReturn.x >= dryingFrame.x &&
        dryingReturn.x + dryingReturn.width <=
          dryingFrame.x + dryingFrame.width,
      "Drying-bed detail must include the pipe return elbow",
    );
    if (engine === "chromium") await snap("mobile-drying-return");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page
      .getByRole("button", { name: "Historical Records", exact: true })
      .click();
    await page.getByRole("table").waitFor();
    await noOverflow(page);
    await page
      .getByRole("button", {
        name: "Realtime & Historical Trends",
        exact: true,
      })
      .click();
    await page
      .locator(".process-trends [role=img]")
      .first()
      .waitFor();
    await page
      .getByRole("button", {
        name: "Process Mimic & Instrumentation",
        exact: true,
      })
      .click();
    await scene.waitFor();
    checked.checks.push(
      "Responsive overview and accessible mobile equipment detail",
    );
    stack.fixture.publish({
      cwr_level_pct: 43,
      cwr_flow_m3h: 38,
      clf01_run: true,
      clf01_trip: false,
    });
    await expectAttr(level, "data-pct", "43");
    await expectAttr(drive, "data-running", "true");
    await page.evaluate(() =>
      window.testOperatorSocket.close(4000, "Local browser disconnect fixture"),
    );
    const status = page.getByTestId("wtp-status");
    await until(
      async () => (await status.textContent()) === "OFFLINE",
      "Browser-only disconnect",
    );
    assert.equal(await level.getAttribute("data-pct"), "43");
    await expectAttr(drive, "data-running", "false");
    assert.equal(
      await scene
        .locator(".wtp-travel, .wtp-surface-wave, .wtp-coupling")
        .count(),
      0,
    );
    assert.ok(stack.fixture.subscribers.size > 0);
    stack.fixture.publish({
      cwr_level_pct: 64,
      cwr_flow_m3h: 25,
      clf01_run: true,
      clf01_trip: false,
    });
    await expectAttr(level, "data-pct", "64");
    await expectAttr(drive, "data-running", "true");
    checked.checks.push(
      "Browser-only disconnect freezes the last waterline and stops motion until a new authenticated snapshot",
    );
    stack.fixture.disconnect();
    await expectAttr(drive, "data-running", "false");
    await until(
      () => stack.fixture.subscribers.size > 0,
      "WTP gateway reconnect",
    );
    stack.fixture.publish({ clf01_run: true, clf01_trip: false });
    await expectAttr(drive, "data-running", "true");
    assert.deepEqual(crashes, []);
    checked.checks.push(
      "Broker loss stops equipment motion and a fresh packet restores it",
    );
    if (record) {
      const recording = await browser.newContext({
        storageState: await context.storageState(),
        viewport: { width: 1672, height: 941 },
        recordVideo: { dir: directory, size: { width: 1672, height: 942 } },
      });
      try {
        const overview = await recording.newPage();
        await overview.goto(stack.origin + "/wtp");
        const reservoir = overview
          .locator('[data-wtp-level="cwr_level_pct"]')
          .last();
        await overview.evaluate(() => {
          const tag = document.createElement("span");
          tag.textContent = "Local MQTT test";
          Object.assign(tag.style, {
            position: "fixed",
            bottom: "8px",
            right: "16px",
            background: "#17384d",
            color: "#fff",
            font: "13px system-ui",
            padding: "4px 9px",
            borderRadius: "5px",
          });
          document.body.append(tag);
        });
        for (const [pct, rate, on] of [
          [35, 870, true],
          [59, 1130, true],
          [76, 0, false],
          [68, -255, true],
        ]) {
          stack.fixture.publish({
            ...values,
            cwr_level_pct: pct,
            cwr_level_m: pct * 0.04,
            cwr_flow_m3h: rate,
            cwr_p01_run: on,
            cwr_p01_trip: false,
            inlet_flow_m3h: rate,
            aeration_level_pct: pct,
            aeration_flow_m3h: rate,
            clf01_run: on,
            flash_mixer_run: on,
            filter01_flow_m3h: on ? 1.75 : 0,
          });
          await expectAttr(reservoir, "data-pct", String(pct));
          await delay(2100);
        }
        const video = overview.video();
        await overview.close();
        await video.saveAs(path.join(output, "wtp-motion.webm"));
      } finally {
        await recording.close();
      }
      await verifyIsolatedAge(browser, values);
      await verifyDemo(browser);
      await verifyUnmapped(browser);
      checked.checks.push(
        "Unmapped WTP shows unknown water levels and stationary pipes and equipment",
      );
      checked.checks.push(
        "Explicit simulator updates the WTP overview and selected equipment with visible demo labels",
      );
      checked.checks.push(
        "Isolated stale pressure age advances while a fresh pump runs, then recovers to measured zero",
      );
      if (referencePath) {
        await captureReferenceState(page, scene, stack.fixture, values, snap);
      }
    }
  } catch (error) {
    await page
      .screenshot({ path: path.join(output, "failure-" + engine + ".png") })
      .catch(() => {});
    throw error;
  } finally {
    await context.close();
    await browser.close();
    if (directory) await fs.rm(directory, { recursive: true, force: true });
  }
}

async function verifyUnmapped(browser) {
  const stack = await launchStack(300, {
    env: { MQTT_WTP_TOPIC: undefined, WTP_TAG_MAP: "{}" },
  });
  const page = await browser.newPage({
    viewport: { width: 1672, height: 941 },
  });
  try {
    await login(page, stack.origin);
    await page.goto(stack.origin + "/wtp");
    await until(
      async () =>
        (await page.getByTestId("wtp-status").textContent()) === "—",
      "Unmapped WTP source",
    );
    const scene = page.getByTestId("wtp-scene").first();
    await scene
      .locator('[data-wtp-level="cwr_level_pct"]')
      .last()
      .waitFor({ state: "attached" });
    assert.equal(
      await scene.locator('[data-wtp-level]:not([data-pct="unknown"])').count(),
      0,
    );
    assert.equal(
      await scene
        .locator(
          '.wtp-travel, .wtp-coupling, .wtp-clarifier-motion, [data-running="true"]',
        )
        .count(),
      0,
    );
    await page.screenshot({ path: path.join(output, "unmapped.png") });
  } finally {
    await page.close();
    await stack.close();
  }
}

async function verifyDemo(browser) {
  const demo = await launchStack(300, {
    env: {
      ENABLE_DEMO_SIMULATOR: "true",
      SIMULATOR_PUBLISH_INTERVAL_MS: "1000",
      MQTT_INTAKE_TOPIC: undefined,
      INTAKE_TAG_MAP: "{}",
      MQTT_WTP_TOPIC: undefined,
      WTP_TAG_MAP: "{}",
    },
  });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  try {
    await login(page, demo.origin);
    await page.goto(demo.origin + "/wtp");
    const status = page.getByTestId("wtp-status");
    await until(
      async () => (await status.textContent()) === "DEMO / SIMULATION",
      "Demo source label",
    );
    const tank = page
      .getByTestId("wtp-scene")
      .first()
      .locator('[data-wtp-level="cwr_level_pct"]')
      .last();
    await until(
      async () => Number(await tank.getAttribute("data-pct")) > 0,
      "First demo waterline",
    );
    const previous = await tank.getAttribute("data-pct");
    await until(
      async () => (await tank.getAttribute("data-pct")) !== previous,
      "Next demo waterline",
    );
    await page.locator('[data-wtp-drive="cwr_p01_run"]').first().click();
    await page
      .getByRole("dialog")
      .getByText("Gandhisagar WTP · DEMO / SIMULATION")
      .waitFor();
    await page.screenshot({ path: path.join(output, "demo-mobile.png") });
  } finally {
    await page.close();
    await demo.close();
  }
}

async function verifyIsolatedAge(browser, values) {
  const isolated = await launchStack(3, gatewayOptions(Object.keys(values)));
  const tab = await browser.newPage({ viewport: { width: 1672, height: 941 } });
  let refresh;
  try {
    await login(tab, isolated.origin);
    await tab.goto(isolated.origin + "/wtp");
    const scene = tab.getByTestId("wtp-scene").first();
    await scene.waitFor();
    const fresh = { ...values, cwr_p01_run: true, cwr_p01_trip: false };
    delete fresh.inlet_pressure_bar;
    isolated.fixture.publish({ ...fresh, inlet_pressure_bar: 7 });
    refresh = setInterval(() => isolated.fixture.publish(fresh), 800);
    const face = scene.locator('[data-wtp-signal="inlet_pressure_bar"] text');
    await until(
      async () => /STALE \d+s/.test(await face.textContent()),
      "Stale pressure age on instrument",
    );
    const first = await face.textContent();
    await until(
      async () => (await face.textContent()) !== first,
      "Stale pressure age must advance",
    );
    assert.equal(
      await scene
        .locator('[data-wtp-drive="cwr_p01_run"] .wtp-coupling')
        .count(),
      1,
    );
    await tab.screenshot({ path: path.join(output, "isolated-stale.png") });
    isolated.fixture.publish({ inlet_pressure_bar: 0 });
    await until(
      async () => (await face.textContent()) === "0 bar",
      "Fresh zero must replace stale age",
    );
  } finally {
    clearInterval(refresh);
    await tab.close();
    await isolated.close();
  }
}

function gatewayOptions(ids) {
  return {
    topic,
    deviceId: "WTP-01",
    env: {
      MQTT_WTP_TOPIC: topic,
      WTP_TAG_MAP: JSON.stringify(
        Object.fromEntries(ids.map((id) => [id, "fixture_" + id])),
      ),
    },
  };
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  if (referencePath) {
    const { width, height } = await sharp(referencePath).metadata();
    assert.deepEqual([width, height], [1672, 941], "WTP reference dimensions");
  }
  const { WTP_SIGNAL_IDS } =
    await import("../packages/contracts/dist/index.js");
  const values = Object.fromEntries(
    WTP_SIGNAL_IDS.map((id, i) => [id, fixtureValue(id, i)]),
  );
  const stack = await launchStack(300, gatewayOptions(WTP_SIGNAL_IDS));
  try {
    for (const engine of (
      process.env.WTP_QA_ENGINES || "chromium,firefox,webkit"
    ).split(",")) {
      try {
        await browserChecks(engine, stack, values);
      } catch (error) {
        report.failures.push(engine + ": " + error.message);
        console.error(report.failures.at(-1));
      }
    }
    if (referencePath && report.referenceCapture && !report.failures.length) {
      const sides = await Promise.all(
        [referencePath, path.join(output, referenceCapture + ".png")].map(
          (file) =>
            sharp(file).resize(836, 471, { fit: "fill" }).png().toBuffer(),
        ),
      );
      const comparison = await sharp({
        create: { width: 1672, height: 471, channels: 3, background: "white" },
      })
        .composite(sides.map((input, i) => ({ input, left: i * 836, top: 0 })))
        .png()
        .toBuffer();
      await fs.writeFile(
        path.join(output, "reference-comparison.png"),
        comparison,
      );
      for (const [name, left, top, width, height, scale] of [
        ["toolbar", 8, 50, 1125, 58, 1],
        ["inlet-station", 16, 114, 412, 187, 1],
        ["filter-bank", 954, 365, 264, 358, 1],
        ["clarifier-header", 387, 255, 589, 110, 1],
        ["clarifier-valves", 389, 120, 578, 197, 1],
        ["wash-blowers", 1044, 114, 530, 248, 1],
        ["aeration", 85, 336, 235, 145, 2],
        ["flash-mixer", 526, 318, 260, 150, 1],
        ["chemical-dosing", 145, 470, 758, 165, 1],
        ["reservoir", 60, 630, 700, 306, 1],
        ["sludge", 944, 725, 703, 215, 1],
      ]) {
        const crops = await Promise.all(
          [referencePath, path.join(output, referenceCapture + ".png")].map(
            (file) =>
              sharp(file)
                .extract({ left, top, width, height })
                .resize(width * scale, height * scale)
                .png()
                .toBuffer(),
          ),
        );
        const detail = await sharp({
          create: {
            width: width * scale * 2 + 2,
            height: height * scale,
            channels: 3,
            background: "white",
          },
        })
          .composite(
            crops.map((input, i) => ({
              input,
              left: i * (width * scale + 2),
              top: 0,
            })),
          )
          .png()
          .toBuffer();
        await fs.writeFile(path.join(output, name + "-comparison.png"), detail);
      }
    }
  } finally {
    await stack.close();
    await fs.writeFile(
      path.join(output, "browser-results.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
  }
  if (report.failures.length) throw Error(report.failures.join("\n"));
  console.log("WTP browser verification passed");
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
