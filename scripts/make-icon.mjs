/**
 * Generates the NEXUS app icon (a violet "N" block on charcoal) as a PNG,
 * without any image dependency. Run: node scripts/make-icon.mjs
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const size = 512;
const pixels = Buffer.alloc(size * size * 4);

function set(x, y, [r, g, b, a = 255]) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const index = (y * size + x) * 4;
  pixels[index] = r;
  pixels[index + 1] = g;
  pixels[index + 2] = b;
  pixels[index + 3] = a;
}

function roundedRect(x0, y0, x1, y1, radius, color) {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const dx = Math.max(x0 + radius - x, 0, x - (x1 - radius));
      const dy = Math.max(y0 + radius - y, 0, y - (y1 - radius));
      if (dx * dx + dy * dy <= radius * radius) set(x, y, color);
    }
  }
}

const background = [12, 13, 16, 255];
const accent = [139, 140, 247, 255];
const glyph = [231, 232, 234, 255];

roundedRect(0, 0, size, size, 110, background);

// The "N": two vertical strokes and a diagonal.
const stroke = 62;
const top = 130;
const bottom = 382;
const left = 132;
const right = 380;
roundedRect(left, top, left + stroke, bottom, 14, glyph);
roundedRect(right - stroke, top, right, bottom, 14, glyph);
for (let i = 0; i <= bottom - top; i += 1) {
  const x = left + stroke + Math.round(((right - left - stroke * 2) * i) / (bottom - top));
  roundedRect(x - 20, top + i, x + 20, top + i + 8, 4, glyph);
}

// Accent dot: the NEXUS violet marker.
for (let y = 0; y < 360; y += 1) {
  for (let x = 0; x < 360; x += 1) {
    if (x * x + y * y <= 180 * 180) set(392 + x - 180, 96 + y, accent);
  }
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuffer = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuffer, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(size, 0);
header.writeUInt32BE(size, 4);
header[8] = 8;
header[9] = 6;

const raw = Buffer.alloc((size * 4 + 1) * size);
for (let y = 0; y < size; y += 1) {
  raw[y * (size * 4 + 1)] = 0;
  pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const target = path.join(process.cwd(), 'src-tauri', 'icons');
mkdirSync(target, { recursive: true });
writeFileSync(path.join(target, 'icon.png'), png);
console.log(`icon written: ${path.join(target, 'icon.png')} (${png.length} bytes)`);
