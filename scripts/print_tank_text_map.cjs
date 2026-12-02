const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function printTankTextMap() {
  const { data: tgt } = await sharp('apps/web/public/assets/debug_tank_zoom_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: cur } = await sharp('apps/web/public/assets/debug_tank_zoom_cur.png').raw().toBuffer({ resolveWithObject: true });

  console.log('--- TARGET TANK BOWL TEXT (width 70, height 40) ---');
  for (let y = 0; y < 40; y += 2) {
    let line = `${String(y).padStart(2)}: `;
    for (let x = 0; x < 70; x++) {
      const idx = (y * 70 + x) * 3;
      const b = tgt[idx+2], r = tgt[idx];
      line += (b > 180 && b > r + 30) ? '#' : ' ';
    }
    console.log(line);
  }

  console.log('\n--- CURRENT TANK BOWL TEXT (width 70, height 40) ---');
  for (let y = 0; y < 40; y += 2) {
    let line = `${String(y).padStart(2)}: `;
    for (let x = 0; x < 70; x++) {
      const idx = (y * 70 + x) * 3;
      const b = cur[idx+2], r = cur[idx];
      line += (b > 180 && b > r + 30) ? '#' : ' ';
    }
    console.log(line);
  }
}

printTankTextMap().catch(console.error);
