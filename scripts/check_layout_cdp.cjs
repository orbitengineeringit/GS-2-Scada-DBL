const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require(path.resolve(__dirname, '../apps/api/node_modules/ws'));

async function run() {
  const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new',
    '--remote-debugging-port=9223',
    '--disable-gpu',
    'about:blank'
  ]);

  await new Promise(r => setTimeout(r, 1000));

  const list = await new Promise((resolve, reject) => {
    http.get('http://localhost:9223/json', res => {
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
  await send('Page.navigate', { url: 'http://localhost:5173/login' });
  await new Promise(r => setTimeout(r, 1500));

  for (const [w, h] of [[360, 640], [375, 667], [768, 1024], [1024, 576], [1440, 900], [1920, 1080]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    await new Promise(r => setTimeout(r, 400));
    const evalRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const card = document.getElementById('login-card');
        const header = document.querySelector('header');
        const dblLogo = header ? header.children[0] : null;
        const orbitLogo = header ? header.children[1] : null;
        return JSON.stringify({
          viewport: { w: window.innerWidth, h: window.innerHeight },
          card: card ? card.getBoundingClientRect() : null,
          dblLogo: dblLogo ? dblLogo.getBoundingClientRect() : null,
          orbitLogo: orbitLogo ? orbitLogo.getBoundingClientRect() : null
        });
      })()`
    });
    const info = JSON.parse(evalRes.result.value);
    console.log(`${w}x${h}:`, JSON.stringify(info, null, 2));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const outName = path.resolve(__dirname, `../apps/web/public/assets/cdp-login-${w}x${h}.png`);
    fs.writeFileSync(outName, Buffer.from(shot.data, 'base64'));
  }

  ws.close();
  chrome.kill();
}

run().catch(console.error);
