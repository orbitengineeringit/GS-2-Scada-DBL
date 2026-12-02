const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function run() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png')).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }
  for (let y = 114; y <= 118; y++) {
    for (let x = 560; x <= 590; x++) {
      const [r, g, b] = getPixel(x, y);
      if (r < 250 || g < 250 || b < 250) {
        console.log('x=' + x + ', y=' + y + ': [' + r + ',' + g + ',' + b + ']');
      }
    }
  }
}
run().catch(console.error);
