// Procedural canvas textures. All tile in world metres (geometry UVs are in metres; repeat = 1 / tileSize).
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
/** tileable height canvas → tangent-space normal map */
function normalFromHeight(hc: HTMLCanvasElement, tileM: number, strength = 2.5) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [c, g] = canvas(w, h);
  const out = g.createImageData(w, h), o = out.data;
  const H = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return tex(c, tileM, false);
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
function crack(gs: Ctx[], r: Rng, x: number, y: number, len: number, cols: string[]) {
  let a = r() * Math.PI * 2;
  const pts: [number, number][] = [[x, y]];
  for (let i = 0; i < len; i++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 6; y += Math.sin(a) * 6; pts.push([x, y]); }
  gs.forEach((g, k) => {
    g.strokeStyle = cols[k]; g.lineWidth = 1.2; g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
  });
}

export type PBR = { map: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture };

/** yard concrete: 1024px = 8 m = 2×2 slabs with expansion joints, stains, cracks */
export function concreteSlab(): PBR {
  const r = mulberry32(11), S = 1024, TILE = 8;
  const [c, g] = canvas(S), [hc, hg] = canvas(S), [rc, rg] = canvas(S);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  rg.fillStyle = '#d0d0d0'; rg.fillRect(0, 0, S, S);
  for (let sx = 0; sx < 2; sx++) for (let sy = 0; sy < 2; sy++) {
    const v = 136 + Math.floor(range(r, -10, 10));
    g.fillStyle = `rgb(${v},${v - 2},${v - 7})`; g.fillRect(sx * 512, sy * 512, 512, 512);
  }
  specks(g, r, 26000, 1.6, ['#5d5a55', '#b9b6ae', '#7a766f', '#a29e95'], 0.45);
  specks(hg, r, 16000, 1.6, ['#606060', '#a0a0a0'], 0.5);
  for (let i = 0; i < 26; i++) { // tonal blotches + tyre grime
    const x = r() * S, y = r() * S, rad = range(r, 30, 160);
    wrap(S, S, x, y, (px, py) => blot(g, px, py, rad, r() < 0.5 ? 'rgba(70,66,60,A)' : 'rgba(170,166,158,A)', 0.16));
  }
  for (let i = 0; i < 6; i++) { // oil stains (darker + glossier)
    const x = r() * S, y = r() * S, rad = range(r, 14, 46);
    wrap(S, S, x, y, (px, py) => { blot(g, px, py, rad, 'rgba(38,36,34,A)', 0.55); blot(rg, px, py, rad, 'rgba(110,110,110,A)', 0.8); });
  }
  for (let i = 0; i < 9; i++) crack([g, hg], r, r() * S, r() * S, 10 + Math.floor(r() * 26), ['rgba(40,38,35,.75)', 'rgba(20,20,20,.9)']);
  // expansion joints every 512 px (4 m) — dark sealant groove with a chipped edge
  for (const p of [0, 512]) {
    for (const ctx of [g, hg]) {
      ctx.fillStyle = ctx === g ? '#3b3936' : '#1a1a1a';
      ctx.fillRect(p - 3, 0, 6, S); ctx.fillRect(0, p - 3, S, 6);
      if (p === 0) { ctx.fillRect(S - 3, 0, 3, S); ctx.fillRect(0, S - 3, S, 3); }
    }
    g.fillStyle = 'rgba(190,186,178,.35)'; g.fillRect(p + 3, 0, 2, S); g.fillRect(0, p + 3, S, 2);
  }
  return { map: tex(c, TILE), normalMap: normalFromHeight(hc, TILE, 3), roughnessMap: tex(rc, TILE, false) };
}

/** asphalt: 512px = 4 m */
export function asphalt(): PBR {
  const r = mulberry32(21), S = 512, TILE = 4;
  const [c, g] = canvas(S), [hc, hg] = canvas(S);
  g.fillStyle = '#3c3c3e'; g.fillRect(0, 0, S, S);
  hg.fillStyle = '#707070'; hg.fillRect(0, 0, S, S);
  specks(g, r, 30000, 1.4, ['#55555a', '#2a2a2c', '#6e6c68', '#47474a'], 0.7);
  specks(hg, r, 22000, 1.6, ['#b0b0b0', '#404040'], 0.8);
  for (let i = 0; i < 14; i++) { const x = r() * S, y = r() * S, rad = range(r, 20, 90); wrap(S, S, x, y, (px, py) => blot(g, px, py, rad, 'rgba(28,28,30,A)', 0.3)); }
  for (let i = 0; i < 4; i++) crack([g, hg], r, r() * S, r() * S, 14, ['rgba(20,20,20,.8)', 'rgba(10,10,10,.9)']);
  return { map: tex(c, TILE), normalMap: normalFromHeight(hc, TILE, 2) };
}

/** paint grime multiplier (white = clean). 512px = 3 m; v=0 is ground level → dirt band at bottom, rust streaks from the top */
export function grime(): PBR {
  const r = mulberry32(31), S = 512, TILE = 3;
  const [c, g] = canvas(S), [rc, rg] = canvas(S);
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, S, S);
  rg.fillStyle = '#8c8c8c'; rg.fillRect(0, 0, S, S);
  specks(g, r, 9000, 1.5, ['#cfcfcf', '#ffffff', '#bdb6ad'], 0.4);
  for (let i = 0; i < 70; i++) { // streaks running down from the roof line (canvas y ≈ 70 = 2.6 m)
    const x = r() * S, len = range(r, 40, 300), w = range(r, 1.5, 6);
    const gr = g.createLinearGradient(0, 60, 0, 60 + len);
    const rust = r() < 0.45;
    gr.addColorStop(0, rust ? 'rgba(120,62,30,.55)' : 'rgba(60,55,50,.4)'); gr.addColorStop(1, 'rgba(90,70,50,0)');
    g.fillStyle = gr; g.fillRect(x, 60, w, len);
    rg.fillStyle = 'rgba(200,200,200,.35)'; rg.fillRect(x, 60, w, len * 0.6);
  }
  for (let i = 0; i < 46; i++) { // rust pits + chipped paint
    const x = r() * S, y = r() * S, rad = range(r, 2, 9);
    wrap(S, S, x, y, (px, py) => blot(g, px, py, rad, 'rgba(110,55,25,A)', 0.8));
  }
  const gb = g.createLinearGradient(0, S - 80, 0, S); // ground dirt band
  gb.addColorStop(0, 'rgba(95,82,66,0)'); gb.addColorStop(1, 'rgba(95,82,66,.55)');
  g.fillStyle = gb; g.fillRect(0, S - 80, S, 80);
  return { map: tex(c, TILE), roughnessMap: tex(rc, TILE, false) };
}

/** precast concrete (walls, barriers, bund): 512px = 2.4 m with form-tie holes */
export function concreteWall(): PBR {
  const r = mulberry32(41), S = 512, TILE = 2.4;
  const [c, g] = canvas(S), [hc, hg] = canvas(S);
  g.fillStyle = '#a7a49d'; g.fillRect(0, 0, S, S);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  specks(g, r, 14000, 1.6, ['#8b8880', '#bcb9b1', '#96928a'], 0.5);
  specks(hg, r, 9000, 1.8, ['#5a5a5a', '#a0a0a0'], 0.6);
  for (let i = 0; i < 18; i++) { const x = r() * S, y = r() * S, rad = range(r, 20, 90); wrap(S, S, x, y, (px, py) => blot(g, px, py, rad, 'rgba(110,106,98,A)', 0.25)); }
  for (const [x, y] of [[128, 128], [384, 128], [128, 384], [384, 384]]) {
    g.fillStyle = '#5b5852'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
    hg.fillStyle = '#202020'; hg.beginPath(); hg.arc(x, y, 6, 0, 7); hg.fill();
  }
  const gb = g.createLinearGradient(0, S - 60, 0, S);
  gb.addColorStop(0, 'rgba(80,72,60,0)'); gb.addColorStop(1, 'rgba(80,72,60,.4)');
  g.fillStyle = gb; g.fillRect(0, S - 60, S, 60);
  return { map: tex(c, TILE), normalMap: normalFromHeight(hc, TILE, 2) };
}

/** crate planks: one face = full texture (BoxGeometry 0..1 UVs), 4 horizontal boards */
export function wood(): PBR {
  const r = mulberry32(51), S = 512;
  const [c, g] = canvas(S), [hc, hg] = canvas(S);
  hg.fillStyle = '#909090'; hg.fillRect(0, 0, S, S);
  for (let p = 0; p < 4; p++) {
    const y0 = p * 128, v = Math.floor(range(r, -14, 14));
    g.fillStyle = `rgb(${196 + v},${160 + v},${112 + v})`; g.fillRect(0, y0, S, 128);
    for (let k = 0; k < 22; k++) { // grain
      const yy = y0 + r() * 128, amp = range(r, 1, 5), ph = r() * 6;
      g.strokeStyle = `rgba(110,74,40,${range(r, 0.15, 0.4)})`; g.lineWidth = range(r, 0.6, 1.8); g.beginPath();
      for (let x = 0; x <= S; x += 16) g.lineTo(x, yy + Math.sin(x / 60 + ph) * amp);
      g.stroke();
    }
    if (r() < 0.7) { const kx = r() * S, ky = y0 + 30 + r() * 68; blot(g, kx, ky, 9, 'rgba(90,55,25,A)', 0.8); }
    g.fillStyle = '#4a3420'; g.fillRect(0, y0, S, 3); hg.fillStyle = '#202020'; hg.fillRect(0, y0, S, 4);
    for (const nx of [26, S - 26]) for (const ny of [y0 + 40, y0 + 88]) { g.fillStyle = '#3b3b3b'; g.fillRect(nx - 2, ny - 2, 4, 4); }
  }
  specks(g, r, 5000, 1.4, ['#6b4a2a', '#e0c49a'], 0.3);
  return { map: tex(c, 1), normalMap: normalFromHeight(hc, 1, 2) };
}

/** worn-paint alpha mask for road markings (white = paint present). 512px = 2 m */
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
  'NORVA', 'KESTREL', 'ALTAMAR', 'TRIDENT LINE',
  'NRVU 418226 4', 'KSTU 730915 2', 'ALMU 552104 7', 'TRDU 906331 0',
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
