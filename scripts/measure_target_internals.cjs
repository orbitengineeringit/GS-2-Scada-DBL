const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function measure() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/target_login_ui.jpg');
  const { data, info } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });
  const W = info.width; // 1024

  // Helper to get pixel
  const get = (x, y) => {
    const idx = (y * W + x) * 3;
    return [data[idx], data[idx + 1], data[idx + 2]];
  };

  // 1. DBL Swirl inside card
  // Center is x=512. Swirl has blue pixels: r < 120, b > 150
  let swirlTop = 999, swirlBottom = -1, swirlLeft = 999, swirlRight = -1;
  for (let y = 80; y < 160; y++) {
    for (let x = 450; x < 575; x++) {
      const [r, g, b] = get(x, y);
      if (b > 150 && (r < 100 || g < 140)) {
        if (y < swirlTop) swirlTop = y;
        if (y > swirlBottom) swirlBottom = y;
        if (x < swirlLeft) swirlLeft = x;
        if (x > swirlRight) swirlRight = x;
      }
    }
  }

  // 2. SCADA text: r < 50, b > 180
  let scadaTop = 999, scadaBottom = -1, scadaLeft = 999, scadaRight = -1;
  for (let y = 180; y < 240; y++) {
    for (let x = 400; x < 620; x++) {
      const [r, g, b] = get(x, y);
      if (r < 50 && b > 180) {
        if (y < scadaTop) scadaTop = y;
        if (y > scadaBottom) scadaBottom = y;
        if (x < scadaLeft) scadaLeft = x;
        if (x > scadaRight) scadaRight = x;
      }
    }
  }

  // 3. Username Input: find input border top and bottom
  // Scan x=400 (inside input field on left)
  // Input 1 border top: around y=240..270
  let uTop = -1, uBottom = -1, pTop = -1, pBottom = -1;
  // Border color is grey ~210..230, outside is white/frosted ~240..255, inside is 250..255
  // Let's scan along y=240..350 at x=512 or x=395
  // Actually let's scan x=393 (the left border of inputs)
  for (let y = 240; y < 290; y++) {
    const [r, g, b] = get(393, y);
    if (r < 235 && g < 235 && b < 240) { // border
      if (uTop === -1) uTop = y;
      uBottom = y;
    }
  }
  for (let y = 285; y < 340; y++) {
    const [r, g, b] = get(393, y);
    if (r < 235 && g < 235 && b < 240) { // border
      if (pTop === -1) pTop = y;
      pBottom = y;
    }
  }

  // Input horizontal width: scan y = (uTop + uBottom)/2 from x=370 to 650
  let uLeft = -1, uRight = -1;
  const midUY = Math.round((uTop + uBottom) / 2);
  for (let x = 380; x < 645; x++) {
    const [r, g, b] = get(x, midUY);
    // Find border
    if (r < 235 && g < 235 && b < 240) {
      if (uLeft === -1) uLeft = x;
      uRight = x;
    }
  }

  // 4. Sign in button: vivid blue: r < 50, b > 210, g < 150
  let btnTop = 999, btnBottom = -1, btnLeft = 999, btnRight = -1;
  for (let y = 330; y < 400; y++) {
    for (let x = 380; x < 645; x++) {
      const [r, g, b] = get(x, y);
      if (r < 60 && g < 150 && b > 210) {
        if (y < btnTop) btnTop = y;
        if (y > btnBottom) btnBottom = y;
        if (x < btnLeft) btnLeft = x;
        if (x > btnRight) btnRight = x;
      }
    }
  }

  // 5. White circle inside button: at x > 580, r > 240, g > 240, b > 240 inside button y range
  let circleTop = 999, circleBottom = -1, circleLeft = 999, circleRight = -1;
  for (let y = btnTop; y <= btnBottom; y++) {
    for (let x = 580; x <= btnRight; x++) {
      const [r, g, b] = get(x, y);
      if (r > 240 && g > 240 && b > 240) {
        if (y < circleTop) circleTop = y;
        if (y > circleBottom) circleBottom = y;
        if (x < circleLeft) circleLeft = x;
        if (x > circleRight) circleRight = x;
      }
    }
  }

  // 6. Masthead top-left DBL logo bounds
  let tlTop = 999, tlBottom = -1, tlLeft = 999, tlRight = -1;
  for (let y = 10; y < 80; y++) {
    for (let x = 15; x < 85; x++) {
      const [r, g, b] = get(x, y);
      // DBL swirl blue mark
      if (b > 150 && (r < 100 || g < 140)) {
        if (y < tlTop) tlTop = y;
        if (y > tlBottom) tlBottom = y;
        if (x < tlLeft) tlLeft = x;
        if (x > tlRight) tlRight = x;
      }
    }
  }

  // Masthead top-left text bounds
  let tlTextTop = 999, tlTextBottom = -1, tlTextLeft = 999, tlTextRight = -1;
  for (let y = 10; y < 80; y++) {
    for (let x = 75; x < 280; x++) {
      const [r, g, b] = get(x, y);
      // Dark text: r < 50, g < 50, b < 50
      if (r < 50 && g < 50 && b < 50) {
        if (y < tlTextTop) tlTextTop = y;
        if (y > tlTextBottom) tlTextBottom = y;
        if (x < tlTextLeft) tlTextLeft = x;
        if (x > tlTextRight) tlTextRight = x;
      }
    }
  }

  // 7. Masthead top-right Orbit logo bounds
  let trSwirlTop = 999, trSwirlBottom = -1, trSwirlLeft = 999, trSwirlRight = -1;
  for (let y = 10; y < 80; y++) {
    for (let x = 780; x < 870; x++) {
      const [r, g, b] = get(x, y);
      // Cyan/blue orbit swirl: b > 160 && (g > 100 || r < 80)
      if (b > 170 && g > 110 && r < 70) {
        if (y < trSwirlTop) trSwirlTop = y;
        if (y > trSwirlBottom) trSwirlBottom = y;
        if (x < trSwirlLeft) trSwirlLeft = x;
        if (x > trSwirlRight) trSwirlRight = x;
      }
    }
  }

  console.log('MEASUREMENTS IN TARGET (1024x576):');
  console.log('Card Swirl:', { top: swirlTop, bottom: swirlBottom, height: swirlBottom - swirlTop, left: swirlLeft, right: swirlRight, width: swirlRight - swirlLeft });
  console.log('SCADA Title:', { top: scadaTop, bottom: scadaBottom, height: scadaBottom - scadaTop, left: scadaLeft, right: scadaRight, width: scadaRight - scadaLeft });
  console.log('Username Input:', { top: uTop, bottom: uBottom, height: uBottom - uTop, left: uLeft, right: uRight, width: uRight - uLeft });
  console.log('Password Input:', { top: pTop, bottom: pBottom, height: pBottom - pTop });
  console.log('Sign In Button:', { top: btnTop, bottom: btnBottom, height: btnBottom - btnTop, left: btnLeft, right: btnRight, width: btnRight - btnLeft });
  console.log('Button White Circle:', { top: circleTop, bottom: circleBottom, height: circleBottom - circleTop, left: circleLeft, right: circleRight, width: circleRight - circleLeft });
  console.log('Top-Left DBL Swirl:', { top: tlTop, bottom: tlBottom, height: tlBottom - tlTop, left: tlLeft, right: tlRight, width: tlRight - tlLeft });
  console.log('Top-Left DBL Text:', { top: tlTextTop, bottom: tlTextBottom, height: tlTextBottom - tlTextTop, left: tlTextLeft, right: tlTextRight, width: tlTextRight - tlTextLeft });
  console.log('Top-Right Orbit Swirl:', { top: trSwirlTop, bottom: trSwirlBottom, height: trSwirlBottom - trSwirlTop, left: trSwirlLeft, right: trSwirlRight, width: trSwirlRight - trSwirlLeft });
}

measure().catch(console.error);
