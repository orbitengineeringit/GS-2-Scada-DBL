const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function findMajorDifferences() {
  const diffPath = path.resolve(__dirname, '../apps/web/public/assets/diff_heatmap.png');
  const { data, info } = await sharp(diffPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;

  // Let's divide into 32x32 tiles and find which tiles have the highest error
  const tiles = [];
  for (let ty = 0; ty < h; ty += 32) {
    for (let tx = 0; tx < w; tx += 32) {
      let redCount = 0;
      let total = 0;
      for (let y = ty; y < Math.min(ty + 32, h); y++) {
        for (let x = tx; x < Math.min(tx + 32, w); x++) {
          const idx = (y * w + x) * 3;
          if (data[idx] > 200 && data[idx+1] < 50) {
            redCount++;
          }
          total++;
        }
      }
      if (redCount > 50) { // more than ~5% red in tile
        tiles.push({ tx, ty, redPct: ((redCount / total)*100).toFixed(1), redCount });
      }
    }
  }

  tiles.sort((a, b) => b.redCount - a.redCount);
  console.log(`Top 15 most different 32x32 tiles in whole image:`);
  tiles.slice(0, 15).forEach((t, i) => {
    console.log(`  ${i+1}. Tile at (${t.tx}, ${t.ty}): ${t.redCount} red px (${t.redPct}%)`);
  });
}

findMajorDifferences().catch(console.error);
