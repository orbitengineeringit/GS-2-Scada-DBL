const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function compareRows() {
  async function diffSlice(tgtFile, curFile, name) {
    const { data: tgt, info } = await sharp(tgtFile).raw().toBuffer({ resolveWithObject: true });
    const { data: cur } = await sharp(curFile).raw().toBuffer({ resolveWithObject: true });

    let match = 0;
    const total = info.width * info.height;
    let totalD = 0;

    for (let i = 0; i < total; i++) {
      const idx = i * 3;
      const d = (Math.abs(tgt[idx] - cur[idx]) + Math.abs(tgt[idx+1] - cur[idx+1]) + Math.abs(tgt[idx+2] - cur[idx+2])) / 3;
      totalD += d;
      if (d < 15) match++;
    }

    const pct = (match / total) * 100;
    const avg = totalD / total;
    console.log(`${name.padEnd(25)}: ${pct.toFixed(2)}% match | avg error: ${avg.toFixed(2)}`);
  }

  await diffSlice('apps/web/public/assets/tgt_row1_breadcrumbs.png', 'apps/web/public/assets/cur_row1_breadcrumbs.png', 'Row 1 (Breadcrumbs)');
  await diffSlice('apps/web/public/assets/tgt_row2_pills.png', 'apps/web/public/assets/cur_row2_pills.png', 'Row 2 (OHT Pills)');
  await diffSlice('apps/web/public/assets/tgt_row3_tabs.png', 'apps/web/public/assets/cur_row3_tabs.png', 'Row 3 (Tabs)');
}

compareRows().catch(console.error);
