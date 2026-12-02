const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require(path.resolve(__dirname, '../apps/api/node_modules/ws'));
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function run() {
  const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new',
    '--remote-debugging-port=9225',
    '--disable-gpu',
    '--no-sandbox',
    'about:blank'
  ]);

  await new Promise(r => setTimeout(r, 1200));

  const list = await new Promise((resolve, reject) => {
    http.get('http://localhost:9225/json', res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });

  const wsUrl = list[0].webSocketDebuggerUrl;
  const ws = new WebSocket(wsUrl);

  let id = 1;
  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    const handler = (msg) => {
      const data = JSON.parse(msg.toString());
      if (data.id === curId) {
        ws.off('message', handler);
        resolve(data.result);
      }
    };
    ws.on('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => ws.on('open', r));
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 576, deviceScaleFactor: 1, mobile: false });

  console.log('Navigating to OHT-01...');
  await send('Page.navigate', { url: 'http://localhost:5173/oht/OHT-01?demo_auth=1' });
  await new Promise(r => setTimeout(r, 2000));

  // 1. Capture Light Mode
  const lightCapture = await send('Page.captureScreenshot', { format: 'png' });
  const lightBuf = Buffer.from(lightCapture.data, 'base64');
  fs.writeFileSync('apps/web/public/assets/verified_oht01_light_mode.png', lightBuf);
  await sharp(lightBuf)
    .extract({ left: 590, top: 175, width: 140, height: 215 })
    .toFile('apps/web/public/assets/verified_tube_light_mode.png');
  console.log('Saved light mode screenshots');

  // 2. Toggle to Dark Mode
  await send('Runtime.evaluate', {
    expression: `(() => {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
      localStorage.setItem('dbl_scada_theme', 'dark');
    })()`
  });
  await new Promise(r => setTimeout(r, 1000));

  // Capture Dark Mode
  const darkCapture = await send('Page.captureScreenshot', { format: 'png' });
  const darkBuf = Buffer.from(darkCapture.data, 'base64');
  fs.writeFileSync('apps/web/public/assets/verified_oht01_dark_mode.png', darkBuf);
  await sharp(darkBuf)
    .extract({ left: 590, top: 175, width: 140, height: 215 })
    .toFile('apps/web/public/assets/verified_tube_dark_mode.png');
  console.log('Saved dark mode screenshots');

  ws.close();
  chrome.kill();
  console.log('CDP capture completed successfully');
}

run().catch(console.error);
