const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const route = process.argv[2] || 'OHT-02';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-capture-'));
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const targetUrl = route.startsWith('/') ? `http://localhost:5173${route}?demo_auth=1` : (route === 'grid' ? `http://localhost:5173/oht?demo_auth=1` : `http://localhost:5173/oht/${route}?demo_auth=1`);
const outName = route.replace(/[^a-zA-Z0-9_-]/g, '_');
const out = path.resolve(`apps/web/public/assets/live_${outName.toLowerCase()}_compare.png`);

console.log(`Capturing live render of ${route} at 1024x573...`);
try {
  const cmd = `"${chrome}" --headless=new --no-sandbox --disable-gpu --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=1024,573 --screenshot="${out}" "${targetUrl}"`;
  execSync(cmd, { stdio: 'inherit' });
  console.log('File size:', fs.statSync(out).size);
} catch (e) {
  console.log('Error:', e.message);
}
