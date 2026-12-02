const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function cropCards() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/target_login_ui.jpg');
  const verifyPath = path.resolve(__dirname, '../apps/web/public/assets/verify-1024x576.png');

  // Let's crop from x: 350 to 674, y: 70 to 550 (width: 324, height: 480)
  await sharp(targetPath)
    .extract({ left: 350, top: 70, width: 324, height: 480 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_card_crop.png'));

  await sharp(verifyPath)
    .extract({ left: 350, top: 70, width: 324, height: 480 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/current_card_crop.png'));

  console.log('Cropped cards successfully!');
}

cropCards().catch(console.error);
