const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectPillDetails() {
  const { data: tgt, info } = await sharp('apps/web/public/assets/tgt_row2_pills.png').raw().toBuffer({ resolveWithObject: true });
  const { data: cur } = await sharp('apps/web/public/assets/cur_row2_pills.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  function getPixel(d, x, y) {
    const idx = (y * w + x) * 3;
    return [d[idx], d[idx + 1], d[idx + 2]];
  }

  // Find pill heights:
  // In Target: where is OHT-01 active pill vertically in this slice?
  let tgtTop = -1, tgtBot = -1;
  let curTop = -1, curBot = -1;
  for (let y = 0; y < h; y++) {
    // Check at x = 50 (inside OHT-01)
    const pT = getPixel(tgt, 50, y);
    const pC = getPixel(cur, 50, y);
    if (pT[2] > 200 && pT[0] < 50) {
      if (tgtTop === -1) tgtTop = y;
      tgtBot = y;
    }
    if (pC[2] > 200 && pC[0] < 50) {
      if (curTop === -1) curTop = y;
      curBot = y;
    }
  }
  console.log(`Target OHT-01 pill y-range in slice: ${tgtTop}..${tgtBot} (height = ${tgtBot - tgtTop + 1})`);
  console.log(`Current OHT-01 pill y-range in slice: ${curTop}..${curBot} (height = ${curBot - curTop + 1})`);

  // Find pills horizontally at the vertical center of the pill
  const testYTgt = Math.round((tgtTop + tgtBot) / 2);
  const testYCur = Math.round((curTop + curBot) / 2);

  function findPills(d, y, label) {
    console.log(`\nScanning pills in ${label} at y = ${y}:`);
    let pills = [];
    let inP = false, start = 0;
    for (let x = 0; x < w; x++) {
      const p = getPixel(d, x, y);
      // Pill is either blue or white inside (with dark text) or has border [220..230]
      // Background is [248, 251, 254]
      const isBg = (p[0] >= 246 && p[1] >= 249 && p[2] >= 252);
      if (!isBg && !inP) {
        inP = true;
        start = x;
      } else if (isBg && inP) {
        inP = false;
        if (x - start > 15) {
          pills.push({ start, end: x - 1, width: x - start });
        }
      }
    }
    console.log(`Found ${pills.length} pills:`);
    pills.forEach((p, idx) => console.log(`  Pill ${idx+1}: x=${p.start}..${p.end} (w=${p.width})`));
    // print gaps between pills
    for (let i = 0; i < pills.length - 1; i++) {
      console.log(`  Gap between ${i+1} and ${i+2}: ${pills[i+1].start - pills[i].end - 1}px`);
    }
  }

  findPills(tgt, testYTgt, 'TARGET');
  findPills(cur, testYCur, 'CURRENT');
}

inspectPillDetails().catch(console.error);
