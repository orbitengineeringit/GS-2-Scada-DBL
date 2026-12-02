const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function recheckLt01() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  // LT-01 card is located around rel to card left: 529, top: 7, width: 115, height: 66
  // In abs coords: left: 529 + 38 = 567, top: 7 + 124 = 131, width: 115, height: 66
  const cropBox = { left: 560, top: 125, width: 130, height: 75 };

  const { data: cur } = await sharp(currentPath).extract(cropBox).raw().toBuffer({ resolveWithObject: true });
  const { data: tgt } = await sharp(targetPath).extract(cropBox).raw().toBuffer({ resolveWithObject: true });

  let match = 0, total = cropBox.width * cropBox.height, diff = 0;
  for (let i = 0; i < total; i++) {
    const idx = i * 3;
    const d = (Math.abs(cur[idx] - tgt[idx]) + Math.abs(cur[idx+1] - tgt[idx+1]) + Math.abs(cur[idx+2] - tgt[idx+2])) / 3;
    diff += d;
    if (d < 15) match++;
  }

  console.log(`Focused LT-01 Card Box Match: ${((match / total)*100).toFixed(2)}% | avg error: ${(diff / total).toFixed(2)}`);
}

recheckLt01().catch(console.error);
