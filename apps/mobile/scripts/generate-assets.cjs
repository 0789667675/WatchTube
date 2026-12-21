/*
 * Generates deterministic WatchTube mobile/store artwork with no external
 * image dependency. Output is pure black with blue/cyan brand accents.
 *
 * Run: node apps/mobile/scripts/generate-assets.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT_DIR = path.join(__dirname, '..', 'assets');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function canvas(width, height, background) {
  const buffer = Buffer.alloc(width * height * 4);
  if (background) {
    for (let i = 0; i < width * height; i += 1) {
      buffer[i * 4] = background[0];
      buffer[i * 4 + 1] = background[1];
      buffer[i * 4 + 2] = background[2];
      buffer[i * 4 + 3] = background[3] ?? 255;
    }
  }
  return buffer;
}

function blend(buffer, width, height, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const index = (y * width + x) * 4;
  const srcAlpha = Math.min(1, a);
  const dstAlpha = buffer[index + 3] / 255;
  const outAlpha = srcAlpha + dstAlpha * (1 - srcAlpha);
  if (outAlpha <= 0) return;
  const mix = (src, dst) => Math.round((src * srcAlpha + dst * dstAlpha * (1 - srcAlpha)) / outAlpha);
  buffer[index] = mix(r, buffer[index]);
  buffer[index + 1] = mix(g, buffer[index + 1]);
  buffer[index + 2] = mix(b, buffer[index + 2]);
  buffer[index + 3] = Math.round(outAlpha * 255);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function gradientColor(t) {
  const clamped = clamp01(t);
  return [
    Math.round(lerp(37, 34, clamped)),
    Math.round(lerp(99, 211, clamped)),
    Math.round(lerp(235, 238, clamped)),
  ];
}

function triangleInside(x, y, ax, ay, bx, by, cx, cy) {
  const edges = [
    [ax, ay, bx, by],
    [bx, by, cx, cy],
    [cx, cy, ax, ay],
  ];
  let insideDistance = Infinity;
  for (const [ex, ey, fx, fy] of edges) {
    const dx = fx - ex;
    const dy = fy - ey;
    const length = Math.hypot(dx, dy) || 1;
    const cross = (dx * (y - ey) - dy * (x - ex)) / length;
    insideDistance = Math.min(insideDistance, -cross);
  }
  return insideDistance;
}

function circleDistance(x, y, cx, cy, radius) {
  return radius - Math.hypot(x - cx, y - cy);
}

function drawPlay(
  buffer,
  width,
  height,
  centerX,
  centerY,
  size,
  { ring = true, glow = true } = {},
) {
  const half = size / 2;
  const ax = centerX - half * 0.36;
  const ay = centerY - half;
  const bx = centerX - half * 0.36;
  const by = centerY + half;
  const cx = centerX + half * 0.62;
  const cy = centerY;
  const minX = Math.floor(ax - 70);
  const maxX = Math.ceil(cx + 70);
  const minY = Math.floor(ay - 70);
  const maxY = Math.ceil(by + 70);
  const ringRadius = half * 1.34;
  const ringWidth = Math.max(2, size * 0.012);

  for (let y = Math.max(0, minY); y <= Math.min(height - 1, maxY); y += 1) {
    for (let x = Math.max(0, minX); x <= Math.min(width - 1, maxX); x += 1) {
      const [r, g, b] = gradientColor((x - ax) / Math.max(1, cx - ax));
      const inside = triangleInside(x, y, ax, ay, bx, by, cx, cy);
      if (inside >= -0.5) {
        blend(buffer, width, height, x, y, r, g, b, clamp01(inside + 0.5));
      } else if (glow) {
        const halo = 1 - clamp01((-inside - 0.5) / 54);
        if (halo > 0) {
          blend(buffer, width, height, x, y, r, g, b, halo * 0.16);
        }
      }
      if (ring) {
        const ringCoverage = clamp01(
          ringWidth / 2 - Math.abs(circleDistance(x, y, centerX, centerY, ringRadius)) + 0.5,
        );
        if (ringCoverage > 0) {
          blend(buffer, width, height, x, y, r, g, b, ringCoverage * 0.55);
        }
      }
    }
  }
}

function drawRadialGlow(buffer, width, height, centerX, centerY, radius, color, strength) {
  const minX = Math.max(0, Math.floor(centerX - radius));
  const maxX = Math.min(width - 1, Math.ceil(centerX + radius));
  const minY = Math.max(0, Math.floor(centerY - radius));
  const maxY = Math.min(height - 1, Math.ceil(centerY + radius));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const distance = Math.hypot(x - centerX, y - centerY) / radius;
      if (distance >= 1) continue;
      const falloff = (1 - distance) ** 2;
      blend(buffer, width, height, x, y, color[0], color[1], color[2], falloff * strength);
    }
  }
}

function downsample(source, width, height, factor) {
  const outWidth = width / factor;
  const outHeight = height / factor;
  const out = Buffer.alloc(outWidth * outHeight * 4);
  for (let y = 0; y < outHeight; y += 1) {
    for (let x = 0; x < outWidth; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const index = ((y * factor + dy) * width + (x * factor + dx)) * 4;
          const alpha = source[index + 3] / 255;
          r += source[index] * alpha;
          g += source[index + 1] * alpha;
          b += source[index + 2] * alpha;
          a += alpha;
        }
      }
      const samples = factor * factor;
      const outIndex = (y * outWidth + x) * 4;
      if (a > 0) {
        out[outIndex] = Math.round(r / a);
        out[outIndex + 1] = Math.round(g / a);
        out[outIndex + 2] = Math.round(b / a);
      }
      out[outIndex + 3] = Math.round((a / samples) * 255);
    }
  }
  return out;
}

function writeAsset(name, width, height, rgba) {
  const file = path.join(OUT_DIR, name);
  fs.writeFileSync(file, encodePng(width, height, rgba));
  console.log(`wrote ${path.relative(process.cwd(), file)} (${width}x${height})`);
}

function makeIcon() {
  const scale = 2;
  const size = 1024;
  const width = size * scale;
  const height = size * scale;
  const buffer = canvas(width, height, [0, 0, 0, 255]);
  drawRadialGlow(buffer, width, height, width / 2, height / 2, width * 0.52, [37, 99, 235], 0.34);
  drawPlay(buffer, width, height, width / 2, height / 2, width * 0.46);
  return downsample(buffer, width, height, scale);
}

function makeAdaptiveIcon() {
  const scale = 2;
  const size = 1024;
  const width = size * scale;
  const height = size * scale;
  const buffer = canvas(width, height, null);
  drawRadialGlow(buffer, width, height, width / 2, height / 2, width * 0.34, [34, 211, 238], 0.22);
  drawPlay(buffer, width, height, width / 2, height / 2, width * 0.3);
  return downsample(buffer, width, height, scale);
}

function makeSplash() {
  const width = 1284;
  const height = 2778;
  const buffer = canvas(width, height, [0, 0, 0, 255]);
  const centerX = width / 2;
  const centerY = height / 2;
  drawRadialGlow(buffer, width, height, centerX, centerY, 620, [37, 99, 235], 0.5);
  drawPlay(buffer, width, height, centerX, centerY, 430);
  // Thin cyan baseline under the mark for a recognizable loading state.
  const lineWidth = 300;
  const lineY = centerY + 420;
  for (let x = Math.floor(centerX - lineWidth / 2); x <= centerX + lineWidth / 2; x += 1) {
    const [r, g, b] = gradientColor((x - (centerX - lineWidth / 2)) / lineWidth);
    blend(buffer, width, height, x, lineY, r, g, b, 0.8);
    blend(buffer, width, height, x, lineY + 1, r, g, b, 0.5);
  }
  return buffer;
}

function makeSplashIcon() {
  const size = 512;
  const buffer = canvas(size, size, null);
  drawPlay(buffer, size, size, size / 2, size / 2, size * 0.62);
  return buffer;
}

function makeFavicon() {
  const size = 48;
  const buffer = canvas(size, size, [0, 0, 0, 255]);
  drawPlay(buffer, size, size, size / 2, size / 2, size * 0.56, { ring: false, glow: false });
  return buffer;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
writeAsset('icon.png', 1024, 1024, makeIcon());
writeAsset('adaptive-icon.png', 1024, 1024, makeAdaptiveIcon());
writeAsset('splash.png', 1284, 2778, makeSplash());
writeAsset('splash-icon.png', 512, 512, makeSplashIcon());
writeAsset('favicon.png', 48, 48, makeFavicon());
