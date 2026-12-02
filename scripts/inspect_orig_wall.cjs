const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectOriginalTankWall() {
  const cardPath = path.resolve(__dirname, '../apps/web/public/assets/oht_user_card_exact.png');
  // Crop around tank text in original: left: 450, top: 45, width: 90, height: 45
  await sharp(cardPath)
    .extract({ left: 450, top: 45, width: 90, height: 45 })
    .toFile('apps/web/public/assets/original_tank_wall_crop.png');

  console.log('Saved original_tank_wall_crop.png');
}

inspectOriginalTankWall().catch(console.error);
