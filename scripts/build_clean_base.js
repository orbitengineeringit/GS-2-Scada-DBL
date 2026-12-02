const path = require('path');
const sharp = require(path.resolve('node_modules/.pnpm/sharp@0.35.5_@types+node@20.19.43/node_modules/sharp'));

async function buildCleanBase() {
  const targetPath = 'apps/web/public/assets/target_oht_detail.png';
  const outPath = 'apps/web/public/assets/oht_top_block_clean.png';

  // 1. Extract 992x322 from target_oht_detail at left: 16, top: 65
  const extracted = await sharp(targetPath)
    .extract({ left: 16, top: 65, width: 992, height: 322 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const srcData = extracted.data;
  const srcW = extracted.info.width;
  const srcH = extracted.info.height;
  const ch = extracted.info.channels;

  // 2. Create 992x340 RGBA buffer initialized to pure white (255, 255, 255, 255)
  const dstW = 992;
  const dstH = 340;
  const dstData = Buffer.alloc(dstW * dstH * 4, 255);

  // Helper to get pixel from srcData
  function getSrc(x, y) {
    if (x < 0 || x >= srcW || y < 0 || y >= srcH) return [255, 255, 255, 255];
    const idx = (y * srcW + x) * ch;
    return [srcData[idx], srcData[idx + 1], srcData[idx + 2], ch === 4 ? srcData[idx + 3] : 255];
  }

  // Helper to set pixel in dstData
  function setDst(x, y, r, g, b, a = 255) {
    if (x < 0 || x >= dstW || y < 0 || y >= dstH) return;
    const idx = (y * dstW + x) * 4;
    dstData[idx] = r;
    dstData[idx + 1] = g;
    dstData[idx + 2] = b;
    dstData[idx + 3] = a;
  }

  // Copy extracted image into dstData (at offset y = 0)
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const p = getSrc(x, y);
      setDst(x, y, p[0], p[1], p[2], p[3]);
    }
  }

  // 3. Clean Title & Subtitle area (top-left):
  // In canvas coords, x: 0 to 480, y: 0 to 80
  for (let y = 0; y < 80; y++) {
    for (let x = 0; x < 480; x++) {
      setDst(x, y, 255, 255, 255, 255);
    }
  }

  // 4. Clean Status & Timestamp area (top-right):
  // x: 700 to 992, y: 0 to 80
  for (let y = 0; y < 80; y++) {
    for (let x = 700; x < dstW; x++) {
      setDst(x, y, 255, 255, 255, 255);
    }
  }

  // 5. Clean Old LT-01 card area:
  // In target coordinates, LT card was at x=598..696, y=95..155
  // Relative to canvas: x = 582 to 682, y = 30 to 91
  for (let y = 30; y <= 91; y++) {
    for (let x = 582; x <= 682; x++) {
      setDst(x, y, 255, 255, 255, 255);
    }
  }

  // 6. Clean Old Pipe cards (FT-01, FCV-01, CL-01):
  // In target coords, cards were y=250 to 325 (relY = 185 to 260)
  // Instrument tops start at y = 265
  // Clear x: 116 to 456, y: 185 to 260 to pure white
  for (let y = 185; y <= 260; y++) {
    for (let x = 116; x <= 456; x++) {
      setDst(x, y, 255, 255, 255, 255);
    }
  }

  // 7. Clean Tank wall text "OHT-02 750 KL":
  // Rows y = 80 to 106, columns x = 510 to 572
  for (let y = 80; y <= 106; y++) {
    const pLeft = getSrc(508, y);
    const pRight = getSrc(574, y);
    for (let x = 510; x <= 572; x++) {
      const t = (x - 510) / (572 - 510);
      const r = Math.round(pLeft[0] * (1 - t) + pRight[0] * t);
      const g = Math.round(pLeft[1] * (1 - t) + pRight[1] * t);
      const b = Math.round(pLeft[2] * (1 - t) + pRight[2] * t);
      setDst(x, y, r, g, b, 255);
    }
  }

  // 8. Ensure pipeline cleanly extends to left border (x: 0..16, y: 285..305)
  // and right border (x: 976..991, y: 285..305)
  // Let's inspect pipeline rows 285 to 305 at x=16 and replicate leftwards if needed
  for (let y = 285; y <= 305; y++) {
    const p = getSrc(16, y);
    for (let x = 0; x < 16; x++) {
      setDst(x, y, p[0], p[1], p[2], p[3]);
    }
    const pR = getSrc(976, y);
    for (let x = 976; x < dstW; x++) {
      setDst(x, y, pR[0], pR[1], pR[2], pR[3]);
    }
  }

  // 9. Save as PNG
  await sharp(dstData, {
    raw: {
      width: dstW,
      height: dstH,
      channels: 4,
    },
  })
    .png()
    .toFile(outPath);

  console.log('Successfully generated clean base image at:', outPath);
  console.log('Size:', dstW, 'x', dstH);
}

buildCleanBase().catch(console.error);
