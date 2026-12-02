const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const url = 'http://localhost:5173/login';

const viewports = [
  { w: 1024, h: 576, name: 'verify-1024x576' },
  { w: 1440, h: 900, name: 'verify-1440x900' },
  { w: 1920, h: 1080, name: 'verify-1920x1080' },
  { w: 500, h: 800, name: 'verify-500x800' }
];

for (const vp of viewports) {
  const outPath = path.resolve(__dirname, `../apps/web/public/assets/${vp.name}.png`);
  console.log(`Capturing ${vp.name} (${vp.w}x${vp.h})...`);
  const cmd = `"${chromePath}" --headless=new --disable-gpu --hide-scrollbars --window-size=${vp.w},${vp.h} --screenshot="${outPath}" "${url}"`;
  execSync(cmd);
}
console.log('All responsive viewports captured successfully!');
