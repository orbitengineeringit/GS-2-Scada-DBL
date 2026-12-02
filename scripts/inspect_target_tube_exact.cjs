const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTubeDetails() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png'))
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  console.log('Horizontal slice at y=85 (empty glass region):');
  for (let x = 588; x <= 625; x++) {
    const p = getPixel(x, 85);
    console.log(`x=${x}: [${p.join(', ')}]`);
  }

  console.log('\nHorizontal slice at y=130 (liquid region):');
  for (let x = 588; x <= 625; x++) {
    const p = getPixel(x, 130);
    console.log(`x=${x}: [${p.join(', ')}]`);
  }

  console.log('\nVertical slice along center of tube at x=598:');
  for (let y = 55; y <= 165; y++) {
    const p = getPixel(598, y);
    console.log(`y=${y}: [${p.join(', ')}]`);
  }
}

inspectTubeDetails().catch(console.error);
