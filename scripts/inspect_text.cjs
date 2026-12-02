const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectText() {
  const titlePath = path.resolve(__dirname, '../apps/web/public/assets/target_title_crop.png');
  const { data, info } = await sharp(titlePath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;

  // Let's print rows with non-white pixels
  console.log(`Title crop dimensions: ${w} x ${h}`);
  for (let y = 0; y < h; y += 4) {
    let nonWhiteCount = 0;
    let minX = w, maxX = 0;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * info.channels;
      if (data[idx] < 240 || data[idx+1] < 240 || data[idx+2] < 240) {
        nonWhiteCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    if (nonWhiteCount > 0) {
      console.log(`  y=${y}: ${nonWhiteCount} non-white pixels (x: ${minX}..${maxX})`);
    }
  }

  // Also check status crop
  const statusPath = path.resolve(__dirname, '../apps/web/public/assets/target_status_crop.png');
  const { data: sData, info: sInfo } = await sharp(statusPath).raw().toBuffer({ resolveWithObject: true });
  console.log(`\nStatus crop dimensions: ${sInfo.width} x ${sInfo.height}`);
  for (let y = 0; y < sInfo.height; y += 4) {
    let nonWhiteCount = 0;
    let minX = sInfo.width, maxX = 0;
    for (let x = 0; x < sInfo.width; x++) {
      const idx = (y * sInfo.width + x) * sInfo.channels;
      if (sData[idx] < 240 || sData[idx+1] < 240 || sData[idx+2] < 240) {
        nonWhiteCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    if (nonWhiteCount > 0) {
      console.log(`  y=${y}: ${nonWhiteCount} non-white pixels (x: ${minX}..${maxX})`);
    }
  }
}

inspectText().catch(console.error);
