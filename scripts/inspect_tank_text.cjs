const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTankText() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');

  // Tank bowl text is in card around x = 500..560, y = 160..220
  const { data: tgt } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const { data: cur } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });

  const w = 1024;
  function getPixel(d, x, y) {
    const idx = (y * w + x) * 3;
    return [d[idx], d[idx+1], d[idx+2]];
  }

  console.log('--- TARGET TANK BOWL TEXT SEARCH ---');
  for (let y = 160; y <= 220; y++) {
    for (let x = 480; x <= 560; x++) {
      const p = getPixel(tgt, x, y);
      // Dark text on tank bowl: r < 50, g ~ 50..90, b ~ 100..150
      if (p[0] < 50 && p[1] < 90 && p[2] > 90) {
        console.log(`Target tank text pixel at x=${x}, y=${y}:`, p);
        break;
      }
    }
  }

  console.log('\n--- CURRENT TANK BOWL TEXT SEARCH ---');
  for (let y = 160; y <= 220; y++) {
    for (let x = 480; x <= 560; x++) {
      const p = getPixel(cur, x, y);
      if (p[0] < 50 && p[1] < 90 && p[2] > 90) {
        console.log(`Current tank text pixel at x=${x}, y=${y}:`, p);
        break;
      }
    }
  }
}

inspectTankText().catch(console.error);
