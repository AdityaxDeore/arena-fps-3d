// Procedural canvas textures for what photoscans cannot give: paint-wear alpha, hazard hatch, stencil atlas.
import * as THREE from 'three';
import { mulberry32, range, Rng } from '../core/rng';

type Ctx = CanvasRenderingContext2D;
function canvas(w: number, h = w): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}
function tex(c: HTMLCanvasElement, tileM: number, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tileM, 1 / tileM);
  t.anisotropy = 8;
  return t;
}
/** draw fn at x±w, y±h so features tile seamlessly */
function wrap(w: number, h: number, x: number, y: number, fn: (x: number, y: number) => void) {
  for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) fn(x + ox, y + oy);
}
function specks(g: Ctx, r: Rng, n: number, size: number, cols: string[], aMax: number) {
  const S = g.canvas.width, T = g.canvas.height;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = r() * aMax; g.fillStyle = cols[i % cols.length];
    const s = size * (0.5 + r());
    g.fillRect(r() * S, r() * T, s, s);
  }
  g.globalAlpha = 1;
}
function blot(g: Ctx, x: number, y: number, rad: number, col: string, a: number) {
  const gr = g.createRadialGradient(x, y, 0, x, y, rad);
  gr.addColorStop(0, col.replace('A', String(a))); gr.addColorStop(1, col.replace('A', '0'));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
}
export function paintWear() {
  const r = mulberry32(61), S = 512;
  const [c, g] = canvas(S);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const x = r() * S, y = r() * S, rad = range(r, 2, 16);
    wrap(S, S, x, y, (px, py) => blot(g, px, py, rad, 'rgba(0,0,0,A)', range(r, 0.6, 1)));
  }
  specks(g, r, 12000, 1.6, ['#000000'], 0.9);
  return tex(c, 2, false);
}

/** yellow/black safety hatch, 256px = 1 m, 45° stripes */
export function hatch() {
  const r = mulberry32(71), S = 256;
  const [c, g] = canvas(S);
  g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#e2a90f';
  for (let i = -2; i < 4; i++) {
    const o = i * 128;
    g.beginPath(); g.moveTo(o, 0); g.lineTo(o + 64, 0); g.lineTo(o + 64 + S, S); g.lineTo(o + S, S); g.closePath(); g.fill();
  }
  specks(g, r, 3000, 1.5, ['#6a5a3a', '#000000'], 0.35);
  return tex(c, 1);
}

/** white stencil text atlas: 4 cols × 8 rows of 512×128 cells */
export const ATLAS = [
  'SEA FREIGHT', 'CARGO', 'INTERMODAL', 'BULK LINE',
  'CN-4182 26', 'CN-7309 15', 'CN-5521 04', 'CN-9063 31',
  'A01', 'A02', 'A03', 'A04',
  'B01', 'B02', 'B03', 'B04',
  'C01', 'C02', 'C03', 'C04',
  'SLOW', 'KEEP CLEAR', 'NO PARKING', 'BAY 1',
  'BAY 2', 'DOCKYARD LOGISTICS', 'T-101', 'T-102',
  'T-103', 'GATE 3', 'ZONE C', 'EXIT',
] as const;
export function stencilAtlas() {
  const r = mulberry32(81), W = 2048, Hh = 1024;
  const [c, g] = canvas(W, Hh);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
  ATLAS.forEach((s, i) => {
    const cx = (i % 4) * 512 + 256, cy = Math.floor(i / 4) * 128 + 64;
    let size = 96;
    g.font = `900 ${size}px Impact, "Arial Narrow", Arial, sans-serif`;
    while (g.measureText(s).width > 470 && size > 30) { size -= 4; g.font = `900 ${size}px Impact, "Arial Narrow", Arial, sans-serif`; }
    g.fillText(s, cx, cy + 4);
  });
  g.globalCompositeOperation = 'destination-out'; // stencil wear
  for (let i = 0; i < 9000; i++) { g.globalAlpha = r() * 0.9; const s = range(r, 1, 4); g.fillRect(r() * W, r() * Hh, s, s); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** atlas cell → uv rect [u0, v0, u1, v1] (CanvasTexture flipY: v=1 is canvas top) */
export function atlasUV(label: (typeof ATLAS)[number]): [number, number, number, number] {
  const i = ATLAS.indexOf(label), col = i % 4, row = Math.floor(i / 4);
  return [col / 4, 1 - (row + 1) / 8, (col + 1) / 4, 1 - row / 8];
}
