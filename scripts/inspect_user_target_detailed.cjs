const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function inspect() {
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const img = sharp(targetPath);
  const meta = await img.metadata();
  console.log('Image dimensions:', meta.width, 'x', meta.height);

  // Crop different vertical slices to understand the exact structure
  // 1. Top navbar: 0 to 45
  await sharp(targetPath).extract({ left: 0, top: 0, width: meta.width, height: 45 }).toFile(path.resolve(__dirname, '../apps/web/public/assets/slice_nav.png'));
  
  // 2. Breadcrumbs & OHT tabs: 45 to 80
  await sharp(targetPath).extract({ left: 0, top: 45, width: meta.width, height: 40 }).toFile(path.resolve(__dirname, '../apps/web/public/assets/slice_oht_tabs.png'));

  // 3. Process/Trends/History tabs: 85 to 125
  await sharp(targetPath).extract({ left: 0, top: 85, width: meta.width, height: 40 }).toFile(path.resolve(__dirname, '../apps/web/public/assets/slice_tabs.png'));

  // 4. Card header: 125 to 180
  await sharp(targetPath).extract({ left: 0, top: 120, width: meta.width, height: 60 }).toFile(path.resolve(__dirname, '../apps/web/public/assets/slice_card_header.png'));

  // 5. Card main mimic: 120 to 395
  await sharp(targetPath).extract({ left: 35, top: 120, width: 955, height: 265 }).toFile(path.resolve(__dirname, '../apps/web/public/assets/slice_card_full.png'));

  console.log('Slices generated successfully.');
}

inspect().catch(console.error);
