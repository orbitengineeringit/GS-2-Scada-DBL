const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectBands() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const img = sharp(targetPath);
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  // Let's inspect along x = 30 (outside the card on the left)
  console.log('Sampling down column x=20 (background):');
  let prev = '';
  for (let y = 0; y < h; y += 2) {
    const idx = (y * w + 20) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    const hex = '#' + [r,g,b].map(x => x.toString(16).padStart(2,'0')).join('');
    if (y % 20 === 0 || y < 130) {
      console.log(`y=${y}: rgb=(${r},${g},${b}) ${hex}`);
    }
  }

  // Let's inspect along x = 40 (left edge of the card)
  console.log('\nSampling along row y=120 (across card top):');
  for (let x = 20; x < 60; x++) {
    const idx = (120 * w + x) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    console.log(`x=${x}: rgb=(${r},${g},${b})`);
  }

  // Check top of card around x=50, from y=80 to y=140
  console.log('\nChecking card top edge around x=50, y=80..130:');
  for (let y = 80; y <= 130; y++) {
    const idx = (y * w + 50) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    console.log(`y=${y}: rgb=(${r},${g},${b})`);
  }

  // Check bottom of card around x=50, y=360..402
  console.log('\nChecking card bottom edge around x=50, y=360..401:');
  for (let y = 360; y < 402; y++) {
    const idx = (y * w + 50) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    console.log(`y=${y}: rgb=(${r},${g},${b})`);
  }
}

inspectBands().catch(console.error);
