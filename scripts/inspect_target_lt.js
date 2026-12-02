const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function inspectTargetLT() {
  const { data, info } = await sharp('apps/web/public/assets/target_oht_detail.png').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  console.log(`target_oht_detail: ${w}x${h}`);

  // In target_oht_detail.png, where is LT-01 card?
  // We have target_lt01_crop.png, let's find where target_lt01_crop came from!
  // Let's crop x=580..720, y=50..180
  await sharp('apps/web/public/assets/target_oht_detail.png')
    .extract({ left: 560, top: 40, width: 160, height: 140 })
    .toFile('apps/web/public/assets/target_lt_found.png');

  console.log('Saved target_lt_found.png');
}
inspectTargetLT().catch(console.error);
