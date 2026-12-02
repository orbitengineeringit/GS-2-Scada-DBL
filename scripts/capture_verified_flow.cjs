const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const target = 'http://localhost:5173/oht/OHT-01?demo_auth=1';

const out1440 = path.resolve(__dirname, '../apps/web/public/assets/verified_dual_flow_1440.png');
const outCard = path.resolve(__dirname, '../apps/web/public/assets/verified_dual_flow_card.png');
const outOutlet = path.resolve(__dirname, '../apps/web/public/assets/verified_outlet_pipe.png');
const outRiser = path.resolve(__dirname, '../apps/web/public/assets/verified_riser_dual.png');

console.log('Capturing 1440px screenshot with Chrome headless...');
try {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-flow-'));
  const cmd = `"${chrome}" --headless=new --no-sandbox --disable-gpu --force-device-scale-factor=1 --hide-scrollbars --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=1440,1100 --screenshot="${out1440}" "${target}"`;
  execSync(cmd, { stdio: 'inherit' });
  console.log('Saved 1440px full screenshot, size:', fs.statSync(out1440).size);

  sharp(out1440)
    .extract({ left: 30, top: 220, width: 1380, height: 420 })
    .toFile(outCard)
    .then(() => console.log('Saved card crop:', outCard));

  sharp(out1440)
    .extract({ left: 680, top: 220, width: 730, height: 420 })
    .toFile(outOutlet)
    .then(() => console.log('Saved outlet crop:', outOutlet));

  sharp(out1440)
    .extract({ left: 660, top: 230, width: 220, height: 380 })
    .toFile(outRiser)
    .then(() => console.log('Saved riser crop:', outRiser));
} catch (e) {
  console.error('Capture failed:', e.message);
}
