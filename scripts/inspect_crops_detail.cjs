const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectCrops() {
  // 1. TABS: compare target and current
  const { data: tabsTgt, info: tInfo } = await sharp('apps/web/public/assets/debug_tabs_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: tabsCur, info: cInfo } = await sharp('apps/web/public/assets/debug_tabs_cur.png').raw().toBuffer({ resolveWithObject: true });

  console.log('=== TABS INSPECTION (width=600, height=36) ===');
  // Find where the blue active tab is in target vs current
  // Scan along y = 16 (relative to crop)
  let tgtBlueStart = -1, tgtBlueEnd = -1;
  let curBlueStart = -1, curBlueEnd = -1;
  for (let x = 0; x < 600; x++) {
    const tIdx = (16 * 600 + x) * 3;
    const cIdx = (16 * 600 + x) * 3;
    if (tabsTgt[tIdx+2] > 200 && tabsTgt[tIdx] < 50) {
      if (tgtBlueStart === -1) tgtBlueStart = x;
      tgtBlueEnd = x;
    }
    if (tabsCur[cIdx+2] > 200 && tabsCur[cIdx] < 50) {
      if (curBlueStart === -1) curBlueStart = x;
      curBlueEnd = x;
    }
  }
  console.log(`Target active tab blue span: x = ${tgtBlueStart}..${tgtBlueEnd} (width = ${tgtBlueEnd - tgtBlueStart + 1})`);
  console.log(`Current active tab blue span: x = ${curBlueStart}..${curBlueEnd} (width = ${curBlueEnd - curBlueStart + 1})`);

  // Scan along x = 30 (inside active tab) to find top and bottom Y in target vs current
  let tgtBlueTop = -1, tgtBlueBot = -1;
  let curBlueTop = -1, curBlueBot = -1;
  for (let y = 0; y < 36; y++) {
    const tIdx = (y * 600 + 30) * 3;
    const cIdx = (y * 600 + 30) * 3;
    if (tabsTgt[tIdx+2] > 200 && tabsTgt[tIdx] < 50) {
      if (tgtBlueTop === -1) tgtBlueTop = y;
      tgtBlueBot = y;
    }
    if (tabsCur[cIdx+2] > 200 && tabsCur[cIdx] < 50) {
      if (curBlueTop === -1) curBlueTop = y;
      curBlueBot = y;
    }
  }
  console.log(`Target active tab blue vertical: y = ${tgtBlueTop}..${tgtBlueBot} (height = ${tgtBlueBot - tgtBlueTop + 1})`);
  console.log(`Current active tab blue vertical: y = ${curBlueTop}..${curBlueBot} (height = ${curBlueBot - curBlueTop + 1})`);

  // 2. TANK TEXT: compare target and current
  console.log('\n=== TANK TEXT INSPECTION ===');
  const { data: tankTgt } = await sharp('apps/web/public/assets/debug_tank_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: tankCur } = await sharp('apps/web/public/assets/debug_tank_cur.png').raw().toBuffer({ resolveWithObject: true });
  // Find where dark text appears in target vs current
  for (let y = 0; y < 60; y += 5) {
    let tDark = 0, cDark = 0;
    for (let x = 0; x < 120; x++) {
      const idx = (y * 120 + x) * 3;
      if (tankTgt[idx] < 50 && tankTgt[idx+1] < 100) tDark++;
      if (tankCur[idx] < 50 && tankCur[idx+1] < 100) cDark++;
    }
    if (tDark > 0 || cDark > 0) {
      console.log(`  y=${y}: Target dark pixels=${tDark}, Current dark pixels=${cDark}`);
    }
  }
}

inspectCrops().catch(console.error);
