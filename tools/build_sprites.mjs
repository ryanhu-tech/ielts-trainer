// Builds 512x640 RGBA layered anime sprites and a QA contact sheet from raw chroma-keyed portraits.
// Pure zero-dependency Node.js (uses Playwright's bundled ffmpeg-linux only to decode .jpg inputs).
//
// Usage:
//   node tools/build_sprites.mjs <manifest.json> <png-out-dir> <qa-png-path>
//
// Manifest format:
//   {
//     "elf":   { "key": "magenta", "bg": ["#18353c", "#0f1826"], "base": "...", "blink": "...", "mouthA": "...", "mouthO": "..." },
//     "cat":   { "key": "green",   "bg": ["#2f2957", "#14162c"], "base": "...", "blink": "...", "mouthA": "...", "mouthO": "..." },
//     "human": { "key": "green",   "bg": ["#243356", "#13172a"], "base": "...", "blink": "...", "mouthA": "...", "mouthO": "..." }
//   }

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";

const OUT_W = 512;
const OUT_H = 640;
const FFMPEG = join(homedir(), ".cache/ms-playwright/ffmpeg-1013/ffmpeg-linux");

// --- Minimal PNG decode / encode (8-bit RGB/RGBA) --------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(file) {
  const buf = readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`Not a PNG: ${file}`);
  let pos = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format (${bitDepth}b, type ${colorType}): ${file}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const rgba = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const curr = new Uint8Array(stride);

  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    const filter = raw[rowOff];
    for (let x = 0; x < stride; x++) {
      const v = raw[rowOff + 1 + x];
      const a = x >= bpp ? curr[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      if (filter === 0) curr[x] = v;
      else if (filter === 1) curr[x] = (v + a) & 0xff;
      else if (filter === 2) curr[x] = (v + b) & 0xff;
      else if (filter === 3) curr[x] = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) curr[x] = (v + paeth(a, b, c)) & 0xff;
      else throw new Error(`Unknown PNG filter ${filter}`);
    }
    const outOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      rgba[outOff + x * 4] = curr[x * bpp];
      rgba[outOff + x * 4 + 1] = curr[x * bpp + 1];
      rgba[outOff + x * 4 + 2] = curr[x * bpp + 2];
      rgba[outOff + x * 4 + 3] = bpp === 4 ? curr[x * bpp + 3] : 255;
    }
    prev.set(curr);
  }
  return { width, height, data: rgba };
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const head = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(head), 0);
  return Buffer.concat([len, head, crc]);
}

function encodePng(file, img) {
  const { width, height, data } = img;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const src = y * width * 4;
    const dst = y * (1 + width * 4);
    raw[dst] = 0;
    raw.set(data.subarray(src, src + width * 4), dst + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const out = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(file, out);
}

function loadImage(srcPath, tmpDir) {
  if (srcPath.toLowerCase().endsWith(".png")) return decodePng(srcPath);
  mkdirSync(tmpDir, { recursive: true });
  const pngPath = join(tmpDir, `${basename(srcPath)}.png`);
  if (!existsSync(pngPath)) {
    execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-f", "image2pipe", "-vcodec", "mjpeg", "-i", srcPath, "-pix_fmt", "rgba", pngPath]);
  }
  return decodePng(pngPath);
}

// --- Chroma keying, despill, and area-average crop/resize ------------------

const clamp = (v, lo = 0, hi = 255) => v < lo ? lo : v > hi ? hi : v;
const median = arr => { const s = [...arr].sort((a, b) => a - b); return s[s.length >> 1]; };

function keyExcess(r, g, b, mode) {
  return mode === "green" ? g - Math.max(r, b) : Math.min(r, b) - g;
}

function sampleBg(img) {
  const { width, height, data } = img;
  const rs = [], gs = [], bs = [];
  const corners = [[2, 2], [width - 14, 2], [2, height - 14], [width - 14, height - 14]];
  for (const [cx, cy] of corners) {
    for (let y = cy; y < cy + 12; y += 2) {
      for (let x = cx; x < cx + 12; x += 2) {
        const i = (y * width + x) * 4;
        rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]);
      }
    }
  }
  return [median(rs), median(gs), median(bs)];
}

function colorDist(r, g, b, bg) {
  return Math.hypot(r - bg[0], g - bg[1], b - bg[2]);
}

function removeBackground(img, mode) {
  const { width, height } = img;
  const out = new Uint8Array(img.data);
  const bg = sampleBg(img);
  const n = width * height;
  const bgMask = new Uint8Array(n); // 1 = pure background

  // Flood-fill from image borders across chroma background
  const stack = [];
  const isBgLike = i => {
    const o = i * 4;
    const ex = keyExcess(out[o], out[o + 1], out[o + 2], mode);
    const d = colorDist(out[o], out[o + 1], out[o + 2], bg);
    return ex > 55 && d < 165;
  };
  for (let x = 0; x < width; x++) {
    for (const y of [0, height - 1]) {
      const i = y * width + x;
      if (!bgMask[i] && isBgLike(i)) { bgMask[i] = 1; stack.push(i); }
    }
  }
  for (let y = 0; y < height; y++) {
    for (const x of [0, width - 1]) {
      const i = y * width + x;
      if (!bgMask[i] && isBgLike(i)) { bgMask[i] = 1; stack.push(i); }
    }
  }
  while (stack.length > 0) {
    const i = stack.pop();
    const x = i % width, y = (i / width) | 0;
    const nexts = [];
    if (x > 0) nexts.push(i - 1);
    if (x < width - 1) nexts.push(i + 1);
    if (y > 0) nexts.push(i - width);
    if (y < height - 1) nexts.push(i + width);
    for (const j of nexts) {
      if (!bgMask[j] && isBgLike(j)) { bgMask[j] = 1; stack.push(j); }
    }
  }

  // Also knock out unmistakable enclosed chroma pockets between hair strands
  for (let i = 0; i < n; i++) {
    if (bgMask[i]) continue;
    const o = i * 4;
    const ex = keyExcess(out[o], out[o + 1], out[o + 2], mode);
    const d = colorDist(out[o], out[o + 1], out[o + 2], bg);
    if (ex > 110 && d < 120) bgMask[i] = 1;
  }

  // Distance map (capped at 4px) from background for edge soft alpha & spill suppression
  const dist = new Uint8Array(n).fill(5);
  for (let i = 0; i < n; i++) if (bgMask[i]) dist[i] = 0;
  for (let step = 1; step <= 4; step++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (dist[i] !== 5) continue;
        if ((x > 0 && dist[i - 1] === step - 1) || (x < width - 1 && dist[i + 1] === step - 1) ||
            (y > 0 && dist[i - width] === step - 1) || (y < height - 1 && dist[i + width] === step - 1)) {
          dist[i] = step;
        }
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (bgMask[i]) {
      out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0;
      continue;
    }
    const r = out[o], g = out[o + 1], b = out[o + 2];
    const ex = keyExcess(r, g, b, mode);
    if (dist[i] <= 2 && ex > 18) {
      // Soft ramp on anti-aliased edge pixels mixed with chroma background
      const alpha = clamp(Math.round(255 * (1 - (ex - 18) / 85)));
      out[o + 3] = alpha;
    }
    if (dist[i] <= 4 && ex > 8) {
      // Despill green or magenta tint near hair/clothing borders
      if (mode === "green") {
        const cap = Math.max(r, b);
        out[o + 1] = Math.min(g, Math.round(cap + (g - cap) * 0.15));
      } else {
        const cap = g + 12;
        if (r > cap && b > cap) {
          const drop = Math.min(r - cap, b - cap) * 0.85;
          out[o] = clamp(Math.round(r - drop));
          out[o + 2] = clamp(Math.round(b - drop));
        }
      }
    }
    if (out[o + 3] === 0) {
      out[o] = 0; out[o + 1] = 0; out[o + 2] = 0;
    }
  }
  return { width, height, data: out };
}

function cropBoxFor(alphaImg) {
  const { width, height, data } = alphaImg;
  let minX = width, maxX = 0, minY = height, maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 160) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  // Preserve exact 4:5 (0.8) aspect ratio so portraits are never stretched horizontally
  const targetRatio = OUT_W / OUT_H; // 0.8
  const charH = maxY - minY + 1;
  const charW = maxX - minX + 1;
  let sh = Math.round(charH * 1.07);
  let sw = Math.round(sh * targetRatio);
  if (sw < charW * 1.05) {
    sw = Math.round(charW * 1.05);
    sh = Math.round(sw / targetRatio);
  }
  if (sw > width) {
    sw = width;
    sh = Math.round(sw / targetRatio);
  }
  if (sh > height) {
    sh = height;
    sw = Math.round(sh * targetRatio);
  }
  const cx = (minX + maxX) / 2;
  let sx = Math.round(cx - sw / 2);
  let sy = Math.round(minY - sh * 0.06);
  // Keep head/ears intact with headroom; prefer trimming excess torso at bottom over ears at top
  sx = clamp(sx, 0, width - sw);
  sy = clamp(sy, 0, height - sh);
  return { sx, sy, sw, sh };
}

// Area-average downsampling using premultiplied alpha so dark hair borders never halo
function cropResize(img, box, dstW = OUT_W, dstH = OUT_H) {
  const { sx, sy, sw, sh } = box;
  const out = new Uint8Array(dstW * dstH * 4);
  const scaleX = sw / dstW, scaleY = sh / dstH;
  for (let dy = 0; dy < dstH; dy++) {
    const y0 = sy + dy * scaleY, y1 = y0 + scaleY;
    const iy0 = Math.max(0, Math.floor(y0)), iy1 = Math.min(img.height, Math.ceil(y1));
    for (let dx = 0; dx < dstW; dx++) {
      const x0 = sx + dx * scaleX, x1 = x0 + scaleX;
      const ix0 = Math.max(0, Math.floor(x0)), ix1 = Math.min(img.width, Math.ceil(x1));
      let sr = 0, sg = 0, sb = 0, sa = 0, wSum = 0;
      for (let y = iy0; y < iy1; y++) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0);
        for (let x = ix0; x < ix1; x++) {
          const wx = Math.min(x + 1, x1) - Math.max(x, x0);
          const w = wx * wy;
          const o = (y * img.width + x) * 4;
          const a = img.data[o + 3] / 255;
          sr += img.data[o] * a * w;
          sg += img.data[o + 1] * a * w;
          sb += img.data[o + 2] * a * w;
          sa += a * w;
          wSum += w;
        }
      }
      const di = (dy * dstW + dx) * 4;
      if (sa > 1e-4) {
        out[di] = clamp(Math.round(sr / sa));
        out[di + 1] = clamp(Math.round(sg / sa));
        out[di + 2] = clamp(Math.round(sb / sa));
        out[di + 3] = clamp(Math.round((sa / wSum) * 255));
      }
    }
  }
  return { width: dstW, height: dstH, data: out };
}

// --- Variant alignment and feathered local patch extraction ----------------

function alignShift(base, variant) {
  const { width, height, data: b } = base;
  const v = variant.data;
  const regions = [
    [Math.round(width * 0.25), Math.round(width * 0.75), Math.round(height * 0.12), Math.round(height * 0.26)],
    [Math.round(width * 0.25), Math.round(width * 0.75), Math.round(height * 0.74), Math.round(height * 0.92)],
  ];
  let best = { dx: 0, dy: 0, err: Infinity };
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      let err = 0, count = 0;
      for (const [x0, x1, y0, y1] of regions) {
        for (let y = y0; y < y1; y += 3) {
          const vy = y + dy;
          if (vy < 0 || vy >= height) continue;
          for (let x = x0; x < x1; x += 3) {
            const vx = x + dx;
            if (vx < 0 || vx >= width) continue;
            const bi = (y * width + x) * 4;
            if (b[bi + 3] < 230) continue;
            const vi = (vy * width + vx) * 4;
            err += Math.abs(b[bi] - v[vi]) + Math.abs(b[bi + 1] - v[vi + 1]) + Math.abs(b[bi + 2] - v[vi + 2]);
            count++;
          }
        }
      }
      const mean = count ? err / count : Infinity;
      if (mean < best.err) best = { dx, dy, err: mean };
    }
  }
  const shifted = new Uint8Array(v.length);
  for (let y = 0; y < height; y++) {
    const vy = y + best.dy;
    if (vy < 0 || vy >= height) continue;
    for (let x = 0; x < width; x++) {
      const vx = x + best.dx;
      if (vx < 0 || vx >= width) continue;
      const di = (y * width + x) * 4, si = (vy * width + vx) * 4;
      shifted[di] = v[si]; shifted[di + 1] = v[si + 1]; shifted[di + 2] = v[si + 2]; shifted[di + 3] = v[si + 3];
    }
  }
  return { img: { width, height, data: shifted }, shift: best };
}

function dilate(mask, w, h, radius) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let dy = -radius; dy <= radius && !on; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          if (dx * dx + dy * dy <= radius * radius && mask[ny * w + nx]) { on = 1; break; }
        }
      }
      out[y * w + x] = on;
    }
  }
  return out;
}

function boxBlur(src, w, h, radius) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let sum = 0, cnt = 0;
    const row = y * w;
    for (let x = 0; x < radius; x++) { sum += src[row + x]; cnt++; }
    for (let x = 0; x < w; x++) {
      if (x + radius < w) { sum += src[row + x + radius]; cnt++; }
      if (x - radius - 1 >= 0) { sum -= src[row + x - radius - 1]; cnt--; }
      tmp[row + x] = sum / cnt;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0, cnt = 0;
    for (let y = 0; y < radius; y++) { sum += tmp[y * w + x]; cnt++; }
    for (let y = 0; y < h; y++) {
      if (y + radius < h) { sum += tmp[(y + radius) * w + x]; cnt++; }
      if (y - radius - 1 >= 0) { sum -= tmp[(y - radius - 1) * w + x]; cnt--; }
      out[y * w + x] = sum / cnt;
    }
  }
  return out;
}

function extractPatch(base, variant, roi, opts = { threshold: 22, dilateR: 6, blurR: 5 }) {
  const { width, height, data: b } = base;
  const v = variant.data;
  const [fx0, fx1, fy0, fy1] = roi;
  const x0 = Math.round(width * fx0), x1 = Math.round(width * fx1);
  const y0 = Math.round(height * fy0), y1 = Math.round(height * fy1);

  // Measure tiny global color drift on unchanged border pixels inside the ROI
  const drs = [], dgs = [], dbs = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * width + x, o = i * 4;
      if (b[o + 3] < 245) continue;
      const d = Math.max(Math.abs(v[o] - b[o]), Math.abs(v[o + 1] - b[o + 1]), Math.abs(v[o + 2] - b[o + 2]));
      if (d <= 12) {
        drs.push(v[o] - b[o]); dgs.push(v[o + 1] - b[o + 1]); dbs.push(v[o + 2] - b[o + 2]);
      }
    }
  }
  const dr = drs.length > 50 ? clamp(median(drs), -12, 12) : 0;
  const dg = dgs.length > 50 ? clamp(median(dgs), -12, 12) : 0;
  const db = dbs.length > 50 ? clamp(median(dbs), -12, 12) : 0;

  const rawMask = new Uint8Array(width * height);
  let sumX = 0, sumY = 0, count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * width + x, o = i * 4;
      if (b[o + 3] < 240) continue;
      const rDiff = Math.abs((v[o] - dr) - b[o]);
      const gDiff = Math.abs((v[o + 1] - dg) - b[o + 1]);
      const bDiff = Math.abs((v[o + 2] - db) - b[o + 2]);
      const diff = (rDiff + gDiff + bDiff) / 3;
      if (diff > opts.threshold) {
        rawMask[i] = 1;
      }
    }
  }

  // Remove isolated single/speck noise pixels (require >= 3 active neighbors in 3x3)
  const clean = new Uint8Array(rawMask.length);
  for (let y = y0 + 1; y < y1 - 1; y++) {
    for (let x = x0 + 1; x < x1 - 1; x++) {
      const i = y * width + x;
      if (!rawMask[i]) continue;
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (rawMask[(y + dy) * width + (x + dx)]) nb++;
      if (nb >= 4) {
        clean[i] = 1;
        sumX += x; sumY += y; count++;
      }
    }
  }

  const expanded = dilate(clean, width, height, opts.dilateR);
  const soft = boxBlur(boxBlur(Float32Array.from(expanded), width, height, opts.blurR), width, height, opts.blurR);
  const out = new Uint8Array(width * height * 4);
  let alphaPixels = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x, o = i * 4;
      // Zero mask outside ROI frame + fade softly right inside ROI edges
      if (x < x0 || x >= x1 || y < y0 || y >= y1 || b[o + 3] < 200) continue;
      const a = clamp(Math.round(soft[i] * 255 * (b[o + 3] / 255)));
      if (a <= 2) continue;
      out[o] = clamp(Math.round(v[o] - dr));
      out[o + 1] = clamp(Math.round(v[o + 1] - dg));
      out[o + 2] = clamp(Math.round(v[o + 2] - db));
      out[o + 3] = a;
      alphaPixels++;
    }
  }
  const centroid = count > 0 ? [Number(((sumX / count) / width * 100).toFixed(1)), Number(((sumY / count) / height * 100).toFixed(1))] : [50, 56];
  return { img: { width, height, data: out }, centroid, corePixels: count, alphaPixels, drift: [dr, dg, db] };
}

// --- QA Contact Sheet ------------------------------------------------------

const parseHex = hex => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

function compositeLayer(dst, src) {
  const n = dst.width * dst.height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const sa = src.data[o + 3] / 255;
    if (sa === 0) continue;
    const inv = 1 - sa;
    dst.data[o] = Math.round(src.data[o] * sa + dst.data[o] * inv);
    dst.data[o + 1] = Math.round(src.data[o + 1] * sa + dst.data[o + 1] * inv);
    dst.data[o + 2] = Math.round(src.data[o + 2] * sa + dst.data[o + 2] * inv);
    dst.data[o + 3] = 255;
  }
}

function renderBg(w, h, [c1, c2]) {
  const a = parseHex(c1), b = parseHex(c2);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = Math.min(1, Math.hypot((x - w * 0.5) / (w * 0.72), (y - h * 0.36) / (h * 0.75)));
      const o = (y * w + x) * 4;
      data[o] = Math.round(a[0] + (b[0] - a[0]) * t);
      data[o + 1] = Math.round(a[1] + (b[1] - a[1]) * t);
      data[o + 2] = Math.round(a[2] + (b[2] - a[2]) * t);
      data[o + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

function blit(sheet, tile, ox, oy) {
  for (let y = 0; y < tile.height; y++) {
    const src = y * tile.width * 4;
    const dst = ((oy + y) * sheet.width + ox) * 4;
    sheet.data.set(tile.data.subarray(src, src + tile.width * 4), dst);
  }
}

// Build a clean mouth-a patch for a target face by transferring the donor's anime mouth aperture
// (with target's closed smile covered by sampled local skin so zero ghost line remains).
function graftMouthPatch(targetBase, targetMouthO, donorBase, donorMouthA, opts) {
  const { width, height, data: tb } = targetBase;
  const { flipX = false, scale = 1.0, dx = 0, dy = 0 } = opts;

  // Locate donor mouth bbox tightly around its mouth centroid (ignoring hair/glasses noise)
  const [dcxPct, dcyPct] = opts.donorCenter;
  const dxMid = Math.round((dcxPct / 100) * width);
  const dyMid = Math.round((dcyPct / 100) * height);
  const dRoi = [Math.max(0, dxMid - 36), Math.min(width, dxMid + 36), Math.max(0, dyMid - 28), Math.min(height, dyMid + 28)];
  let dSumX = 0, dSumY = 0, dCnt = 0;
  let dMinX = width, dMaxX = 0, dMinY = height, dMaxY = 0;
  const donorMask = new Uint8Array(width * height);
  for (let y = dRoi[2]; y < dRoi[3]; y++) {
    for (let x = dRoi[0]; x < dRoi[1]; x++) {
      const i = y * width + x, o = i * 4;
      const diff = (Math.abs(donorMouthA.data[o] - donorBase.data[o]) + Math.abs(donorMouthA.data[o + 1] - donorBase.data[o + 1]) + Math.abs(donorMouthA.data[o + 2] - donorBase.data[o + 2])) / 3;
      if (diff > 14) {
        donorMask[i] = 1;
        dSumX += x; dSumY += y; dCnt++;
        if (x < dMinX) dMinX = x;
        if (x > dMaxX) dMaxX = x;
        if (y < dMinY) dMinY = y;
        if (y > dMaxY) dMaxY = y;
      }
    }
  }
  const dcx = dCnt > 0 ? dSumX / dCnt : dxMid;
  const dcy = dCnt > 0 ? dSumY / dCnt : dyMid;

  // Locate target mouth center from targetMouthO patch alpha centroid
  const tcx = (opts.targetCenter[0] / 100) * width + dx;
  const tcy = (opts.targetCenter[1] / 100) * height + dy;

  // Sample target skin color in clean ring just left/right/above mouth
  const sr = [], sg = [], sb = [];
  for (let y = Math.round(tcy - 18); y <= Math.round(tcy + 16); y++) {
    for (let x = Math.round(tcx - 42); x <= Math.round(tcx + 42); x++) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const o = (y * width + x) * 4;
      if (targetMouthO.data[o + 3] > 8) continue;
      const r = tb[o], g = tb[o + 1], b = tb[o + 2];
      if (r > 215 && g > 180 && b > 155) { sr.push(r); sg.push(g); sb.push(b); }
    }
  }
  const skinT = [median(sr), median(sg), median(sb)];

  // Sample donor skin color in ring outside donor mask
  const dsr = [], dsg = [], dsb = [];
  for (let y = dMinY - 10; y <= dMaxY + 10; y++) {
    for (let x = dMinX - 14; x <= dMaxX + 14; x++) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const i = y * width + x, o = i * 4;
      if (donorMask[i]) continue;
      const r = donorBase.data[o], g = donorBase.data[o + 1], b = donorBase.data[o + 2];
      if (r > 210 && g > 175 && b > 150) { dsr.push(r); dsg.push(g); dsb.push(b); }
    }
  }
  const skinD = [median(dsr), median(dsg), median(dsb)];
  const gain = [skinT[0] / skinD[0], skinT[1] / skinD[1], skinT[2] / skinD[2]];

  // Build soft oval patch strictly covering both target closed smile and donor open mouth
  const radX = Math.min(34, Math.max(26, Math.round((dMaxX - dMinX) * 0.65 * scale + 8)));
  const radY = Math.min(26, Math.max(20, Math.round((dMaxY - dMinY) * 0.72 * scale + 8)));
  const out = new Uint8Array(width * height * 4);
  for (let y = Math.round(tcy - radY - 4); y <= Math.round(tcy + radY + 4); y++) {
    for (let x = Math.round(tcx - radX - 4); x <= Math.round(tcx + radX + 4); x++) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const nd = Math.hypot((x - tcx) / radX, (y - tcy) / radY);
      if (nd >= 1.0) continue;
      const fade = nd < 0.72 ? 1 : (1 - nd) / 0.28;
      const sxRaw = dcx + ((x - tcx) / scale) * (flipX ? -1 : 1);
      const syRaw = dcy + (y - tcy) / scale;
      const sx = Math.round(sxRaw), sy = Math.round(syRaw);
      const o = (y * width + x) * 4;
      if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;
      // Bilinear sample donorMouthA for razor-smooth scaling
      const x0 = Math.floor(sxRaw), y0 = Math.floor(syRaw);
      const fx = sxRaw - x0, fy = syRaw - y0;
      const sample = ch => {
        const p00 = donorMouthA.data[(y0 * width + x0) * 4 + ch];
        const p10 = donorMouthA.data[(y0 * width + x0 + 1) * 4 + ch];
        const p01 = donorMouthA.data[((y0 + 1) * width + x0) * 4 + ch];
        const p11 = donorMouthA.data[((y0 + 1) * width + x0 + 1) * 4 + ch];
        return (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
      };
      const nr = sample(0), ng = sample(1), nb = sample(2);
      // Tint-match skin tones gently while leaving dark lip line and coral interior rich
      const isSkin = nr > 215 && ng > 175 && nb > 150 && (nr - nb) < 62;
      const fr = isSkin ? nr * gain[0] : nr * (0.35 + 0.65 * gain[0]);
      const fg = isSkin ? ng * gain[1] : ng * (0.35 + 0.65 * gain[1]);
      const fb = isSkin ? nb * gain[2] : nb * (0.35 + 0.65 * gain[2]);
      const smooth = fade * fade * (3 - 2 * fade);
      out[o] = clamp(Math.round(fr));
      out[o + 1] = clamp(Math.round(fg));
      out[o + 2] = clamp(Math.round(fb));
      out[o + 3] = clamp(Math.round(smooth * 255 * (tb[o + 3] / 255)));
    }
  }
  return { img: { width, height, data: out }, centroid: [Number((tcx / width * 100).toFixed(1)), Number((tcy / height * 100).toFixed(1))] };
}

// --- Main ------------------------------------------------------------------

const [manifestPath, pngOutDir, qaPath] = process.argv.slice(2);
if (!manifestPath || !pngOutDir || !qaPath) {
  console.error("Usage: node tools/build_sprites.mjs <manifest.json> <png-out-dir> <qa-png-path>");
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
mkdirSync(pngOutDir, { recursive: true });
const tmpDir = join(pngOutDir, "_decoded");

const tw = 256, th = 320;
const keys = Object.keys(manifest);
const sheet = { width: tw * 4, height: th * keys.length, data: new Uint8Array(tw * 4 * th * keys.length * 4) };
const summary = {};
const rendered = {};

for (const id of keys) {
  const spec = manifest[id];
  const rawBase = removeBackground(loadImage(spec.base, tmpDir), spec.key);
  const box = cropBoxFor(rawBase);
  const base = cropResize(rawBase, box);
  encodePng(join(pngOutDir, `${id}-base.png`), base);

  const entry = { box, base, spec, patches: {}, stats: { box } };
  for (const [state, field, roi, opts] of [
    ["blink", "blink", [0.16, 0.84, 0.28, 0.56], { threshold: 20, dilateR: 6, blurR: 5 }],
    ["mouth-o", "mouthO", [0.30, 0.70, 0.44, 0.68], { threshold: 10, dilateR: 7, blurR: 4 }],
    ...(spec.mouthA ? [["mouth-a", "mouthA", [0.30, 0.70, 0.44, 0.68], { threshold: 10, dilateR: 7, blurR: 4 }]] : []),
  ]) {
    const resized = cropResize(loadImage(spec[field], tmpDir), box);
    const { img: aligned, shift } = alignShift(base, resized);
    const patch = extractPatch(base, aligned, roi, opts);
    encodePng(join(pngOutDir, `${id}-${state}.png`), patch.img);
    entry.patches[state] = patch.img;
    if (state === "mouth-a") entry.mouthARaw = aligned;
    entry.stats[state] = { shift, corePixels: patch.corePixels, alphaPixels: patch.alphaPixels, centroid: patch.centroid, drift: patch.drift };
  }
  rendered[id] = entry;
}

// Second pass for any character needing a style-matched mouth-a graft
for (const id of keys) {
  const entry = rendered[id];
  if (entry.spec.mouthAGraft && !entry.patches["mouth-a"]) {
    const g = entry.spec.mouthAGraft;
    const donor = rendered[g.from];
    const grafted = graftMouthPatch(entry.base, entry.patches["mouth-o"], donor.base, donor.mouthARaw, {
      ...g,
      targetCenter: entry.stats["mouth-o"].centroid,
      donorCenter: donor.stats["mouth-a"].centroid,
    });
    encodePng(join(pngOutDir, `${id}-mouth-a.png`), grafted.img);
    entry.patches["mouth-a"] = grafted.img;
    entry.stats["mouth-a"] = { graftedFrom: g.from, centroid: grafted.centroid };
  }
  summary[id] = entry.stats;
}

for (let row = 0; row < keys.length; row++) {
  const id = keys[row];
  const entry = rendered[id];
  const cols = [null, entry.patches["blink"], entry.patches["mouth-a"], entry.patches["mouth-o"]];
  for (let col = 0; col < cols.length; col++) {
    const full = renderBg(OUT_W, OUT_H, entry.spec.bg);
    compositeLayer(full, entry.base);
    if (cols[col]) compositeLayer(full, cols[col]);
    blit(sheet, cropResize(full, { sx: 0, sy: 0, sw: OUT_W, sh: OUT_H }, tw, th), col * tw, row * th);
  }
}

encodePng(qaPath, sheet);
console.log(JSON.stringify(summary, null, 2));
