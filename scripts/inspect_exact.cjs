const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectExact() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;

  function getPixel(x, y) {
    if (x < 0 || x >= w || y < 0 || y >= h) return [0, 0, 0];
    const idx = (y * w + x) * ch;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  function isBlue(p) {
    return p[2] > 200 && p[0] < 50;
  }

  // Find Breadcrumbs start (x around 30..80, y=47)
  console.log('Breadcrumb "Overview" search around y=47:');
  for (let x = 30; x <= 100; x++) {
    const p = getPixel(x, 47);
    // Gray text has p[0] ~ 150..180
    if (p[0] < 200) {
      console.log(`  Breadcrumb text starts at x=${x}:`, p);
      break;
    }
  }

  // Find OHT-01 pill (it is active, so it is blue!)
  console.log('\nActive OHT-01 Pill search around y=65:');
  let pillX1 = -1, pillX2 = -1;
  for (let x = 30; x <= 150; x++) {
    const p = getPixel(x, 65);
    if (isBlue(p)) {
      if (pillX1 === -1) pillX1 = x;
      pillX2 = x;
    }
  }
  console.log(`  OHT-01 Pill X span: ${pillX1} to ${pillX2} (width = ${pillX2 - pillX1 + 1})`);

  // Find Active Tab "Process Simulation Mimic" (it is active blue!)
  console.log('\nActive Tab "Process Simulation Mimic" search around y=105:');
  let tabX1 = -1, tabX2 = -1;
  for (let x = 30; x <= 300; x++) {
    const p = getPixel(x, 105);
    if (isBlue(p)) {
      if (tabX1 === -1) tabX1 = x;
      tabX2 = x;
    }
  }
  console.log(`  Active Tab X span: ${tabX1} to ${tabX2} (width = ${tabX2 - tabX1 + 1})`);

  // Card Left and Right:
  // Card left border is at x=38, right border at x=994
  // Card top border is at y=124, bottom border at y=386
  console.log(`\nCard Outer Box: left=38, top=124, right=994, bottom=386`);
  console.log(`Card Size: width=${994 - 38 + 1} = 957, height=${386 - 124 + 1} = 263`);

  // Let's find FT-01, CL-01, LT-01, TT-01 in the target image:
  // Check blue value numbers inside the cards
  // FT-01 has "0.0 m3/h"
  // CL-01 has "0.42 mg/L"
  // LT-01 has "49.7 %"
  // TT-01 has "31,255.3 m3"
  console.log('\nSearching for blue values inside cards:');
  for (let y = 120; y < 380; y++) {
    for (let x = 40; x < 990; x++) {
      const p = getPixel(x, y);
      if (isBlue(p)) {
        // found blue pixel
      }
    }
  }
}

inspectExact().catch(console.error);
