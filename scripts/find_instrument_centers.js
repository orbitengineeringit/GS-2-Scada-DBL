const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function findPipeInstrumentCenters() {
  const { data, info } = await sharp('apps/web/public/assets/oht_top_block_clean.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;

  // Let's inspect along y = 240 (where instruments sit on the pipe)
  // Let's find:
  // 1. Flow meter body (around x = 160..210)
  // 2. Control valve actuator body (around x = 270..330)
  // 3. Chlorine probe body (around x = 390..440)

  // Instrument 1: Flowmeter head is round blue at x ~ 187, y ~ 220..250
  // Let's find the center of the dark/blue features
  console.log('Inspecting instrument centers in base image...');
  // Scan y = 230
  for (let inst of [
    { name: 'Flow meter', x1: 170, x2: 210 },
    { name: 'Valve', x1: 280, x2: 325 },
    { name: 'Chlorine probe', x1: 390, x2: 440 }
  ]) {
    let sumX = 0, count = 0;
    for (let y = 210; y <= 245; y++) {
      for (let x = inst.x1; x <= inst.x2; x++) {
        const idx = (y * w + x) * ch;
        const r = data[idx], g = data[idx+1], b = data[idx+2];
        if (r < 220 || g < 220 || b < 220) {
          sumX += x;
          count++;
        }
      }
    }
    const avgX = (sumX / count).toFixed(1);
    const pct = ((sumX / count) / w * 100).toFixed(1);
    console.log(`${inst.name}: center x=${avgX} (${pct}%)`);
  }
}
findPipeInstrumentCenters().catch(console.error);
