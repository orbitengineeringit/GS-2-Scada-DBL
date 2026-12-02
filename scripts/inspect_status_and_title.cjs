const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectStatusAndTitle() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  // Crop top right status area: left: 700, top: 125, width: 290, height: 45
  await sharp(targetPath).extract({ left: 700, top: 125, width: 290, height: 45 }).toFile('apps/web/public/assets/debug_status_tgt.png');
  await sharp(currentPath).extract({ left: 700, top: 125, width: 290, height: 45 }).toFile('apps/web/public/assets/debug_status_cur.png');

  // Crop top left title area: left: 40, top: 125, width: 450, height: 45
  await sharp(targetPath).extract({ left: 40, top: 125, width: 450, height: 45 }).toFile('apps/web/public/assets/debug_title_tgt.png');
  await sharp(currentPath).extract({ left: 40, top: 125, width: 450, height: 45 }).toFile('apps/web/public/assets/debug_title_cur.png');

  console.log('Saved debug crops for status and title.');
}

inspectStatusAndTitle().catch(console.error);
