// Generates resources/icon.png — original Adaptive Retail mark:
// deep-evergreen field, lime hexagonal outline, teal peak facet.
// Run: node apps/desktop/resources/generate-icon.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZE = 512;
const EVERGREEN = [0x12, 0x3f, 0x3a];
const TEAL = [0x1b, 0x76, 0x6a];
const LIME = [0xc7, 0xef, 0x83];
const WHITE = [0xf5, 0xf7, 0xf4];

const px = new Uint8Array(SIZE * SIZE * 4);
for (let i = 0; i < SIZE * SIZE; i++) {
  px[i * 4] = EVERGREEN[0];
  px[i * 4 + 1] = EVERGREEN[1];
  px[i * 4 + 2] = EVERGREEN[2];
  px[i * 4 + 3] = 255;
}

function set(x, y, color) {
  x |= 0;
  y |= 0;
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  for (let c = 0; c < 3; c++) px[i + c] = color[c];
}

function fillCircle(cx, cy, r, color) {
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) set(x, y, color);
}

function hexVertices(cx, cy, r, rotDeg = -90) {
  const rot = (rotDeg * Math.PI) / 180;
  return Array.from({ length: 6 }, (_, i) => {
    const a = rot + (i * Math.PI) / 3;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

function drawLine(x0, y0, x1, y1, thickness, color) {
  const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2);
  const r = thickness / 2;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    fillCircle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, color);
  }
}

function drawHex(cx, cy, r, thickness, color, rotDeg = -90) {
  const v = hexVertices(cx, cy, r, rotDeg);
  for (let i = 0; i < 6; i++) {
    const [x1, y1] = v[i];
    const [x2, y2] = v[(i + 1) % 6];
    drawLine(x1, y1, x2, y2, thickness, color);
  }
}

function drawPeak(cx, cy, w, h, color) {
  drawLine(cx - w / 2, cy + h / 2, cx, cy - h / 2, 14, color);
  drawLine(cx, cy - h / 2, cx + w / 2, cy + h / 2, 14, color);
  drawLine(cx - w / 4, cy + h / 6, cx + w / 4, cy + h / 6, 10, color);
}

const c = SIZE / 2;
drawHex(c, c, 200, 26, LIME);
drawHex(c, c, 168, 10, TEAL, -90);
drawPeak(c, c + 8, 190, 170, WHITE);
fillCircle(c + 128, c - 128, 16, LIME);

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6; // 8-bit RGBA

const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  Buffer.from(px.buffer, y * SIZE * 4, SIZE * 4).copy(raw, y * (SIZE * 4 + 1) + 1);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = join(dirname(fileURLToPath(import.meta.url)), 'icon.png');
writeFileSync(out, png);
console.log(`wrote ${out} (${png.length} bytes)`);
