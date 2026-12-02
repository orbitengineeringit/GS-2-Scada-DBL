const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectCurPills() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const { data, info } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan across y = 70 in CURRENT
  console.log('--- CURRENT PILLS SCAN AT Y = 70 ---');
  let pillRegions = [];
  let inPill = false, startX = 0;
  for (let x = 30; x < 950; x++) {
    const p = getPixel(x, 70);
    const isPill = !(p[0] >= 248 && p[1] >= 250 && p[2] >= 252);
    if (isPill && !inPill) {
      inPill = true;
      startX = x;
    } else if (!isPill && inPill) {
      inPill = false;
      if (x - startX > 10) {
        pillRegions.push({ start: startX, end: x - 1, width: x - startX, sample: getPixel(Math.round((startX + x)/2), 70) });
      }
    }
  }

  console.log(`Found ${pillRegions.length} pills in CURRENT:`);
  pillRegions.forEach((p, i) => {
    console.log(`  Pill ${i+1}: x=${p.start}..${p.end} (w=${p.width}), center color:`, p.sample);
  });
}

inspectCurPills().catch(console.error);
