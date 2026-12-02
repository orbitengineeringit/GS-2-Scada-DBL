const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectMastheads() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/target_login_ui.jpg');
  const verifyPath = path.resolve(__dirname, '../apps/web/public/assets/verify-1024x576.png');

  // Top-left DBL logo: target vs current
  // In 1024x576: x: 0 to 300, y: 0 to 90
  await sharp(targetPath)
    .extract({ left: 15, top: 15, width: 280, height: 60 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_top_left.png'));

  await sharp(verifyPath)
    .extract({ left: 15, top: 15, width: 280, height: 60 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/current_top_left.png'));

  // Top-right Orbit logo: target vs current
  // In 1024x576: x: 740 to 1010, y: 15 to 75
  await sharp(targetPath)
    .extract({ left: 780, top: 15, width: 230, height: 60 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_top_right.png'));

  await sharp(verifyPath)
    .extract({ left: 780, top: 15, width: 230, height: 60 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/current_top_right.png'));

  console.log('Masthead crops created!');
}

inspectMastheads().catch(console.error);
