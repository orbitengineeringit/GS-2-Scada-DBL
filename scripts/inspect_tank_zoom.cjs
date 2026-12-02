const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTankBowlComparison() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  // Crop tank bowl text: abs x: 490..560, y: 175..215
  await sharp(targetPath).extract({ left: 490, top: 175, width: 70, height: 40 }).toFile('apps/web/public/assets/debug_tank_zoom_tgt.png');
  await sharp(currentPath).extract({ left: 490, top: 175, width: 70, height: 40 }).toFile('apps/web/public/assets/debug_tank_zoom_cur.png');

  console.log('Saved zoom crops of tank bowl text.');
}

inspectTankBowlComparison().catch(console.error);
