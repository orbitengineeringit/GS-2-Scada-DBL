const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function detectCards() {
  const { data, info } = await sharp('apps/web/public/assets/crop_mimic_area.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;

  // Let's sample along y = 175
  let y = 175;
  let inCard = false;
  let cardStarts = [];
  let cardEnds = [];

  for (let x = 100; x < 500; x++) {
    const idx = (y * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    const isInsideCard = (r >= 253 && g >= 253 && b >= 253);
    if (isInsideCard && !inCard) {
      inCard = true;
      cardStarts.push(x);
    } else if (!isInsideCard && inCard) {
      inCard = false;
      cardEnds.push(x);
    }
  }

  console.log('Cards detected along y=175:');
  for (let i = 0; i < cardStarts.length; i++) {
    console.log('Card ' + (i+1) + ': left=' + cardStarts[i] + ', right=' + cardEnds[i] + ', width=' + (cardEnds[i] - cardStarts[i]));
  }

  // Scan vertically for each card
  for (let i = 0; i < cardStarts.length; i++) {
    let x = Math.round((cardStarts[i] + cardEnds[i]) / 2);
    let top = null, bottom = null;
    for (let py = 120; py < 250; py++) {
      const idx = (py * w + x) * ch;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      const isInside = (r >= 253 && g >= 253 && b >= 253);
      if (isInside && top === null) top = py;
      if (!isInside && top !== null && bottom === null) bottom = py;
    }
    console.log('Card ' + (i+1) + ' (center x=' + x + '): top=' + top + ', bottom=' + bottom + ', height=' + (bottom - top));
  }

  // Also let's find LT-01 card around x=550..720, y=30
  let ltStarts = [], ltEnds = [];
  inCard = false;
  for (let x = 550; x < 720; x++) {
    const idx = (30 * w + x) * ch;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    const isInside = (r >= 253 && g >= 253 && b >= 253);
    if (isInside && !inCard) {
      inCard = true;
      ltStarts.push(x);
    } else if (!isInside && inCard) {
      inCard = false;
      ltEnds.push(x);
    }
  }
  console.log('LT Card along y=30:');
  for (let i = 0; i < ltStarts.length; i++) {
    console.log('LT Card ' + (i+1) + ': left=' + ltStarts[i] + ', right=' + ltEnds[i] + ', width=' + (ltEnds[i] - ltStarts[i]));
  }
  if (ltStarts.length > 0) {
    let x = Math.round((ltStarts[0] + ltEnds[0]) / 2);
    let top = null, bottom = null;
    for (let py = 0; py < 100; py++) {
      const idx = (py * w + x) * ch;
      const r = data[idx], g = data[idx+1], b = data[idx+2];
      const isInside = (r >= 253 && g >= 253 && b >= 253);
      if (isInside && top === null) top = py;
      if (!isInside && top !== null && bottom === null) bottom = py;
    }
    console.log('LT Card (center x=' + x + '): top=' + top + ', bottom=' + bottom + ', height=' + (bottom - top));
  }
}
detectCards().catch(console.error);
