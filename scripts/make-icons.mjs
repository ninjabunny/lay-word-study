// Draws the app icon (open book on a deep-blue tile) as PNGs with no image deps.
// Usage: node scripts/make-icons.mjs  → public/icons/icon-{192,512}.png, maskable-512.png
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x1f, 0x3a, 0x5f], PAGE = [0xfa, 0xfa, 0xf7], ACCENT = [0xf2, 0xb3, 0x5b];

function crc32(buf) {
  let c, crc = ~0;
  for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const S = 4; // supersampling for smooth edges
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const c = pixel((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size);
        if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
      }
      const n = S * S, o = y * (size * 4 + 1) + 1 + x * 4, al = a / n;
      raw[o] = al ? r / (a / 255) : 0; raw[o + 1] = al ? g / (a / 255) : 0; raw[o + 2] = al ? b / (a / 255) : 0; raw[o + 3] = al;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Open book centred in a unit square, scaled by `k` (smaller for maskable safe zone).
function book(u, v, k) {
  const x = (u - 0.5) / k, y = (v - 0.5) / k; // centred coords, book spans ~±0.36
  const sag = 0.06 * (1 - Math.min(1, Math.abs(x) / 0.36) ** 2); // pages dip toward the spine
  const top = -0.2 + sag, bottom = 0.22 + sag * 0.5;
  if (Math.abs(x) <= 0.36 && y >= top && y <= bottom) {
    if (Math.abs(x) < 0.012) return BG; // spine gap
    // three "text lines" per page in the accent color
    for (const ly of [-0.08, 0.0, 0.08]) {
      if (Math.abs(x) > 0.07 && Math.abs(x) < 0.29 && Math.abs(y - (ly + sag)) < 0.014) return ACCENT;
    }
    return PAGE;
  }
  return null;
}
function roundedTile(u, v, r) {
  const dx = Math.max(r - u, u - (1 - r), 0), dy = Math.max(r - v, v - (1 - r), 0);
  return dx * dx + dy * dy <= r * r;
}

mkdirSync('public/icons', { recursive: true });
const icon = (u, v) => roundedTile(u, v, 0.2) ? (book(u, v, 1) ?? BG) : null;
const maskable = (u, v) => book(u, v, 0.78) ?? BG; // full-bleed, art inside 80% safe zone
writeFileSync('public/icons/icon-192.png', png(192, icon));
writeFileSync('public/icons/icon-512.png', png(512, icon));
writeFileSync('public/icons/maskable-512.png', png(512, maskable));
writeFileSync('public/icons/apple-touch-icon.png', png(180, maskable)); // iOS rounds corners itself
console.log('icons written');
