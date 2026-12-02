const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function measureLt01Rect() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan horizontal line y = 155 (which cuts through LT-01 card)
  // Let's find the left border and right border of the LT-01 card
  // Let's scan from x = 450 to 650 at y = 155
  console.log('LT-01 scan at y = 155:');
  for (let x = 480; x <= 620; x++) {
    const p = getPixel(x, 155);
    // If border pixel (darker than white)
    if (p[0] < 240 && p[1] < 240 && p[2] < 245) {
      console.log(`  border at x=${x} (rel to card: ${x-38}):`, p);
    }
  }

  // Scan vertical line x = 550 from y = 125 to 210
  console.log('LT-01 scan at x = 550:');
  for (let y = 125; y <= 205; y++) {
    const p = getPixel(550, y);
    if (p[0] < 240 && p[1] < 240 && p[2] < 245) {
      console.log(`  border at y=${y} (rel to card: ${y-124}):`, p);
    }
  }
}

measureLt01Rect().catch(console.error);
