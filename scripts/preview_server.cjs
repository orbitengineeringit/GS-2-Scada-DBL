const http = require('http');
const fs = require('fs');
const path = require('path');

const distDir = path.resolve(__dirname, '../apps/web/dist');
const distRealRoot = fs.existsSync(distDir) ? fs.realpathSync(distDir) : distDir;

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
};

function sendError(res, status, message) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(message);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendError(res, 405, 'Method Not Allowed');
  }

  let decodedPath;
  try {
    const rawUrl = (req.url || '/').split('?')[0];
    decodedPath = decodeURIComponent(rawUrl);
  } catch {
    return sendError(res, 400, 'Malformed request path');
  }

  if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
    return sendError(res, 400, 'Invalid path characters');
  }

  const segments = decodedPath.split('/').filter(Boolean);
  if (segments.some((seg) => seg === '.' || seg === '..')) {
    return sendError(res, 403, 'Forbidden path traversal');
  }

  const relativePath = segments.join(path.sep);
  let targetPath = path.resolve(distDir, relativePath);
  const distPrefix = distDir + path.sep;

  if (targetPath !== distDir && !targetPath.startsWith(distPrefix)) {
    return sendError(res, 403, 'Forbidden');
  }

  try {
    const hasFile = fs.existsSync(targetPath) && fs.statSync(targetPath).isFile();
    if (!hasFile) {
      // Do not serve SPA fallback for missing explicit asset files
      if (path.extname(targetPath)) {
        return sendError(res, 404, 'Not found');
      }
      targetPath = path.resolve(distDir, 'index.html');
    }

    const realTarget = fs.realpathSync(targetPath);
    const realPrefix = distRealRoot + path.sep;
    if (realTarget !== distRealRoot && !realTarget.startsWith(realPrefix)) {
      return sendError(res, 403, 'Forbidden');
    }

    const ext = path.extname(realTarget).toLowerCase();
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    const data = fs.readFileSync(realTarget);

    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') {
      return res.end();
    }
    return res.end(data);
  } catch {
    return sendError(res, 404, 'Not found');
  }
});

const PORT = Number(process.env.PREVIEW_PORT) || 5173;
server.listen(PORT, '127.0.0.1', () => {
  console.log(`PREVIEW_SERVER_READY on http://127.0.0.1:${PORT}`);
});
