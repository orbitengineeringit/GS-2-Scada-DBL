const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function measureTargetLT01() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png'))
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Find boundaries of LT-01 white card in extracted_card_from_target:
  // We know it is roughly x: 500..600, y: 10..60
  let minX = 999, maxX = 0, minY = 999, maxY = 0;
  for (let y = 5; y < 80; y++) {
    for (let x = 500; x < 620; x++) {
      const p = getPixel(x, y);
      // Card interior is white/near-white, card border is slate-200 (~220-240)
      if (p[0] > 245 && p[1] > 245 && p[2] > 245) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  console.log('LT-01 white area in 958x262 coordinates:', { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 });
  // In 1380x378 coordinates (factor 1.4405 x 1.4427):
  console.log('LT-01 in 1380x378 coordinates:', {
    left: Math.round(minX * 1.4405),
    top: Math.round(minY * 1.4427),
    width: Math.round((maxX - minX + 1) * 1.4405),
    height: Math.round((maxY - minY + 1) * 1.4427)
  });
}

measureTargetLT01().catch(console.error);
