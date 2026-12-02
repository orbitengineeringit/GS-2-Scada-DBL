const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function run() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png')).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }
  for (let y = 65; y <= 170; y++) {
    for (let x = 578; x <= 589; x++) {
      const [r, g, b] = getPixel(x, y);
      if (r < 245 || g < 245 || b < 245) {
        console.log('x=' + x + ', y=' + y + ': [' + r + ',' + g + ',' + b + ']');
      }
    }
  }
}
run().catch(console.error);
