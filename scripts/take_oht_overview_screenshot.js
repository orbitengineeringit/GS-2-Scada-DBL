const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-overview-'));
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const target = 'http://localhost:5173/oht?demo_auth=1';
const out = path.resolve('apps/web/public/assets/current_oht_overview.png');

console.log('Capturing live render of /oht (OHT Network Overview)...');
try {
  const cmd = `"${chrome}" --headless=new --no-sandbox --disable-gpu --force-device-scale-factor=1 --hide-scrollbars --virtual-time-budget=8000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=1440,1400 --screenshot="${out}" "${target}"`;
  execSync(cmd, { stdio: 'inherit' });
  console.log('Desktop file saved successfully to:', out);

  const outMobile = path.resolve('apps/web/public/assets/current_oht_overview_375.png');
  const cmdMobile = `"${chrome}" --headless=new --no-sandbox --disable-gpu --force-device-scale-factor=1 --hide-scrollbars --virtual-time-budget=8000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}-mob" --window-size=375,1400 --screenshot="${outMobile}" "${target}"`;
  execSync(cmdMobile, { stdio: 'inherit' });
  console.log('Mobile file saved successfully to:', outMobile);
} catch (e) {
  console.log('Error:', e.message);
}
