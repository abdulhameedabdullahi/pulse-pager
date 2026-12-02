#!/usr/bin/env node
/**
 * scripts/gen-icons.mjs
 * Generates all PNG and OG assets for Pulse Pager from SVG sources.
 * Run: npm run gen-icons
 * Requires: sharp (devDependency)
 */

import { createRequire } from "module";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const __dir = dirname(fileURLToPath(import.meta.url));
const pub  = resolve(__dir, "..", "public");

/* ── Core pager icon (512×512 coordinate space) ─────────────────── */
function iconSvg(w, h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${w}" height="${h}">
  <rect width="512" height="512" rx="80" fill="#0d1210"/>
  <rect x="368" y="0" width="56" height="96" rx="10" fill="#152018"/>
  <rect x="48" y="80" width="416" height="240" rx="8" fill="#061008"/>
  <rect x="56" y="88" width="400" height="224" rx="6" fill="#b6f2a0"/>
  <polyline points="72,200 128,200 144,140 172,268 200,156 228,232 258,200 376,200"
    fill="none" stroke="#0a1a0e" stroke-width="20"
    stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="64"  y="352" width="112" height="60" rx="8" fill="#152018"/>
  <rect x="200" y="352" width="112" height="60" rx="8" fill="#152018"/>
  <rect x="336" y="352" width="112" height="60" rx="8" fill="#152018"/>
  <circle cx="440" cy="448" r="22" fill="#152018"/>
  <circle cx="440" cy="448" r="12" fill="#2a1210"/>
</svg>`;
}

/* ── Maskable icon (safe-zone padding = 15 %) ─────────────────────── */
function maskableSvg(size) {
  const pad   = Math.round(size * 0.15);
  const inner = size - pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <rect width="${size}" height="${size}" fill="#0d1210"/>
  <svg x="${pad}" y="${pad}" width="${inner}" height="${inner}" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="80" fill="#0d1210"/>
    <rect x="368" y="0" width="56" height="96" rx="10" fill="#152018"/>
    <rect x="48" y="80" width="416" height="240" rx="8" fill="#061008"/>
    <rect x="56" y="88" width="400" height="224" rx="6" fill="#b6f2a0"/>
    <polyline points="72,200 128,200 144,140 172,268 200,156 228,232 258,200 376,200"
      fill="none" stroke="#0a1a0e" stroke-width="20"
      stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="64"  y="352" width="112" height="60" rx="8" fill="#152018"/>
    <rect x="200" y="352" width="112" height="60" rx="8" fill="#152018"/>
    <rect x="336" y="352" width="112" height="60" rx="8" fill="#152018"/>
  </svg>
</svg>`;
}

/* ── OG image (1200×630) ─────────────────────────────────────────── */
function ogSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="#0d1210"/>
  <!-- Left: pager icon -->
  <svg x="130" y="115" width="400" height="400" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="80" fill="#0d1210"/>
    <rect x="368" y="0" width="56" height="96" rx="10" fill="#152018"/>
    <rect x="48" y="80" width="416" height="240" rx="8" fill="#061008"/>
    <rect x="56" y="88" width="400" height="224" rx="6" fill="#b6f2a0"/>
    <polyline points="72,200 128,200 144,140 172,268 200,156 228,232 258,200 376,200"
      fill="none" stroke="#0a1a0e" stroke-width="20"
      stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="64"  y="352" width="112" height="60" rx="8" fill="#152018"/>
    <rect x="200" y="352" width="112" height="60" rx="8" fill="#152018"/>
    <rect x="336" y="352" width="112" height="60" rx="8" fill="#152018"/>
  </svg>
  <!-- Divider -->
  <rect x="600" y="130" width="2" height="370" fill="rgba(182,242,160,0.12)"/>
  <!-- Right: wordmark + tagline -->
  <text x="660" y="270"
    font-family="'Courier New',Courier,monospace"
    font-size="90" font-weight="bold" fill="#b6f2a0" letter-spacing="14">PULSE</text>
  <text x="660" y="330"
    font-family="'Courier New',Courier,monospace"
    font-size="22" fill="#8aa293" letter-spacing="4">THE ALERT THAT GETS THROUGH</text>
  <text x="660" y="380"
    font-family="'Courier New',Courier,monospace"
    font-size="17" fill="#3d5245">Pager 2.0 · Priority alerts for unreliable networks</text>
  <text x="660" y="420"
    font-family="'Courier New',Courier,monospace"
    font-size="17" fill="#3d5245">Kiroween 2026 Hackathon</text>
  <!-- Bottom rule -->
  <rect x="80" y="570" width="1040" height="1" fill="rgba(182,242,160,0.15)"/>
</svg>`;
}

async function main() {
  const tasks = [
    { file: "pwa-192.png",         svg: iconSvg(512, 512),   w: 192, h: 192 },
    { file: "pwa-512.png",         svg: iconSvg(512, 512),   w: 512, h: 512 },
    { file: "pwa-512-maskable.png",svg: maskableSvg(512),    w: 512, h: 512 },
    { file: "apple-touch-icon.png",svg: iconSvg(512, 512),   w: 180, h: 180 },
    { file: "og-image.png",        svg: ogSvg(),             w: null, h: null },
  ];

  for (const { file, svg, w, h } of tasks) {
    let pipeline = sharp(Buffer.from(svg));
    if (w && h) pipeline = pipeline.resize(w, h);
    await pipeline.png().toFile(resolve(pub, file));
    console.log(`  ${file} ✓`);
  }
  console.log("All icons written to public/");
}

main().catch((err) => { console.error(err); process.exit(1); });
