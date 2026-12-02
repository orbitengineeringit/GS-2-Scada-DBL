const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectStatusCropWords() {
  const statusPath = path.resolve(__dirname, '../apps/web/public/assets/target_status_crop.png');
  const { data, info } = await sharp(statusPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Print non-white pixel clusters
  console.log('--- TARGET STATUS CROP INSPECTION (width=294, height=60) ---');
  for (let y = 10; y < 45; y += 3) {
    let line = `y=${y}: `;
    for (let x = 0; x < w; x += 3) {
      const p = getPixel(x, y);
      if (p[0] < 50 && p[1] > 140 && p[2] < 100) line += 'G'; // green
      else if (p[0] < 100 && p[1] < 100 && p[2] < 100) line += '@'; // dark
      else if (p[0] < 180 && p[1] < 180 && p[2] < 180) line += '.'; // gray
      else line += ' ';
    }
    console.log(line);
  }
}

inspectStatusCropWords().catch(console.error);
