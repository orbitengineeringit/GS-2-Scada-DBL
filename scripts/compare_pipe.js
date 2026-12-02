const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function compare() {
  // Let's find the y position of the horizontal pipe center in target_mimic_extracted.png
  // The blue pipe around x=300 (between FCV and CL) is bright blue: rgb(0, ~130, ~255)
  const target = await sharp('apps/web/public/assets/target_mimic_extracted.png').raw().toBuffer({ resolveWithObject: true });
  const base = await sharp('apps/web/public/assets/oht_mimic_clean_base.png').raw().toBuffer({ resolveWithObject: true });

  console.log('Target dimensions:', target.info.width, target.info.height);
  console.log('Base dimensions:', base.info.width, base.info.height);

  for (let y = 0; y < target.info.height; y++) {
    const idx = (y * target.info.width + 300) * target.info.channels;
    const r = target.data[idx], g = target.data[idx+1], b = target.data[idx+2];
    if (b > 180 && r < 50) {
      console.log(`Target pipe at y=${y}: rgb(${r},${g},${b})`);
      break;
    }
  }

  for (let y = 0; y < base.info.height; y++) {
    const idx = (y * base.info.width + 300) * base.info.channels;
    const r = base.data[idx], g = base.data[idx+1], b = base.data[idx+2];
    if (b > 180 && r < 50) {
      console.log(`Base pipe at y=${y}: rgb(${r},${g},${b})`);
      break;
    }
  }
}
compare().catch(console.error);
