const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function findBorders() {
  const { data, info } = await sharp('apps/web/public/assets/target_oht_detail.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  console.log(`Dimensions: ${w}x${h}, channels: ${info.channels}`);

  // Let's sample along vertical line at x=50 (inside cards)
  let prevVal = null;
  for (let y = 0; y < h; y++) {
    const idx = (y * w + 50) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    const isPureWhite = (r >= 254 && g >= 254 && b >= 254);
    const isPageBg = (r > 240 && r < 254 && g > 245 && g < 254 && b > 248);
    const state = isPureWhite ? 'CARD' : (isPageBg ? 'PAGE_BG' : 'OTHER');
    if (state !== prevVal) {
      console.log(`y=${y}: state=${state} rgb=(${r},${g},${b})`);
      prevVal = state;
    }
  }
}
findBorders().catch(console.error);
