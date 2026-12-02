const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectSlices() {
  // Let's compare the tank dome and level tube between target_mimic_extracted and oht_mimic_clean_base
  // In target: dome is at y=0, width 992, height 274
  // In base: dome is at y=24, pipe is at y=296. 296 - 24 = 272!
  // WOW! Look at that: 296 - 24 = 272!
  // In target: 262 - 0 = 262!
  // If we crop base from top=24 to height=274 (y=24 to y=298):
  // Dome top is at y=0! Bare pipe is at y=272!
  // That matches target_mimic_extracted almost pixel-for-pixel!
  console.log('Math: base dome y=24, pipe y=296. If top=24, height=274, pipe is at y=272 in a 274 container!');
}
inspectSlices().catch(console.error);
