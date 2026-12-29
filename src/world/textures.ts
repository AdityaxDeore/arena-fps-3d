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

/** 1-D alpha ramp for strip decals: v = 0 opaque → v = 1 clear; `widthM` is the strip width in metres (uv.v is metres) */
export function edgeFade(widthM: number) {
  const [c, g] = canvas(4, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#000'); gr.addColorStop(0.45, '#444'); gr.addColorStop(1, '#fff'); // canvas top = v 1
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(1 / 76, 1 / widthM);
  return t;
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

/** ground grime atlas, 2×2 cells of 256 px with alpha: 0 oil pool, 1 drip trail, 2 rust bleed, 3 tyre scuff */
export function stainAtlas() {
  const r = mulberry32(91), S = 512, C = 256;
  const [c, g] = canvas(S);
  g.clearRect(0, 0, S, S);
  const cell = (i: number, fn: (cx: number, cy: number) => void) => {
    g.save(); g.beginPath(); g.rect((i % 2) * C, Math.floor(i / 2) * C, C, C); g.clip();
    fn((i % 2) * C + C / 2, Math.floor(i / 2) * C + C / 2); g.restore();
  };
  // oil pool: overlapping dark blots with a darker core and a faint halo
  cell(0, (x, y) => {
    for (let k = 0; k < 26; k++) blot(g, x + range(r, -55, 55), y + range(r, -45, 45), range(r, 18, 62), 'rgba(18,15,12,A)', range(r, 0.25, 0.5));
    for (let k = 0; k < 8; k++) blot(g, x + range(r, -25, 25), y + range(r, -20, 20), range(r, 12, 30), 'rgba(6,5,4,A)', 0.55);
  });
  // drip trail: a line of drops (vehicle leak)
  cell(1, (x, y) => {
    for (let k = 0; k < 30; k++) { const t = k / 29; blot(g, x - 110 + t * 220 + range(r, -6, 6), y + Math.sin(t * 5) * 14 + range(r, -6, 6), range(r, 5, 15), 'rgba(16,13,10,A)', range(r, 0.35, 0.7)); }
  });
  // rust bleed: orange-brown wash (under drums, around container corners)
  cell(2, (x, y) => {
    for (let k = 0; k < 30; k++) blot(g, x + range(r, -70, 70), y + range(r, -60, 60), range(r, 14, 50), 'rgba(92,48,22,A)', range(r, 0.15, 0.38));
    for (let k = 0; k < 10; k++) blot(g, x + range(r, -40, 40), y + range(r, -40, 40), range(r, 8, 22), 'rgba(60,30,14,A)', 0.4);
  });
  // tyre scuff: two soft parallel arcs of rubber
  cell(3, (x, y) => {
    g.lineCap = 'round';
    for (const o of [-34, 34]) for (let k = 0; k < 9; k++) {
      g.strokeStyle = `rgba(14,14,14,${range(r, 0.05, 0.14)})`; g.lineWidth = range(r, 9, 18);
      g.beginPath(); g.arc(x + o * 0.2, y + 260, 260 + o + range(r, -3, 3), -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); g.stroke();
    }
  });
  specks(g, r, 1400, 1.4, ['rgba(0,0,0,1)'], 0.3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export const stainUV = (i: number): [number, number, number, number] => {
  const col = i % 2, row = Math.floor(i / 2);
  return [col / 2, 1 - (row + 1) / 2, (col + 1) / 2, 1 - row / 2];
};
