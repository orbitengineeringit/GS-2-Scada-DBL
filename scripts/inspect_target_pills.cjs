const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTargetPills() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan across y = 70 from x = 30 to 900
  console.log('--- TARGET PILLS SCAN AT Y = 70 ---');
  let pillRegions = [];
  let inPill = false, startX = 0;
  for (let x = 30; x < 950; x++) {
    const p = getPixel(x, 70);
    // Background is white or light
    // Pill has color or border: check if not pure light gray
    const isPill = !(p[0] >= 248 && p[1] >= 251 && p[2] >= 253);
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

  console.log(`Found ${pillRegions.length} pills in TARGET:`);
  pillRegions.forEach((p, i) => {
    console.log(`  Pill ${i+1}: x=${p.start}..${p.end} (w=${p.width}), center color:`, p.sample);
  });
}

inspectTargetPills().catch(console.error);
