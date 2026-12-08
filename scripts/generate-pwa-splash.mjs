#!/usr/bin/env node
// scripts/generate-pwa-splash.mjs
// Generates Bold Terracotta (#B8391E) iOS PWA startup images with the centered white FOODXO cloche emblem.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const DEFAULT_THEME_HEX = "#B8391E";

function resolveBrandThemeHex(projectRoot) {
  const brandPath = path.join(projectRoot, "src", "config", "brand.ts");
  if (!fs.existsSync(brandPath)) {
    return DEFAULT_THEME_HEX;
  }
  const source = fs.readFileSync(brandPath, "utf8");
  const match = /themeColor:\s*"(#[0-9a-fA-F]{6})"/.exec(source);
  return match ? match[1] : DEFAULT_THEME_HEX;
}

function loadSplashDimensions(projectRoot) {
  const devicesPath = path.join(projectRoot, "src", "config", "pwa-splash-devices.json");
  const devices = JSON.parse(fs.readFileSync(devicesPath, "utf8"));
  return devices.flatMap((spec) => [
    { width: spec.width, height: spec.height, dpr: spec.dpr },
    { width: spec.height, height: spec.width, dpr: spec.dpr },
  ]);
}

function buildSplashMarkSvg(sizePx, dpr, themeHex) {
  const ringStroke = (1.5 * dpr).toFixed(2);
  const cx = sizePx / 2;
  const r = sizePx / 2 - 2 * dpr;
  const markSize = 64 * dpr;
  const offset = (sizePx - markSize) / 2;
  const scale = markSize / 64;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}" fill="none">
    <rect width="${sizePx}" height="${sizePx}" fill="${themeHex}" />
    <circle cx="${cx}" cy="${cx}" r="${r}" fill="#FFFFFF" fill-opacity="0.11" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="${ringStroke}" />
    <g transform="translate(${offset}, ${offset}) scale(${scale})">
      <defs>
        <mask id="splash-cloche-cut">
          <rect width="64" height="64" fill="#FFFFFF" />
          <path d="M21.5 34.5 C22.5 27.5 26.8 24 32 23.2" stroke="#000000" stroke-width="2.4" stroke-linecap="round" fill="none" />
        </mask>
      </defs>
      <rect x="46.5" y="10.5" width="3.2" height="9" rx="1.6" fill="#FFFFFF" transform="rotate(24 48.1 15)" />
      <rect x="52" y="17" width="3.2" height="8.5" rx="1.6" fill="#FFFFFF" transform="rotate(56 53.6 21.25)" />
      <circle cx="32" cy="16" r="2.75" fill="#FFFFFF" />
      <path d="M16.5 37.5 C17.5 25.5 23.8 19.5 32 19.5 C40.2 19.5 46.5 25.5 47.5 37.5 Z" fill="#FFFFFF" mask="url(#splash-cloche-cut)" />
      <path d="M11 40 Q32 36.2 53 40 Q54.5 42 51.5 42.8 Q32 39.4 12.5 42.8 Q9.5 42 11 40 Z" fill="#FFFFFF" />
      <path d="M16.5 47.5 C25 53.5 39 53.5 47.5 47.5 C49 46.5 50 48.2 48.3 49.5 C39 56.5 25 56.5 15.7 49.5 C14 48.2 15 46.5 16.5 47.5 Z" fill="#FFFFFF" />
    </g>
  </svg>`;
}

async function main() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const projectRoot = path.resolve(scriptDir, "..");
  const splashDir = path.join(projectRoot, "public", "splash");
  fs.mkdirSync(splashDir, { recursive: true });

  const themeHex = resolveBrandThemeHex(projectRoot);
  const specs = loadSplashDimensions(projectRoot);

  for (const { width, height, dpr } of specs) {
    const fileName = `apple-splash-${width}x${height}.png`;
    const filePath = path.join(splashDir, fileName);
    const badgeSize = Math.round(116 * dpr);
    const markBuffer = await sharp(Buffer.from(buildSplashMarkSvg(badgeSize, dpr, themeHex)))
      .png()
      .toBuffer();

    await sharp({
      create: {
        width,
        height,
        channels: 3,
        background: themeHex,
      },
    })
      .composite([{ input: markBuffer, gravity: "center" }])
      .png({ compressionLevel: 9 })
      .toFile(filePath);
  }

  process.stdout.write(`Generated ${specs.length} PWA splash screens in ${splashDir}.\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
