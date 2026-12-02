const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTankCrop() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  // Crop around tank text: left: 460, top: 180, width: 100, height: 40
  await sharp(targetPath)
    .extract({ left: 460, top: 180, width: 100, height: 40 })
    .toFile('apps/web/public/assets/target_tank_text_crop.png');

  const { data, info } = await sharp('apps/web/public/assets/target_tank_text_crop.png').raw().toBuffer({ resolveWithObject: true });
  // Find bounding box of non-tank pixels
  let minX = 100, maxX = 0, minY = 40, maxY = 0;
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 100; x++) {
      const idx = (y * 100 + x) * 3;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      // blue text has b > 180 and b > r + 50
      if (b > 150 && b > r + 30) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  console.log(`Target tank text crop bounding box: x: ${minX}..${maxX} (w=${maxX-minX+1}), y: ${minY}..${maxY} (h=${maxY-minY+1})`);
  console.log(`Abs coordinates: x: ${minX + 460}..${maxX + 460}, y: ${minY + 180}..${maxY + 180}`);
  console.log(`Rel to card (left 38, top 124): left: ${minX + 460 - 38}..${maxX + 460 - 38}, top: ${minY + 180 - 124}..${maxY + 180 - 124}`);
  console.log(`Center: left = ${Math.round((minX + maxX)/2 + 460 - 38)}, top = ${minY + 180 - 124}`);
}

inspectTankCrop().catch(console.error);
