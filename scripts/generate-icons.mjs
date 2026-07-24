/**
 * Generates PWA icon PNGs using only Node.js built-ins (no canvas dependency).
 * Outputs a minimal but valid PNG at 192×192 and 512×512.
 * Run once: node scripts/generate-icons.mjs
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "..", "public", "icons");
fs.mkdirSync(outDir, { recursive: true });

// ── Minimal PNG encoder (pure JS, no deps) ───────────────────────────────────
function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeU32BE(val) {
  return Buffer.from([(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff]);
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const lenBytes = writeU32BE(data.length);
  const crcVal = crc32(Buffer.concat([typeBytes, data]));
  return Buffer.concat([lenBytes, typeBytes, data, writeU32BE(crcVal)]);
}

function adler32(data) {
  let s1 = 1, s2 = 0;
  for (const b of data) { s1 = (s1 + b) % 65521; s2 = (s2 + s1) % 65521; }
  return (s2 << 16) | s1;
}

function deflateStore(data) {
  // Non-compressed zlib (CM=8, CINFO=0, FCHECK makes header valid, BFINAL+BTYPE=1+0)
  const chunks = [];
  const CHUNK = 65535;
  for (let i = 0; i < data.length; i += CHUNK) {
    const slice = data.slice(i, i + CHUNK);
    const last = i + CHUNK >= data.length ? 1 : 0;
    const header = Buffer.from([last, slice.length & 0xff, (slice.length >> 8) & 0xff,
      (~slice.length) & 0xff, (~slice.length >> 8) & 0xff]);
    chunks.push(header, slice);
  }
  const raw = Buffer.concat(chunks);
  const a = adler32(data);
  return Buffer.concat([
    Buffer.from([0x78, 0x01]),  // zlib header (deflate, low compression)
    raw,
    writeU32BE(a),
  ]);
}

function makePng(size, r, g, b) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdrData = Buffer.concat([
    writeU32BE(size), writeU32BE(size),
    Buffer.from([8, 2, 0, 0, 0]),  // 8-bit depth, RGB, no interlace
  ]);
  const ihdr = chunk("IHDR", ihdrData);

  // Raw pixel rows: filter byte (0) + RGB per pixel
  const row = Buffer.alloc(1 + size * 3);
  row[0] = 0; // filter = None
  for (let x = 0; x < size; x++) {
    // Draw a rounded square with the brand colour; outside = white
    const cx = size / 2, cy = size / 2, radius = size * 0.42;
    const dx = x - cx + 0.5, dy = 0; // will be set per row in loop below
    // We'll rebuild per-row inside the scanlines array
    row[1 + x * 3] = r;
    row[1 + x * 3 + 1] = g;
    row[1 + x * 3 + 2] = b;
  }

  const rows = [];
  const cx = size / 2, cy = size / 2;
  const outerR = size * 0.42;
  const innerR = size * 0.22;  // spark icon center circle
  for (let y = 0; y < size; y++) {
    const scanline = Buffer.alloc(1 + size * 3);
    scanline[0] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - cx + 0.5, dy = y - cy + 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Rounded square via smooth step
      const nx = Math.abs(dx) / outerR, ny = Math.abs(dy) / outerR;
      const inSquare = Math.pow(nx, 4) + Math.pow(ny, 4) < 1;
      if (inSquare) {
        // Brand colour fill
        scanline[1 + x * 3] = r;
        scanline[1 + x * 3 + 1] = g;
        scanline[1 + x * 3 + 2] = b;
        // White spark / letter mark in centre
        if (dist < innerR) {
          const t = 1 - dist / innerR;
          scanline[1 + x * 3] = Math.round(r + (255 - r) * t);
          scanline[1 + x * 3 + 1] = Math.round(g + (255 - g) * t);
          scanline[1 + x * 3 + 2] = Math.round(b + (255 - b) * t);
        }
      } else {
        // White background
        scanline[1 + x * 3] = 255;
        scanline[1 + x * 3 + 1] = 255;
        scanline[1 + x * 3 + 2] = 255;
      }
    }
    rows.push(scanline);
  }

  const rawPixels = Buffer.concat(rows);
  const idat = chunk("IDAT", deflateStore(rawPixels));
  const iend = chunk("IEND", Buffer.alloc(0));

  return Buffer.concat([sig, ihdr, idat, iend]);
}

// Brand colour: #6366f1 (indigo-500)
const R = 0x63, G = 0x66, B = 0xf1;

const icon192 = makePng(192, R, G, B);
const icon512 = makePng(512, R, G, B);

fs.writeFileSync(path.join(outDir, "icon-192.png"), icon192);
fs.writeFileSync(path.join(outDir, "icon-512.png"), icon512);

console.log("✓ public/icons/icon-192.png");
console.log("✓ public/icons/icon-512.png");
