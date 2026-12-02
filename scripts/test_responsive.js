const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const target = 'http://localhost:5173/oht/OHT-02?demo_auth=1';

const viewports = [
  { name: 'desktop_1440', w: 1440, h: 900 },
  { name: 'tablet_1024', w: 1024, h: 768 },
  { name: 'tablet_768', w: 768, h: 1024 },
  { name: 'mobile_375', w: 375, h: 667 },
  { name: 'mobile_360', w: 360, h: 640 },
];

async function run() {
  for (const vp of viewports) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-vp-'));
    const out = path.resolve(`apps/web/public/assets/resp_${vp.name}.png`);
    console.log(`Capturing ${vp.name} (${vp.w}x${vp.h})...`);
    try {
      const cmd = `"${chrome}" --headless=new --no-sandbox --disable-gpu --virtual-time-budget=6000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=${vp.w},${vp.h} --screenshot="${out}" "${target}"`;
      execSync(cmd, { stdio: 'pipe' });
      console.log(`Saved ${out} (${fs.statSync(out).size} bytes)`);
    } catch (e) {
      console.error(`Error on ${vp.name}:`, e.message);
    }
  }
}

run();
