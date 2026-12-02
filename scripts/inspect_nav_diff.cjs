const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectNavDiff() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  const { data: cur } = await sharp(currentPath).extract({ left: 0, top: 0, width: 1024, height: 30 }).raw().toBuffer({ resolveWithObject: true });
  const { data: tgt } = await sharp(targetPath).extract({ left: 0, top: 0, width: 1024, height: 30 }).raw().toBuffer({ resolveWithObject: true });

  const diffPixels = Buffer.alloc(1024 * 30 * 3);
  let total = 1024 * 30;
  let match = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 3;
    const d = (Math.abs(cur[idx] - tgt[idx]) + Math.abs(cur[idx+1] - tgt[idx+1]) + Math.abs(cur[idx+2] - tgt[idx+2])) / 3;
    if (d < 15) {
      match++;
      diffPixels[idx] = 245; diffPixels[idx+1] = 245; diffPixels[idx+2] = 245;
    } else {
      diffPixels[idx] = 255; diffPixels[idx+1] = 0; diffPixels[idx+2] = 0;
    }
  }

  await sharp(diffPixels, { raw: { width: 1024, height: 30, channels: 3 } }).png().toFile('apps/web/public/assets/debug_nav_diff.png');
  console.log(`Navbar match: ${((match / total)*100).toFixed(2)}%`);

  // Print which horizontal sections have red pixels:
  for (let x = 0; x < 1024; x += 32) {
    let reds = 0;
    for (let y = 0; y < 30; y++) {
      const idx = (y * 1024 + x) * 3;
      if (diffPixels[idx] === 255 && diffPixels[idx+1] === 0) reds++;
    }
    if (reds > 0) console.log(`  Navbar x=${x}..${x+31}: ${reds} red pixels`);
  }
}

inspectNavDiff().catch(console.error);
