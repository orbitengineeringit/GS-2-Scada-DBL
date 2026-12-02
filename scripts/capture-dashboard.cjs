const { execSync } = require('child_process');
const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function capture(w, h, name) {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const outPath = path.resolve(__dirname, `../apps/web/public/assets/${name}.png`);
  const cmd = `"${chromePath}" --headless=new --disable-gpu --hide-scrollbars --window-size=${w},${h} --screenshot="${outPath}" "http://localhost:4173/dashboard?demo_auth=1"`;
  
  execSync(cmd);
  const meta = await sharp(outPath).metadata();
  console.log(`${name} metadata:`, { width: meta.width, height: meta.height });
}

async function main() {
  await capture(1280, 1150, 'dashboard-full-charts');
}

main().catch(console.error);
