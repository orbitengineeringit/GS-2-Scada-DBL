const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function diff() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const diffPath = path.resolve(__dirname, '../apps/web/public/assets/diff_heatmap.png');

  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const { data: tgt, info: tgtInfo } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });

  const w = Math.min(curInfo.width, tgtInfo.width);
  const h = Math.min(curInfo.height, tgtInfo.height);
  console.log(`Comparing ${w}x${h} pixels...`);

  const diffPixels = Buffer.alloc(w * h * 3);
  let totalDiff = 0;
  let matchingPixels = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const curIdx = (y * curInfo.width + x) * curInfo.channels;
      const tgtIdx = (y * tgtInfo.width + x) * tgtInfo.channels;
      const outIdx = (y * w + x) * 3;

      const dr = Math.abs(cur[curIdx] - tgt[tgtIdx]);
      const dg = Math.abs(cur[curIdx + 1] - tgt[tgtIdx + 1]);
      const db = Math.abs(cur[curIdx + 2] - tgt[tgtIdx + 2]);
      const d = (dr + dg + db) / 3;

      totalDiff += d;

      if (d < 15) { // within perceptual match threshold
        matchingPixels++;
        // muted gray for matching
        diffPixels[outIdx] = 245;
        diffPixels[outIdx + 1] = 245;
        diffPixels[outIdx + 2] = 245;
      } else {
        // Red highlight for differences
        diffPixels[outIdx] = Math.min(255, 100 + d * 2);
        diffPixels[outIdx + 1] = Math.max(0, 100 - d);
        diffPixels[outIdx + 2] = Math.max(0, 100 - d);
      }
    }
  }

  const matchPercent = (matchingPixels / (w * h)) * 100;
  console.log(`Visual Match Score: ${matchPercent.toFixed(2)}%`);
  console.log(`Average Pixel Error: ${(totalDiff / (w * h)).toFixed(2)} / 255`);

  await sharp(diffPixels, { raw: { width: w, height: h, channels: 3 } })
    .png()
    .toFile(diffPath);

  console.log('Saved difference heatmap to:', diffPath);
}

diff().catch(console.error);
