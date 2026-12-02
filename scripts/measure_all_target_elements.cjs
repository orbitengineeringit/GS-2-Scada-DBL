const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function measure() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const img = sharp(targetPath);
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;

  function isWhite(x, y) {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    const idx = (y * w + x) * ch;
    return data[idx] > 250 && data[idx+1] > 250 && data[idx+2] > 250;
  }

  function getRgb(x, y) {
    if (x < 0 || x >= w || y < 0 || y >= h) return [0,0,0];
    const idx = (y * w + x) * ch;
    return [data[idx], data[idx+1], data[idx+2]];
  }

  // Find card bounds for FT-01, CL-01, LT-01, TT-01
  // Card has shadow/border, white interior.
  // FT-01 is roughly x=110..240, y=210..280
  // CL-01 is roughly x=310..440, y=210..280
  // LT-01 is roughly x=570..680, y=120..190
  // TT-01 is roughly x=740..860, y=210..280

  function measureWhiteCard(searchX, searchY) {
    // searchX, searchY is a point known to be inside the card
    let minX = searchX, maxX = searchX, minY = searchY, maxY = searchY;
    while (minX > 0 && isWhite(minX - 1, searchY)) minX--;
    while (maxX < w - 1 && isWhite(maxX + 1, searchY)) maxX++;
    while (minY > 0 && isWhite(searchX, minY - 1)) minY--;
    while (maxY < h - 1 && isWhite(searchX, maxY + 1)) maxY++;
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  // Let's sample points inside cards:
  // FT-01: inside around (180, 240)
  // CL-01: inside around (370, 240)
  // LT-01: inside around (620, 150)
  // TT-01: inside around (800, 240)
  console.log('FT-01 sample rgb at (180, 240):', getRgb(180, 240));
  console.log('CL-01 sample rgb at (370, 240):', getRgb(370, 240));
  console.log('LT-01 sample rgb at (620, 150):', getRgb(620, 150));
  console.log('TT-01 sample rgb at (800, 240):', getRgb(800, 240));

  console.log('FT-01 Card:', measureWhiteCard(180, 240));
  console.log('CL-01 Card:', measureWhiteCard(370, 240));
  console.log('LT-01 Card:', measureWhiteCard(620, 150));
  console.log('TT-01 Card:', measureWhiteCard(800, 240));

  // INLET label at x ~ 40..100, y ~ 260..300
  // OUTLET label at x ~ 920..980, y ~ 260..300
  // Let's find blue text for INLET (blue color r < 50, g ~ 100-150, b > 200)
  let inletXs = [], inletYs = [];
  for (let y = 250; y < 310; y++) {
    for (let x = 30; x < 120; x++) {
      const rgb = getRgb(x, y);
      if (rgb[2] > 200 && rgb[0] < 50) {
        inletXs.push(x);
        inletYs.push(y);
      }
    }
  }
  console.log('INLET bounds:', { minX: Math.min(...inletXs), maxX: Math.max(...inletXs), minY: Math.min(...inletYs), maxY: Math.max(...inletYs) });

  let outletXs = [], outletYs = [];
  for (let y = 250; y < 310; y++) {
    for (let x = 900; x < 1000; x++) {
      const rgb = getRgb(x, y);
      if (rgb[2] > 200 && rgb[0] < 50) {
        outletXs.push(x);
        outletYs.push(y);
      }
    }
  }
  console.log('OUTLET bounds:', { minX: Math.min(...outletXs), maxX: Math.max(...outletXs), minY: Math.min(...outletYs), maxY: Math.max(...outletYs) });

  // Sight tube bounds (x around 625..645, y around 180..300)
  let tubeXs = [], tubeYs = [];
  for (let y = 180; y < 310; y++) {
    for (let x = 620; x < 650; x++) {
      const rgb = getRgb(x, y);
      // blue liquid inside tube
      if (rgb[2] > 200 && rgb[0] < 50 && rgb[1] > 100) {
        tubeXs.push(x);
        tubeYs.push(y);
      }
    }
  }
  console.log('Sight Tube liquid bounds:', { minX: Math.min(...tubeXs), maxX: Math.max(...tubeXs), minY: Math.min(...tubeYs), maxY: Math.max(...tubeYs) });
}

measure().catch(console.error);
