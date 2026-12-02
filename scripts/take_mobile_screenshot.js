const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-mobile-'));
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const target = 'http://localhost:5173/oht?demo_auth=1';
const out = path.resolve('apps/web/public/assets/current_oht_overview_375.png');

console.log('Capturing mobile 375px render of OHT-02...');
try {
  const cmd = `"${chrome}" --headless=new --no-sandbox --disable-gpu --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=375,812 --screenshot="${out}" "${target}"`;
  execSync(cmd, { stdio: 'inherit' });
  console.log('File size:', fs.statSync(out).size);
} catch (e) {
  console.log('Error:', e.message);
}
