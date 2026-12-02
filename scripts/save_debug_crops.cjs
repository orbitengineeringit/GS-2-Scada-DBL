const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function saveSideBySide() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  // Let's inspect tabs: left: 50, top: 88, width: 600, height: 36
  await sharp(targetPath).extract({ left: 50, top: 88, width: 600, height: 36 }).toFile('apps/web/public/assets/debug_tabs_tgt.png');
  await sharp(currentPath).extract({ left: 50, top: 88, width: 600, height: 36 }).toFile('apps/web/public/assets/debug_tabs_cur.png');

  // Let's inspect tank_text: left: 480, top: 160, width: 120, height: 60
  await sharp(targetPath).extract({ left: 480, top: 160, width: 120, height: 60 }).toFile('apps/web/public/assets/debug_tank_tgt.png');
  await sharp(currentPath).extract({ left: 480, top: 160, width: 120, height: 60 }).toFile('apps/web/public/assets/debug_tank_cur.png');

  // Let's inspect oht_pills: left: 50, top: 56, width: 600, height: 32
  await sharp(targetPath).extract({ left: 50, top: 56, width: 600, height: 32 }).toFile('apps/web/public/assets/debug_pills_tgt.png');
  await sharp(currentPath).extract({ left: 50, top: 56, width: 600, height: 32 }).toFile('apps/web/public/assets/debug_pills_cur.png');

  console.log('Saved debug crops.');
}

saveSideBySide().catch(console.error);
