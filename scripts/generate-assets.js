// Generates every icon and splash image the app needs, with no image library —
// just zlib and a hand-rolled PNG encoder. Run with:
//
//   node scripts/generate-assets.js
//
// Outputs are committed, so this only needs re-running if the mark changes.
// Keeping it in the repo means the artwork has a source, rather than being
// binaries nobody can regenerate.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ------------------------------------------------------------ PNG encoder -- */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA

  // Each scanline is prefixed with filter type 0 (none).
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* --------------------------------------------------------------- the mark -- */

const BLUE = [0x2f, 0x6b, 0xff];
const WHITE = [0xff, 0xff, 0xff];

// A location pin in a 0..1 square: a circle head with a tapering point, and a
// hole punched through the middle.
function insidePin(x, y, scale, cx, cy) {
  const headR = 0.3 * scale;
  const headY = cy - 0.09 * scale;
  const tipY = cy + 0.4 * scale;

  const dx = x - cx;
  const dy = y - headY;
  if (dx * dx + dy * dy <= headR * headR) return true;

  if (y >= headY && y <= tipY) {
    const t = (y - headY) / (tipY - headY);
    if (Math.abs(dx) <= headR * (1 - t) * 0.98) return true;
  }
  return false;
}

function insideHole(x, y, scale, cx, cy) {
  const holeR = 0.115 * scale;
  const dx = x - cx;
  const dy = y - (cy - 0.09 * scale);
  return dx * dx + dy * dy <= holeR * holeR;
}

/**
 * @param size      pixels square
 * @param shape     'rounded' | 'square' | 'none'  — the plate behind the mark
 * @param artScale  mark size as a fraction of the canvas
 * @param markColor the pin colour; the plate is BLUE unless shape is 'none'
 */
function render(size, { shape = 'rounded', artScale = 0.78, markColor = WHITE } = {}) {
  const SS = 3; // supersample factor, for anti-aliasing
  const rgba = Buffer.alloc(size * size * 4);

  const scale = size * artScale;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inPlate = 0;
      let inPin = 0;
      let inHole = 0;

      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;

          if (shape === 'square') {
            inPlate++;
          } else if (shape === 'rounded') {
            const qx = Math.max(radius - px, px - (size - radius), 0);
            const qy = Math.max(radius - py, py - (size - radius), 0);
            if (qx * qx + qy * qy <= radius * radius) inPlate++;
          }

          if (insidePin(px, py, scale, cx, cy)) inPin++;
          if (insideHole(px, py, scale, cx, cy)) inHole++;
        }
      }

      const total = SS * SS;
      const plateA = inPlate / total;
      const pinA = Math.max(0, inPin / total - inHole / total);

      const i = (y * size + x) * 4;

      if (shape === 'none') {
        // Transparent background, mark only — for adaptive-icon foregrounds
        // and the splash, where the platform supplies the backdrop.
        rgba[i] = markColor[0];
        rgba[i + 1] = markColor[1];
        rgba[i + 2] = markColor[2];
        rgba[i + 3] = Math.round(pinA * 255);
      } else {
        rgba[i] = Math.round(BLUE[0] * (1 - pinA) + markColor[0] * pinA);
        rgba[i + 1] = Math.round(BLUE[1] * (1 - pinA) + markColor[1] * pinA);
        rgba[i + 2] = Math.round(BLUE[2] * (1 - pinA) + markColor[2] * pinA);
        rgba[i + 3] = Math.round(plateA * 255);
      }
    }
  }

  return png(size, size, rgba);
}

/* ------------------------------------------------------------------ write -- */

const root = path.join(__dirname, '..');
const assets = path.join(root, 'assets');
const webIcons = path.join(root, 'web', 'icons');

fs.mkdirSync(assets, { recursive: true });
fs.mkdirSync(webIcons, { recursive: true });

const outputs = [
  // App icon. Full-bleed and fully opaque: iOS rejects icons with an alpha
  // channel, and both platforms apply their own corner masking.
  [path.join(assets, 'icon.png'), render(1024, { shape: 'square', artScale: 0.68 })],

  // Android adaptive icon foreground. The launcher crops to a circle and can
  // shift the layer around, so the mark sits inside the middle ~60%.
  [path.join(assets, 'adaptive-icon.png'), render(1024, { shape: 'none', artScale: 0.46 })],

  // Splash mark. expo-splash-screen draws this over its own background colour,
  // and its absence is what broke the Android resource-linking step.
  [path.join(assets, 'splash-icon.png'), render(512, { shape: 'none', artScale: 0.72 })],

  // Favicon for the web build.
  [path.join(assets, 'favicon.png'), render(64, { shape: 'rounded', artScale: 0.7 })],

  // PWA icons.
  [path.join(webIcons, 'icon-192.png'), render(192)],
  [path.join(webIcons, 'icon-512.png'), render(512)],
  [path.join(webIcons, 'icon-maskable-512.png'), render(512, { shape: 'square', artScale: 0.62 })],
  [path.join(webIcons, 'apple-touch-icon.png'), render(180, { shape: 'square', artScale: 0.62 })],
];

for (const [file, buffer] of outputs) {
  fs.writeFileSync(file, buffer);
  console.log(`${path.relative(root, file)}  ${(buffer.length / 1024).toFixed(1)} KB`);
}
