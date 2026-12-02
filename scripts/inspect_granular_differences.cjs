const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectDifferences() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  // Let's crop specific regions from both images and compare
  const regions = [
    { name: 'nav_full', left: 0, top: 0, width: 1024, height: 32 },
    { name: 'breadcrumbs', left: 50, top: 32, width: 400, height: 26 },
    { name: 'oht_pills', left: 50, top: 56, width: 800, height: 32 },
    { name: 'tabs', left: 50, top: 90, width: 500, height: 34 },
    { name: 'card_title', left: 40, top: 124, width: 450, height: 50 },
    { name: 'card_status', left: 700, top: 124, width: 294, height: 50 },
    { name: 'ft01_card', left: 130, top: 210, width: 140, height: 80 },
    { name: 'cl01_card', left: 320, top: 210, width: 140, height: 80 },
    { name: 'lt01_card', left: 560, top: 124, width: 140, height: 80 },
    { name: 'tt01_card', left: 730, top: 210, width: 140, height: 80 },
    { name: 'tank_text', left: 520, top: 160, width: 80, height: 50 },
  ];

  for (const reg of regions) {
    const tgtCrop = await sharp(targetPath).extract(reg).raw().toBuffer({ resolveWithObject: true });
    const curCrop = await sharp(currentPath).extract(reg).raw().toBuffer({ resolveWithObject: true });

    let matchCount = 0;
    let total = reg.width * reg.height;
    let diffSum = 0;

    for (let i = 0; i < total; i++) {
      const idx = i * 3;
      const dr = Math.abs(tgtCrop.data[idx] - curCrop.data[idx]);
      const dg = Math.abs(tgtCrop.data[idx+1] - curCrop.data[idx+1]);
      const db = Math.abs(tgtCrop.data[idx+2] - curCrop.data[idx+2]);
      const d = (dr + dg + db) / 3;
      diffSum += d;
      if (d < 15) matchCount++;
    }

    const pct = (matchCount / total) * 100;
    const avgD = diffSum / total;
    console.log(`${reg.name.padEnd(20)}: ${pct.toFixed(2)}% | Avg error: ${avgD.toFixed(2)}`);
  }
}

inspectDifferences().catch(console.error);
