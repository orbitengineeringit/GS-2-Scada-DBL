const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function findLtTargetCard() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Look for the "LT-01" card in target:
  // Let's find the leader line connecting the dome to LT-01
  // The leader line is blue: r < 50, b > 200
  console.log('Searching for blue leader line:');
  for (let y = 130; y < 160; y++) {
    for (let x = 500; x < 600; x++) {
      const p = getPixel(x, y);
      if (p[2] > 200 && p[0] < 50) {
        console.log(`Leader line / blue element at abs (${x}, ${y}) [rel to card: (${x-38}, ${y-124})]:`, p);
      }
    }
  }
}

findLtTargetCard().catch(console.error);
