const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function generatePerfectMimicBase() {
  const inputPath = path.resolve(__dirname, '../apps/web/public/assets/target_inspect_full_card.png');
  const outputPath = path.resolve(__dirname, '../apps/web/public/assets/oht_top_block_clean.png');

  const { data, info } = await sharp(inputPath).raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const pixels = Buffer.from(data);

  function getPixel(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height) return [255, 255, 255];
    const idx = (y * width + x) * channels;
    return [pixels[idx], pixels[idx + 1], pixels[idx + 2]];
  }

  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = (y * width + x) * channels;
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    if (channels === 4) pixels[idx + 3] = a;
  }

  // 1. Erase Title & Subtitle Area (top-left) completely
  // x: 0 to 450, y: 0 to 95
  for (let y = 0; y <= 95; y++) {
    for (let x = 0; x <= 450; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 2. Erase Status & Timestamp Area (top-right) completely
  // x: 670 to width, y: 0 to 75
  for (let y = 0; y <= 75; y++) {
    for (let x = 670; x < width; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 3. Erase LT-01 Card Area:
  // Conduit line goes from x=510 up to y=15, then right to x=527.
  // Card starts at x=527 and ends at x=644, y=0 to 60.
  // Level tube starts at y=74.
  // Erase x: 527 to 645, y: 0 to 62
  for (let y = 0; y <= 62; y++) {
    for (let x = 527; x <= 645; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 4. Erase 3 Pipe Cards Area (FT-01, FCV-01, CL-01)
  // Instrument tops are at y >= 183; INLET text ends at x=78
  // Clear y: 100 to 182, x: 90 to 452
  for (let y = 100; y <= 182; y++) {
    for (let x = 90; x <= 452; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 5. Clean Tank Wall Text 'OHT-01 500 KL'
  // Text is between x = 480 and 540, y = 62 to 95
  for (let y = 62; y <= 95; y++) {
    const leftCol = getPixel(477, y);
    const rightCol = getPixel(543, y);
    for (let x = 480; x <= 540; x++) {
      const t = (x - 480) / (540 - 480);
      const r = Math.round(leftCol[0] * (1 - t) + rightCol[0] * t);
      const g = Math.round(leftCol[1] * (1 - t) + rightCol[1] * t);
      const b = Math.round(leftCol[2] * (1 - t) + rightCol[2] * t);
      setPixel(x, y, r, g, b);
    }
  }

  await sharp(pixels, {
    raw: {
      width,
      height,
      channels,
    },
  })
    .png()
    .toFile(outputPath);

  console.log(`Successfully generated perfect clean base at ${outputPath} (${width}x${height})`);
}

generatePerfectMimicBase().catch(console.error);
