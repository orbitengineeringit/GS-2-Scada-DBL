const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectNav() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan across y = 15
  console.log('--- NAVBAR SCAN AT Y = 15 ---');
  let nonWhiteRegions = [];
  let inR = false, start = 0;
  for (let x = 0; x < w; x++) {
    const p = getPixel(x, 15);
    const isNW = p[0] < 240 || p[1] < 240 || p[2] < 240;
    if (isNW && !inR) {
      inR = true;
      start = x;
    } else if (!isNW && inR) {
      inR = false;
      nonWhiteRegions.push({ start, end: x - 1, width: x - start, sample: getPixel(start, 15) });
    }
  }
  console.log('Non-white regions in navbar at y=15:');
  nonWhiteRegions.forEach(r => console.log(`  x=${r.start}..${r.end} (w=${r.width}) sample:`, r.sample));
}

inspectNav().catch(console.error);
