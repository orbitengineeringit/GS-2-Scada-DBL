const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function analyzeTarget() {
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

  console.log(`Image Size: ${w} x ${h}`);

  // Find Card outer boundary
  // Scan y = 250 across x
  let cardLeft = -1, cardRight = -1;
  for (let x = 0; x < w; x++) {
    const p = getPixel(x, 250);
    // Background outside card is ~ [248, 251, 254]
    // The card border is slightly darker or white inside
    if (cardLeft === -1 && (p[0] === 255 || (p[0] < 240 && p[1] < 245))) {
      // found left edge
      cardLeft = x;
    }
  }

  // Find exact card box by looking for the card border
  // Border is roughly around x: 38..996, y: 125..387
  console.log('Card Left Edge around x=35..42:');
  for (let x = 35; x <= 42; x++) {
    console.log(`  x=${x}, y=200:`, getPixel(x, 200));
  }
  console.log('Card Right Edge around x=990..998:');
  for (let x = 990; x <= 998; x++) {
    console.log(`  x=${x}, y=200:`, getPixel(x, 200));
  }
  console.log('Card Top Edge around y=120..130 at x=500:');
  for (let y = 120; y <= 130; y++) {
    console.log(`  x=500, y=${y}:`, getPixel(500, y));
  }
  console.log('Card Bottom Edge around y=380..395 at x=500:');
  for (let y = 380; y <= 395; y++) {
    console.log(`  x=500, y=${y}:`, getPixel(500, y));
  }

  // Row 1 (Breadcrumb) Y scan at x=80
  console.log('\nBreadcrumb Y scan at x=80:');
  for (let y = 30; y <= 55; y++) {
    const p = getPixel(80, y);
    if (p[0] < 240) console.log(`  y=${y}:`, p);
  }

  // Row 2 (OHT Pills) Y scan at x=50 (OHT-01 pill)
  console.log('\nOHT-01 Pill Y scan at x=50:');
  for (let y = 50; y <= 85; y++) {
    const p = getPixel(50, y);
    if (p[2] > 200) console.log(`  y=${y} (blue pill):`, p);
  }

  // Row 2 (OHT Pills) X scan at y=68
  console.log('\nOHT Pills X span at y=68:');
  let pillStart = -1, pillEnd = -1;
  for (let x = 20; x < w; x++) {
    const p = getPixel(x, 68);
    // check if inside pill or border
    if (pillStart === -1 && p[0] < 245) pillStart = x;
    if (p[0] < 245) pillEnd = x;
  }
  console.log(`  Pills span from x=${pillStart} to x=${pillEnd}`);

  // Row 3 (Tabs) Y scan at x=80
  console.log('\nTabs Y scan at x=80:');
  for (let y = 85; y <= 125; y++) {
    const p = getPixel(80, y);
    if (p[2] > 200) console.log(`  y=${y} (active tab blue):`, p);
  }

  // Row 3 (Tabs) X scan at y=105
  console.log('\nTabs X scan at y=105:');
  let tabStart = -1;
  for (let x = 20; x < 200; x++) {
    const p = getPixel(x, 105);
    if (tabStart === -1 && p[2] > 200) tabStart = x;
  }
  console.log(`  Active tab starts at x=${tabStart}`);
}

analyzeTarget().catch(console.error);
