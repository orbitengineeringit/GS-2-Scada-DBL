const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function analyze() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  const { data: cur, info: curInfo } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const { data: tgt, info: tgtInfo } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });

  const w = curInfo.width;
  const h = curInfo.height;

  function analyzeRegion(name, x1, y1, x2, y2) {
    let total = 0;
    let match = 0;
    let totalDiff = 0;
    for (let y = y1; y < y2; y++) {
      for (let x = x1; x < x2; x++) {
        const curIdx = (y * w + x) * curInfo.channels;
        const tgtIdx = (y * w + x) * tgtInfo.channels;
        const dr = Math.abs(cur[curIdx] - tgt[tgtIdx]);
        const dg = Math.abs(cur[curIdx + 1] - tgt[tgtIdx + 1]);
        const db = Math.abs(cur[curIdx + 2] - tgt[tgtIdx + 2]);
        const d = (dr + dg + db) / 3;
        totalDiff += d;
        total++;
        if (d < 15) match++;
      }
    }
    const pct = (match / total) * 100;
    const avgErr = totalDiff / total;
    console.log(`${name.padEnd(35)}: ${pct.toFixed(1)}% match | Avg err: ${avgErr.toFixed(1)}`);
  }

  console.log('--- REGION ANALYSIS ---');
  analyzeRegion('Header Navbar (0..30)', 0, 0, w, 30);
  analyzeRegion('Breadcrumb row (30..55)', 0, 30, w, 55);
  analyzeRegion('OHT Pills row (55..85)', 0, 55, w, 85);
  analyzeRegion('Tabs row (85..120)', 0, 85, w, 120);
  analyzeRegion('Main Card Overall (120..390)', 30, 120, 1000, 390);

  // Subregions of the Main Card (y 125..387, x 38..996):
  analyzeRegion('Card Top-Left Header', 40, 125, 450, 160);
  analyzeRegion('Card Top-Right Status', 700, 125, 990, 160);
  analyzeRegion('FT-01 Instrument Box (left)', 40, 170, 220, 270);
  analyzeRegion('CL-01 Instrument Box (left-mid)', 210, 170, 400, 270);
  analyzeRegion('LT-01 Instrument Box (top-mid)', 390, 150, 560, 240);
  analyzeRegion('Tank Bowl & Tube (center)', 430, 200, 750, 370);
  analyzeRegion('TT-01 Instrument Box (right)', 750, 200, 980, 300);
  analyzeRegion('Inlet Label / Pipe (left-bot)', 40, 270, 250, 370);
  analyzeRegion('Outlet Label / Pipe (right-bot)', 750, 300, 980, 370);
  analyzeRegion('Card Background Canvas', 38, 125, 996, 387);
}

analyze().catch(console.error);
