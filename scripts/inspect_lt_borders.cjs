const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectLtBorders() {
  const { data: tgt } = await sharp('apps/web/public/assets/debug_lt01_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: cur } = await sharp('apps/web/public/assets/debug_lt01_cur.png').raw().toBuffer({ resolveWithObject: true });

  // In Target: where is the text "LT-01" in debug_lt01_tgt.png?
  // "LT-01" is dark text: r < 50, g < 50, b < 70
  function findLtText(d, label) {
    let minX = 150, maxX = 0, minY = 80, maxY = 0;
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 150; x++) {
        const idx = (y * 150 + x) * 3;
        if (d[idx] < 60 && d[idx+1] < 60 && d[idx+2] < 80) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    console.log(`${label} "LT-01" text bounds: x: ${minX}..${maxX}, y: ${minY}..${maxY}`);
    console.log(`  Rel to card: left: ${minX + 550 - 38}, top: ${minY + 125 - 124}`);
  }

  findLtText(tgt, 'TARGET');
  findLtText(cur, 'CURRENT');
}

inspectLtBorders().catch(console.error);
