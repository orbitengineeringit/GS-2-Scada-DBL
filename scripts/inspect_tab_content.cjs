const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspectTabContent() {
  // In debug_tabs_tgt.png (left: 50, top: 88), active tab is at x = 28..256
  // That means abs x = 78..306, y = 88..124
  await sharp('apps/web/public/assets/debug_tabs_tgt.png')
    .extract({ left: 25, top: 0, width: 235, height: 36 })
    .toFile('apps/web/public/assets/target_active_tab.png');

  // Also extract the entire tabs row from target: left: 0, top: 85, width: 1024, height: 40
  await sharp('apps/web/public/assets/user_target_mimic.png')
    .extract({ left: 0, top: 85, width: 1024, height: 40 })
    .toFile('apps/web/public/assets/target_all_tabs.png');

  // And from current
  await sharp('apps/web/public/assets/current_oht01_exact_render.png')
    .extract({ left: 0, top: 85, width: 1024, height: 40 })
    .toFile('apps/web/public/assets/current_all_tabs.png');

  console.log('Saved active tab crops.');
}

inspectTabContent().catch(console.error);
