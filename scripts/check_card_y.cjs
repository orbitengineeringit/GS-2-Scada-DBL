const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function checkCardY() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const w = curInfo.width;

  // Find top border of card in CURRENT at x = 200
  for (let y = 115; y <= 135; y++) {
    const idx = (y * w + 200) * 3;
    console.log(`CURRENT x=200, y=${y}: [${cur[idx]}, ${cur[idx+1]}, ${cur[idx+2]}]`);
  }

  // Find bottom border of card in CURRENT at x = 200
  for (let y = 380; y <= 395; y++) {
    const idx = (y * w + 200) * 3;
    console.log(`CURRENT x=200, y=${y}: [${cur[idx]}, ${cur[idx+1]}, ${cur[idx+2]}]`);
  }
}

checkCardY().catch(console.error);
