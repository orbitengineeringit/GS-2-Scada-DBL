const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectLtTop() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan vertical line at x = 570 (rel to card: 532) from y = 120 to y = 220
  console.log('Vertical scan through LT-01 card at x = 570:');
  for (let y = 120; y <= 210; y++) {
    const p = getPixel(570, y);
    // inside card is white [254..255]
    if (p[0] < 250 || p[1] < 250 || p[2] < 250) {
      console.log(`  y=${y} (rel to card: ${y - 124}):`, p);
    }
  }
}

inspectLtTop().catch(console.error);
