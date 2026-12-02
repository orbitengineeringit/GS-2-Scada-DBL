const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function findCardsEdges() {
  const { data, info } = await sharp('apps/web/public/assets/crop_mimic_area.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;

  // Let's compute vertical gradient (edges) along horizontal lines and horizontal gradient along vertical lines
  // Let's find the card top edge for pipe cards (around y=150-170)
  for (let y = 145; y < 170; y++) {
    for (let x = 160; x < 450; x++) {
      const idx = (y * w + x) * ch;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      // Check if this is the card top border: card top border has a distinctive color
    }
  }

  // Let's inspect pixel values in crop_mimic_area.png at known points
  // Let's print out what the background sky color is near (100, 100):
  const skyIdx = (100 * w + 100) * ch;
  console.log('Sky color at (100,100):', data[skyIdx], data[skyIdx+1], data[skyIdx+2]);

  // Card background is white (255, 255, 255)
  // Let's find pixels where r > 254 && g > 254 && b > 254
  // And let's find the card border where border is slightly darker than white
  // Let's find the 3 pipe cards:
  // Card 1: FT-01 around x=140..250, y=150..225
  // Let's find min/max x where card 1 is
  // Let's sample a box at (150, 180):
  const ftIdx = (180 * w + 180) * ch;
  console.log('FT card interior at (180,180):', data[ftIdx], data[ftIdx+1], data[ftIdx+2]);

  // Find left border of FT card by stepping left from x=180 at y=180:
  for (let x = 180; x >= 100; x--) {
    const idx = (180 * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 250 || g < 250 || b < 250) {
      console.log(`FT card left border near x=${x}, rgb=(${r},${g},${b})`);
      break;
    }
  }

  // Find right border of FT card by stepping right from x=180 at y=180:
  for (let x = 180; x <= 260; x++) {
    const idx = (180 * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 250 || g < 250 || b < 250) {
      console.log(`FT card right border near x=${x}, rgb=(${r},${g},${b})`);
      break;
    }
  }

  // Find top border of FT card by stepping up from y=180 at x=180:
  for (let y = 180; y >= 140; y--) {
    const idx = (y * w + 180) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 250 || g < 250 || b < 250) {
      console.log(`FT card top border near y=${y}, rgb=(${r},${g},${b})`);
      break;
    }
  }

  // Find bottom border of FT card:
  for (let y = 180; y <= 240; y++) {
    const idx = (y * w + 180) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 250 || g < 250 || b < 250) {
      console.log(`FT card bottom border near y=${y}, rgb=(${r},${g},${b})`);
      break;
    }
  }

  // FCV Card: step from (300, 180)
  for (let x = 300; x >= 230; x--) {
    const idx = (180 * w + x) * ch;
    if (data[idx] < 250) {
      console.log(`FCV card left border near x=${x}`);
      break;
    }
  }
  for (let x = 300; x <= 370; x++) {
    const idx = (180 * w + x) * ch;
    if (data[idx] < 250) {
      console.log(`FCV card right border near x=${x}`);
      break;
    }
  }
  for (let y = 180; y >= 140; y--) {
    const idx = (y * w + 300) * ch;
    if (data[idx] < 250) {
      console.log(`FCV card top border near y=${y}`);
      break;
    }
  }
  for (let y = 180; y <= 240; y++) {
    const idx = (y * w + 300) * ch;
    if (data[idx] < 250) {
      console.log(`FCV card bottom border near y=${y}`);
      break;
    }
  }

  // CL Card: step from (410, 180)
  for (let x = 410; x >= 340; x--) {
    const idx = (180 * w + x) * ch;
    if (data[idx] < 250) {
      console.log(`CL card left border near x=${x}`);
      break;
    }
  }
  for (let x = 410; x <= 480; x++) {
    const idx = (180 * w + x) * ch;
    if (data[idx] < 250) {
      console.log(`CL card right border near x=${x}`);
      break;
    }
  }
  for (let y = 180; y >= 140; y--) {
    const idx = (y * w + 410) * ch;
    if (data[idx] < 250) {
      console.log(`CL card top border near y=${y}`);
      break;
    }
  }
  for (let y = 180; y <= 240; y++) {
    const idx = (y * w + 410) * ch;
    if (data[idx] < 250) {
      console.log(`CL card bottom border near y=${y}`);
      break;
    }
  }

  // LT Card: step from (635, 45)
  for (let x = 635; x >= 560; x--) {
    const idx = (45 * w + x) * ch;
    if (data[idx] < 250) {
      console.log(`LT card left border near x=${x}`);
      break;
    }
  }
  for (let x = 635; x <= 720; x++) {
    const idx = (45 * w + x) * ch;
    if (data[idx] < 250) {
      console.log(`LT card right border near x=${x}`);
      break;
    }
  }
  for (let y = 45; y >= 0; y--) {
    const idx = (y * w + 635) * ch;
    if (data[idx] < 250) {
      console.log(`LT card top border near y=${y}`);
      break;
    }
  }
  for (let y = 45; y <= 110; y++) {
    const idx = (y * w + 635) * ch;
    if (data[idx] < 250) {
      console.log(`LT card bottom border near y=${y}`);
      break;
    }
  }
}
findCardsEdges().catch(console.error);
