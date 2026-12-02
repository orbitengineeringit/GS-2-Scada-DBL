const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectStatusTitleDetails() {
  const { data: sTgt, info: sInfo } = await sharp('apps/web/public/assets/debug_status_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: sCur } = await sharp('apps/web/public/assets/debug_status_cur.png').raw().toBuffer({ resolveWithObject: true });

  console.log('=== STATUS AREA INSPECTION (width=290, height=45) ===');
  // Where is the green "Online" badge in Target vs Current?
  // Green badge has r < 50, g > 150, b < 100
  function findGreen(d, label) {
    let minX = 290, maxX = 0, minY = 45, maxY = 0;
    for (let y = 0; y < 45; y++) {
      for (let x = 0; x < 290; x++) {
        const idx = (y * 290 + x) * 3;
        if (d[idx] < 80 && d[idx+1] > 140 && d[idx+2] < 120) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    console.log(`${label} Green Badge: x: ${minX}..${maxX} (w=${maxX-minX+1}), y: ${minY}..${maxY} (h=${maxY-minY+1})`);
    console.log(`  Abs: x: ${minX+700}..${maxX+700}, y: ${minY+125}..${maxY+125}`);
  }

  findGreen(sTgt, 'TARGET');
  findGreen(sCur, 'CURRENT');

  // Where is the clock icon and timestamp in Target vs Current?
  // Last updated text / clock icon is at the right edge
  function findClockText(d, label) {
    let minX = 290, maxX = 0, minY = 45, maxY = 0;
    for (let y = 0; y < 45; y++) {
      for (let x = 120; x < 290; x++) {
        const idx = (y * 290 + x) * 3;
        // Text is dark gray (r < 100, g < 100, b < 100)
        if (d[idx] < 100 && d[idx+1] < 100 && d[idx+2] < 120) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    console.log(`${label} Timestamp Text: x: ${minX}..${maxX} (w=${maxX-minX+1}), y: ${minY}..${maxY} (h=${maxY-minY+1})`);
    console.log(`  Abs: x: ${minX+700}..${maxX+700}, y: ${minY+125}..${maxY+125}`);
  }

  findClockText(sTgt, 'TARGET');
  findClockText(sCur, 'CURRENT');

  // Title inspection:
  console.log('\n=== TITLE AREA INSPECTION (width=450, height=45) ===');
  const { data: tTgt } = await sharp('apps/web/public/assets/debug_title_tgt.png').raw().toBuffer({ resolveWithObject: true });
  const { data: tCur } = await sharp('apps/web/public/assets/debug_title_cur.png').raw().toBuffer({ resolveWithObject: true });

  function findTitle(d, label) {
    let minX = 450, maxX = 0, minY = 45, maxY = 0;
    for (let y = 0; y < 45; y++) {
      for (let x = 0; x < 450; x++) {
        const idx = (y * 450 + x) * 3;
        if (d[idx] < 60 && d[idx+1] < 60 && d[idx+2] < 80) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    console.log(`${label} Title Text: x: ${minX}..${maxX} (w=${maxX-minX+1}), y: ${minY}..${maxY} (h=${maxY-minY+1})`);
    console.log(`  Abs: x: ${minX+40}..${maxX+40}, y: ${minY+125}..${maxY+125}`);
  }

  findTitle(tTgt, 'TARGET');
  findTitle(tCur, 'CURRENT');
}

inspectStatusTitleDetails().catch(console.error);
