const path = require('path');
const sharp = require(path.resolve('apps/web/node_modules/sharp'));

async function cropWholeMimic() {
  await sharp('apps/web/public/assets/live_oht02_render.png')
    .extract({ left: 140, top: 140, width: 1000, height: 280 })
    .toFile('apps/web/public/assets/live_whole_mimic.png');
  console.log('Saved live_whole_mimic.png');
}
cropWholeMimic().catch(console.error);
