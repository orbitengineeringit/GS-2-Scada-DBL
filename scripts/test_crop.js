const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function testCrop() {
  await sharp('apps/web/public/assets/oht_mimic_clean_base.png')
    .extract({ left: 0, top: 24, width: 992, height: 274 })
    .toFile('apps/web/public/assets/test_crop_274.png');
  console.log('Saved test_crop_274.png');
}
testCrop().catch(console.error);
