import { mkdirSync, writeFileSync } from 'fs';
import { deflateSync } from 'zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function renderMeridianRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;

  const distToSegment = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      // Rounded square mask
      const cx = Math.max(radius, Math.min(size - radius, x));
      const cy = Math.max(radius, Math.min(size - radius, y));
      const cornerDist = Math.hypot(x - cx, y - cy);
      if (cornerDist > radius) {
        buf[idx + 3] = 0;
        continue;
      }

      // Indigo -> Violet diagonal gradient background
      const grad = (x + y) / (2 * size);
      let r = Math.round(79 + (99 - 79) * grad);
      let g = Math.round(70 + (102 - 70) * grad);
      let b = Math.round(229 + (241 - 229) * grad);

      // Subtle emerald calendar accent dot in top-right corner
      const dotDist = Math.hypot(x - size * 0.78, y - size * 0.22);
      if (dotDist < size * 0.08) {
        r = 16;
        g = 185;
        b = 129;
      }

      // Crisp geometric white "M" / envelope monogram
      const stroke = size * 0.065;
      const leftX = size * 0.24;
      const rightX = size * 0.76;
      const topY = size * 0.30;
      const botY = size * 0.72;
      const midX = size * 0.50;
      const midY = size * 0.56;

      const d1 = distToSegment(x, y, leftX, botY, leftX, topY);
      const d2 = distToSegment(x, y, leftX, topY, midX, midY);
      const d3 = distToSegment(x, y, midX, midY, rightX, topY);
      const d4 = distToSegment(x, y, rightX, topY, rightX, botY);
      if (Math.min(d1, d2, d3, d4) <= stroke) {
        r = 255;
        g = 255;
        b = 255;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function encodeIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;
  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

mkdirSync('build', { recursive: true });
const png256 = encodePng(256, 256, renderMeridianRgba(256));
const png64 = encodePng(64, 64, renderMeridianRgba(64));
const png32 = encodePng(32, 32, renderMeridianRgba(32));

writeFileSync('build/icon.png', png256);
writeFileSync(
  'build/icon.ico',
  encodeIcoFromPngs([
    { size: 256, png: png256 },
    { size: 64, png: png64 },
    { size: 32, png: png32 }
  ])
);
console.log('Generated build/icon.png and build/icon.ico');
