const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function analyze() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const img = sharp(targetPath);
  const meta = await img.metadata();
  console.log('Image dimensions:', meta.width, 'x', meta.height);

  // Analyze rows to find:
  // 1. Navbar height
  // 2. Subheader/Breadcrumbs + OHT pills row
  // 3. Tabs row
  // 4. Card boundaries (top, bottom, left, right)
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  // Let's sample down a vertical column (e.g. x = 20, x = 100, x = 500)
  for (let y = 0; y < h; y += 5) {
    const idx = (y * w + 20) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    // check if it's card border or background
  }

  // Let's find card bounds by looking for non-white/non-bg pixels or border
  // Background outside card seems to be #f8fafc or similar light grey-blue
  // Card has rounded border with border color
  console.log('Corner at (0,0):', data[0], data[1], data[2]);
  console.log('Corner at (10,50):', data[(50*w + 10)*info.channels], data[(50*w + 10)*info.channels+1], data[(50*w + 10)*info.channels+2]);
  console.log('Card inside at (50, 200):', data[(200*w + 50)*info.channels], data[(200*w + 50)*info.channels+1], data[(200*w + 50)*info.channels+2]);

  // Find card bounding box: look for white box background or border
  let cardTop = -1, cardBottom = -1, cardLeft = -1, cardRight = -1;
  // Look horizontally at y = 200
  for (let x = 0; x < w; x++) {
    const idx = (200 * w + x) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r > 250 && g > 250 && b > 250) {
      if (cardLeft === -1) cardLeft = x;
      cardRight = x;
    }
  }

  // Look vertically at x = 500 (inside card, though tank might be there, so let's use x = 100)
  for (let y = 0; y < h; y++) {
    const idx = (y * w + 100) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r > 250 && g > 250 && b > 250) {
      if (cardTop === -1) cardTop = y;
      cardBottom = y;
    }
  }

  console.log(`Detected Card Bounds: Left=${cardLeft}, Right=${cardRight}, Top=${cardTop}, Bottom=${cardBottom}`);
  console.log(`Card Size: ${cardRight - cardLeft + 1} x ${cardBottom - cardTop + 1}`);
}

analyze().catch(console.error);
