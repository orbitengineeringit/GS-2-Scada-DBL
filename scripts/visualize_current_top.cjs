const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function printCurAsciiMap() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const { data, info } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;

  function charAt(x, y) {
    const idx = (y * w + x) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    if (b > 200 && r < 50) return '#'; // blue
    if (r < 100 && g < 100 && b < 100) return '@'; // dark text
    if (r < 180 && g < 180 && b < 180) return '.'; // gray text/border
    return ' ';
  }

  console.log('--- MAP OF CURRENT TOP (y: 35..125, step 2, x: 30..300, step 4) ---');
  for (let y = 35; y <= 125; y += 2) {
    let line = `${String(y).padStart(3)}: `;
    for (let x = 30; x <= 300; x += 4) {
      line += charAt(x, y);
    }
    console.log(line);
  }
}

printCurAsciiMap().catch(console.error);
