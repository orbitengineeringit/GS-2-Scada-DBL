const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function analyzeTop() {
  const { data, info } = await sharp('apps/web/public/assets/debug_top_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  function getPixel(x, y) {
    const idx = (y * w + x) * 3;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Print row by row what is found
  console.log('--- TARGET TOP REGION Y SCAN (0..140) ---');
  for (let y = 0; y < h; y += 2) {
    let nonBg = 0;
    let minX = w, maxX = 0;
    let hasBlue = false;
    for (let x = 0; x < w; x++) {
      const p = getPixel(x, y);
      // Background is ~ [248, 251, 254] or white [255, 255, 255] in header
      const isBg = (p[0] >= 245 && p[1] >= 248 && p[2] >= 250) || (p[0] >= 253 && p[1] >= 253 && p[2] >= 253);
      if (!isBg) {
        nonBg++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (p[2] > 200 && p[0] < 50) hasBlue = true;
      }
    }
    if (nonBg > 5) {
      console.log(`y=${String(y).padStart(3)}: ${String(nonBg).padStart(4)} px (x: ${String(minX).padStart(4)}..${String(maxX).padStart(4)})${hasBlue ? ' [BLUE]' : ''}`);
    }
  }
}

analyzeTop().catch(console.error);
