// Zero-dependency build-time gzip level 9 precompressor for Nginx gzip_static.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const DIST_DIR = fileURLToPath(new URL('../dist', import.meta.url));
const MIN_BYTES = 1024;
const COMPRESSIBLE_EXTS = new Set(['.js', '.css', '.svg', '.json', '.html', '.wasm']);

function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(fullPath, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (COMPRESSIBLE_EXTS.has(ext)) {
        out.push(fullPath);
      }
    }
  }
  return out;
}

if (!fs.existsSync(DIST_DIR)) {
  throw new Error(`Build output directory not found: ${DIST_DIR}`);
}

const files = collectFiles(DIST_DIR).sort((a, b) => a.localeCompare(b, 'en'));
let emitted = 0;
let skipped = 0;
let rawTotal = 0;
let gzTotal = 0;

for (const filePath of files) {
  const gzPath = `${filePath}.gz`;
  const raw = fs.readFileSync(filePath);
  if (raw.length < MIN_BYTES) {
    if (fs.existsSync(gzPath)) fs.unlinkSync(gzPath);
    skipped++;
    continue;
  }
  const compressed = zlib.gzipSync(raw, { level: zlib.constants.Z_BEST_COMPRESSION });
  if (compressed.length >= raw.length) {
    if (fs.existsSync(gzPath)) fs.unlinkSync(gzPath);
    skipped++;
    continue;
  }
  fs.writeFileSync(gzPath, compressed);
  emitted++;
  rawTotal += raw.length;
  gzTotal += compressed.length;
}

const saved = rawTotal - gzTotal;
const pct = rawTotal > 0 ? ((saved / rawTotal) * 100).toFixed(1) : '0.0';
console.log(
  `precompress-assets: ${emitted} .gz emitted, ${skipped} skipped | ${rawTotal} B -> ${gzTotal} B (saved ${saved} B, ${pct}%)`,
);
