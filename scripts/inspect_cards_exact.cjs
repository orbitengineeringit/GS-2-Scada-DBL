const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectCards() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const cardLeft = 38;
  const cardTop = 124;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Scan horizontal line y = 240 (which passes through FT-01, CL-01, TT-01)
  console.log('--- SCAN AT Y = 240 (abs) / Y = 116 (rel to card) ---');
  let inCard = false;
  let cardRanges = [];
  let curStart = 0;
  for (let x = 40; x < 980; x++) {
    const p = getPixel(x, 240);
    // Is it inside a card? Cards are white [254..255, 254..255, 254..255]
    const isW = p[0] >= 253 && p[1] >= 253 && p[2] >= 253;
    if (isW && !inCard) {
      inCard = true;
      curStart = x;
    } else if (!isW && inCard) {
      inCard = false;
      if (x - curStart > 20) {
        cardRanges.push({ start: curStart, end: x - 1, width: x - curStart });
      }
    }
  }
  console.log('White card spans at y=240:', cardRanges);
  cardRanges.forEach(c => {
    console.log(`  Abs: x: ${c.start}..${c.end} (w=${c.width}) | Rel to card: left: ${c.start - cardLeft}..${c.end - cardLeft}`);
  });

  // Scan vertical line through the center of FT-01, CL-01, TT-01
  function scanVerticalCard(x) {
    let top = -1, bot = -1;
    for (let y = 180; y < 320; y++) {
      const p = getPixel(x, y);
      const isW = p[0] >= 253 && p[1] >= 253 && p[2] >= 253;
      if (isW && top === -1) top = y;
      if (isW) bot = y;
    }
    return { top, bot, height: bot - top + 1, relTop: top - cardTop, relBot: bot - cardTop };
  }

  if (cardRanges[0]) console.log('FT-01 vertical span at x=' + Math.round((cardRanges[0].start + cardRanges[0].end)/2), scanVerticalCard(Math.round((cardRanges[0].start + cardRanges[0].end)/2)));
  if (cardRanges[1]) console.log('CL-01 vertical span at x=' + Math.round((cardRanges[1].start + cardRanges[1].end)/2), scanVerticalCard(Math.round((cardRanges[1].start + cardRanges[1].end)/2)));
  if (cardRanges[2]) console.log('TT-01 vertical span at x=' + Math.round((cardRanges[2].start + cardRanges[2].end)/2), scanVerticalCard(Math.round((cardRanges[2].start + cardRanges[2].end)/2)));

  // Scan LT-01 at y = 155
  console.log('\n--- SCAN FOR LT-01 AT Y = 155 (abs) / Y = 31 (rel to card) ---');
  let ltRanges = [];
  inCard = false;
  for (let x = 400; x < 750; x++) {
    const p = getPixel(x, 155);
    const isW = p[0] >= 253 && p[1] >= 253 && p[2] >= 253;
    if (isW && !inCard) {
      inCard = true;
      curStart = x;
    } else if (!isW && inCard) {
      inCard = false;
      if (x - curStart > 20) {
        ltRanges.push({ start: curStart, end: x - 1, width: x - curStart });
      }
    }
  }
  console.log('LT-01 card spans at y=155:', ltRanges);
  ltRanges.forEach(c => {
    console.log(`  Abs: x: ${c.start}..${c.end} (w=${c.width}) | Rel to card: left: ${c.start - cardLeft}..${c.end - cardLeft}`);
    const vert = scanVerticalCard(Math.round((c.start + c.end)/2));
    console.log(`  LT-01 vertical span:`, vert);
  });
}

inspectCards().catch(console.error);
