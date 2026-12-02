const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function findExactPointers() {
  const { data, info } = await sharp('apps/web/public/assets/target_mimic_extracted.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;

  // Let's find the pointer tips below each card:
  // Pointer tips are at the bottom-most point of the pointer triangle
  // For Card 1 (FT-01): x around 180-200
  // For Card 2 (FCV-01): x around 280-310
  // For Card 3 (CL-01): x around 390-420

  for (let xRange of [
    { name: 'FT-01', x1: 170, x2: 210 },
    { name: 'FCV-01', x1: 280, x2: 320 },
    { name: 'CL-01', x1: 390, x2: 430 }
  ]) {
    let tip = null;
    for (let y = 225; y >= 210; y--) {
      for (let x = xRange.x1; x <= xRange.x2; x++) {
        const idx = (y * w + x) * ch;
        const r = data[idx], g = data[idx+1], b = data[idx+2];
        // Border of pointer:
        if (r < 230 && g < 235 && b < 245) {
          if (!tip || y > tip.y) {
            tip = { x, y, r, g, b };
          }
        }
      }
    }
    console.log(`${xRange.name} pointer tip:`, tip);
  }

  // Also let's find the card top edge:
  // pipe cards top edge:
  let topY = null;
  for (let y = 150; y < 170; y++) {
    let count = 0;
    for (let x = 150; x < 230; x++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 235) count++;
    }
    if (count > 20) {
      topY = y;
      break;
    }
  }
  console.log(`Pipe cards top border y=${topY}`);

  // Pipe cards bottom border (before pointer):
  let botY = null;
  for (let y = 210; y < 225; y++) {
    let count = 0;
    for (let x = 150; x < 230; x++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 235) count++;
    }
    if (count > 30) {
      botY = y;
    }
  }
  console.log(`Pipe cards bottom border y=${botY}`);

  // LT-01 card in target_mimic_extracted:
  // Let's find LT-01 borders:
  let ltTop = null, ltBot = null, ltLeft = null, ltRight = null;
  // Left border:
  for (let x = 570; x < 610; x++) {
    let count = 0;
    for (let y = 10; y < 60; y++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 235) count++;
    }
    if (count > 15) { ltLeft = x; break; }
  }
  // Right border:
  for (let x = 690; x > 650; x--) {
    let count = 0;
    for (let y = 10; y < 60; y++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 235) count++;
    }
    if (count > 15) { ltRight = x; break; }
  }
  // Top border:
  for (let y = 0; y < 30; y++) {
    let count = 0;
    for (let x = 600; x < 660; x++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 235) count++;
    }
    if (count > 20) { ltTop = y; break; }
  }
  // Bottom border:
  for (let y = 75; y > 40; y--) {
    let count = 0;
    for (let x = 600; x < 660; x++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 235) count++;
    }
    if (count > 20) { ltBot = y; break; }
  }
  console.log(`LT-01 card: left=${ltLeft}, right=${ltRight}, width=${ltRight - ltLeft + 1}, top=${ltTop}, bottom=${ltBot}, height=${ltBot - ltTop + 1}`);

  // Also check the blue line to LT-01:
  // In target_mimic_extracted, where does the blue line start and end?
  console.log('Searching for blue line near x=530..600, y=0..60:');
  for (let y = 0; y < 40; y++) {
    for (let x = 530; x < 610; x++) {
      const idx = (y * w + x) * ch;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      // Bright SCADA blue: r around 0, g around 132, b around 255
      if (r < 50 && g > 100 && b > 200) {
        // console.log(`Blue line pixel at (${x}, ${y}): rgb(${r},${g},${b})`);
      }
    }
  }
}
findExactPointers().catch(console.error);
