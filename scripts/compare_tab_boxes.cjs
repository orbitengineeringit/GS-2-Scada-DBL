const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function compareTabs() {
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');

  const { data: cur } = await sharp(currentPath).raw().toBuffer({ resolveWithObject: true });
  const { data: tgt } = await sharp(targetPath).raw().toBuffer({ resolveWithObject: true });

  const w = 1024;
  function isBlue(d, x, y) {
    const idx = (y * w + x) * 3;
    return d[idx+2] > 200 && d[idx] < 50;
  }

  // Find Tab 1 blue pill bounding box in Target vs Current
  function findBlueBox(d, name) {
    let minX = 9999, maxX = -1, minY = 9999, maxY = -1;
    for (let y = 80; y < 130; y++) {
      for (let x = 40; x < 350; x++) {
        if (isBlue(d, x, y)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    console.log(`${name} Active Tab Box: x: ${minX}..${maxX} (w=${maxX-minX+1}), y: ${minY}..${maxY} (h=${maxY-minY+1})`);
  }

  findBlueBox(tgt, 'TARGET');
  findBlueBox(cur, 'CURRENT');
}

compareTabs().catch(console.error);
