const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectLt01() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const currentPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');

  // LT-01 is located around abs x = 550..700, y = 125..200
  // Save LT-01 crops for target and current
  await sharp(targetPath)
    .extract({ left: 550, top: 125, width: 150, height: 80 })
    .toFile('apps/web/public/assets/debug_lt01_tgt.png');

  await sharp(currentPath)
    .extract({ left: 550, top: 125, width: 150, height: 80 })
    .toFile('apps/web/public/assets/debug_lt01_cur.png');

  // Let's find white card bounds for LT-01 in target vs current
  const { data: tgt } = await sharp('apps/web/public/assets/debug_lt01_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: cur } = await sharp('apps/web/public/assets/debug_lt01_cur.png').raw().toBuffer({ resolveWithObject: true });

  function findCard(d, label) {
    let minX = 150, maxX = 0, minY = 80, maxY = 0;
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 150; x++) {
        const idx = (y * 150 + x) * 3;
        // inside card is white
        if (d[idx] > 250 && d[idx+1] > 250 && d[idx+2] > 250) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    console.log(`${label} LT-01 Box: x: ${minX}..${maxX} (w=${maxX-minX+1}), y: ${minY}..${maxY} (h=${maxY-minY+1})`);
    console.log(`  Abs: x: ${minX+550}..${maxX+550}, y: ${minY+125}..${maxY+125}`);
    console.log(`  Rel to Card (38, 124): left: ${minX+550-38}..${maxX+550-38}, top: ${minY+125-124}..${maxY+125-124}`);
  }

  findCard(tgt, 'TARGET');
  findCard(cur, 'CURRENT');
}

inspectLt01().catch(console.error);
