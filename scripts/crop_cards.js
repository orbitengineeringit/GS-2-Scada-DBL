const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function inspectCrops() {
  // Let's crop FT-01, FCV-01, CL-01, LT-01
  // FT-01: approx left: 130 to 240, top: 150 to 225
  await sharp('apps/web/public/assets/crop_mimic_area.png')
    .extract({ left: 125, top: 145, width: 120, height: 80 })
    .toFile('apps/web/public/assets/target_ft_crop.png');

  // FCV-01: approx left: 240 to 360, top: 145 to 225
  await sharp('apps/web/public/assets/crop_mimic_area.png')
    .extract({ left: 235, top: 145, width: 130, height: 80 })
    .toFile('apps/web/public/assets/target_fcv_crop.png');

  // CL-01: approx left: 350 to 470, top: 145 to 225
  await sharp('apps/web/public/assets/crop_mimic_area.png')
    .extract({ left: 345, top: 145, width: 125, height: 80 })
    .toFile('apps/web/public/assets/target_cl_crop.png');

  // LT-01: approx left: 560 to 700, top: 0 to 75
  await sharp('apps/web/public/assets/crop_mimic_area.png')
    .extract({ left: 560, top: 0, width: 140, height: 75 })
    .toFile('apps/web/public/assets/target_lt_crop.png');

  console.log('Crops generated!');
}
inspectCrops().catch(console.error);
