const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectDomeDetails() {
  const { data, info } = await sharp('apps/web/public/assets/target_dome_and_lt.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;

  function getPixel(x, y) {
    const idx = (y * w + x) * 3;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Find all cards inside this 350x160 region:
  // Card is white with a drop shadow / border
  // Print horizontal scan at y = 30 (which is abs y = 154, rel to card y = 30)
  console.log('--- SCAN AT Y = 30 (abs y = 154) ---');
  let nonWhiteSpans = [];
  let inSpan = false, startX = 0;
  for (let x = 0; x < w; x++) {
    const p = getPixel(x, 30);
    // inside card is white [254..255]
    const isW = p[0] >= 253 && p[1] >= 253 && p[2] >= 253;
    if (!isW && !inSpan) {
      inSpan = true;
      startX = x;
    } else if (isW && inSpan) {
      inSpan = false;
      nonWhiteSpans.push({ start: startX, end: x - 1, width: x - startX, sample: getPixel(startX, 30) });
    }
  }
  nonWhiteSpans.forEach(s => console.log(`  Non-white span at x=${s.start}..${s.end} (w=${s.width}) abs: ${s.start + 400}..${s.end + 400}, rel to card: ${s.start + 400 - 38}..${s.end + 400 - 38}`));
}

inspectDomeDetails().catch(console.error);
