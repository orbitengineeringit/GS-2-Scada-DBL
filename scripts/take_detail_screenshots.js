const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const target = 'http://localhost:5173/oht/OHT-07?demo_auth=1';

const out1280 = path.resolve('apps/web/public/assets/verify_detail_1280px.png');
const out1440 = path.resolve('apps/web/public/assets/verify_detail_1440px.png');

console.log('Capturing 1280px screenshot...');
try {
  const tmpDir1280 = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-detail-1280-'));
  const cmd1280 = `"${chrome}" --headless=new --no-sandbox --disable-gpu --force-device-scale-factor=1 --hide-scrollbars --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir1280}" --window-size=1280,1100 --screenshot="${out1280}" "${target}"`;
  execSync(cmd1280, { stdio: 'inherit' });
  console.log('1280px file saved, size:', fs.statSync(out1280).size);
} catch (e) {
  console.error('1280px screenshot failed:', e.message);
}

console.log('Capturing 1440px screenshot...');
try {
  const tmpDir1440 = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-detail-1440-'));
  const cmd1440 = `"${chrome}" --headless=new --no-sandbox --disable-gpu --force-device-scale-factor=1 --hide-scrollbars --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir1440}" --window-size=1440,1100 --screenshot="${out1440}" "${target}"`;
  execSync(cmd1440, { stdio: 'inherit' });
  console.log('1440px file saved, size:', fs.statSync(out1440).size);
} catch (e) {
  console.error('1440px screenshot failed:', e.message);
}
