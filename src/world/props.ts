// Geometry helpers + prop builders. All dimensions in metres, real-world proportions.
import * as THREE from 'three';
import { Batcher } from './batch';
import { Mats } from './materials';
import { CollisionWorld } from '../physics/collision';
import { Rng, range } from '../core/rng';
import { ATLAS, atlasUV } from './textures';

export type Kit = { b: Batcher; m: Mats; col: CollisionWorld; rng: Rng };
export type Label = (typeof ATLAS)[number];
const ONE = new THREE.Vector3(1, 1, 1);
const PI = Math.PI;

/** local transform: translate, then yaw (Y), pitch (X), roll (Z) */
export function M(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), ONE);
}
export const mul = (P: THREE.Matrix4, L: THREE.Matrix4) => P.clone().multiply(L);

const cache = new Map<string, THREE.BufferGeometry>();
const f3 = (n: number) => n.toFixed(3);
function cached(key: string, mk: () => THREE.BufferGeometry) {
  let g = cache.get(key);
  if (!g) { g = mk(); cache.set(key, g); }
  return g;
}

/** box with UVs in metres on every face */
export function box(sx: number, sy: number, sz: number) {
  return cached(`b${f3(sx)},${f3(sy)},${f3(sz)}`, () => {
    const g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv;
    const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); }
    return g;
  });
}
/** box with 0..1 UVs per face (one texture per face, e.g. crate boards) */
export const box01 = (sx: number, sy: number, sz: number) => cached(`u${f3(sx)},${f3(sy)},${f3(sz)}`, () => new THREE.BoxGeometry(sx, sy, sz));
/** Y-axis cylinder with metre UVs on the side */
export function cyl(r0: number, r1: number, h: number, seg = 16, open = false) {
  return cached(`c${f3(r0)},${f3(r1)},${f3(h)},${seg},${open}`, () => {
    const g = new THREE.CylinderGeometry(r0, r1, h, seg, 1, open), uv = g.attributes.uv;
    const side = (seg + 1) * 2, circ = PI * (r0 + r1);
    for (let i = 0; i < side; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
    return g;
  });
}
/** trapezoidal corrugated sheet facing +Z: width `len` along X (centred), height `h` along +Y from 0, ribs out to +depth */
export function corrugated(len: number, h: number, pitch = 0.278, depth = 0.036) {
  return cached(`k${f3(len)},${f3(h)},${pitch},${depth}`, () => {
    const n = Math.max(1, Math.round(len / pitch)), p = len / n, fl = p * 0.26, sl = p * 0.24;
    const prof: [number, number][] = [];
    for (let i = 0; i < n; i++) { const u = -len / 2 + i * p; prof.push([u, 0], [u + fl, 0], [u + fl + sl, depth], [u + p - sl, depth]); }
    prof.push([len / 2, 0]);
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i < prof.length - 1; i++) {
      const [u0, d0] = prof[i], [u1, d1] = prof[i + 1];
      const tu = u1 - u0, td = d1 - d0, l = Math.hypot(tu, td), nx = -td / l, nz = tu / l, b = pos.length / 3;
      pos.push(u0, 0, d0, u1, 0, d1, u1, h, d1, u0, h, d0);
      for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
      uv.push(u0, 0, u1, 0, u1, h, u0, h);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  });
}
/** quad facing +Z with an explicit UV rect */
export function quad(w: number, h: number, uv: [number, number, number, number] = [0, 0, 1, 1]) {
  return cached(`q${f3(w)},${f3(h)},${uv.join(',')}`, () => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]));
    return g;
  });
}
/** stencil text decal (quad facing +Z in P's frame) */
export function stencil(k: Kit, P: THREE.Matrix4, w: number, label: Label, color: THREE.ColorRepresentation = 0xffffff) {
  k.b.add(quad(w, w / 4, atlasUV(label)), k.m.stencil, P, color);
}
/** collider for a footprint rotated by yaw (conservative AABB) */
export function footprint(k: Kit, x: number, z: number, sx: number, sz: number, y0: number, h: number, yaw: number, tag: string) {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  return k.col.addBox(x, y0, z, c * sx + s * sz, h, s * sx + c * sz, tag);
}
const shade = (c: THREE.ColorRepresentation, f: number) => new THREE.Color(c).multiplyScalar(f);

// ---------------------------------------------------------------- ISO shipping container
export const CW = 2.438, CH = 2.591;
export const clen = (ft: 20 | 40) => (ft === 40 ? 12.192 : 6.058);

/** in-service container paint: the map's saturated "brand" colours knocked back to sun-faded, grimy values
 *  (≈ −10 % saturation, −8 % value: sun-faded but still alive; matches photo refs of working yards rather than new boxes) */
export function faded(c: THREE.ColorRepresentation) {
  const col = new THREE.Color(c), hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  return col.setHSL(hsl.h, Math.min(1, hsl.s * 0.9), hsl.l * 0.92);
}

function containerBody(k: Kit, P: THREE.Matrix4, L: number, color: number, brand: number) {
  const p = k.m.container, base = faded(color), frame = base.clone().multiplyScalar(0.72), steel = 0x3a3836;
  const y0 = P.elements[13]; // base height: the weathering shader measures rails/grime/streaks from here
  const add = (g: THREE.BufferGeometry, l: THREE.Matrix4, c: THREE.ColorRepresentation) => k.b.add(g, p, mul(P, l), c, y0);
  const hw = CW / 2, hl = L / 2, post = 0.16, ph = CH - 0.35, py = 0.22;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(box(post, CH - 0.24, post), M(sx * (hl - post / 2), CH / 2, sz * (hw - post / 2)), frame);
    for (const y of [0.059, CH - 0.059]) add(box(0.178, 0.118, 0.162), M(sx * (hl - 0.089), y, sz * (hw - 0.081)), steel);
  }
  for (const sz of [-1, 1]) {
    add(box(L - 0.36, 0.2, 0.12), M(0, 0.12, sz * (hw - 0.06)), frame);
    add(box(L - 0.36, 0.13, 0.1), M(0, CH - 0.065, sz * (hw - 0.05)), frame);
  }
  for (const sx of [-1, 1]) {
    add(box(0.12, 0.22, CW - 0.33), M(sx * (hl - 0.06), 0.13, 0), frame);
    add(box(0.1, 0.13, CW - 0.33), M(sx * (hl - 0.05), CH - 0.065, 0), frame);
  }
  // corrugated long sides + closed end
  add(corrugated(L - 2 * post, ph), M(0, py, hw - 0.055), base);
  add(corrugated(L - 2 * post, ph), M(0, py, -(hw - 0.055), PI), base);
  add(corrugated(CW - 2 * post, ph, 0.25), M(-(hl - 0.055), py, 0, -PI / 2), base);
  // door end: two vertically corrugated leaves (like the sides), 4 lock rods, cam keepers, handles, hinges
  const dw = (CW - 2 * post) / 2;
  for (const side of [-1, 1]) {
    const zc = side * dw / 2;
    add(corrugated(dw - 0.02, ph, 0.25), M(hl - 0.055, py, zc, PI / 2), base);
    add(box(0.03, ph, dw - 0.01), M(hl - 0.07, py + ph / 2, zc), frame); // backing so no daylight shows between ribs
    for (const rz of [zc - dw * 0.25, zc + dw * 0.25]) {
      add(cyl(0.017, 0.017, ph + 0.06, 6), M(hl + 0.012, py + ph / 2, rz), steel);
      for (const gy of [0.55, 1.45, 2.15]) add(box(0.04, 0.05, 0.07), M(hl, gy, rz), steel);
      for (const gy of [py + 0.04, CH - 0.17]) add(box(0.03, 0.06, 0.09), M(hl + 0.005, gy, rz), steel);
      add(box(0.03, 0.34, 0.045), M(hl + 0.036, 1.2, rz + 0.075), steel);
    }
    for (const hy of [0.5, 1.1, 1.7, 2.25]) add(cyl(0.024, 0.024, 0.1, 6), M(hl - 0.02, hy, side * (hw - post - 0.012)), steel);
  }
  add(box(0.05, ph, 0.03), M(hl - 0.02, py + ph / 2, 0), frame); // centre meeting stile where the two leaves close
  // forklift pockets in both bottom side rails + closed-end cross rail
  for (const sz of [-1, 1]) for (const fx of [-1.05, 1.05]) add(box(0.36, 0.1, 0.03), M(fx, 0.12, sz * (hw - 0.002)), steel);
  // roof sheet with transverse ribs at 0.45 m and two longitudinal ridges, so the top reads as pressed steel rather than a slab
  add(box(L - 0.32, 0.03, CW - 0.2), M(0, CH - 0.045, 0), base);
  for (let u = -hl + 0.4; u < hl - 0.3; u += 0.45) add(box(0.09, 0.022, CW - 0.22), M(u, CH - 0.02, 0), base);
  for (const sz of [-0.45, 0.45]) add(box(L - 0.5, 0.03, 0.07), M(0, CH - 0.02, sz), frame);
  // livery + door code
  const brandLabel = ATLAS[brand % 4] as Label, code = ATLAS[4 + (brand % 4)] as Label;
  const lw = L > 7 ? 4.4 : 2.7, zo = hw - 0.015;
  const ink = 0xb9b5ac; // weathered off-white stencil paint
  stencil(k, mul(P, M(0, 1.5, zo)), lw, brandLabel, ink);
  stencil(k, mul(P, M(0, 1.5, -zo, PI)), lw, brandLabel, ink);
  stencil(k, mul(P, M(hl - 0.028, CH - 0.42, -dw / 2, PI / 2)), 0.92, code, ink);
  // closed end: serial code + small brand, readable from outside (yaw -90° faces -X)
  stencil(k, mul(P, M(-(hl - 0.02), CH - 0.42, hw * 0.45, -PI / 2)), 0.92, code, ink);
  stencil(k, mul(P, M(-(hl - 0.02), 1.2, 0, -PI / 2)), 1.5, brandLabel, ink);
}

/** a stack of `levels` containers; yaw 0 = length along X. Returns the collider footprint. */
export function containerStack(k: Kit, x: number, z: number, yaw: number, ft: 20 | 40, levels: number, colors: number[], brand: number, y0 = 0) {
  const L = clen(ft);
  for (let lv = 0; lv < levels; lv++) {
    const j = lv ? 1 : 0;
    const P = M(x + j * range(k.rng, -0.05, 0.05), y0 + lv * CH, z + j * range(k.rng, -0.05, 0.05), yaw + j * range(k.rng, -0.008, 0.008));
    containerBody(k, P, L, colors[lv % colors.length], brand + lv);
  }
  return footprint(k, x, z, L + 0.08, CW + 0.08, y0, levels * CH, yaw, 'container');
}

// ---------------------------------------------------------------- crates, pallets
/** framed wooden crate (sx × sy × sz): plank body, corner posts, edge rails, mid battens + brace on every side face, X battens on top, stencil on all four sides */
export function crate(k: Kit, x: number, z: number, sx: number, sy: number, sz: number, yaw = 0, y0 = 0) {
  const P = M(x, y0, z, yaw), w = k.m.wood;
  const tint = shade(0xffffff, range(k.rng, 0.8, 1.0)), fr = shade(tint, 0.78), cap = shade(0x8a8a86, 1);
  const add = (g: THREE.BufferGeometry, l: THREE.Matrix4, c: THREE.Color) => k.b.add(g, w, mul(P, l), c);
  const t = 0.075, e = 0.012;
  add(box(sx - 0.04, sy - 0.04, sz - 0.04), M(0, sy / 2, 0), tint);
  for (const a of [-1, 1]) for (const c of [-1, 1]) {
    add(box(t, sy, t), M(a * (sx / 2 - t / 2), sy / 2, c * (sz / 2 - t / 2)), fr);
    add(box(sx - 2 * t, t, t), M(0, c > 0 ? sy - t / 2 : t / 2, a * (sz / 2 - t / 2)), fr);
    add(box(t, t, sz - 2 * t), M(a * (sx / 2 - t / 2), c > 0 ? sy - t / 2 : t / 2, 0), fr);
  }
  // ±Z faces: diagonal brace; ±X faces: horizontal mid batten + short diagonals; top: two crossing battens
  const diag = Math.atan2(sy - 2 * t, sx - 2 * t), dl = Math.hypot(sx - 2 * t, sy - 2 * t);
  for (const c of [-1, 1]) add(box(dl, 0.08, 0.025), M(0, sy / 2, c * (sz / 2 - 0.008), 0, 0, c * diag), fr);
  const diagX = Math.atan2(sy - 2 * t, sz - 2 * t), dlx = Math.hypot(sz - 2 * t, sy - 2 * t);
  for (const a of [-1, 1]) {
    add(box(0.03, 0.08, sz - 2 * t), M(a * (sx / 2 - 0.008), sy / 2, 0), fr);
    add(box(0.025, 0.08, dlx), M(a * (sx / 2 - 0.008), sy / 2, 0, 0, a * diagX, 0), fr);
  }
  add(box(sx - 2 * t, 0.03, 0.09), M(0, sy - 0.015, 0), fr); add(box(0.09, 0.03, sz - 2 * t), M(0, sy - 0.015, 0), fr);
  // steel corner brackets (top four corners) + stencil on all four sides, mirrored-safe (each faces outward)
  for (const a of [-1, 1]) for (const c of [-1, 1]) add(box(t + 0.012, 0.012, t + 0.012), M(a * (sx / 2 - t / 2), sy + 0.004, c * (sz / 2 - t / 2)), cap);
  const lab = (ATLAS[8 + Math.floor(range(k.rng, 0, 12))]) as Label, sw = Math.min(0.62, 0.5 * Math.min(sx, sz));
  const ink = 0x1b1a18, hy = sy - Math.min(0.21, sy * 0.18);
  stencil(k, mul(P, M(sx * 0.12, hy, sz / 2 + e)), sw, lab, ink);
  stencil(k, mul(P, M(-sx * 0.12, hy, -(sz / 2 + e), PI)), sw, lab, ink);
  stencil(k, mul(P, M(sx / 2 + e, hy, -sz * 0.12, PI / 2)), sw, 'CARGO', ink);
  stencil(k, mul(P, M(-(sx / 2 + e), hy, sz * 0.12, -PI / 2)), sw, 'CARGO', ink);
  footprint(k, x, z, sx, sz, y0, sy, yaw, 'crate');
}
/** EUR pallet 1.2 × 0.144 × 0.8 (visual only — below step height) */
export function pallet(k: Kit, P: THREE.Matrix4) {
  const w = k.m.wood, c = shade(0xffffff, range(k.rng, 0.62, 0.8));
  for (let i = 0; i < 5; i++) k.b.add(box(1.2, 0.022, 0.1), w, mul(P, M(0, 0.133, -0.35 + i * 0.175)), c);
  for (const bx of [-0.55, 0, 0.55]) for (const bz of [-0.35, 0, 0.35]) k.b.add(box(0.1, 0.078, 0.1), w, mul(P, M(bx, 0.083, bz)), c);
  for (const bx of [-0.55, 0, 0.55]) k.b.add(box(0.1, 0.022, 0.8), w, mul(P, M(bx, 0.033, 0)), c);
  for (const bz of [-0.35, 0, 0.35]) k.b.add(box(1.2, 0.022, 0.1), w, mul(P, M(0, 0.011, bz)), c);
}

/** one filled sandbag (pillow): 0.62 × 0.21 × 0.4, pinched at the tied ends, UVs in metres so the hessian weave keeps its scale */
export function sandbagGeo() {
  return cached('sandbag', () => {
    const W = 0.62, H = 0.21, D = 0.4, g = new THREE.BoxGeometry(W, H, D, 8, 3, 5), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const nx = p.getX(i) / (W / 2), ny = p.getY(i) / (H / 2), nz = p.getZ(i) / (D / 2);
      const belly = 1 - 0.5 * (nx * nx * 0.45 + nz * nz * 0.55), pinch = 1 - 0.38 * Math.pow(Math.abs(nx), 4);
      p.setXYZ(i, nx * W / 2 * (1 - 0.1 * nz * nz), ny * H / 2 * belly * pinch + 0.012 * Math.sin(nx * 5 + nz * 3), nz * D / 2 * pinch * (1 - 0.06 * nx * nx));
    }
    const dims = [[D, H], [D, H], [W, D], [W, D], [W, H], [W, H]], per = uv.count / 6;
    for (let f = 0; f < 6; f++) for (let i = 0; i < per; i++) { const q = f * per + i; uv.setXY(q, uv.getX(q) * dims[f][0], uv.getY(q) * dims[f][1]); }
    g.computeVertexNormals();
    return g;
  });
}

// ---------------------------------------------------------------- barriers, bollards, cones, poles
let jerseyGeo: THREE.BufferGeometry | null = null;
/** New-Jersey concrete barrier: 0.61 base, 0.81 tall, 3.0 long (length along local Z) */
export function jersey(k: Kit, x: number, z: number, yaw: number, tint = 0xffffff) {
  if (!jerseyGeo) {
    const s = new THREE.Shape();
    s.moveTo(-0.305, 0); s.lineTo(0.305, 0); s.lineTo(0.305, 0.076); s.lineTo(0.165, 0.33); s.lineTo(0.075, 0.81);
    s.lineTo(-0.075, 0.81); s.lineTo(-0.165, 0.33); s.lineTo(-0.305, 0.076); s.closePath();
    jerseyGeo = new THREE.ExtrudeGeometry(s, { depth: 3.0, bevelEnabled: false });
    jerseyGeo.translate(0, 0, -1.5);
  }
  const P = M(x, 0, z, yaw);
  k.b.add(jerseyGeo, k.m.slab, P, shade(tint, range(k.rng, 0.86, 1.0)));
  // expansion joints at both ends, base chip, and a stencilled unit number on both slopes (tilted to the 10° upper face)
  for (const ez of [-1.498, 1.498]) k.b.add(box(0.5, 0.78, 0.01), k.m.joint, mul(P, M(0, 0.4, ez)), 0x1e1c1a);
  const no = ATLAS[26 + Math.floor(range(k.rng, 0, 3))] as Label;
  k.b.add(quad(0.7, 0.175, atlasUV(no)), k.m.stencil, mul(P, M(0.123, 0.6, 0, PI / 2, -0.186)), 0xe6e2d6);
  k.b.add(quad(0.7, 0.175, atlasUV(no)), k.m.stencil, mul(P, M(-0.123, 0.6, 0, -PI / 2, -0.186)), 0xe6e2d6);
  for (const lz of [-1.1, 1.1]) k.b.add(box(0.12, 0.05, 0.2), k.m.metal, M(x, 0.83, z, yaw).multiply(M(0, 0, lz)), 0x55524e);
  footprint(k, x, z, 0.61, 3.0, 0, 0.81, yaw, 'barrier');
}
export function bollard(k: Kit, x: number, z: number) {
  k.b.add(cyl(0.11, 0.11, 1.0, 14), k.m.paint, M(x, 0.5, z), 0xe2b01a);
  for (const y of [0.62, 0.8]) k.b.add(cyl(0.113, 0.113, 0.07, 14), k.m.paint, M(x, y, z), 0x1c1c1c);
  k.b.add(new THREE.SphereGeometry(0.11, 14, 6, 0, PI * 2, 0, PI / 2), k.m.paint, M(x, 1.0, z), 0xe2b01a);
  k.b.add(cyl(0.2, 0.22, 0.06, 14), k.m.concrete, M(x, 0.03, z), 0xbbbbbb);
  k.col.addCyl(x, z, 0.13, 0, 1.1, 'bollard');
}
export function cone(k: Kit, x: number, z: number) {
  k.b.add(cyl(0.03, 0.16, 0.68, 14, true), k.m.paint, M(x, 0.37, z), 0xf05a14);
  k.b.add(cyl(0.085, 0.115, 0.12, 14, true), k.m.paint, M(x, 0.4, z), 0xf2f2f2);
  k.b.add(box(0.4, 0.03, 0.4), k.m.rubber, M(x, 0.015, z, range(k.rng, 0, PI)));
}
/** 9 m galvanised yard light, arm towards local +Z */
export function lightPole(k: Kit, x: number, z: number, yaw: number) {
  const P = M(x, 0, z, yaw), g = 0x9a9c9e;
  k.b.add(cyl(0.36, 0.4, 0.5, 16), k.m.concrete, mul(P, M(0, 0.25, 0)), 0xb5b2aa);
  k.b.add(box(0.42, 0.04, 0.42), k.m.metal, mul(P, M(0, 0.52, 0)), g);
  for (const a of [-1, 1]) for (const c of [-1, 1]) k.b.add(cyl(0.02, 0.02, 0.1, 6), k.m.metal, mul(P, M(a * 0.16, 0.58, c * 0.16)), 0x777777);
  k.b.add(cyl(0.075, 0.13, 8.5, 12), k.m.metal, mul(P, M(0, 0.54 + 4.25, 0)), g);
  k.b.add(cyl(0.05, 0.05, 1.6, 8), k.m.metal, mul(P, M(0, 8.85, 0.75, 0, PI / 2 - 0.12)), g);
  k.b.add(box(0.52, 0.16, 0.85), k.m.metal, mul(P, M(0, 8.9, 1.65)), 0x6c6f72);
  k.b.add(box(0.44, 0.02, 0.72), k.m.lamp, mul(P, M(0, 8.81, 1.65)));
  k.col.addCyl(x, z, 0.38, 0, 9, 'pole');
}

// ---------------------------------------------------------------- storage tank
/** caged ladder in P's frame (wall at z=0, climbing +Y, outward +Z) */
export function ladder(k: Kit, P: THREE.Matrix4, top: number, cageFrom = 2.4) {
  const g = 0x8d8f91, m = k.m.metal;
  for (const sx of [-0.22, 0.22]) {
    k.b.add(box(0.06, top, 0.02), m, mul(P, M(sx, top / 2, 0.2)), g);
    for (let y = 1; y < top; y += 2) k.b.add(box(0.04, 0.04, 0.2), m, mul(P, M(sx, y, 0.1)), g);
  }
  for (let y = 0.3; y < top - 0.1; y += 0.3) k.b.add(cyl(0.013, 0.013, 0.44, 5), m, mul(P, M(0, y, 0.2, 0, 0, PI / 2)), g);
  if (top <= cageFrom) return;
  for (let y = cageFrom; y <= top; y += 0.9) k.b.add(new THREE.TorusGeometry(0.36, 0.014, 3, 12, PI), m, mul(P, M(0, y, 0.2, 0, PI / 2)), g);
  for (let i = 0; i <= 4; i++) {
    const a = (i * PI) / 4;
    k.b.add(box(0.03, top - cageFrom, 0.01), m, mul(P, M(Math.cos(a) * 0.36, (top + cageFrom) / 2, 0.2 + Math.sin(a) * 0.36, -a + PI / 2)), g);
  }
}
export function tank(k: Kit, x: number, z: number, r: number, h: number, color: number, label: Label, ladderAngle: number) {
  const P = M(x, 0, z), base = new THREE.Color(color), steel = 0x8d8f91;
  const add = (g: THREE.BufferGeometry, l: THREE.Matrix4, c: THREE.ColorRepresentation, mat: THREE.Material = k.m.paint) => k.b.add(g, mat, mul(P, l), c);
  add(cyl(r + 0.4, r + 0.5, 0.3, 40), M(0, 0.15, 0), 0xb0aca4, k.m.concrete);
  add(cyl(r, r, h, 56, true), M(0, 0.3 + h / 2, 0), base);
  for (let y = 1.6; y < h; y += 1.8) add(cyl(r + 0.045, r + 0.045, 0.07, 56), M(0, 0.3 + y, 0), shade(color, 0.86));
  add(cyl(r + 0.06, r + 0.06, 0.14, 56), M(0, 0.3 + h - 0.07, 0), shade(color, 0.8));
  const hr = 0.7, Rs = (r * r + hr * hr) / (2 * hr), th = Math.asin(r / Rs);
  add(new THREE.SphereGeometry(Rs, 56, 6, 0, PI * 2, 0, th), M(0, 0.3 + h - (Rs - hr), 0), base);
  const top = 0.3 + h;
  add(new THREE.TorusGeometry(r - 0.12, 0.022, 4, 56), M(0, top + 1.0, 0, 0, PI / 2), steel, k.m.metal);
  add(new THREE.TorusGeometry(r - 0.12, 0.018, 4, 56), M(0, top + 0.5, 0, 0, PI / 2), steel, k.m.metal);
  for (let a = 0; a < PI * 2; a += PI / 10) add(cyl(0.022, 0.022, 1.0, 4), M(Math.sin(a) * (r - 0.12), top + 0.5, Math.cos(a) * (r - 0.12)), steel, k.m.metal);
  ladder(k, mul(P, M(Math.sin(ladderAngle) * (r + 0.02), 0, Math.cos(ladderAngle) * (r + 0.02), ladderAngle)), top + 1.0);
  const ma = ladderAngle + 1.3;
  add(cyl(0.34, 0.34, 0.36, 18), M(Math.sin(ma) * (r + 0.16), 1.1, Math.cos(ma) * (r + 0.16), ma, PI / 2), shade(color, 0.9));
  add(cyl(0.42, 0.42, 0.05, 18), M(Math.sin(ma) * (r + 0.34), 1.1, Math.cos(ma) * (r + 0.34), ma, PI / 2), steel, k.m.metal);
  const la = ladderAngle - 0.55;
  stencil(k, mul(P, M(Math.sin(la) * (r + 0.045), 4.6, Math.cos(la) * (r + 0.045), la)), 1.0, label, 0x2a2a2a);
  k.col.addCyl(x, z, r + 0.5, 0, top + 1.2, 'tank');
}
