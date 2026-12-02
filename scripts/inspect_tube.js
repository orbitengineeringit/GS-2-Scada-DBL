const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectImages() {
  const meta1 = await sharp('apps/web/public/assets/oht_mimic_clean_base.png').metadata();
  console.log('clean_base:', meta1.width, meta1.height);

  const meta2 = await sharp('apps/web/public/assets/oht_top_block_clean.png').metadata();
  console.log('top_block_clean:', meta2.width, meta2.height);

  // Check what is in target_mimic_extracted.png around level tube (x=630..680, y=0..160)
  await sharp('apps/web/public/assets/target_mimic_extracted.png')
    .extract({ left: 620, top: 30, width: 70, height: 140 })
    .toFile('apps/web/public/assets/target_level_tube.png');

  // Check what is in oht_mimic_clean_base.png around level tube
  await sharp('apps/web/public/assets/oht_mimic_clean_base.png')
    .extract({ left: 620, top: 30, width: 70, height: 140 })
    .toFile('apps/web/public/assets/clean_base_level_tube.png');
}
inspectImages().catch(console.error);
