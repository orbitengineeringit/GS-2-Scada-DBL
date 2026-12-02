const { execSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const distDir = path.resolve(__dirname, '../apps/web/dist');
const assetsDir = path.resolve(__dirname, '../apps/web/public/assets');

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

function startServer(port = 5173) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = req.url.split('?')[0];
      let filePath = path.join(distDir, urlPath);

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      const ext = path.extname(filePath);
      const contentType = mimeTypes[ext] || 'application/octet-stream';

      try {
        const data = fs.readFileSync(filePath);
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
      } catch (err) {
        res.writeHead(404);
        res.end('Not found');
      }
    });

    server.listen(port, '127.0.0.1', () => {
      console.log(`Preview server listening on http://127.0.0.1:${port}`);
      resolve(server);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`Port ${port} already in use.`);
        resolve(null);
      } else {
        throw err;
      }
    });
  });
}

function captureUrl(url, outPath, width = 1200, height = 700) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-vis-'));
  const cmd = `"${chromePath}" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --virtual-time-budget=5000 --run-all-compositor-stages-before-draw --user-data-dir="${tmpDir}" --window-size=${width},${height} --screenshot="${outPath}" "${url}"`;
  execSync(cmd, { stdio: 'inherit' });
  console.log(`Captured ${outPath}`);
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch (e) {}
}

async function run() {
  const server = await startServer(5173);

  try {
    // 1. Capture OHT-01
    const oht01Path = path.join(assetsDir, 'verified_oht01_final.png');
    captureUrl('http://127.0.0.1:5173/oht/OHT-01?demo_auth=1', oht01Path, 1200, 750);

    // Crop sight tube area from OHT-01
    const tubeCropPath = path.join(assetsDir, 'verified_sight_tube_final.png');
    await sharp(oht01Path)
      .extract({ left: 660, top: 160, width: 180, height: 260 })
      .toFile(tubeCropPath);
    console.log('Saved sight tube crop to', tubeCropPath);

    // 2. Capture OHT-02 (75.1% level)
    const oht02Path = path.join(assetsDir, 'verified_oht02_final.png');
    captureUrl('http://127.0.0.1:5173/oht/OHT-02?demo_auth=1', oht02Path, 1200, 750);
    const tube02CropPath = path.join(assetsDir, 'verified_sight_tube_oht02_final.png');
    await sharp(oht02Path)
      .extract({ left: 660, top: 160, width: 180, height: 260 })
      .toFile(tube02CropPath);
    console.log('Saved OHT-02 sight tube crop to', tube02CropPath);

    console.log('Visual verification capture finished successfully.');
  } finally {
    if (server) {
      server.close();
    }
  }
}

run().catch(console.error);
