const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function extractCards() {
  // Extract all 4 metric cards from target_oht_detail.png
  // Left: 16, Top: 376, Width: 992, Height: 90
  await sharp('apps/web/public/assets/target_oht_detail.png')
    .extract({ left: 16, top: 376, width: 992, height: 90 })
    .toFile('apps/web/public/assets/inspect_target_cards_row.png');

  // Extract all 4 trend charts from target_oht_detail.png
  // Left: 16, Top: 470, Width: 992, Height: 96
  await sharp('apps/web/public/assets/target_oht_detail.png')
    .extract({ left: 16, top: 470, width: 992, height: 96 })
    .toFile('apps/web/public/assets/inspect_target_trends_row.png');

  console.log('Extracted cards and trends rows');
}
extractCards().catch(console.error);
