const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function analyzeFcvTarget() {
  const { data, info } = await sharp('apps/web/public/assets/target_fcv_crop.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  console.log(`FCV crop size: ${w}x${h}`);

  // In target_fcv_crop.png:
  // Let's find:
  // 1. Left border of card
  // 2. Icon x range
  // 3. Gap between icon and text
  // 4. "FCV-01" x range and y range
  // 5. "Flow Control Valve" x range and y range (start x, end x, width)
  // 6. Right border of card

  // Find card left and right border:
  let cardLeft = null, cardRight = null, cardTop = null, cardBottom = null;
  // Border color around rgb(210-235, 220-240, 230-250)
  for (let x = 0; x < w; x++) {
    const idx = (40 * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 240 && cardLeft === null) cardLeft = x;
  }
  for (let x = w - 1; x >= 0; x--) {
    const idx = (40 * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 240 && cardRight === null) cardRight = x;
  }
  console.log(`Card left=${cardLeft}, right=${cardRight}, width=${cardRight - cardLeft + 1}`);

  // Inside card: let's scan for purple icon (r > 100, g < 100, b > 150)
  let iconMinX = w, iconMaxX = 0, iconMinY = h, iconMaxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = cardLeft; x < cardLeft + 40; x++) {
      const idx = (y * w + x) * ch;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      if (r > 80 && g < 100 && b > 120) {
        if (x < iconMinX) iconMinX = x;
        if (x > iconMaxX) iconMaxX = x;
        if (y < iconMinY) iconMinY = y;
        if (y > iconMaxY) iconMaxY = y;
      }
    }
  }
  console.log(`Icon box: x: ${iconMinX}..${iconMaxX} (w=${iconMaxX - iconMinX + 1}), y: ${iconMinY}..${iconMaxY} (h=${iconMaxY - iconMinY + 1})`);

  // Let's find "Flow Control Valve" text box:
  // Subtitle text is gray/slate (r around 90-150, g around 100-160, b around 120-180)
  // It is below "FCV-01" (y around 22..35)
  let subMinX = w, subMaxX = 0, subMinY = h, subMaxY = 0;
  for (let y = iconMinY + 6; y < iconMaxY + 15; y++) {
    for (let x = iconMaxX + 1; x < cardRight; x++) {
      const idx = (y * w + x) * ch;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      if (r < 200 && g < 200 && b < 210 && !(r > 80 && g < 100 && b > 120)) {
        if (x < subMinX) subMinX = x;
        if (x > subMaxX) subMaxX = x;
        if (y < subMinY) subMinY = y;
        if (y > subMaxY) subMaxY = y;
      }
    }
  }
  console.log(`Subtitle box: x: ${subMinX}..${subMaxX} (w=${subMaxX - subMinX + 1}), y: ${subMinY}..${subMaxY} (h=${subMaxY - subMinY + 1})`);
  console.log(`Padding left of icon: ${iconMinX - cardLeft}`);
  console.log(`Gap between icon and subtitle: ${subMinX - iconMaxX}`);
  console.log(`Padding right of subtitle: ${cardRight - subMaxX}`);
}
analyzeFcvTarget().catch(console.error);
