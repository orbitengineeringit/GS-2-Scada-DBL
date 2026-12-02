const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectDomeAndLt() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  // Crop around dome and LT-01: left: 400, top: 124, width: 350, height: 160
  await sharp(targetPath)
    .extract({ left: 400, top: 124, width: 350, height: 160 })
    .toFile('apps/web/public/assets/target_dome_and_lt.png');

  console.log('Saved target_dome_and_lt.png');
}

inspectDomeAndLt().catch(console.error);
