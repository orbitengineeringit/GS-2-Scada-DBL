const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function capture(url, outPath, width, height) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-grid-'));
  const out = path.resolve(outPath);
  console.log(`Capturing ${url} (${width}x${height}) -> ${out}...`);
  try {
    const cmd = `"${chrome}" --headless=new --no-sandbox --disable-gpu --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=${width},${height} --screenshot="${out}" "${url}"`;
    execSync(cmd, { stdio: 'inherit' });
    console.log('Saved:', out, 'size:', fs.statSync(out).size);
  } catch (e) {
    console.error('Capture error:', e.message);
  }
}

// 1. Desktop full overview grid screenshot
capture('http://localhost:5173/oht?demo_auth=1', 'apps/web/public/assets/restored_oht_grid_desktop.png', 1400, 900);

// 2. Desktop list view screenshot
capture('http://localhost:5173/oht?demo_auth=1&view=list', 'apps/web/public/assets/restored_oht_grid_list.png', 1400, 900);

// 3. Mobile viewport screenshot
capture('http://localhost:5173/oht?demo_auth=1', 'apps/web/public/assets/restored_oht_grid_mobile.png', 375, 812);

// 4. Single tank mimic detail page to confirm continuity
capture('http://localhost:5173/oht/OHT-01?demo_auth=1', 'apps/web/public/assets/detail_oht01_render.png', 1280, 800);
