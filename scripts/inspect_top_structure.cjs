const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTopStructure() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');

  // Let's crop y = 0 to 140 for both and save them
  await sharp(targetPath)
    .extract({ left: 0, top: 0, width: 1024, height: 140 })
    .toFile('apps/web/public/assets/debug_top_tgt.png');

  await sharp(currentPath)
    .extract({ left: 0, top: 0, width: 1024, height: 140 })
    .toFile('apps/web/public/assets/debug_top_cur.png');

  console.log('Saved debug_top_tgt.png and debug_top_cur.png');
}

inspectTopStructure().catch(console.error);
