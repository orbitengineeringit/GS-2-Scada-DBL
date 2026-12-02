const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTabsRow() {
  const { data, info } = await sharp('apps/web/public/assets/target_all_tabs.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan across y = 20 (middle of tabs row)
  console.log('--- TARGET ALL TABS SCAN AT Y = 20 ---');
  let regions = [];
  let inR = false, start = 0;
  for (let x = 0; x < w; x++) {
    const p = getPixel(x, 20);
    // Background is ~ [248, 251, 254]
    const isSpecial = (p[2] > 200 && p[0] < 50) || (p[0] < 200);
    if (isSpecial && !inR) {
      inR = true;
      start = x;
    } else if (!isSpecial && inR) {
      inR = false;
      regions.push({ start, end: x - 1, width: x - start, sample: getPixel(start, 20) });
    }
  }
  regions.forEach(r => console.log(`  x=${r.start}..${r.end} (w=${r.width}) sample:`, r.sample));
}

inspectTabsRow().catch(console.error);
