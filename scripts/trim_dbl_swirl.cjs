const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function trimSwirl() {
  const src = path.resolve(__dirname, '../apps/web/public/assets/dbl_logo_swirl.png');
  const dst = path.resolve(__dirname, '../apps/web/public/assets/dbl_swirl_clean.png');
  await sharp(src).trim().toFile(dst);
  const meta = await sharp(dst).metadata();
  console.log('Created dbl_swirl_clean.png:', meta.width, 'x', meta.height);
}

trimSwirl().catch(console.error);
