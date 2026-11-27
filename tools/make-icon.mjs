import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const W = 256;
const H = 256;
const raw = Buffer.alloc((W * 4 + 1) * H);

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const rowOffset = y * (W * 4 + 1);
  const idx = rowOffset + 1 + x * 4;
  raw[idx] = Math.max(0, Math.min(255, Math.round(r)));
  raw[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
  raw[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
  raw[idx + 3] = Math.max(0, Math.min(255, Math.round(a)));
}

const cx = W / 2;
const cy = H / 2;

for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0; // filter none
  for (let x = 0; x < W; x++) {
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.hypot(dx, dy);

    // Rounded heavy steel plate background
    const nx = Math.max(0, Math.abs(dx) - 86);
    const ny = Math.max(0, Math.abs(dy) - 86);
    const cornerDist = Math.hypot(nx, ny);
    if (cornerDist > 34) {
      setPixel(x, y, 0, 0, 0, 0);
      continue;
    }

    // Gunmetal brushed base
    const brush = Math.sin(y * 0.65 + x * 0.08) * 3;
    let r = 22 + brush - dist * 0.04;
    let g = 25 + brush - dist * 0.04;
    let b = 29 + brush - dist * 0.03;

    // Beveled outer rim
    if (cornerDist > 29) {
      r = 58;
      g = 64;
      b = 72;
    }

    // Outer vault ring (brass)
    if (Math.abs(dist - 82) < 6.5) {
      r = 208;
      g = 148;
      b = 62;
    } else if (Math.abs(dist - 62) < 3.2) {
      r = 122;
      g = 132;
      b = 142;
    }

    // Vault locking spokes (6 spokes)
    const ang = Math.atan2(dy, dx);
    for (let s = 0; s < 6; s++) {
      const sa = (s * Math.PI) / 3;
      const diff = Math.abs(Math.atan2(Math.sin(ang - sa), Math.cos(ang - sa)));
      if (dist >= 24 && dist <= 82 && diff * dist < 4.2) {
        r = 196;
        g = 138;
        b = 54;
      }
    }

    // Redline tactical horizontal slash & center reticle
    if (Math.abs(dy) < 3.2 && Math.abs(dx) < 98 && Math.abs(dx) > 14) {
      r = 198;
      g = 58;
      b = 52;
    }
    if (dist < 16 && dist > 9) {
      r = 225;
      g = 168;
      b = 74;
    } else if (dist <= 5.5) {
      r = 204;
      g = 60;
      b = 54;
    }

    setPixel(x, y, r, g, b, 255);
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const outPath = path.resolve('public/assets/art/icon.png');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, png);
console.log('Generated icon:', outPath, png.length, 'bytes');
