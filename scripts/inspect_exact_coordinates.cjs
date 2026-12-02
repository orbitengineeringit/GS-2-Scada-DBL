const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectExactCoordinates() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/target_login_ui.jpg');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;

  // Let's examine vertical slice at x = 512 (center of card)
  console.log('--- Vertical scan at x=512 ---');
  let inCard = false;
  let cardTop = -1;
  let cardBottom = -1;

  for (let y = 50; y < 570; y++) {
    const idx = (y * width + 512) * channels;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    
    // Check if background or card
    // Background above y=80 has r,g,b around 220,180,160 (sunset sky)
    // Card has pure white / frosted glass
    // At bottom y > 530, pipe is blue (r: 10..50, g: 100..180, b: 220..255)
    // Water wave inside card at bottom has r: 180..240, g: 210..250, b: 245..255
    // Let's print features
  }

  // Let's find button bounds by looking for the vivid blue button color
  // Button blue: r ~ 0..30, g ~ 100..130, b ~ 230..255
  let btnTop = 999, btnBottom = -1, btnLeft = 999, btnRight = -1;
  let input1Top = 999, input1Bottom = -1, input2Top = 999, input2Bottom = -1;

  for (let y = 200; y < 500; y++) {
    for (let x = 370; x < 650; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      // Button vivid blue:
      if (b > 220 && r < 60 && g < 150) {
        if (y < btnTop) btnTop = y;
        if (y > btnBottom) btnBottom = y;
        if (x < btnLeft) btnLeft = x;
        if (x > btnRight) btnRight = x;
      }
    }
  }

  console.log('Sign In Button exact bounds:', {
    left: btnLeft,
    right: btnRight,
    width: btnRight - btnLeft,
    top: btnTop,
    bottom: btnBottom,
    height: btnBottom - btnTop
  });

  // Let's find inputs: they have grey borders around y: 250 to 350
  // Left border of inputs is around x: 390 to 400
  // Let's scan along x = 400 from y = 240 to 360
  for (let y = 240; y < 360; y++) {
    const idx = (y * width + 395) * channels;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    // Border is subtle grey: r, g, b around 210 to 235 while background inside input is 250..255
    // Let's detect where input borders start
  }

  // Let's check card edge precisely at y = 300
  let cLeft = -1, cRight = -1;
  for (let x = 340; x < 680; x++) {
    const idx = (300 * width + x) * channels;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    // Outside card is lake water / hills (darker or greener)
    // Inside card is frosted white > 240
    if (r > 240 && g > 240 && b > 240) {
      if (cLeft === -1) cLeft = x;
      cRight = x;
    }
  }
  console.log(`Card bounds at y=300: left=${cLeft}, right=${cRight}, width=${cRight - cLeft}`);

  // Let's check card top edge at x = 512
  for (let y = 60; y < 120; y++) {
    const idx = (y * width + 512) * channels;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    if (r > 240 && g > 240 && b > 240) {
      cardTop = y;
      break;
    }
  }

  // Let's check card bottom edge at x = 512
  // Outside card at bottom: pipe is dark blue (r < 50, g < 150)
  for (let y = 560; y > 500; y--) {
    const idx = (y * width + 512) * channels;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    if (r > 180 && g > 200 && b > 230) { // water wave inside card
      cardBottom = y;
      break;
    }
  }
  console.log(`Card vertical span at x=512: top=${cardTop}, bottom=${cardBottom}, height=${cardBottom - cardTop}`);

  // Let's check SCADA text bounds: blue color around y: 180 to 230
  let scadaTop = 999, scadaBottom = -1, scadaLeft = 999, scadaRight = -1;
  for (let y = 160; y < 240; y++) {
    for (let x = 400; x < 620; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      // SCADA text blue: r < 50, b > 180
      if (r < 50 && b > 180) {
        if (y < scadaTop) scadaTop = y;
        if (y > scadaBottom) scadaBottom = y;
        if (x < scadaLeft) scadaLeft = x;
        if (x > scadaRight) scadaRight = x;
      }
    }
  }
  console.log('SCADA text bounds:', {
    left: scadaLeft, right: scadaRight, width: scadaRight - scadaLeft,
    top: scadaTop, bottom: scadaBottom, height: scadaBottom - scadaTop
  });

  // Let's check DBL swirl logo bounds inside card: y: 80 to 160
  let logoTop = 999, logoBottom = -1, logoLeft = 999, logoRight = -1;
  for (let y = 70; y < 160; y++) {
    for (let x = 440; x < 580; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      // Swirl blue
      if (b > 160 && (r < 100 || g < 150)) {
        if (y < logoTop) logoTop = y;
        if (y > logoBottom) logoBottom = y;
        if (x < logoLeft) logoLeft = x;
        if (x > logoRight) logoRight = x;
      }
    }
  }
  console.log('Card DBL swirl logo bounds:', {
    left: logoLeft, right: logoRight, width: logoRight - logoLeft,
    top: logoTop, bottom: logoBottom, height: logoBottom - logoTop
  });
}

inspectExactCoordinates().catch(console.error);
