const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectHeader() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  // Crop title area: left: 38, top: 124, width: 450, height: 60
  await sharp(targetPath)
    .extract({ left: 38, top: 124, width: 450, height: 60 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_title_crop.png'));

  // Crop status area: left: 700, top: 124, width: 294, height: 60
  await sharp(targetPath)
    .extract({ left: 700, top: 124, width: 294, height: 60 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_status_crop.png'));

  // Crop FT-01 area: left: 100, top: 190, width: 170, height: 110
  await sharp(targetPath)
    .extract({ left: 100, top: 190, width: 170, height: 110 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_ft01_crop.png'));

  // Crop CL-01 area: left: 290, top: 190, width: 170, height: 110
  await sharp(targetPath)
    .extract({ left: 290, top: 190, width: 170, height: 110 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_cl01_crop.png'));

  // Crop LT-01 area: left: 530, top: 124, width: 180, height: 100
  await sharp(targetPath)
    .extract({ left: 530, top: 124, width: 180, height: 100 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_lt01_crop.png'));

  // Crop TT-01 area: left: 710, top: 190, width: 180, height: 110
  await sharp(targetPath)
    .extract({ left: 710, top: 190, width: 180, height: 110 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_tt01_crop.png'));

  console.log('Target crops created successfully.');
}

inspectHeader().catch(console.error);
