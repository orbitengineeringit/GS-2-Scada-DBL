const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const distDir = path.resolve(__dirname, '../apps/web/dist');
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

const PORT = 4173;
server.listen(PORT, async () => {
  console.log(`Preview server listening on port ${PORT}`);

  const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const out1280 = path.resolve(__dirname, '../apps/web/public/assets/verify_detail_1280px.png');
  const out1440 = path.resolve(__dirname, '../apps/web/public/assets/verify_detail_1440px.png');

  try {
    console.log('Capturing 1280px screenshot with Edge...');
    execSync(
      `"${edgePath}" --headless=new --no-sandbox --disable-extensions --disable-background-networking --hide-scrollbars --window-size=1280,1050 --screenshot="${out1280}" "http://localhost:${PORT}/oht/OHT-07?demo_auth=1"`,
      { stdio: 'inherit', timeout: 20000 }
    );
    console.log('1280px screenshot saved:', out1280);

    console.log('Capturing 1440px screenshot with Edge...');
    execSync(
      `"${edgePath}" --headless=new --no-sandbox --disable-extensions --disable-background-networking --hide-scrollbars --window-size=1440,1050 --screenshot="${out1440}" "http://localhost:${PORT}/oht/OHT-07?demo_auth=1"`,
      { stdio: 'inherit', timeout: 20000 }
    );
    console.log('1440px screenshot saved:', out1440);
  } catch (err) {
    console.error('Screenshot capture failed:', err);
  } finally {
    server.close();
    process.exit(0);
  }
});
