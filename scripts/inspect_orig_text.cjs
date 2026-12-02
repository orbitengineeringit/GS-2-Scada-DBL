const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectOrigText() {
  const { data, info } = await sharp('apps/web/public/assets/original_tank_wall_crop.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;

  function getPixel(x, y) {
    const idx = (y * w + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2]];
  }

  // Find non-metallic background pixels:
  // Tank bowl is metallic silver/blueish gray: r ~ 200..230, g ~ 205..235, b ~ 215..245
  // Text is dark blue: r < 50, g < 100, b > 100
  console.log('--- ORIGINAL TANK WALL TEXT (width 90, height 45) ---');
  let textXs = [], textYs = [];
  for (let y = 0; y < h; y++) {
    let line = `${String(y).padStart(2)}: `;
    for (let x = 0; x < w; x++) {
      const p = getPixel(x, y);
      if (p[0] < 50 && p[1] < 100 && p[2] > 80) {
        line += '#';
        textXs.push(x);
        textYs.push(y);
      } else {
        line += ' ';
      }
    }
    if (line.includes('#')) console.log(line);
  }

  console.log(`Original text bbox: x: ${Math.min(...textXs)}..${Math.max(...textXs)}, y: ${Math.min(...textYs)}..${Math.max(...textYs)}`);
  console.log(`Rel to card: left: ${Math.min(...textXs) + 450}..${Math.max(...textXs) + 450}, top: ${Math.min(...textYs) + 45}..${Math.max(...textYs) + 45}`);
}

inspectOrigText().catch(console.error);
