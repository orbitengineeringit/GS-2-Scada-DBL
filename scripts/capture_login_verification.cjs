const { execSync } = require('child_process');
const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function capture(w, h, name) {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const outPath = path.resolve(__dirname, `../apps/web/public/assets/${name}.png`);
  const port = process.env.PORT || 5173;
  const cmd = `"${chromePath}" --headless=new --disable-gpu --hide-scrollbars --window-size=${w},${h} --screenshot="${outPath}" "http://localhost:${port}/login"`;
  
  execSync(cmd);
  const meta = await sharp(outPath).metadata();
  console.log(`${name}: ${meta.width}x${meta.height}`);
  return outPath;
}

async function main() {
  const out1920 = await capture(1920, 1080, 'login-1920x1080');
  const out1440 = await capture(1440, 900, 'login-1440x900');
  const out1024 = await capture(1024, 576, 'verify-login-updated-1024x576');
  await capture(360, 640, 'verify-login-updated-360x640');

  // Crop the card from the 1024x576 capture to inspect layout and swirl proportions
  const cardCropPath = path.resolve(__dirname, '../apps/web/public/assets/verify-login-updated-card-crop.png');
  await sharp(out1024)
    .extract({ left: 350, top: 60, width: 324, height: 490 })
    .toFile(cardCropPath);
  console.log('Saved card crop:', cardCropPath);

  // Crop the top-left masthead DBL logo
  const topleftCropPath = path.resolve(__dirname, '../apps/web/public/assets/verify-login-updated-topleft-crop.png');
  await sharp(out1024)
    .extract({ left: 20, top: 15, width: 320, height: 80 })
    .toFile(topleftCropPath);
  console.log('Saved topleft crop:', topleftCropPath);

  // Also crop specifically the input fields
  const inputsCropPath = path.resolve(__dirname, '../apps/web/public/assets/verify-login-updated-inputs-crop.png');
  await sharp(out1024)
    .extract({ left: 370, top: 250, width: 284, height: 120 })
    .toFile(inputsCropPath);
  console.log('Saved inputs crop:', inputsCropPath);
}

main().catch(console.error);
