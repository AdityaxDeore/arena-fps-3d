// Generates the PWA icons (simple crosshair mark, no text) into public/icons. Run: node scripts/make_icons.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
mkdirSync('public/icons', { recursive: true });
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#0b0710"/>
<g transform="translate(256 256) scale(${1 - pad}) translate(-256 -256)" fill="none" stroke="#ff7a2f" stroke-width="26" stroke-linecap="square">
<circle cx="256" cy="256" r="150"/><path d="M256 70v90M256 352v90M70 256h90M352 256h90"/></g>
<circle cx="256" cy="256" r="14" fill="#ff7a2f"/></svg>`;
for (const [name, size, pad] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['icon-maskable-512', 512, 0.22]])
  await sharp(Buffer.from(svg(pad))).resize(size, size).png().toFile(`public/icons/${name}.png`);
console.log('icons written');
