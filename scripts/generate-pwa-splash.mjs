#!/usr/bin/env node
// scripts/generate-pwa-splash.mjs
// Zero-dependency Node PNG generator producing Bold Terracotta (#B8391E) iOS startup images
// with a centered anti-aliased white emblem into public/splash/.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const TERRACOTTA_RGB = [184, 57, 30];
const WHITE_RGB = [255, 255, 255];

/** Portrait iPhone & iPad startup image dimensions matching src/config/pwa-splash-images.ts. */
const SPLASH_DIMENSIONS = [
  { width: 750, height: 1334, dpr: 2 },
  { width: 1242, height: 2208, dpr: 3 },
  { width: 1125, height: 2436, dpr: 3 },
  { width: 828, height: 1792, dpr: 2 },
  { width: 1242, height: 2688, dpr: 3 },
  { width: 1170, height: 2532, dpr: 3 },
  { width: 1284, height: 2778, dpr: 3 },
  { width: 1179, height: 2556, dpr: 3 },
  { width: 1290, height: 2796, dpr: 3 },
  { width: 1206, height: 2622, dpr: 3 },
  { width: 1320, height: 2868, dpr: 3 },
  { width: 1488, height: 2266, dpr: 2 },
  { width: 1536, height: 2048, dpr: 2 },
  { width: 1620, height: 2160, dpr: 2 },
  { width: 1640, height: 2360, dpr: 2 },
  { width: 1668, height: 2388, dpr: 2 },
  { width: 1668, height: 2420, dpr: 2 },
  { width: 2048, height: 2732, dpr: 2 },
  { width: 2064, height: 2752, dpr: 2 },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const lenBytes = Buffer.alloc(4);
  lenBytes.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBytes = Buffer.alloc(4);
  crcBytes.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBytes, crcInput, crcBytes]);
}

function clamp01(value) {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function sdEmblemBowl(ux, uy) {
  // Coordinates mirror public/assets/brand/icon.svg (64x64 viewBox), centered around (32, 33.25).
  const y = uy + 1.25;
  const steam1 = sdRoundedBox(ux, y, 26.75, 21, 1.75, 5, 1.75);
  const steam2 = sdRoundedBox(ux, y, 32, 19, 1.75, 6, 1.75);
  const steam3 = sdRoundedBox(ux, y, 37.25, 21, 1.75, 5, 1.75);
  const rim = sdRoundedBox(ux, y, 32, 32, 18, 2, 2);
  const base = sdRoundedBox(ux, y, 32, 51.75, 8, 1.75, 1.75);

  // Lower semi-ellipse matching M18 34 h28 c0 9.941-6.268 15-14 15 s-14-5.059-14-15Z.
  const ex = Math.abs(ux - 32) / 14;
  const ey = (y - 34) / 15;
  const ellipseDist = (Math.hypot(ex, Math.max(ey, 0)) - 1) * 14.5;
  const bowl = Math.max(34 - y, ellipseDist);

  return Math.min(steam1, steam2, steam3, rim, bowl, base);
}

function renderSplashPng(width, height, dpr) {
  const [bgR, bgG, bgB] = TERRACOTTA_RGB;
  const [fgR, fgG, fgB] = WHITE_RGB;

  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);

  // Precompute a solid terracotta Sub-filtered scanline ([1, bgR, bgG, bgB, 0, 0, ...]).
  const solidRow = Buffer.alloc(stride);
  solidRow[0] = 1;
  solidRow[1] = bgR;
  solidRow[2] = bgG;
  solidRow[3] = bgB;

  const markDiameter = 96 * dpr;
  const haloRadius = 60 * dpr;
  const scale = markDiameter / 64;
  const cx = width / 2;
  const cy = height / 2;

  const minX = Math.max(0, Math.floor(cx - haloRadius - 3));
  const maxX = Math.min(width - 1, Math.ceil(cx + haloRadius + 3));
  const minY = Math.max(0, Math.floor(cy - haloRadius - 3));
  const maxY = Math.min(height - 1, Math.ceil(cy + haloRadius + 3));

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * stride;
    if (y < minY || y > maxY) {
      solidRow.copy(raw, rowOffset);
      continue;
    }

    // Use PNG filter type 0 (None) on emblem rows for clean per-pixel blending.
    raw[rowOffset] = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = rowOffset + 1 + x * 3;
      if (x < minX || x > maxX) {
        raw[idx] = bgR;
        raw[idx + 1] = bgG;
        raw[idx + 2] = bgB;
        continue;
      }

      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const radialDist = Math.hypot(dx, dy);

      // Subtle translucent white circular badge + crisp ring matching web splash aesthetics.
      const haloFillAlpha = clamp01(0.5 - (radialDist - haloRadius)) * 0.11;
      const ringDist = Math.abs(radialDist - haloRadius);
      const ringAlpha = clamp01(0.5 - (ringDist - 0.75 * dpr)) * 0.22;

      const ux = dx / scale + 32;
      const uy = dy / scale + 32;
      const emblemDistPx = sdEmblemBowl(ux, uy) * scale;
      const emblemAlpha = clamp01(0.5 - emblemDistPx);

      const alpha = 1 - (1 - Math.max(haloFillAlpha, ringAlpha)) * (1 - emblemAlpha);
      raw[idx] = Math.round(bgR + (fgR - bgR) * alpha);
      raw[idx + 1] = Math.round(bgG + (fgG - bgG) * alpha);
      raw[idx + 2] = Math.round(bgB + (fgB - bgB) * alpha);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  return Buffer.concat([
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function main() {
  const __filename = fileURLToPath(import.meta.url);
  const projectRoot = path.resolve(path.dirname(__filename), "..");
  const outDir = path.join(projectRoot, "public", "splash");
  fs.mkdirSync(outDir, { recursive: true });

  for (const spec of SPLASH_DIMENSIONS) {
    const fileName = `apple-splash-${spec.width}x${spec.height}.png`;
    const filePath = path.join(outDir, fileName);
    const pngBuffer = renderSplashPng(spec.width, spec.height, spec.dpr);
    fs.writeFileSync(filePath, pngBuffer);
    process.stdout.write(`Generated ${fileName} (${pngBuffer.length} bytes)\n`);
  }
}

main();
