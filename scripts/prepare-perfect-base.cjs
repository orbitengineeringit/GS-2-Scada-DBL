const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function preparePerfectBase() {
  const inputPath = path.resolve(__dirname, '../apps/web/public/assets/target_oht_detail.png');
  const outputPath = path.resolve(__dirname, '../apps/web/public/assets/oht_top_block_clean.png');

  // Exact bounds of the top mimic block in target_oht_detail.png:
  // left: 16, top: 98, width: 992, height: 285
  const { data, info } = await sharp(inputPath)
    .extract({ left: 16, top: 98, width: 992, height: 285 })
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

  // 1. Clean Title & Subtitle area (x: 0 to 475, y: 0 to 65) -> pure white
  for (let y = 0; y < 65; y++) {
    for (let x = 0; x < 475; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 2. Clean Status & Timestamp area (x: 710 to width, y: 0 to 65) -> pure white
  for (let y = 0; y < 65; y++) {
    for (let x = 710; x < width; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 3. Clean Card 4 (LT-01): x: 580 to 682, y: 0 to 52 -> pure white
  for (let y = 0; y <= 52; y++) {
    for (let x = 580; x <= 682; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 4. Clean Card 1 (FT-01): x: 132 to 246, y: 150 to 226 -> pure white
  for (let y = 150; y <= 226; y++) {
    for (let x = 132; x <= 246; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 5. Clean Card 2 (FCV-01): x: 247 to 354, y: 150 to 226 -> pure white
  for (let y = 150; y <= 226; y++) {
    for (let x = 247; x <= 354; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 6. Clean Card 3 (CL-01): x: 355 to 462, y: 150 to 226 -> pure white
  for (let y = 150; y <= 226; y++) {
    for (let x = 355; x <= 462; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 7. Clean Tank wall text "OHT-02 750 KL" (x: 512 to 572, y: 48 to 82)
  for (let y = 48; y <= 82; y++) {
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

  await sharp(pixels, {
    raw: {
      width,
      height,
      channels,
    },
  })
    .png()
    .toFile(outputPath);

  console.log('Generated oht_top_block_clean.png (992 x 285)');
}

preparePerfectBase().catch(console.error);
