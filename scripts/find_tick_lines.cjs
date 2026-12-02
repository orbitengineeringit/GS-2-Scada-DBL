const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function run() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png')).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Check ticks at y=74, 95, 116, 137, 158
  for (let y of [74, 95, 116, 137, 158]) {
    console.log(`--- Y = ${y} ---`);
    for (let x = 604; x <= 620; x++) {
      const p = getPixel(x, y);
      console.log(`x=${x}: [${p.join(',')}]`);
    }
  }
}

run().catch(console.error);
