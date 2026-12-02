const { execSync } = require('child_process');
const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function capture(w, h, name) {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const outPath = path.resolve(__dirname, `../apps/web/public/assets/${name}.png`);
  // Using --headless=new and --hide-scrollbars
  const cmd = `"${chromePath}" --headless=new --disable-gpu --hide-scrollbars --window-size=${w},${h} --screenshot="${outPath}" "http://localhost:4173/login"`;
  
  execSync(cmd);
  const meta = await sharp(outPath).metadata();
  console.log(`${name} metadata:`, { width: meta.width, height: meta.height });
}

async function main() {
  await capture(1024, 576, 'verify-1024x576');
  await capture(1440, 900, 'verify-1440x900');
  await capture(768, 1024, 'verify-768x1024');
  await capture(500, 800, 'verify-500x800');
}

main().catch(console.error);
