const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function testCleanSlot() {
  const cardPath = path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png');
  const { data, info } = await sharp(cardPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;
  const pixels = Buffer.from(data);

  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = (y * w + x) * ch;
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    if (ch === 4) pixels[idx + 3] = a;
  }

  // Erase Card 3 (LT-01): x: 548 to 665, y: 8 to 66
  for (let y = 8; y <= 66; y++) {
    for (let x = 548; x <= 665; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // Clean entire sight tube area from x: 590 to 645, y: 67 to 166
  for (let y = 67; y <= 166; y++) {
    for (let x = 590; x <= 645; x++) {
      setPixel(x, y, 255, 255, 255);
    }
  }

  // Extract around this region
  await sharp(pixels, { raw: { width: w, height: h, channels: ch } })
    .extract({ left: 560, top: 40, width: 100, height: 140 })
    .toFile(path.resolve(__dirname, '../apps/web/public/assets/test_clean_slot.png'));

  console.log('Saved test_clean_slot.png');
}

testCleanSlot().catch(console.error);
