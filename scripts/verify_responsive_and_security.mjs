import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      args[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      args[token.slice(2)] = argv[i + 1];
      i += 1;
    } else {
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568, isMobile: true },
  { name: '360x800', width: 360, height: 800, isMobile: true },
  { name: '390x844', width: 390, height: 844, isMobile: true },
  { name: '430x932', width: 430, height: 932, isMobile: true },
  { name: '768x1024', width: 768, height: 1024, isMobile: true },
  { name: '1024x768', width: 1024, height: 768, isMobile: false },
  { name: '1280x720', width: 1280, height: 720, isMobile: false },
  { name: '1440x900', width: 1440, height: 900, isMobile: false },
  { name: '1920x1080', width: 1920, height: 1080, isMobile: false },
];

const PUBLIC_ROUTES = ['/login'];
const PROTECTED_ROUTES = ['/dashboard', '/oht', '/oht/OHT-01', '/trends', '/alarms', '/history'];
const THEMES = ['light', 'dark'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

async function loadPlaywright(customPath) {
  const candidates = [
    customPath,
    process.env.PLAYWRIGHT_MODULE_PATH,
    'playwright',
    'playwright-core',
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (candidate.endsWith('.mjs') || candidate.endsWith('.js') || fs.existsSync(candidate)) {
        const mod = await import(pathToFileURL(path.resolve(candidate)).href);
        if (mod.chromium) return mod;
      }
      const mod = await import(candidate);
      if (mod.chromium) return mod;
    } catch {
      // Try next candidate
    }
  }
  throw new Error(
    'Unable to load playwright or playwright-core. Pass --playwrightPath=<path> or install playwright-core.'
  );
}

function findChromeExecutable(customChrome) {
  const candidates = [
    customChrome,
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHttpReady(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function createStaticAndProxyServer(distDir, apiHost, apiPort) {
  const resolvedDist = path.resolve(distDir);
  const indexHtmlPath = path.join(resolvedDist, 'index.html');

  const server = http.createServer((req, res) => {
    const reqUrl = req.url || '/';
    if (reqUrl.startsWith('/api') || reqUrl.startsWith('/health')) {
      const proxyReq = http.request(
        {
          hostname: apiHost,
          port: apiPort,
          path: reqUrl,
          method: req.method,
          headers: req.headers,
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          proxyRes.pipe(res);
        }
      );
      proxyReq.on('error', (err) => {
        res.statusCode = 502;
        res.end(`Proxy error: ${err.message}`);
      });
      req.pipe(proxyReq);
      return;
    }

    const pathname = decodeURIComponent(reqUrl.split('?')[0]);
    const safeSubPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidatePath = path.resolve(resolvedDist, safeSubPath);
    const insideDist =
      candidatePath === resolvedDist || candidatePath.startsWith(resolvedDist + path.sep);

    let filePath = indexHtmlPath;
    if (insideDist && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      filePath = candidatePath;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    fs.createReadStream(filePath).pipe(res);
  });

  server.on('upgrade', (req, clientSocket, head) => {
    const upstreamSocket = net.connect(apiPort, apiHost, () => {
      const headerLines = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        headerLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      const upgradeReq =
        `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n` +
        `${headerLines.join('\r\n')}\r\n\r\n`;
      upstreamSocket.write(upgradeReq);
      if (head && head.length > 0) upstreamSocket.write(head);
      clientSocket.pipe(upstreamSocket).pipe(clientSocket);
    });
    upstreamSocket.on('error', () => clientSocket.destroy());
    clientSocket.on('error', () => upstreamSocket.destroy());
  });

  return server;
}

async function computeArgon2Hash(password) {
  const hashWasmPath = path.join(REPO_ROOT, 'apps/api/node_modules/hash-wasm/dist/index.umd.min.js');
  const hashWasm = require(hashWasmPath);
  const salt = crypto.randomBytes(16);
  return hashWasm.argon2id({
    password,
    salt,
    parallelism: 1,
    iterations: 2,
    memorySize: 16384,
    hashLength: 32,
    outputType: 'encoded',
  });
}

async function testWebSocketRejection(wsUrl, headers = {}) {
  const wsPath = path.join(REPO_ROOT, 'apps/api/node_modules/ws/index.js');
  const WebSocket = require(wsPath);
  return new Promise((resolve) => {
    let settled = false;
    const messages = [];
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        resolve({ rejected: false, reason: 'timeout', messages });
      }
    }, 3000);

    const ws = new WebSocket(wsUrl, { headers });
    ws.on('unexpected-response', (_req, res) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ rejected: true, statusCode: res.statusCode, messages });
      }
    });
    ws.on('message', (data) => {
      messages.push(data.toString());
    });
    ws.on('close', (code, reasonBuf) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        const receivedSnapshot = messages.some((m) => m.includes('"snapshot"'));
        resolve({
          rejected: !receivedSnapshot,
          code,
          reason: reasonBuf?.toString() || '',
          messages,
        });
      }
    });
    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ rejected: true, error: err.message, messages });
      }
    });
  });
}

async function runApiSecurityChecks(apiUrl, webUrl) {
  const results = [];
  const check = (name, passed, details) => {
    results.push({ name, passed, details });
    if (!passed) console.error(`[SECURITY FAIL] ${name}: ${details}`);
    else console.log(`[SECURITY PASS] ${name}: ${details}`);
  };

  // 1. Unauthenticated protected endpoints
  for (const endpoint of ['/api/v1/ohts', '/api/v1/history', '/api/v1/alarms']) {
    const res = await fetch(`${apiUrl}${endpoint}`);
    check(`Unauth GET ${endpoint}`, res.status === 401, `status=${res.status}`);
  }
  const unauthExport = await fetch(`${apiUrl}/api/v1/exports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ format: 'csv', query: { preset: 'today', resolution: '1m' } }),
  });
  check('Unauth POST /api/v1/exports', unauthExport.status === 401, `status=${unauthExport.status}`);

  // 2. Security headers on API response
  const projRes = await fetch(`${apiUrl}/api/v1/project`);
  const hdrs = projRes.headers;
  const requiredHeaders = [
    ['x-content-type-options', 'nosniff'],
    ['x-frame-options', 'DENY'],
    ['referrer-policy', 'strict-origin-when-cross-origin'],
    ['permissions-policy', 'camera=()'],
    ['cross-origin-opener-policy', 'same-origin'],
    ['content-security-policy', "frame-ancestors 'none'"],
  ];
  for (const [hName, expectedSubstr] of requiredHeaders) {
    const val = hdrs.get(hName) || '';
    check(
      `Security Header ${hName}`,
      val.toLowerCase().includes(expectedSubstr.toLowerCase()),
      `value="${val}"`
    );
  }

  // 3. CORS allowlist rejection for untrusted origin
  const evilOrigin = 'https://evil-attacker.example.com';
  const corsRes = await fetch(`${apiUrl}/api/v1/project`, {
    headers: { Origin: evilOrigin },
  });
  const acao = corsRes.headers.get('access-control-allow-origin');
  check(
    'CORS Rejects Untrusted Origin',
    acao !== evilOrigin && acao !== '*',
    `Access-Control-Allow-Origin=${String(acao)}`
  );

  // 4. Unauthenticated WebSocket rejected
  const wsApiUrl = apiUrl.replace(/^http/, 'ws') + '/api/v1/live';
  const wsUnauth = await testWebSocketRejection(wsApiUrl, { Origin: webUrl });
  check('Unauth WS /api/v1/live rejected', wsUnauth.rejected, JSON.stringify(wsUnauth));

  // 5. Evil Origin WebSocket rejected
  const wsEvilOrigin = await testWebSocketRejection(wsApiUrl, { Origin: evilOrigin });
  check('Evil-Origin WS /api/v1/live rejected', wsEvilOrigin.rejected, JSON.stringify(wsEvilOrigin));

  return results;
}

async function runPostLoginBackdoorChecks(apiUrl) {
  const results = [];
  const backdoorCombos = [
    ['AdminGS2', 'GS2'],
    ['AdminGS2', 'GS2@dbl'],
    ['Admin_gandhisagar', 'gandhisagar@1122'],
    ['dbl_operator', 'Gandhisagar@2026'],
  ];
  for (let idx = 0; idx < backdoorCombos.length; idx += 1) {
    const [u, p] = backdoorCombos[idx];
    const res = await fetch(`${apiUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: u, password: p }),
    });
    const body = await res.json().catch(() => ({}));
    const passed = res.status === 401 && body.attemptsLeft === undefined;
    results.push({
      name: `Reject Backdoor ${u}`,
      passed,
      details: `status=${res.status}, hasAttemptsLeft=${body.attemptsLeft !== undefined}`,
    });
    if (!passed) {
      console.error(`[SECURITY FAIL] Reject Backdoor ${u}: status=${res.status}`);
    } else {
      console.log(`[SECURITY PASS] Reject Backdoor ${u}: status=${res.status}`);
    }
  }
  return results;
}

async function auditCurrentView(page, { route, theme, viewport }) {
  return page.evaluate(
    ({ routeName, themeName, vp }) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const docScrollW = document.documentElement.scrollWidth;
      const bodyScrollW = document.body ? document.body.scrollWidth : 0;
      const horizontalOverflow = docScrollW > vw || bodyScrollW > vw;

      const textLower = (document.body?.innerText || '').toLowerCase();
      const hasAmrut = textLower.includes('amrut');

      const offscreenControls = [];
      const smallTouchTargets = [];
      const clippedTexts = [];
      const overlappingControls = [];

      const isVisible = (el) => {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };

      const interactiveEls = Array.from(
        document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="tab"]')
      ).filter(isVisible);

      const rectsForOverlap = [];

      for (const el of interactiveEls) {
        const rect = el.getBoundingClientRect();
        // Skip elements inside horizontally scrollable carousels/tables only if explicitly marked overflow-x-auto
        const inScrollContainer = Boolean(
          el.closest('.overflow-x-auto, [data-allow-horizontal-scroll="true"]')
        );
        const label = (
          el.getAttribute('aria-label') ||
          el.textContent ||
          el.getAttribute('placeholder') ||
          el.tagName
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40);

        if (!inScrollContainer && (rect.right > vw + 2 || rect.left < -2)) {
          offscreenControls.push({
            label,
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            vw,
          });
        }

        // Check >= 44x44 touch targets on mobile viewports (ignore tiny chart legend/close pills? No, check primary controls!)
        if (vp.isMobile && vp.width <= 768) {
          const isInlineLink = el.tagName === 'A' && !el.closest('nav, header, aside');
          const exempt = el.dataset.touchExempt === 'true';
          if (!isInlineLink && !exempt && (rect.height < 43.5 || rect.width < 43.5)) {
            smallTouchTargets.push({
              tag: el.tagName,
              label,
              width: Math.round(rect.width * 10) / 10,
              height: Math.round(rect.height * 10) / 10,
            });
          }
        }

        // Check button/tab overlap within same parent container (excluding SVG overlays intentionally positioned on diagram)
        if (!el.closest('[data-diagram-overlay="true"]')) {
          rectsForOverlap.push({ el, rect, label });
        }
      }

      for (let i = 0; i < rectsForOverlap.length; i += 1) {
        for (let j = i + 1; j < rectsForOverlap.length; j += 1) {
          const a = rectsForOverlap[i];
          const b = rectsForOverlap[j];
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          // Fixed top header / fixed bottom MobileNav intentionally float above scrolled <main> content
          const aInFixedChrome = Boolean(a.el.closest('header, nav[aria-label="Mobile navigation"], nav[aria-label="Mobile bottom navigation"]'));
          const bInFixedChrome = Boolean(b.el.closest('header, nav[aria-label="Mobile navigation"], nav[aria-label="Mobile bottom navigation"]'));
          if (aInFixedChrome !== bInFixedChrome) continue;
          const xOverlap = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
          const yOverlap = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
          if (xOverlap > 6 && yOverlap > 6) {
            overlappingControls.push({
              a: a.label,
              b: b.label,
              xOverlap: Math.round(xOverlap),
              yOverlap: Math.round(yOverlap),
            });
          }
        }
      }

      // Check accidental text clipping in non-ellipsis overflow-hidden blocks (skip sr-only accessibility labels)
      const textEls = Array.from(document.querySelectorAll('h1,h2,h3,h4,p,span,label,button,a')).filter(
        isVisible
      );
      for (const el of textEls) {
        if (el.children.length > 0) continue;
        if (el.classList.contains('sr-only') || el.closest('.sr-only')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 2 && rect.height <= 2) continue;
        const text = (el.textContent || '').trim();
        if (!text) continue;
        const style = window.getComputedStyle(el);
        if (
          (style.overflowX === 'hidden' || style.overflow === 'hidden') &&
          style.textOverflow !== 'ellipsis' &&
          style.whiteSpace === 'nowrap' &&
          el.scrollWidth > el.clientWidth + 4
        ) {
          clippedTexts.push({
            text: text.slice(0, 40),
            scrollW: el.scrollWidth,
            clientW: el.clientWidth,
          });
        }
      }

      return {
        route: routeName,
        theme: themeName,
        viewport: vp.name,
        vw,
        vh,
        docScrollW,
        bodyScrollW,
        horizontalOverflow,
        hasAmrut,
        offscreenControls: offscreenControls.slice(0, 10),
        smallTouchTargets: smallTouchTargets.slice(0, 15),
        overlappingControls: overlappingControls.slice(0, 10),
        clippedTexts: clippedTexts.slice(0, 10),
      };
    },
    { routeName: route, themeName: theme, vp: viewport }
  );
}

async function setTheme(page, theme) {
  await page.evaluate((targetTheme) => {
    localStorage.setItem('dbl_scada_theme', targetTheme);
    localStorage.setItem('theme', targetTheme);
    if (targetTheme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }
    document.documentElement.style.colorScheme = targetTheme;
  }, theme);
  await page.waitForTimeout(150);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const mode = args.mode || 'self';
  const outDir = path.resolve(args.outDir || path.join(REPO_ROOT, 'tmp_qa_screenshots'));
  fs.mkdirSync(outDir, { recursive: true });

  const pw = await loadPlaywright(args.playwrightPath);
  const chromePath = findChromeExecutable(args.chromePath);

  let apiProc = null;
  let proxyServer = null;
  let browser = null;

  let apiUrl = args.apiUrl;
  let webUrl = args.webUrl;
  let username = args.username || process.env.VERIFY_USERNAME || 'qa_operator';
  let password = args.password || process.env.VERIFY_PASSWORD || '';

  const report = {
    startedAt: new Date().toISOString(),
    mode,
    securityChecks: [],
    browserChecks: [],
    layoutAudits: [],
    consoleErrors: [],
    pageErrors: [],
    apiErrors: [],
    screenshots: [],
    failures: [],
  };

  try {
    if (mode === 'self') {
      const apiDistEntry = path.join(REPO_ROOT, 'apps/api/dist/index.js');
      const webDistDir = path.join(REPO_ROOT, 'apps/web/dist');
      if (!fs.existsSync(apiDistEntry)) {
        throw new Error(`Missing built API at ${apiDistEntry}. Run pnpm build first.`);
      }
      if (!fs.existsSync(path.join(webDistDir, 'index.html'))) {
        throw new Error(`Missing built Web dist at ${webDistDir}. Run pnpm build first.`);
      }

      const apiPort = await getFreePort();
      const webPort = await getFreePort();
      apiUrl = `http://127.0.0.1:${apiPort}`;
      webUrl = `http://127.0.0.1:${webPort}`;

      if (!password) {
        password = `Qa-${crypto.randomBytes(12).toString('hex')}!9`;
      }
      const passwordHash = await computeArgon2Hash(password);
      const sessionSecret = crypto.randomBytes(32).toString('hex');

      proxyServer = createStaticAndProxyServer(webDistDir, '127.0.0.1', apiPort);
      await new Promise((resolve) => proxyServer.listen(webPort, '127.0.0.1', resolve));

      apiProc = spawn(process.execPath, [apiDistEntry], {
        cwd: path.join(REPO_ROOT, 'apps/api'),
        env: {
          ...process.env,
          NODE_ENV: 'development',
          HOST: '127.0.0.1',
          PORT: String(apiPort),
          CORS_ORIGIN: `${webUrl},http://localhost:${webPort}`,
          COOKIE_SECURE: 'false',
          STORAGE_MODE: 'memory',
          ENABLE_DEMO_SIMULATOR: 'true',
          SIMULATOR_PUBLISH_INTERVAL_MS: '1500',
          SCADA_USERNAME: username,
          SCADA_PASSWORD_HASH: passwordHash,
          SESSION_SECRET: sessionSecret,
          MQTT_ALLOW_INSECURE_PROTOTYPE: 'true',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      apiProc.stderr.on('data', (chunk) => {
        const txt = chunk.toString().trim();
        if (txt) console.error(`[API stderr] ${txt}`);
      });

      await waitForHttpReady(`${apiUrl}/health/live`, 20000);
      await waitForHttpReady(`${webUrl}/login`, 10000);
      console.log(`Self-contained stack up: web=${webUrl}, api=${apiUrl}`);
    } else {
      if (!apiUrl || !webUrl || !password) {
        throw new Error('External mode requires --apiUrl, --webUrl, --username, and --password');
      }
    }

    // Phase A: HTTP / WS / Header / CORS / Backdoor Security Tests
    report.securityChecks = await runApiSecurityChecks(apiUrl, webUrl);
    for (const s of report.securityChecks) {
      if (!s.passed) report.failures.push(`Security check failed: ${s.name} (${s.details})`);
    }

    // Phase B: Playwright Browser Security + Responsive + Interactive QA
    browser = await pw.chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu'],
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        report.consoleErrors.push({ url: page.url(), text: msg.text() });
      }
    });
    page.on('pageerror', (err) => {
      report.pageErrors.push({ url: page.url(), message: err.message });
    });

    // B1: ?demo_auth=1 bypass must NOT grant access
    await page.goto(`${webUrl}/dashboard?demo_auth=1`, { waitUntil: 'networkidle' });
    const afterDemoBypassUrl = page.url();
    const demoAuthBlocked = afterDemoBypassUrl.includes('/login');
    report.browserChecks.push({
      name: '?demo_auth=1 blocked',
      passed: demoAuthBlocked,
      details: `landed on ${afterDemoBypassUrl}`,
    });
    if (!demoAuthBlocked) {
      report.failures.push(`?demo_auth=1 bypassed auth and landed on ${afterDemoBypassUrl}`);
    }

    // B2: Deep link /oht/OHT-01 while unauthenticated redirects to /login
    await page.goto(`${webUrl}/oht/OHT-01`, { waitUntil: 'networkidle' });
    const deepLinkBlocked = page.url().includes('/login');
    report.browserChecks.push({
      name: 'Unauthenticated deep link blocked',
      passed: deepLinkBlocked,
      details: `landed on ${page.url()}`,
    });
    if (!deepLinkBlocked) {
      report.failures.push(`Unauthenticated deep link /oht/OHT-01 was not redirected to /login`);
    }

    // B3: Verify login page has no hardcoded prefilled password & no AMRUT
    await page.goto(`${webUrl}/login`, { waitUntil: 'networkidle' });
    const loginAudit = await page.evaluate(() => {
      const pwInput = document.querySelector('input[type="password"]');
      const userInput = document.querySelector(
        'input[name="username"], input[autocomplete="username"], input[type="text"]'
      );
      return {
        pwValLen: pwInput ? pwInput.value.length : -1,
        userVal: userInput ? userInput.value : null,
        hasAmrut: (document.body.innerText || '').toLowerCase().includes('amrut'),
        hasDbl: (document.body.innerText || '').includes('Gandhisagar'),
      };
    });
    report.browserChecks.push({
      name: 'Login form clean (no prefill, no AMRUT)',
      passed: loginAudit.pwValLen === 0 && !loginAudit.hasAmrut && loginAudit.hasDbl,
      details: JSON.stringify(loginAudit),
    });
    if (loginAudit.pwValLen !== 0 || loginAudit.hasAmrut || !loginAudit.hasDbl) {
      report.failures.push(`Login form audit failed: ${JSON.stringify(loginAudit)}`);
    }

    // B4: Audit /login across all viewports and themes BEFORE logging in
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const theme of THEMES) {
        await setTheme(page, theme);
        const audit = await auditCurrentView(page, { route: '/login', theme, viewport: vp });
        report.layoutAudits.push(audit);
        if (audit.horizontalOverflow) {
          report.failures.push(`Horizontal overflow on /login [${theme}] @ ${vp.name}`);
        }
        if (audit.offscreenControls.length > 0) {
          report.failures.push(
            `Offscreen controls on /login [${theme}] @ ${vp.name}: ${JSON.stringify(audit.offscreenControls)}`
          );
        }
      }
    }
    await setTheme(page, 'light');
    await page.setViewportSize({ width: 360, height: 800 });
    const login360Shot = path.join(outDir, 'login-360x800-light.png');
    await page.screenshot({ path: login360Shot, fullPage: true });
    report.screenshots.push({ path: login360Shot, label: 'Login page 360x800 light' });

    await page.setViewportSize({ width: 1440, height: 900 });
    const login1440Shot = path.join(outDir, 'login-1440x900-light.png');
    await page.screenshot({ path: login1440Shot });
    report.screenshots.push({ path: login1440Shot, label: 'Login page 1440x900 light' });

    // B5: Perform real UI login
    await page.fill(
      'input[name="username"], input[autocomplete="username"], input[type="text"]',
      username
    );
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 10000 });
    await page.waitForTimeout(1200);

    let trackApiErrors = true;
    page.on('response', (res) => {
      if (!trackApiErrors) return;
      const u = res.url();
      if (u.includes('/api/') && res.status() >= 400) {
        report.apiErrors.push({ url: u, status: res.status() });
      }
    });

    // Check HttpOnly cookie not readable from JS & no tokens in storage
    const clientStorageAudit = await page.evaluate(() => ({
      cookieString: document.cookie,
      localStorageKeys: Object.keys(localStorage),
      sessionStorageKeys: Object.keys(sessionStorage),
      localStorageDump: JSON.stringify(localStorage),
    }));
    const cookieHttpOnlyVerified = !clientStorageAudit.cookieString.includes('dbl_scada_session');
    report.browserChecks.push({
      name: 'Session cookie is HttpOnly and secrets absent from storage',
      passed:
        cookieHttpOnlyVerified &&
        !clientStorageAudit.localStorageDump.includes('argon2') &&
        !clientStorageAudit.localStorageDump.includes('dbl_scada_session'),
      details: JSON.stringify(clientStorageAudit),
    });
    if (!cookieHttpOnlyVerified) {
      report.failures.push('Session cookie is readable via document.cookie (not HttpOnly!)');
    }

    // B6: Audit all authenticated routes across all 9 viewports and both light & dark themes
    const shotTargets = new Set([
      '/dashboard|360x800|light',
      '/dashboard|360x800|dark',
      '/dashboard|1440x900|light',
      '/dashboard|1440x900|dark',
      '/oht|360x800|light',
      '/oht|1440x900|light',
      '/oht/OHT-01|320x568|light',
      '/oht/OHT-01|360x800|light',
      '/oht/OHT-01|360x800|dark',
      '/oht/OHT-01|768x1024|light',
      '/oht/OHT-01|1440x900|light',
      '/trends|360x800|light',
      '/trends|1440x900|dark',
      '/alarms|360x800|light',
      '/alarms|1440x900|light',
      '/history|360x800|light',
      '/history|1440x900|dark',
    ]);

    for (const route of PROTECTED_ROUTES) {
      await page.goto(`${webUrl}${route}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(900);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        for (const theme of THEMES) {
          await setTheme(page, theme);
          const audit = await auditCurrentView(page, { route, theme, viewport: vp });
          report.layoutAudits.push(audit);

          if (audit.horizontalOverflow) {
            report.failures.push(
              `Horizontal overflow on ${route} [${theme}] @ ${vp.name}: docScrollW=${audit.docScrollW}, bodyScrollW=${audit.bodyScrollW} > vw=${audit.vw}`
            );
          }
          if (audit.hasAmrut) {
            report.failures.push(`AMRUT text leaked on ${route} [${theme}] @ ${vp.name}`);
          }
          if (audit.offscreenControls.length > 0) {
            report.failures.push(
              `Offscreen controls on ${route} [${theme}] @ ${vp.name}: ${JSON.stringify(audit.offscreenControls)}`
            );
          }
          if (audit.smallTouchTargets.length > 0) {
            report.failures.push(
              `Touch targets <44px on ${route} [${theme}] @ ${vp.name}: ${JSON.stringify(audit.smallTouchTargets)}`
            );
          }
          if (audit.overlappingControls.length > 0) {
            report.failures.push(
              `Overlapping controls on ${route} [${theme}] @ ${vp.name}: ${JSON.stringify(audit.overlappingControls)}`
            );
          }
          if (audit.clippedTexts.length > 0) {
            report.failures.push(
              `Clipped text on ${route} [${theme}] @ ${vp.name}: ${JSON.stringify(audit.clippedTexts)}`
            );
          }

          const shotKey = `${route}|${vp.name}|${theme}`;
          if (shotTargets.has(shotKey)) {
            const safeName = `${route.replace(/\//g, '_').replace(/^_/, '')}-${vp.name}-${theme}.png`;
            const shotPath = path.join(outDir, safeName);
            await page.screenshot({ path: shotPath, fullPage: true });
            report.screenshots.push({ path: shotPath, label: `${route} ${vp.name} ${theme}` });
          }
        }
      }
    }

    // B7: Interactive checks — OHT Grid 12 cards & mobile drawer
    await page.setViewportSize({ width: 360, height: 800 });
    await setTheme(page, 'light');
    await page.goto(`${webUrl}/oht`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const ohtCountCheck = await page.evaluate(() => {
      const txt = document.body.innerText;
      const found = [];
      for (let i = 1; i <= 12; i += 1) {
        const id = `OHT-${String(i).padStart(2, '0')}`;
        const shortId = `OHT-${i}`;
        if (txt.includes(id) || txt.includes(shortId) || (i === 1 && txt.includes('Hanspur'))) {
          found.push(id);
        }
      }
      return { count: found.length, found };
    });
    report.browserChecks.push({
      name: 'OHT grid shows all 12 OHTs',
      passed: ohtCountCheck.count === 12,
      details: JSON.stringify(ohtCountCheck),
    });
    if (ohtCountCheck.count !== 12) {
      report.failures.push(`Expected 12 OHTs on /oht, found ${ohtCountCheck.count}`);
    }

    // B8: Interactive checks — OHT-01 Process zoom/pan & compact toggle at 360x800
    await page.goto(`${webUrl}/oht/OHT-01`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const zoomButtons = await page.locator('button[aria-label*="Zoom"], button:has-text("Reset")').count();
    report.browserChecks.push({
      name: 'OHT-01 zoom/reset controls present',
      passed: zoomButtons >= 2,
      details: `matchingControls=${zoomButtons}`,
    });
    if (zoomButtons < 2) {
      report.failures.push(`Expected zoom/reset controls on /oht/OHT-01, found ${zoomButtons}`);
    }

    // B8b: Interactive checks — History custom range modal fits within viewport at 360x800
    await page.setViewportSize({ width: 360, height: 800 });
    await setTheme(page, 'light');
    await page.goto(`${webUrl}/history`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const customBtn = page.locator('button:has-text("Custom"), select option[value="custom"]').first();
    if ((await customBtn.count()) > 0 && (await customBtn.evaluate((el) => el.tagName === 'BUTTON'))) {
      await customBtn.click();
      await page.waitForTimeout(300);
      const modalBox = await page.evaluate(() => {
        const dlg = document.querySelector('[role="dialog"], .fixed.inset-0 > div');
        if (!dlg) return null;
        const r = dlg.getBoundingClientRect();
        return { width: r.width, height: r.height, top: r.top, bottom: r.bottom, vh: window.innerHeight, vw: window.innerWidth };
      });
      if (modalBox) {
        const fits = modalBox.height <= modalBox.vh * 0.94 && modalBox.top >= 0 && modalBox.bottom <= modalBox.vh + 2 && modalBox.width <= modalBox.vw;
        report.browserChecks.push({ name: 'History modal fits inside 360x800 viewport', passed: fits, details: JSON.stringify(modalBox) });
        if (!fits) report.failures.push(`History modal overflowed viewport: ${JSON.stringify(modalBox)}`);
        await page.keyboard.press('Escape').catch(() => {});
      }
    }

    // B9: Deep-link reload & Dark theme persistence (click actual Theme Toggle button)
    await page.goto(`${webUrl}/oht/OHT-01`, { waitUntil: 'networkidle' });
    await page.setViewportSize({ width: 1440, height: 900 });
    const toDarkBtn = page.locator('button[aria-label="Switch to dark theme"]');
    if ((await toDarkBtn.count()) > 0) {
      await toDarkBtn.first().click();
    } else {
      await setTheme(page, 'dark');
    }
    await page.waitForTimeout(200);
    await page.reload({ waitUntil: 'networkidle' });
    const reloadCheck = await page.evaluate(() => ({
      path: window.location.pathname,
      isDark: document.documentElement.classList.contains('dark'),
    }));
    report.browserChecks.push({
      name: 'Deep link & dark mode persist after reload',
      passed: reloadCheck.path === '/oht/OHT-01' && reloadCheck.isDark,
      details: JSON.stringify(reloadCheck),
    });
    if (reloadCheck.path !== '/oht/OHT-01' || !reloadCheck.isDark) {
      report.failures.push(`Reload persistence check failed: ${JSON.stringify(reloadCheck)}`);
    }

    // B10: Logout check (open Operator menu -> click Sign Out)
    trackApiErrors = false;
    await page.setViewportSize({ width: 1440, height: 900 });
    const opMenuBtn = page.locator('button[aria-label="Operator menu"]').first();
    if ((await opMenuBtn.count()) > 0) {
      await opMenuBtn.click();
      await page.waitForTimeout(150);
    }
    const logoutBtn = page
      .locator('button[role="menuitem"]:has-text("Sign Out"), button:has-text("Logout"), button:has-text("Sign Out")')
      .first();
    if ((await logoutBtn.count()) > 0) {
      await logoutBtn.click();
      await page.waitForURL((u) => u.pathname.includes('/login'), { timeout: 8000 });
      await page.goto(`${webUrl}/dashboard`, { waitUntil: 'networkidle' });
      const postLogoutRedirect = page.url().includes('/login');
      report.browserChecks.push({
        name: 'Logout revokes session and blocks /dashboard',
        passed: postLogoutRedirect,
        details: `landed on ${page.url()}`,
      });
      if (!postLogoutRedirect) {
        report.failures.push(`Logout did not block /dashboard (landed on ${page.url()})`);
      }
    } else {
      report.failures.push('Could not locate Logout button at 1440x900');
    }

    // B11: Verify hardcoded backdoor accounts/passwords remain rejected (run after valid login to avoid tripping rate limit first)
    const backdoorResults = await runPostLoginBackdoorChecks(apiUrl);
    report.securityChecks.push(...backdoorResults);
    for (const s of backdoorResults) {
      if (!s.passed) report.failures.push(`Security check failed: ${s.name} (${s.details})`);
    }

    if (report.apiErrors.length > 0) {
      report.failures.push(`Unexpected API >=400 responses during normal navigation: ${JSON.stringify(report.apiErrors)}`);
    }
    if (report.consoleErrors.length > 0) {
      report.failures.push(`Console errors detected (${report.consoleErrors.length})`);
    }
    if (report.pageErrors.length > 0) {
      report.failures.push(`Uncaught page errors detected (${report.pageErrors.length})`);
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (proxyServer) await new Promise((r) => proxyServer.close(r));
    if (apiProc) apiProc.kill('SIGTERM');
  }

  report.finishedAt = new Date().toISOString();
  const reportPath = path.join(outDir, 'qa-report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log('\n=== QA VERIFICATION SUMMARY ===');
  console.log(`Security checks: ${report.securityChecks.filter((c) => c.passed).length}/${report.securityChecks.length}`);
  console.log(`Browser checks:  ${report.browserChecks.filter((c) => c.passed).length}/${report.browserChecks.length}`);
  console.log(`Layout matrix:   ${report.layoutAudits.length} viewports*routes*themes checked`);
  console.log(`API >=400 errs:  ${report.apiErrors.length}`);
  console.log(`Console errors:  ${report.consoleErrors.length}`);
  console.log(`Page errors:     ${report.pageErrors.length}`);
  console.log(`Screenshots:     ${report.screenshots.length} saved in ${outDir}`);
  console.log(`Failures:        ${report.failures.length}`);
  if (report.failures.length > 0) {
    console.error('\nFAILURES:');
    for (const f of report.failures) console.error(' -', f);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
