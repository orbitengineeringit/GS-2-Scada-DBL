const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectRawCardRight() {
  const cardPath = path.resolve(__dirname, '../apps/web/public/assets/oht_user_card_exact.png');
  const { data, info } = await sharp(cardPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  console.log('Scanning oht_user_card_exact.png at y = 30 from 630 to 700:');
  for (let x = 630; x <= 670; x++) {
    const p = getPixel(x, 30);
    if (p[0] < 250 || p[1] < 250 || p[2] < 250) {
      console.log(`x=${x}: [${p}]`);
    }
  }
}

inspectRawCardRight().catch(console.error);
