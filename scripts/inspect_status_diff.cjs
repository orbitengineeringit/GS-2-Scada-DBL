const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectStatusDiff() {
  const { data: cur } = await sharp('apps/web/public/assets/debug_status_cur.png').raw().toBuffer({ resolveWithObject: true });
  const { data: tgt } = await sharp('apps/web/public/assets/debug_status_tgt.png').raw().toBuffer({ resolveWithObject: true });

  const diffPixels = Buffer.alloc(290 * 45 * 3);
  let total = 290 * 45;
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

  await sharp(diffPixels, { raw: { width: 290, height: 45, channels: 3 } }).png().toFile('apps/web/public/assets/debug_status_diff.png');
  console.log(`Status match: ${((match / total)*100).toFixed(2)}%`);

  // Where are the red pixels?
  for (let x = 0; x < 290; x += 20) {
    let reds = 0;
    for (let y = 0; y < 45; y++) {
      const idx = (y * 290 + x) * 3;
      if (diffPixels[idx] === 255 && diffPixels[idx+1] === 0) reds++;
    }
    if (reds > 0) console.log(`  x=${x}..${x+19}: ${reds} red pixels`);
  }
}

inspectStatusDiff().catch(console.error);
