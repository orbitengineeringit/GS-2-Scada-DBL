const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectRawCard() {
  const cardPath = path.resolve(__dirname, '../apps/web/public/assets/oht_user_card_exact.png');
  const { data, info } = await sharp(cardPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan across y = 30 from x = 450 to 650 in oht_user_card_exact.png
  console.log('Scanning oht_user_card_exact.png at y = 30:');
  for (let x = 480; x <= 640; x += 5) {
    console.log(`x=${x}: [${getPixel(x, 30)}]`);
  }
}

inspectRawCard().catch(console.error);
