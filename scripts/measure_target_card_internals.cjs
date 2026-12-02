const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function measureInternals() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;

  function getPixel(x, y) {
    if (x < 0 || x >= w || y < 0 || y >= h) return [0, 0, 0];
    const idx = (y * w + x) * ch;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Card outer box in TARGET: left=38, top=124, right=994, bottom=386
  const cardLeft = 38;
  const cardTop = 124;

  // Let's find each instrument card's bounding box relative to target image AND relative to card
  // An instrument card is a white rounded box with a slight border/shadow.
  // FT-01: around x ~ 100..250, y ~ 200..300
  // CL-01: around x ~ 290..450, y ~ 200..300
  // LT-01: around x ~ 530..680, y ~ 125..210
  // TT-01: around x ~ 700..850, y ~ 200..300

  function findCardBox(startX, startY) {
    // Scan outward to find border
    // Inside the card, background is white [254..255, 254..255, 254..255]
    // Outside the card, background is either white or pipe or gradient
    // But card border has darker pixels, e.g. [220..240, 225..245, 235..250]
    let minX = startX, maxX = startX, minY = startY, maxY = startY;
    while (minX > 40 && getPixel(minX - 1, startY)[0] > 250) minX--;
    while (maxX < 980 && getPixel(maxX + 1, startY)[0] > 250) maxX++;
    while (minY > 125 && getPixel(startX, minY - 1)[0] > 250) minY--;
    while (maxY < 380 && getPixel(startX, maxY + 1)[0] > 250) maxY++;
    return {
      abs: { left: minX, top: minY, right: maxX, bottom: maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
      relToCard: { left: minX - cardLeft, top: minY - cardTop, width: maxX - minX + 1, height: maxY - minY + 1 }
    };
  }

  // Let's sample points inside the 4 cards:
  // FT-01 title text: let's find "FT-01" text
  console.log('--- INSTRUMENT CARDS MEASUREMENTS ---');
  // Sample inside FT-01 (around x=180, y=250)
  console.log('FT-01 box:', findCardBox(180, 250));
  // Sample inside CL-01 (around x=360, y=250)
  console.log('CL-01 box:', findCardBox(360, 250));
  // Sample inside LT-01 (around x=600, y=155)
  console.log('LT-01 box:', findCardBox(600, 155));
  // Sample inside TT-01 (around x=770, y=250)
  console.log('TT-01 box:', findCardBox(770, 250));

  // Find Title "OHT-01" in card (around y=130..155, x=50..120)
  console.log('\n--- CARD TITLE & METADATA ---');
  let titleX = -1, titleY = -1;
  for (let y = 128; y <= 150; y++) {
    for (let x = 50; x <= 150; x++) {
      const p = getPixel(x, y);
      if (p[0] < 50 && p[1] < 50 && p[2] < 70) {
        if (titleX === -1) { titleX = x; titleY = y; }
      }
    }
  }
  console.log(`Title starts around abs (${titleX}, ${titleY}), rel to card: left=${titleX - cardLeft}, top=${titleY - cardTop}`);

  // Find DEMO badge near title (purple badge: r > 120, g < 100, b > 200)
  let demoX = -1, demoY = -1;
  for (let y = 128; y <= 155; y++) {
    for (let x = 120; x <= 250; x++) {
      const p = getPixel(x, y);
      if (p[0] > 120 && p[1] < 100 && p[2] > 200) {
        if (demoX === -1) { demoX = x; demoY = y; }
      }
    }
  }
  console.log(`DEMO badge starts around abs (${demoX}, ${demoY}), rel to card: left=${demoX - cardLeft}, top=${demoY - cardTop}`);

  // Find Online badge (green: r < 50, g > 150, b < 100)
  let onlineX = -1, onlineY = -1;
  for (let y = 128; y <= 160; y++) {
    for (let x = 700; x <= 850; x++) {
      const p = getPixel(x, y);
      if (p[0] < 50 && p[1] > 150 && p[2] < 100) {
        if (onlineX === -1) { onlineX = x; onlineY = y; }
      }
    }
  }
  console.log(`Online badge starts around abs (${onlineX}, ${onlineY}), rel to card: left=${onlineX - cardLeft}, top=${onlineY - cardTop}`);

  // Find Last Updated (clock / IST text around x=830..980, y=130..160)
  let lastUpX = -1, lastUpY = -1;
  for (let y = 128; y <= 155; y++) {
    for (let x = 850; x <= 980; x++) {
      const p = getPixel(x, y);
      if (p[0] < 150 && p[1] < 150 && p[2] < 170) {
        if (lastUpX === -1) { lastUpX = x; lastUpY = y; }
      }
    }
  }
  console.log(`Last Updated text starts around abs (${lastUpX}, ${lastUpY}), rel to card: left=${lastUpX - cardLeft}, top=${lastUpY - cardTop}`);

  // Find Tank Bowl Text "OHT-01" & "500 KL" (deep blue text: r < 20, g ~ 50..80, b ~ 100..150)
  let tankTextX = -1, tankTextY = -1;
  for (let y = 160; y <= 220; y++) {
    for (let x = 450; x <= 560; x++) {
      const p = getPixel(x, y);
      if (p[0] < 30 && p[1] > 40 && p[1] < 90 && p[2] > 100) {
        if (tankTextX === -1) { tankTextX = x; tankTextY = y; }
      }
    }
  }
  console.log(`Tank Bowl Text starts around abs (${tankTextX}, ${tankTextY}), rel to card: left=${tankTextX - cardLeft}, top=${tankTextY - cardTop}`);
}

measureInternals().catch(console.error);
