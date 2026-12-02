const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function analyze() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/target_login_ui.jpg');
  const image = sharp(targetPath);
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;

  // Let's find the card bounding box.
  // The card has a high white luminance (r, g, b > 230) around the center (x: 300 to 700, y: 50 to 550)
  let minX = width, maxX = 0, minY = height, maxY = 0;

  for (let y = 50; y < 550; y++) {
    for (let x = 300; x < 700; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      // Near white / card surface
      if (r > 240 && g > 240 && b > 240) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  console.log('Card rough bounding box from white pixels:', {
    minX, maxX, width: maxX - minX,
    minY, maxY, height: maxY - minY
  });

  // Let's do horizontal scan at y = 200 (middle of the card) to find card left and right edge precisely
  const yScan = 200;
  let cardLeft = -1, cardRight = -1;
  for (let x = 300; x < 700; x++) {
    const idx = (yScan * width + x) * channels;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    if (r > 245 && g > 245 && b > 245) {
      if (cardLeft === -1) cardLeft = x;
      cardRight = x;
    }
  }
  console.log(`Card horizontal span at y=${yScan}: x = ${cardLeft} to ${cardRight}, width = ${cardRight - cardLeft}`);

  // Let's scan vertical at center x = 512 to find card top and bottom edge
  const xCenter = 512;
  let cardTop = -1, cardBottom = -1;
  for (let y = 40; y < 560; y++) {
    const idx = (y * width + xCenter) * channels;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    // Notice bottom might have water splash which is blue (b > 150, r < 200)
    // But let's check when it stops being background
    // Background above card: mountain/sky (y < 80)
    // Background below card: blue pipe/trees (y > 510)
    if (r > 230 && g > 230 && b > 230) {
      if (cardTop === -1) cardTop = y;
    }
  }
  console.log(`Card top at x=${xCenter}: y = ${cardTop}`);
}

analyze().catch(console.error);
