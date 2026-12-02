const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTop() {
  // Extract y=30 to 110 of target_oht_detail.png
  await sharp('apps/web/public/assets/target_oht_detail.png')
    .extract({ left: 0, top: 35, width: 1024, height: 75 })
    .toFile('apps/web/public/assets/target_top_nav.png');

  // Extract y=30 to 130 of test_inspect.png
  await sharp('apps/web/public/assets/test_inspect.png')
    .extract({ left: 0, top: 35, width: 1024, height: 95 })
    .toFile('apps/web/public/assets/test_top_nav.png');

  console.log('Saved top nav comparisons');
}
inspectTop().catch(console.error);
