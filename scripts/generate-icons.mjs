import { deflateSync } from 'zlib';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const buildDir = join(__dirname, '..', 'build');

// CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(size, renderPixel) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = renderPixel(x, y, size);
      const off = y * stride + 1 + x * 4;
      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function blend(bg, fg, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    Math.round(bg[0] * (1 - a) + fg[0] * a),
    Math.round(bg[1] * (1 - a) + fg[1] * a),
    Math.round(bg[2] * (1 - a) + fg[2] * a),
    255
  ];
}

// OneNetwork Mail icon: rounded indigo-to-sky badge with white envelope + network orbital ring
function renderOneNetworkPixel(x, y, size) {
  const nx = (x + 0.5) / size; // 0..1
  const ny = (y + 0.5) / size; // 0..1

  // Rounded square mask (radius 0.22)
  const r = 0.22;
  const pad = 0.04;
  const qx = Math.max(0, Math.abs(nx - 0.5) - (0.5 - pad - r));
  const qy = Math.max(0, Math.abs(ny - 0.5) - (0.5 - pad - r));
  const cornerDist = Math.hypot(qx, qy) - r;
  const aa = 1.5 / size;
  if (cornerDist > aa) return [0, 0, 0, 0];
  const maskAlpha = Math.max(0, Math.min(1, (aa - cornerDist) / (2 * aa)));

  // Diagonal indigo -> cobalt -> cyan gradient
  const t = Math.max(0, Math.min(1, nx * 0.65 + ny * 0.35));
  let rgb = [
    Math.round(49 + t * (14 - 49)),   // 49 -> 14 (#312e81 -> #0ea5e9)
    Math.round(46 + t * (165 - 46)),
    Math.round(129 + t * (233 - 129)),
    255
  ];

  // Subtle top highlight glow
  const glowDist = Math.hypot(nx - 0.32, ny - 0.24);
  if (glowDist < 0.45) {
    rgb = blend(rgb, [129, 140, 248], (1 - glowDist / 0.45) * 0.22);
  }

  // Subtle outer orbital ring (OneNetwork node ring)
  const ringDist = Math.abs(Math.hypot(nx - 0.5, ny - 0.5) - 0.34);
  const ringHalf = 0.014;
  if (ringDist < ringHalf + aa) {
    const a = Math.max(0, Math.min(1, (ringHalf + aa - ringDist) / (2 * aa)));
    rgb = blend(rgb, [186, 230, 253], a * 0.32);
  }

  // Crisp white envelope glyph centered inside
  const left = 0.24;
  const right = 0.76;
  const top = 0.33;
  const bottom = 0.67;
  const stroke = 0.036;

  const dRect = Math.min(
    distToSegment(nx, ny, left, top, right, top),
    distToSegment(nx, ny, right, top, right, bottom),
    distToSegment(nx, ny, right, bottom, left, bottom),
    distToSegment(nx, ny, left, bottom, left, top)
  );
  const dFlap = Math.min(
    distToSegment(nx, ny, left + 0.01, top + 0.015, 0.5, 0.53),
    distToSegment(nx, ny, right - 0.01, top + 0.015, 0.5, 0.53)
  );
  const dGlyph = Math.min(dRect, dFlap);

  if (dGlyph < stroke + aa) {
    const a = Math.max(0, Math.min(1, (stroke + aa - dGlyph) / (2 * aa)));
    rgb = blend(rgb, [255, 255, 255], a);
  }

  // Network accent dot at top-right of orbital ring
  const dotDist = Math.hypot(nx - 0.74, ny - 0.24);
  if (dotDist < 0.048 + aa) {
    const a = Math.max(0, Math.min(1, (0.048 + aa - dotDist) / (2 * aa)));
    rgb = blend(rgb, [56, 189, 248], a);
  }
  if (dotDist < 0.025 + aa) {
    const a = Math.max(0, Math.min(1, (0.025 + aa - dotDist) / (2 * aa)));
    rgb = blend(rgb, [255, 255, 255], a);
  }

  return [rgb[0], rgb[1], rgb[2], Math.round(maskAlpha * 255)];
}

function buildIco(pngBySize) {
  const sizes = Object.keys(pngBySize)
    .map(Number)
    .sort((a, b) => a - b);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO
  header.writeUInt16LE(sizes.length, 4);

  let offset = 6 + sizes.length * 16;
  const entries = [];
  const bodies = [];
  for (const size of sizes) {
    const png = pngBySize[size];
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    bodies.push(png);
    offset += png.length;
  }
  return Buffer.concat([header, ...entries, ...bodies]);
}

function buildIcns(pngBySize) {
  const chunkSpec = [
    ['ic07', 128],
    ['ic08', 256],
    ['ic09', 512]
  ];
  const chunks = [];
  for (const [osType, size] of chunkSpec) {
    const png = pngBySize[size];
    if (!png) continue;
    const hdr = Buffer.alloc(8);
    hdr.write(osType, 0, 4, 'ascii');
    hdr.writeUInt32BE(8 + png.length, 4);
    chunks.push(hdr, png);
  }
  const body = Buffer.concat(chunks);
  const top = Buffer.alloc(8);
  top.write('icns', 0, 4, 'ascii');
  top.writeUInt32BE(8 + body.length, 4);
  return Buffer.concat([top, body]);
}

mkdirSync(buildDir, { recursive: true });

const png16 = encodePng(16, renderOneNetworkPixel);
const png32 = encodePng(32, renderOneNetworkPixel);
const png64 = encodePng(64, renderOneNetworkPixel);
const png128 = encodePng(128, renderOneNetworkPixel);
const png256 = encodePng(256, renderOneNetworkPixel);
const png512 = encodePng(512, renderOneNetworkPixel);

writeFileSync(join(buildDir, 'icon.png'), png512);
writeFileSync(
  join(buildDir, 'icon.ico'),
  buildIco({ 16: png16, 32: png32, 64: png64, 256: png256 })
);
writeFileSync(
  join(buildDir, 'icon.icns'),
  buildIcns({ 128: png128, 256: png256, 512: png512 })
);

console.log('Generated OneNetwork Mail icons: build/icon.png (512x512), build/icon.ico (16/32/64/256), build/icon.icns (128/256/512)');
