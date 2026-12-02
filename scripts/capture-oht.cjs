const { execSync } = require('child_process');
const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function captureOht(
  w = parseInt(process.argv[2] || '1024', 10),
  h = parseInt(process.argv[3] || '576', 10),
  name = process.argv[4] || 'current_oht_02'
) {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const outPath = path.resolve(__dirname, `../apps/web/public/assets/${name}.png`);
  const targetUrl = process.argv[5] || 'http://localhost:5173/oht/OHT-02?demo_auth=1';
  const cmd = `"${chromePath}" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=3000 --window-size=${w},${h} --screenshot="${outPath}" "${targetUrl}"`;

  execSync(cmd);
  const meta = await sharp(outPath).metadata();
  console.log(`${name} metadata:`, { width: meta.width, height: meta.height });
}

captureOht().catch(console.error);
