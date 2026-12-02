const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function findLtExact() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Find the text "LT-01":
  // It has letters 'L', 'T', '-', '0', '1'.
  // Find all dark pixels of "LT-01" in user_target_mimic:
  console.log('Searching for "LT-01" text pixels in TARGET:');
  let textXs = [], textYs = [];
  for (let y = 130; y < 180; y++) {
    for (let x = 500; x < 700; x++) {
      const p = getPixel(x, y);
      // text is very dark (r < 40, g < 40, b < 40)
      if (p[0] < 40 && p[1] < 40 && p[2] < 40) {
        textXs.push(x);
        textYs.push(y);
      }
    }
  }
  const minX = Math.min(...textXs), maxX = Math.max(...textXs);
  const minY = Math.min(...textYs), maxY = Math.max(...textYs);
  console.log(`"LT-01" text bounding box in TARGET:`);
  console.log(`  Abs: x: ${minX}..${maxX} (w=${maxX-minX+1}), y: ${minY}..${maxY} (h=${maxY-minY+1})`);
  console.log(`  Rel to Card (38, 124): x: ${minX-38}..${maxX-38}, y: ${minY-124}..${maxY-124}`);

  // Now find the card box enclosing this text:
  // Card has a top border above minY (around minY - 10 to minY - 20)
  // Card has a left border to the left of minX (around minX - 10 to minX - 30)
  // Let's scan up from minX, minY:
  let cardTop = minY;
  while (cardTop > 125) {
    const p = getPixel(minX, cardTop);
    // border is darker than white
    if (p[0] < 240 && p[1] < 240 && p[2] < 245) break;
    cardTop--;
  }

  let cardLeft = minX;
  while (cardLeft > 500) {
    const p = getPixel(cardLeft, minY);
    if (p[0] < 240 && p[1] < 240 && p[2] < 245) break;
    cardLeft--;
  }

  console.log(`Card top border at y = ${cardTop} (abs), rel to card: ${cardTop - 124}`);
  console.log(`Card left border at x = ${cardLeft} (abs), rel to card: ${cardLeft - 38}`);

  // Also check the percentage value "49.7 %" in TARGET:
  let valXs = [], valYs = [];
  for (let y = 130; y < 190; y++) {
    for (let x = 500; x < 700; x++) {
      const p = getPixel(x, y);
      // Blue value number has b > 200, r < 50
      if (p[2] > 200 && p[0] < 50) {
        valXs.push(x);
        valYs.push(y);
      }
    }
  }
  const valMinX = Math.min(...valXs), valMaxX = Math.max(...valXs);
  const valMinY = Math.min(...valYs), valMaxY = Math.max(...valYs);
  console.log(`"49.7 %" blue value bounding box in TARGET:`);
  console.log(`  Abs: x: ${valMinX}..${valMaxX} (w=${valMaxX-valMinX+1}), y: ${valMinY}..${valMaxY} (h=${valMaxY-valMinY+1})`);
  console.log(`  Rel to Card (38, 124): x: ${valMinX-38}..${valMaxX-38}, y: ${valMinY-124}..${valMaxY-124}`);
}

findLtExact().catch(console.error);
