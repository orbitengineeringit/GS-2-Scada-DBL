const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function createCleanMimic() {
  const cardPath = path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png');
  const outputPath = path.resolve(__dirname, '../apps/web/public/assets/mimic_base_user_clean.png');

  const { data, info } = await sharp(cardPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;
  const pixels = Buffer.from(data);

  function getPixel(x, y) {
    if (x < 0 || x >= w || y < 0 || y >= h) return [255, 255, 255];
    const idx = (y * w + x) * ch;
    return [pixels[idx], pixels[idx + 1], pixels[idx + 2]];
  }

  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = (y * w + x) * ch;
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    if (ch === 4) pixels[idx + 3] = a;
  }

  // 1. Erase Title & Subtitle Area (top-left) to pure white (stop at x=425 so it never touches the tank or railing!)
  for (let y = 0; y <= 65; y++) {
    for (let x = 0; x <= 425; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 2. Erase Status & Timestamp Area (top-right) to pure white (starts at x=710)
  for (let y = 0; y <= 65; y++) {
    for (let x = 710; x < w; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 3. Erase Card 1 (FT-01): x: 108 to 228, y: 98 to 172 -> pure white
  for (let y = 98; y <= 172; y++) {
    for (let x = 108; x <= 228; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 4. Erase Card 2 (CL-01): x: 298 to 418, y: 98 to 172 -> pure white
  for (let y = 98; y <= 172; y++) {
    for (let x = 298; x <= 418; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 5. Erase Card 3 (LT-01): x: 548 to 665, y: 8 to 66 -> pure white
  // Preserves leader line at x <= 546 and preserves sight tube top & 100% mark at y >= 67
  for (let y = 8; y <= 66; y++) {
    for (let x = 548; x <= 665; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 6. Erase Card 4 (TT-01): x: 711 to 835, y: 98 to 172 -> pure white
  for (let y = 98; y <= 172; y++) {
    for (let x = 711; x <= 835; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // 7. Clean Tank Wall text 'OHT-01 500 KL' by interpolating wall gradient
  for (let y = 50; y <= 86; y++) {
    const leftCol = getPixel(468, y);
    const rightCol = getPixel(538, y);
    for (let x = 469; x <= 537; x++) {
      const t = (x - 468) / (538 - 468);
      const r = Math.round(leftCol[0] * (1 - t) + rightCol[0] * t);
      const g = Math.round(leftCol[1] * (1 - t) + rightCol[1] * t);
      const b = Math.round(leftCol[2] * (1 - t) + rightCol[2] * t);
      setPixel(x, y, r, g, b);
    }
  }

  // 8. Clean Sight tube area (tube slot, pre-baked liquid, ticks, labels): x: 590 to 645, y: 67 to 168
  for (let y = 67; y <= 168; y++) {
    for (let x = 590; x <= 645; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  await sharp(pixels, { raw: { width: w, height: h, channels: ch } })
    .resize(1380, 378, { kernel: 'lanczos3' })
    .png()
    .toFile(outputPath);

  // Also save to dist assets if dist directory exists
  const distPath = path.resolve(__dirname, '../apps/web/dist/assets/mimic_base_user_clean.png');
  try {
    await sharp(outputPath).toFile(distPath);
  } catch (e) {
    // dist may not exist yet during fresh build
  }

  console.log('Successfully generated clean mimic_base_user_clean.png (1380x378)');
}

createCleanMimic().catch(console.error);
