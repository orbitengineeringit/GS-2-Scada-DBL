const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function findCurrentCard() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const { data: tgt, info: tgtInfo } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });

  const w = curInfo.width;
  const h = curInfo.height;

  function findBorder(data, name) {
    // Look for the gray border of the card around y=125, x=30..50
    // Border color is usually ~ [226, 232, 240] (border-slate-200)
    for (let x = 20; x < 60; x++) {
      const idx = (200 * w + x) * 3;
      console.log(`${name} x=${x}, y=200: [${data[idx]}, ${data[idx+1]}, ${data[idx+2]}]`);
    }
  }

  console.log('--- TARGET BORDER SCAN AT Y=200 ---');
  findBorder(tgt, 'TARGET');
  console.log('--- CURRENT BORDER SCAN AT Y=200 ---');
  findBorder(cur, 'CURRENT');
}

findCurrentCard().catch(console.error);
