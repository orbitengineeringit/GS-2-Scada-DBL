const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function findCard() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });

  const w = curInfo.width;
  const h = curInfo.height;

  for (let x = 0; x < w; x += 10) {
    const idx = (200 * w + x) * 3;
    console.log(`CURRENT x=${x}, y=200: [${cur[idx]}, ${cur[idx+1]}, ${cur[idx+2]}]`);
  }
}

findCard().catch(console.error);
