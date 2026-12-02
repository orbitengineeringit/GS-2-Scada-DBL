const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function measureLiveCards() {
  const { data, info } = await sharp('apps/web/public/assets/live_3cards_crop.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  console.log(`Live 3 cards crop: ${w}x${h}`);

  // In live_3cards_crop.png, let's locate Card 2 (FCV-01) and Card 3 (CL-01):
  // Let's find Card 2 left, right, width:
  // Along y = 30
  let nonWhite = [];
  for (let x = 0; x < w; x++) {
    const idx = (30 * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (r < 240) nonWhite.push(x);
  }
  // Group nonWhite into spans
  let spans = [];
  let cur = null;
  for (let x of nonWhite) {
    if (!cur || x > cur.end + 3) {
      cur = { start: x, end: x };
      spans.push(cur);
    } else {
      cur.end = x;
    }
  }
  console.log('Spans at y=30:', spans);

  // Let's find "Flow Control Valve" text span in live render
  // FCV is span 2:
  const fcvSpan = spans[1];
  console.log('FCV card span:', fcvSpan, 'width =', fcvSpan ? (fcvSpan.end - fcvSpan.start + 1) : 0);

  // In FCV card, scan y from 15 to 45 for text pixels:
  let subMinX = 999, subMaxX = 0;
  for (let y = 15; y < 45; y++) {
    for (let x = fcvSpan.start + 25; x <= fcvSpan.end - 1; x++) {
      const idx = (y * w + x) * ch;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      // Text color is slate (r: 100..150, g: 100..150, b: 120..160)
      if (r < 200 && g < 200 && b < 200) {
        if (x < subMinX) subMinX = x;
        if (x > subMaxX) subMaxX = x;
      }
    }
  }
  console.log(`Live FCV text bounds: x=${subMinX}..${subMaxX}, width=${subMaxX - subMinX + 1}`);
  console.log(`Right margin remaining in card: ${fcvSpan.end - subMaxX}`);
}
measureLiveCards().catch(console.error);
