const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function checkCard() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');

  const { data: tgt, info: tgtInfo } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });

  const w = tgtInfo.width;
  const h = tgtInfo.height;

  function findCardEdges(data, label) {
    console.log(`\n=== Finding card edges for ${label} ===`);
    // The page background is #F8FAFC or similar grayish/blueish tint (e.g. rgb ~ 248, 250, 252)
    // The card inside is white (255, 255, 255) and has a border around y ~ 125..387
    // Let's inspect along y = 200 from x = 0 to 100
    for (let x = 0; x < 100; x++) {
      const idx = (200 * w + x) * tgtInfo.channels;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      // if border or card interior found
      if (r > 250 && g > 250 && b > 250) {
        console.log(`Left white interior starts at x = ${x} (RGB: ${r},${g},${b})`);
        break;
      }
    }
    for (let x = w - 1; x > 900; x--) {
      const idx = (200 * w + x) * tgtInfo.channels;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      if (r > 250 && g > 250 && b > 250) {
        console.log(`Right white interior ends at x = ${x} (RGB: ${r},${g},${b})`);
        break;
      }
    }
    // Check top edge along x = 500
    for (let y = 100; y < 150; y++) {
      const idx = (y * w + 500) * tgtInfo.channels;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      if (r > 250 && g > 250 && b > 250) {
        console.log(`Top white interior starts at y = ${y} (RGB: ${r},${g},${b})`);
        break;
      }
    }
    // Check bottom edge along x = 500
    for (let y = h - 1; y > 350; y--) {
      const idx = (y * w + 500) * tgtInfo.channels;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      if (r > 250 && g > 250 && b > 250) {
        console.log(`Bottom white interior ends at y = ${y} (RGB: ${r},${g},${b})`);
        break;
      }
    }
  }

  findCardEdges(tgt, 'TARGET');
  findCardEdges(cur, 'CURRENT');
}

checkCard().catch(console.error);
