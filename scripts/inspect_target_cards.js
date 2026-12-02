const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function inspectCards() {
  const { data, info } = await sharp('apps/web/public/assets/target_instrument_cards.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;

  // Let's sample along y = 60
  let y = 60;
  let nonWhiteX = [];
  for (let x = 0; x < w; x++) {
    const idx = (y * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 245 || g < 245 || b < 245) {
      nonWhiteX.push(x);
    }
  }

  // Find the top border of the cards
  // Check card 1, 2, 3 top border
  console.log('Top border y values:');
  for (let testY = 50; testY < 60; testY++) {
    let count = 0;
    for (let x = 0; x < w; x++) {
      const idx = (testY * w + x) * ch;
      if (data[idx] < 245) count++;
    }
    if (count > 0) console.log(`y=${testY}: count=${count}`);
  }

  // Let's find card 1, card 2, card 3 x ranges
  // Scan y = 52 to 100
  // Left border of card 1 is around x=5..10
  // Right border of card 1 is around x=100..110
  // Left of card 2 is around x=115..125
  // Right of card 2 is around x=215..225
  // Left of card 3 is around x=225..235
  // Right of card 3 is around x=320..325
  // Let's measure exact border lines at y = 70
  let y70 = 70;
  let borders = [];
  for (let x = 0; x < w; x++) {
    const idx = (y70 * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    // Border is around (210-230, 220-240, 230-250)
    if (r < 235 && g < 235 && b < 245 && !(r === 0 && g === 0 && b === 0)) {
      borders.push(x);
    }
  }
  console.log('Borders at y=70:', borders);

  // Let's find exact card widths by inspecting card 1, 2, 3
  // Top edge of cards:
  let cardTop = 52;
  // Let's find the vertical extent of each card
  // Let's crop card 1, card 2, card 3 cleanly
  // Let's scan along x to find the gaps between cards
  let colHasPixel = [];
  for (let x = 0; x < w; x++) {
    let has = false;
    for (let y = 52; y < 100; y++) {
      const idx = (y * w + x) * ch;
      if (data[idx] < 245 || data[idx+1] < 245 || data[idx+2] < 245) {
        has = true;
        break;
      }
    }
    colHasPixel[x] = has;
  }

  let cardSpans = [];
  let inC = false;
  let startX = 0;
  for (let x = 0; x < w; x++) {
    if (colHasPixel[x] && !inC) {
      inC = true;
      startX = x;
    } else if (!colHasPixel[x] && inC) {
      inC = false;
      cardSpans.push({ start: startX, end: x - 1, width: x - startX });
    }
  }
  if (inC) cardSpans.push({ start: startX, end: w - 1, width: w - startX });
  console.log('Card Spans in target_instrument_cards.png:', cardSpans);
}
inspectCards().catch(console.error);
