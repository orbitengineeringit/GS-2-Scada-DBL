const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function printPillRgb() {
  const { data: tgt, info } = await sharp('apps/web/public/assets/tgt_row2_pills.png').raw().toBuffer({ resolveWithObject: true });
  console.log('Sampling x=50 across y in tgt_row2_pills.png:');
  for (let y = 0; y < info.height; y++) {
    const idx = (y * info.width + 50) * 3;
    console.log(`y=${y}: [${tgt[idx]}, ${tgt[idx+1]}, ${tgt[idx+2]}]`);
  }
}

printPillRgb().catch(console.error);
