const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectLtDiff() {
  const { data: tgt } = await sharp('apps/web/public/assets/debug_lt01_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: cur } = await sharp('apps/web/public/assets/debug_lt01_cur.png').raw().toBuffer({ resolveWithObject: true });

  const diffPixels = Buffer.alloc(150 * 80 * 3);
  let totalDiff = 0, matchCount = 0;

  for (let y = 0; y < 80; y++) {
    for (let x = 0; x < 150; x++) {
      const idx = (y * 150 + x) * 3;
      const dr = Math.abs(tgt[idx] - cur[idx]);
      const dg = Math.abs(tgt[idx+1] - cur[idx+1]);
      const db = Math.abs(tgt[idx+2] - cur[idx+2]);
      const d = (dr + dg + db) / 3;
      totalDiff += d;
      if (d < 15) {
        matchCount++;
        diffPixels[idx] = 245; diffPixels[idx+1] = 245; diffPixels[idx+2] = 245;
      } else {
        diffPixels[idx] = 255; diffPixels[idx+1] = 0; diffPixels[idx+2] = 0;
      }
    }
  }

  await sharp(diffPixels, { raw: { width: 150, height: 80, channels: 3 } }).png().toFile('apps/web/public/assets/debug_lt01_diff.png');
  console.log(`LT-01 match: ${((matchCount / (150*80))*100).toFixed(2)}% | avg err: ${(totalDiff/(150*80)).toFixed(2)}`);

  // Where are the red pixels?
  console.log('Red pixel columns (diff > 15):');
  for (let x = 0; x < 150; x += 10) {
    let reds = 0;
    for (let y = 0; y < 80; y++) {
      const idx = (y * 150 + x) * 3;
      if (diffPixels[idx] === 255 && diffPixels[idx+1] === 0) reds++;
    }
    if (reds > 0) console.log(`  x=${x} (abs: ${x+550}, rel card: ${x+550-38}): ${reds} red pixels`);
  }
}

inspectLtDiff().catch(console.error);
