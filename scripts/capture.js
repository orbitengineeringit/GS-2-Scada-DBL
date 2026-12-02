const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const outFile = path.resolve(__dirname, '../apps/web/public/assets/test_inspect.png');
const targetUrl = process.argv[2] || 'http://localhost:5173/oht/OHT-02';

console.log('Capturing:', targetUrl, 'to', outFile);
try {
  execSync(`"${chromePath}" --headless=new --disable-gpu --virtual-time-budget=2000 --window-size=1024,573 --screenshot="${outFile}" "${targetUrl}"`);
  console.log('Success! File exists:', fs.existsSync(outFile), 'size:', fs.statSync(outFile).size);
} catch (e) {
  console.error('Failed:', e.message);
}
