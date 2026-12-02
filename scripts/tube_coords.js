const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function findTubeCoordinates() {
  const { data, info } = await sharp('apps/web/public/assets/test_crop_274.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  // Let's find where the level tube is located (x around 635 to 655)
  // Let's scan x along y=100 (which is inside the tube)
  console.log('Scanning x across y=100 around x=630..660');
  for (let x = 625; x < 665; x++) {
    const idx = (100 * w + x) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    // check for blue or tube border
    // console.log(`x=${x}: (${r},${g},${b})`);
  }

  // Let's find the bottom of the tube (near y=140..170)
  // and the top of the tube (near y=30..60)
  for (let y = 30; y < 170; y++) {
    const idx = (y * w + 645) * info.channels;
    const r = data[idx], g = data[idx+1], b = data[idx+2];
    // console.log(`y=${y}: (${r},${g},${b})`);
  }

  // Let's extract tube region with coordinates
  await sharp('apps/web/public/assets/test_crop_274.png')
    .extract({ left: 630, top: 30, width: 35, height: 135 })
    .toFile('apps/web/public/assets/tube_crop_precise.png');
  console.log('Tube crop saved');
}
findTubeCoordinates().catch(console.error);
