const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function checkCurrentInternals() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const w = curInfo.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * 3;
    return [cur[idx], cur[idx+1], cur[idx+2]];
  }

  // Scan title in CURRENT around x = 90..150, y = 130..170
  console.log('Title text in CURRENT around x=100:');
  for (let y = 130; y <= 165; y++) {
    const p = getPixel(100, y);
    if (p[0] < 200) console.log(`  y=${y}:`, p);
  }
}

checkCurrentInternals().catch(console.error);
