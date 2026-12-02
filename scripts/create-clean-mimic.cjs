const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function createCleanMimic() {
  const inputPath = path.resolve(__dirname, '../apps/web/public/assets/target_oht_detail.png');
  const outputPath = path.resolve(__dirname, '../apps/web/public/assets/oht_mimic_clean_base.png');

  // We extract from left: 16, top: 62, width: 992, height: 322
  const { data, info } = await sharp(inputPath)
    .extract({ left: 16, top: 62, width: 992, height: 322 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const pixels = Buffer.from(data);

  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = (y * width + x) * channels;
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    if (channels === 4) pixels[idx + 3] = a;
  }

  function getPixel(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height) return [255, 255, 255];
    const idx = (y * width + x) * channels;
    return [pixels[idx], pixels[idx + 1], pixels[idx + 2]];
  }

  // 1. Clean Title & Subtitle area (x: 0 to 480, y: 0 to 110) -> pure white #ffffff
  for (let y = 0; y < 110; y++) {
    for (let x = 0; x < 480; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 2. Clean Status & Timestamp area (x: 710 to 992, y: 0 to 110) -> pure white #ffffff
  for (let y = 0; y < 110; y++) {
    for (let x = 710; x < width; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 3. Clean Card 4 (LT-01): x: 580 to 682, y: 0 to 62 -> pure white
  for (let y = 0; y <= 62; y++) {
    for (let x = 580; x <= 682; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 4. Clean Card 1 (FT-01): x: 132 to 246, y: 188 to 264 -> pure white
  for (let y = 188; y <= 264; y++) {
    for (let x = 132; x <= 246; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 5. Clean Card 2 (FCV-01): x: 247 to 354, y: 188 to 264 -> pure white
  for (let y = 188; y <= 264; y++) {
    for (let x = 247; x <= 354; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 6. Clean Card 3 (CL-01): x: 355 to 462, y: 188 to 264 -> pure white
  for (let y = 188; y <= 264; y++) {
    for (let x = 355; x <= 462; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 7. Clean Tank wall text "OHT-02 750 KL" (x: 512 to 572, y: 84 to 122)
  // Reconstruct smoothly by horizontal interpolation from x=508 and x=576
  for (let y = 84; y <= 122; y++) {
    const leftCol = getPixel(508, y);
    const rightCol = getPixel(576, y);
    for (let x = 512; x <= 572; x++) {
      const t = (x - 512) / (572 - 512);
      const r = Math.round(leftCol[0] * (1 - t) + rightCol[0] * t);
      const g = Math.round(leftCol[1] * (1 - t) + rightCol[1] * t);
      const b = Math.round(leftCol[2] * (1 - t) + rightCol[2] * t);
      setPixel(x, y, r, g, b);
    }
  }

  // Save the cleaned base image
  await sharp(pixels, {
    raw: {
      width,
      height,
      channels,
    },
  })
    .png()
    .toFile(outputPath);

  console.log('Clean mimic base generated at:', outputPath, 'size:', width, 'x', height);
}

createCleanMimic().catch(console.error);
