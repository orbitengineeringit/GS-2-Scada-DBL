const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTopSlices() {
  // Let's inspect the target image from y = 30 to y = 125
  // Row 1: y = 30 to 55
  // Row 2: y = 55 to 85
  // Row 3: y = 85 to 125
  const tgtImg = sharp('apps/web/public/assets/user_target_mimic.png');
  const curImg = sharp('apps/web/public/assets/current_oht01_exact_render.png');

  // Save each row for target and current
  await sharp('apps/web/public/assets/user_target_mimic.png').extract({ left: 30, top: 30, width: 960, height: 25 }).toFile('apps/web/public/assets/tgt_row1_breadcrumbs.png');
  await sharp('apps/web/public/assets/current_oht01_exact_render.png').extract({ left: 30, top: 30, width: 960, height: 25 }).toFile('apps/web/public/assets/cur_row1_breadcrumbs.png');

  await sharp('apps/web/public/assets/user_target_mimic.png').extract({ left: 30, top: 55, width: 960, height: 35 }).toFile('apps/web/public/assets/tgt_row2_pills.png');
  await sharp('apps/web/public/assets/current_oht01_exact_render.png').extract({ left: 30, top: 55, width: 960, height: 35 }).toFile('apps/web/public/assets/cur_row2_pills.png');

  await sharp('apps/web/public/assets/user_target_mimic.png').extract({ left: 30, top: 90, width: 960, height: 35 }).toFile('apps/web/public/assets/tgt_row3_tabs.png');
  await sharp('apps/web/public/assets/current_oht01_exact_render.png').extract({ left: 30, top: 90, width: 960, height: 35 }).toFile('apps/web/public/assets/cur_row3_tabs.png');

  console.log('Saved row1, row2, row3 slices for comparison.');
}

inspectTopSlices().catch(console.error);
