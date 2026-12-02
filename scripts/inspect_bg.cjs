const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectBg() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');

  const { data: tgt, info: tgtInfo } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });

  const w = tgtInfo.width;
  function getRgb(buf, x, y) {
    const idx = (y * w + x) * tgtInfo.channels;
    return [buf[idx], buf[idx+1], buf[idx+2]];
  }

  console.log('Sample outside card at (10, 200):');
  console.log('TARGET :', getRgb(tgt, 10, 200));
  console.log('CURRENT:', getRgb(cur, 10, 200));

  console.log('Sample outside card at (20, 390):');
  console.log('TARGET :', getRgb(tgt, 20, 390));
  console.log('CURRENT:', getRgb(cur, 20, 390));

  console.log('Sample at header (10, 15):');
  console.log('TARGET :', getRgb(tgt, 10, 15));
  console.log('CURRENT:', getRgb(cur, 10, 15));

  console.log('Sample at breadcrumb area (10, 45):');
  console.log('TARGET :', getRgb(tgt, 10, 45));
  console.log('CURRENT:', getRgb(cur, 10, 45));

  console.log('Sample at card inside (100, 200):');
  console.log('TARGET :', getRgb(tgt, 100, 200));
  console.log('CURRENT:', getRgb(cur, 100, 200));
}

inspectBg().catch(console.error);
