const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function captureAndCompare() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const outPath = path.resolve(__dirname, '../apps/web/public/assets/current_oht01_exact_render.png');
  const targetPath = path.resolve(__dirname, '../apps/web/public/assets/user_target_mimic.png');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-user-target-'));

  const url = 'http://localhost:4173/oht/OHT-01?demo_auth=1';

  // Capture headless screenshot at 1024 x 402
  const cmd = `"${chromePath}" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=1024,402 --screenshot="${outPath}" "${url}"`;
  
  execSync(cmd, { stdio: 'inherit' });
  console.log('Captured screenshot to:', outPath);

  const curImg = sharp(outPath);
  const curMeta = await curImg.metadata();
  console.log('Current render dimensions:', curMeta.width, 'x', curMeta.height);

  const tgtMeta = await sharp(targetPath).metadata();
  console.log('Target image dimensions:', tgtMeta.width, 'x', tgtMeta.height);
}

captureAndCompare().catch(console.error);
