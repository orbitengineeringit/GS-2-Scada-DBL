const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function inspectLT() {
  const { data, info } = await sharp('apps/web/public/assets/target_lt01_crop.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;
  console.log(`LT crop info: ${w}x${h}`);

  // Scan across x at y = 30
  let nonWhiteCols = [];
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 240 || data[idx+1] < 240 || data[idx+2] < 240) {
        nonWhiteCols.push(x);
        break;
      }
    }
  }

  console.log(`LT non-white x range: ${nonWhiteCols[0]} to ${nonWhiteCols[nonWhiteCols.length - 1]}`);
  console.log(`LT span: ${nonWhiteCols[nonWhiteCols.length - 1] - nonWhiteCols[0] + 1}`);

  // Let's also find the exact card border in target_lt01_crop.png
  // Top border:
  for (let y = 0; y < 30; y++) {
    let count = 0;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 240) count++;
    }
    if (count > 20) {
      console.log(`LT top border around y=${y}, count=${count}`);
      break;
    }
  }
}
inspectLT().catch(console.error);
