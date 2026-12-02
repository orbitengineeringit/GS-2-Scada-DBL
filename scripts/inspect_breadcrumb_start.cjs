const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectBreadcrumbStart() {
  const { data: tgt } = await sharp('apps/web/public/assets/tgt_row1_breadcrumbs.png').raw().toBuffer({ resolveWithObject: true });
  const { data: cur } = await sharp('apps/web/public/assets/cur_row1_breadcrumbs.png').raw().toBuffer({ resolveWithObject: true });
  const w = 960;

  // In tgt_row1_breadcrumbs (left: 30, top: 30)
  for (let x = 0; x < 200; x++) {
    for (let y = 0; y < 25; y++) {
      const idx = (y * w + x) * 3;
      if (tgt[idx] < 200) {
        console.log(`Target breadcrumb text first pixel at x=${x} (abs: ${x+30}), y=${y} (abs: ${y+30}): [${tgt[idx]}, ${tgt[idx+1]}, ${tgt[idx+2]}]`);
        return;
      }
    }
  }
}

inspectBreadcrumbStart().catch(console.error);
