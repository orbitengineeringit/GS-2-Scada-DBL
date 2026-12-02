const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTicks() {
  const { data, info } = await sharp(path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png'))
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  const yLevels = [74, 95, 116, 137, 158];
  for (const y of yLevels) {
    console.log(`\nScan around y=${y} (x: 604 to 625):`);
    for (let x = 604; x <= 625; x++) {
      const p = getPixel(x, y);
      console.log(`  x=${x}: [${p.join(', ')}]`);
    }
  }
}

inspectTicks().catch(console.error);
