const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function run() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png')).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  console.log('--- Scanning Y from 50 to 170 for tube top/bottom ---');
  for (let y = 50; y <= 170; y++) {
    const c = getPixel(598, y);
    const leftBorder = getPixel(591, y);
    const rightBorder = getPixel(605, y);
    if (y % 5 === 0 || y < 65 || y > 155) {
      console.log('y=' + y + ': leftBorder(591)=[' + leftBorder.join(',') + '] center(598)=[' + c.join(',') + '] rightBorder(605)=[' + rightBorder.join(',') + ']');
    }
  }

  console.log('--- Scanning X from 588 to 610 at y=85 (empty part of tube) ---');
  for (let x = 588; x <= 610; x++) {
    const c = getPixel(x, 85);
    console.log('x=' + x + ': [' + c.join(',') + ']');
  }

  console.log('--- Scanning ticks and labels on right ---');
  // Labels 100%, 75%, 50%, 25%, 0%
  // Let's find tick marks at x=606..615
  for (let y = 50; y <= 170; y++) {
    const tick = getPixel(607, y);
    const tick2 = getPixel(609, y);
    if (tick[0] < 220 || tick2[0] < 220) {
      console.log('Tick/Label pixel at y=' + y + ': x607=[' + tick.join(',') + '] x609=[' + tick2.join(',') + ']');
    }
  }
}

run().catch(console.error);
