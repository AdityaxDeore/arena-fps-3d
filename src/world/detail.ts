// v7 surface detail: nothing on the map is a bare textured slab. Everything here is merged into the shared static batches
// (no extra draw calls beyond one per material), visual only unless a collider is added by the caller.
// Local wall frame: u along the wall (right when facing it from outside), y up, n out of the wall (+n towards the viewer).
import * as THREE from 'three';
import * as P from './props';
import type { Label } from './props';

const PI = Math.PI;
export type Frame = { x: number; z: number; yaw: number };
/** outward frames of the four faces of a box centred at (cx, cz) with half-extents (hx, hz): N = −z, S = +z, W = −x, E = +x */
export function faces(cx: number, cz: number, hx: number, hz: number) {
  return {
    N: { x: cx, z: cz - hz, yaw: PI, len: 2 * hx }, S: { x: cx, z: cz + hz, yaw: 0, len: 2 * hx },
    W: { x: cx - hx, z: cz, yaw: -PI / 2, len: 2 * hz }, E: { x: cx + hx, z: cz, yaw: PI / 2, len: 2 * hz },
  };
}

export function painter(k: P.Kit, f: Frame) {
  const base = P.M(f.x, 0, f.z, f.yaw), m = k.m;
  /** box centred at local (u, y, n) of size (w, h, d) */
  const box = (u: number, y: number, n: number, w: number, h: number, d: number, mat: THREE.Material, c: THREE.ColorRepresentation) =>
    k.b.add(P.box(w, h, d), mat, P.mul(base, P.M(u, y, n)), c);
  /** Y-axis cylinder rotated to run along local u (axis 'u'), local y ('y') or the outward normal ('n') */
  const rod = (axis: 'u' | 'y' | 'n', u: number, y: number, n: number, r: number, len: number, mat: THREE.Material, c: THREE.ColorRepresentation) => {
    const rot = axis === 'u' ? P.M(0, 0, 0, 0, 0, PI / 2) : axis === 'n' ? P.M(0, 0, 0, 0, PI / 2, 0) : new THREE.Matrix4();
    k.b.add(P.cyl(r, r, len, 8), mat, P.mul(P.mul(base, P.M(u, y, n)), rot), c);
  };
  const text = (u: number, y: number, n: number, w: number, label: Label, c: THREE.ColorRepresentation) => P.stencil(k, P.mul(base, P.M(u, y, n)), w, label, c);
  return { box, rod, text, m, base, k };
}
type Paint = ReturnType<typeof painter>;

/** window: frame, glass, mullion, projecting sill. `side` +1 outside (n > 0), −1 inside (mirrored towards the hall) */
export function windowUnit(p: Paint, u: number, y: number, w: number, h: number, n0: number, side = 1, frame: THREE.ColorRepresentation = 0x3c424a) {
  const m = p.m, d = side;
  p.box(u, y, n0 + d * 0.03, w + 0.16, h + 0.16, 0.06, m.paint, frame);
  p.box(u, y, n0 + d * 0.065, w, h, 0.03, m.glass, 0xffffff);
  p.box(u, y, n0 + d * 0.085, 0.05, h, 0.04, m.paint, frame);
  p.box(u, y, n0 + d * 0.085, w, 0.05, 0.04, m.paint, frame);
  p.box(u, y - h / 2 - 0.1, n0 + d * 0.08, w + 0.3, 0.06, 0.16, m.slab, 0xb4b0a8);
  p.box(u, y + h / 2 + 0.1, n0 + d * 0.05, w + 0.24, 0.05, 0.1, m.slab, 0xa8a49c);
}
/** louvred vent: dark backing + angled slats */
export function louvre(p: Paint, u: number, y: number, w: number, h: number, n0: number) {
  const m = p.m;
  p.box(u, y, n0 + 0.03, w + 0.12, h + 0.12, 0.06, m.paint, 0x3a3f46);
  p.box(u, y, n0 + 0.062, w, h, 0.02, m.rubber, 0x101010);
  for (let i = 0; i < Math.floor(h / 0.12); i++) {
    const yy = y - h / 2 + 0.08 + i * 0.12;
    p.k.b.add(P.box(w, 0.03, 0.1), m.paint, P.mul(P.mul(p.base, P.M(u, yy, n0 + 0.1)), P.M(0, 0, 0, 0, 0.55)), 0x5a6068);
  }
}
/** wall-mounted split AC head + drain line + conduit stub */
export function splitAC(p: Paint, u: number, y: number, n0: number) {
  const m = p.m;
  p.box(u, y, n0 + 0.14, 0.96, 0.3, 0.26, m.plaster, 0xe6e4de);
  p.box(u, y - 0.1, n0 + 0.275, 0.84, 0.05, 0.02, m.rubber, 0x15171a);
  for (let i = 0; i < 3; i++) p.box(u, y + 0.07 - i * 0.045, n0 + 0.268, 0.84, 0.012, 0.008, m.paint, 0x9a9c9e);
  p.rod('y', u + 0.4, y - 0.62, n0 + 0.06, 0.012, 0.9, m.metal, 0x777777);
  p.rod('n', u + 0.4, y - 0.3, n0 + 0.02, 0.014, 0.1, m.metal, 0x777777);
}
/** rainwater downpipe from head to a splash block, with clips */
export function downpipe(p: Paint, u: number, top: number, bottom: number, n0: number) {
  const m = p.m, c = 0x8e9296, len = top - bottom;
  p.rod('y', u, bottom + len / 2, n0 + 0.07, 0.05, len, m.metal, c);
  for (let y = bottom + 0.6; y < top - 0.2; y += 1.6) p.box(u, y, n0 + 0.045, 0.12, 0.05, 0.05, m.metal, 0x6a6c70);
  p.box(u, top + 0.05, n0 + 0.14, 0.28, 0.34, 0.26, m.metal, 0x777b80);
  p.box(u, bottom - 0.02, n0 + 0.14, 0.34, 0.06, 0.34, m.slab, 0x9c9890);
}
/** conduit run with saddle clips, junction box and a drop */
export function conduit(p: Paint, u0: number, u1: number, y: number, n0: number, dropTo = 1.3) {
  const m = p.m, len = Math.abs(u1 - u0), mid = (u0 + u1) / 2;
  p.rod('u', mid, y, n0 + 0.03, 0.022, len, m.metal, 0x5d6166);
  for (let u = Math.min(u0, u1) + 0.4; u < Math.max(u0, u1); u += 0.8) p.box(u, y, n0 + 0.012, 0.04, 0.07, 0.014, m.metal, 0x8a8c90);
  p.rod('y', u1, (y + dropTo) / 2, n0 + 0.03, 0.022, y - dropTo, m.metal, 0x5d6166);
  p.box(u1, dropTo - 0.16, n0 + 0.07, 0.26, 0.32, 0.12, m.paint, 0x6f7479);
  p.box(u1, dropTo - 0.02, n0 + 0.135, 0.18, 0.02, 0.01, m.paint, 0xd9a800);
}
/** roller-shutter door dressing for an opening of half-width hw, height dh: guide rails, coil box above, slat lip hanging into the opening */
export function rollerDoor(p: Paint, hw: number, dh: number, n0: number, accent: THREE.ColorRepresentation) {
  const m = p.m;
  for (const e of [-1, 1]) {
    p.box(e * (hw + 0.1), dh / 2, n0 + 0.04, 0.12, dh, 0.1, m.paint, 0x4a525a);
    p.box(e * (hw - 0.02), dh / 2, n0 + 0.02, 0.04, dh, 0.14, m.metal, 0x2a2c2e);
    for (let y = 0.3; y < dh; y += 0.9) p.box(e * (hw + 0.1), y, n0 + 0.1, 0.2, 0.08, 0.04, m.paint, 0x2f353b);
  }
  p.rod('u', 0, dh + 0.62, n0 + 0.3, 0.2, 2 * hw + 0.3, m.metal, 0x6c7076);
  p.box(0, dh + 0.62, n0 + 0.14, 2 * hw + 0.34, 0.5, 0.08, m.paint, 0x4a525a);
  for (let i = 0; i < 4; i++) p.box(0, dh - 0.05 - i * 0.075, n0 - 0.02, 2 * hw - 0.06, 0.06, 0.03, m.metal, i % 2 ? 0x7e8286 : 0x92969a);
  p.box(0, dh + 0.14, n0 + 0.1, 2 * hw, 0.08, 0.06, m.paint, accent);
}

/** ribbed + louvred mushroom roof vent */
export function roofVent(k: P.Kit, x: number, y: number, z: number) {
  k.b.add(P.cyl(0.26, 0.26, 0.5, 14), k.m.metal, P.M(x, y + 0.25, z), 0x8f9296);
  k.b.add(new THREE.ConeGeometry(0.42, 0.2, 14), k.m.paint, P.M(x, y + 0.6, z), 0x6a6e74);
  for (let i = 0; i < 4; i++) k.b.add(P.cyl(0.272, 0.272, 0.025, 14), k.m.metal, P.M(x, y + 0.1 + i * 0.1, z), 0x5d6166);
  k.b.add(P.box(0.7, 0.05, 0.7), k.m.slab, P.M(x, y + 0.025, z), 0x9c9890);
}
/** low skylight curb with glazed lid and cross bars (visual only, 0.16 m high) */
export function skylight(k: P.Kit, x: number, y: number, z: number, w: number, d: number) {
  const m = k.m;
  k.b.add(P.box(w + 0.2, 0.16, d + 0.2), m.slab, P.M(x, y + 0.08, z), 0xaaa69e);
  k.b.add(P.box(w, 0.05, d), m.skylight, P.M(x, y + 0.17, z));
  for (let i = 1; i < 4; i++) k.b.add(P.box(0.05, 0.07, d + 0.02), m.paint, P.M(x - w / 2 + i * w / 4, y + 0.19, z), 0x3c424a);
  k.b.add(P.box(w + 0.02, 0.07, 0.05), m.paint, P.M(x, y + 0.19, z), 0x3c424a);
}

// ------------------------------------------------------------------------------------------------ warehouse shell
/** every exterior + interior face of the 24 × 16 hall: seams, folds, clerestory, louvres, roller doors, signs, services, trim */
export function warehouseShell(k: P.Kit, o: { HX: number; HZ: number; HH: number; WT: number; DH: number; DW: number; blue: number; red: number }) {
  const { HX, HZ, HH, WT, DH, DW } = o, m = k.m, F = faces(0, 0, HX + WT / 2, HZ + WT / 2);
  const seam = 0x8e9296, trim = 0x4e5a66;
  for (const key of ['N', 'S', 'W', 'E'] as const) {
    const f = F[key], L = f.len, long = key === 'N' || key === 'S', p = painter(k, f);
    const inner = painter(k, { x: f.x, z: f.z, yaw: f.yaw + PI });
    const accent = key === 'N' || key === 'W' ? o.blue : o.red;
    // ---- outside: vertical panel seams every 1.2 m (skip door zone and the 4.8 m columns), two folds, plinth cap
    for (let u = -Math.floor((L / 2 - 0.5) / 1.2) * 1.2; u <= L / 2 - 0.4; u += 1.2) {
      if (Math.abs(u) < 1.6) continue;
      if (long && [4.8, 9.6].some(c => Math.abs(Math.abs(u) - c) < 0.32)) continue;
      p.box(u, (0.95 + 4.7) / 2, 0.016, 0.07, 4.7 - 0.95, 0.03, m.metal, seam);
      p.box(u, (6.3 + HH - 0.05) / 2, 0.016, 0.07, HH - 0.05 - 6.3, 0.03, m.metal, seam);
    }
    for (const y of [4.72, 6.38]) p.box(0, y, 0.02, L - 0.1, 0.09, 0.04, m.paint, 0x59626c);
    p.box(0, HH - 0.1, 0.04, L + 0.2, 0.22, 0.08, m.paint, trim);                  // eave / parapet-foot flashing
    p.box(0, 0.94, 0.08, L + 0.3, 0.06, 0.2, m.slab, 0xb8b4ac);                      // plinth cap
    p.box(0, 0.02, 0.1, L + 0.3, 0.04, 0.24, m.slab, 0x9c9890);                      // plinth toe
    // ---- clerestory band (outside + inside), roller door, door sign
    const wu = long ? [-7.2, -2.4, 0, 2.4, 7.2] : [-6, -3, 0, 3, 6], ww = long ? 1.9 : 2.0;
    for (const u of wu) { windowUnit(p, u, 5.55, ww, 1.2, 0, 1); windowUnit(inner, u, 5.55, ww, 1.2, WT + 0.035, 1, 0x2e343a); }
    rollerDoor(p, DW, DH, 0, accent);
    rollerDoor(inner, DW, DH, WT + 0.035, accent);
    p.text(0, 4.1, 0.03, 1.7, 'EXIT', 0x2a2a2a);
    inner.text(0, 3.95, WT + 0.05, 1.7, 'EXIT', 0xd9d4c4);
    if (long) {
      p.text(-7.2, 4.12, 0.03, 4.4, 'DOCKYARD LOGISTICS', 0x2a2a2a);
      p.text(2.4, 4.1, 0.03, 1.5, key === 'N' ? 'A01' : 'A02', 0x2a2a2a);
      p.text(-2.4, 4.1, 0.03, 1.5, key === 'N' ? 'B01' : 'B02', 0x2a2a2a);
      downpipe(p, 3.6, HH - 0.35, 0.96, 0); downpipe(p, -3.6, HH - 0.35, 0.96, 0);
      splitAC(p, key === 'N' ? -3.0 : 3.0, 2.75, 0);
      conduit(p, key === 'N' ? 1.7 : -1.7, key === 'N' ? 3.4 : -3.4, 2.05, 0, 1.15);
    } else {
      p.text(-4.6, 4.1, 0.03, 2.6, 'GATE 3', 0x2a2a2a);
      p.text(4.6, 4.1, 0.03, 1.5, key === 'W' ? 'C01' : 'C02', 0x2a2a2a);
      for (const u of [-5.4, 5.4]) louvre(p, u, 2.95, 1.2, 0.96, 0);
      downpipe(p, 7.4, HH - 0.35, 0.96, 0); downpipe(p, -7.4, HH - 0.35, 0.96, 0);
      splitAC(p, 3.4, 2.75, 0); conduit(p, -1.7, -3.4, 2.05, 0, 1.15);
    }
    // ---- inside: plaster dado + dark skirting + girt rails; roller guides/clerestory/EXIT above
    const n = WT + 0.03;
    for (const [a, b] of [[-L / 2 + 0.05, -DW - 0.05], [DW + 0.05, L / 2 - 0.05]] as const) {
      inner.box((a + b) / 2, 0.7, n + 0.02, b - a, 1.4, 0.04, m.plaster, 0xbdb9b0);
      inner.box((a + b) / 2, 0.08, n + 0.045, b - a, 0.16, 0.03, m.paint, 0x3a3f46);
      inner.box((a + b) / 2, 1.42, n + 0.045, b - a, 0.05, 0.03, m.paint, 0x3a3f46);
      for (const y of [2.6, 4.4, 6.5]) inner.box((a + b) / 2, y, n + 0.03, b - a, 0.08, 0.05, m.paint, 0x3a4048);
    }
    for (let u = -L / 2 + 1.2; u < L / 2; u += 2.4) if (Math.abs(u) > 1.6) inner.box(u, (1.5 + HH - 0.3) / 2, n + 0.012, 0.08, HH - 1.8, 0.03, m.metal, 0x5d6166);
  }
  // ---- corner trim (4) + roof purlins inside
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.b.add(P.box(0.4, HH + 0.05, 0.4), m.paint, P.M(sx * (HX + WT / 2 + 0.02), HH / 2, sz * (HZ + WT / 2 + 0.02)), trim);
    k.b.add(P.box(0.44, 0.12, 0.44), m.slab, P.M(sx * (HX + WT / 2 + 0.02), 0.06, sz * (HZ + WT / 2 + 0.02)), 0x9c9890);
  }
  for (const x of [-10.5, -7.5, -4.5, 4.5, 7.5, 10.5]) k.b.add(P.box(0.14, 0.26, 2 * HZ - 0.8), m.paint, P.M(x, HH - 0.3 - 0.15, 0), 0x3a4048);
  for (const z of [-5.2, 5.2]) k.b.add(P.box(2 * HX - 0.8, 0.2, 0.12), m.paint, P.M(0, HH - 0.3 - 0.11, z), 0x3a4048);
}

/** roof furniture that is only visual (skylights, vents) with a small collider where it stands taller than a step */
export function roofDetail(k: P.Kit, HH: number, solid: (x: number, y0: number, z: number, sx: number, sy: number, sz: number, tag: string) => void) {
  for (const sx of [-1, 1]) { skylight(k, sx * 8.2, HH, -1.0, 2.0, 1.4); skylight(k, sx * 10.5, HH, 6.6, 1.6, 1.2); }
  for (const [x, z] of [[-6.0, 6.8], [6.0, 6.8], [-11, -6.8], [11, -6.8]] as const) { roofVent(k, x, HH, z); solid(x, HH, z, 0.8, 0.5, 0.8, 'vent'); }
}

// ------------------------------------------------------------------------------------------------ spawn house
/** spawn house 8 × 10 × 4.2: windows, door frames + canopies, pilasters, plinth, gutters, roof lip + vents on all faces, interior dado.
 *  `mirror` (+1 west / −1 east) flips the front/back faces; door gap x-range is passed in world x (already mirrored) */
export function houseShell(k: P.Kit, o: { cx: number; BH: number; DH: number; team: number; mirror: number; doorX: number }) {
  const { cx, BH, DH, team, mirror } = o, m = k.m, F = faces(cx, 0, 4, 5);
  const front = mirror > 0 ? F.E : F.W, back = mirror > 0 ? F.W : F.E;
  const trim = 0x4a525a;
  const doorFrame = (p: Paint, u0: number, canopy: boolean) => {
    for (const e of [-1, 1]) p.box(u0 + e * 1.3, DH / 2, 0.05, 0.16, DH, 0.14, m.paint, trim);
    p.box(u0, DH + 0.1, 0.05, 2.76, 0.2, 0.14, m.paint, trim);
    p.box(u0, 0.03, 0.12, 2.4, 0.06, 0.3, m.slab, 0x9c9890);
    if (canopy) {
      p.box(u0, DH + 0.35, 0.55, 3.0, 0.08, 1.1, m.slab, 0xa8a49c); p.box(u0, DH + 0.42, 0.55, 3.0, 0.03, 1.1, m.roofing, 0x9a9690);
      for (const e of [-1, 1]) { p.k.b.add(P.box(0.06, 0.6, 0.06), m.paint, P.mul(p.base, P.M(u0 + e * 1.4, DH + 0.0, 0.9, 0, 0, e * 0.7)), trim); }
    }
    p.text(u0, DH + 0.7, 0.05, 1.1, 'EXIT', 0x2a2a2a);
    p.box(u0 + 1.55, 2.2, 0.12, 0.2, 0.14, 0.12, m.lamp, 0xffffff);
  };
  const sides: [Frame & { len: number }, boolean][] = [[front, false], [back, false], [F.N, true], [F.S, true]];
  for (const [f, longSide] of sides) {
    const p = painter(k, f), L = f.len;
    p.box(0, 0.25, 0.04, L - 0.1, 0.5, 0.08, m.slab, 0xa8a49c);               // plinth
    p.box(0, 0.52, 0.08, L + 0.1, 0.05, 0.14, m.slab, 0xb8b4ac);
    p.box(0, BH - 0.08, 0.08, L + 0.3, 0.2, 0.18, m.slab, 0xb4b0a8);          // eave course
    for (const e of [-1, 1]) p.box(e * (L / 2 - 0.12), BH / 2, 0.04, 0.3, BH, 0.1, m.slab, 0xb4b0a8); // pilasters
    p.box(0, 1.3, 0.016, L - 0.7, 0.05, 0.02, m.paint, 0x7e7a72);              // belt line
    if (longSide) {
      const door = f === F.N ? -(o.doorX - cx) : (o.doorX - cx);
      doorFrame(p, door, true);
      for (const u of [door - 3.0, door + 3.0]) windowUnit(p, u, 2.25, 1.2, 1.1, 0, 1, trim);
      downpipe(p, L / 2 - 0.45, BH - 0.2, 0.55, 0);
      p.text(door, 1.55, 0.03, 0.9, f === F.N ? 'B03' : 'A03', 0x2a2a2a);
    } else if (f === front) {
      doorFrame(p, 0, true);
      for (const e of [-1, 1]) louvre(p, e * 3.7, 3.4, 0.9, 0.7, 0);
      conduit(p, 1.8, 3.2, 3.55, 0, 2.7);
    } else {
      for (const e of [-1, 1]) windowUnit(p, e * 2.0, 2.25, 1.2, 1.1, 0, 1, trim);
    }
    // inside: skirting + dado line in team colour on every face
    const q = painter(k, { x: f.x, z: f.z, yaw: f.yaw + PI }), n = 0.33;
    q.box(0, 0.08, n, L - 0.7, 0.16, 0.03, m.paint, 0x3a3f46);
    q.box(0, 1.1, n, L - 0.7, 0.07, 0.03, m.paint, team);
  }
  // roof: lip, coping, vents, hatch
  const R = painter(k, { x: cx, z: 0, yaw: 0 });
  const rl = BH + 0.25;
  for (const sz of [-1, 1]) k.b.add(P.box(8.5, 0.22, 0.18), m.slab, P.M(cx, rl + 0.11, sz * 5.0), 0xa8a49c);
  for (const sx of [-1, 1]) k.b.add(P.box(0.18, 0.22, 10.5), m.slab, P.M(cx + sx * 4.1, rl + 0.11, 0), 0xa8a49c);
  roofVent(k, cx - 1.8, rl, -2.6); roofVent(k, cx + 1.6, rl, 2.6);
  k.b.add(P.box(1.0, 0.5, 1.0), m.plaster, P.M(cx - 1.0, rl + 0.25, 2.8), 0xcfc8b8); k.b.add(P.box(1.1, 0.06, 1.1), m.slab, P.M(cx - 1.0, rl + 0.53, 2.8), 0x9c9890);
  void R;
  for (const sz of [-1, 1]) k.b.add(P.box(2.2, 0.01, 0.4), m.lamp, P.M(cx, BH - 0.01, sz * 2.4), 0xffffff);
}
