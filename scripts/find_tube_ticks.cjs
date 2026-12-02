const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function run() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png')).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  console.log('--- Finding tick marks and text around x: 606..635, y: 55..175 ---');
  for (let y = 55; y <= 175; y++) {
    let rowText = '';
    let hasDark = false;
    for (let x = 606; x <= 645; x++) {
      const [r, g, b] = getPixel(x, y);
      const isDark = (r < 200 || g < 200 || b < 210);
      if (isDark) hasDark = true;
      rowText += isDark ? '#' : '.';
    }
    if (hasDark) {
      console.log('y=' + y.toString().padStart(3) + ' ' + rowText);
    }
  }
}

run().catch(console.error);
