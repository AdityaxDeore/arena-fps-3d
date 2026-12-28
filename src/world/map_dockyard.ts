// "Dockyard" v3 layout (docs/V3_PLAN.md): 92 × 68 m, three lanes read north → south.
//   north  z −34…−12  warehouse (long interior lane) · pipe rack · bunded tank farm
//   mid    z −12…12   11 m asphalt truck lane, flanked by container stacks; parked trailer + gantry crane break the sightline
//   south  z  12…34   1-high container maze · pallets / crates / barriers · guard booth + gate
// Everything is seeded (kit.rng) and colliders come from fixed sizes, so every peer collides identically.
import * as THREE from 'three';
import * as P from './props';
import { Props, ModelKey, modelSize } from './models';
import { stainUV } from './textures';
import { range } from '../core/rng';

export type Shape = { x: number; z: number; sx: number; sz: number; c: string };
export type DockyardOut = { shapes: Shape[]; dyn: [number, number, boolean][]; spawns: [number, number][] };
const PI = Math.PI;

export function buildDockyard(k: P.Kit, props: Props, scene: THREE.Scene, metrePlane: (w: number, h: number) => THREE.BufferGeometry): DockyardOut {
  const { b: batch, m: mats, col, rng } = k;
  const shapes: Shape[] = [];
  const B = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material, c?: THREE.ColorRepresentation, ry = 0) => batch.add(P.box(sx, sy, sz), mat, P.M(x, y, z, ry), c);
  const solid = (x: number, y0: number, z: number, sx: number, sy: number, sz: number, tag: string) => col.addBox(x, y0, z, sx, sy, sz, tag);
  const shade = () => range(rng, 0.88, 1.06);
  /** place a model; returns its matrix so callers can stack on it */
  const put = (key: ModelKey, m: THREE.Matrix4, s = shade()) => { props.add(key, m, s); return m; };
  /** a model standing on the ground with a box collider from its bounds */
  const putSolid = (key: ModelKey, x: number, z: number, yaw = 0, tag = key as string) => {
    const s = modelSize(key); put(key, P.M(x, 0, z, yaw)); P.footprint(k, x, z, s.x, s.z, 0, s.y, yaw, tag);
  };
  const barrels: ModelKey[] = ['barrel1', 'barrel2', 'barrel3'];
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length) % a.length];

  // ------------------------------------------------------------ ground: asphalt lane, slab joints, paint
  const lane = new THREE.Mesh(metrePlane(96, 11), mats.asphalt);
  lane.rotation.x = -PI / 2; lane.position.y = 0.02; lane.receiveShadow = true; scene.add(lane);
  for (let x = -44; x <= 44; x += 4) B(2.2, 0.02, 0.16, x, 0.04, 0, mats.marking, 0xf2d13c);        // centre dashes
  for (const z of [-5.15, 5.15]) B(92, 0.02, 0.14, 0, 0.04, z, mats.marking, 0xe8e6de);            // lane edge lines
  // saw-cut joints on a 6 m slab grid (skipping the asphalt), plus a few sealed crack repairs
  const joint = 0x2e2b27;
  for (let z = -30; z <= 30; z += 6) if (Math.abs(z) > 6) B(92, 0.006, 0.03, 0, 0.004, z, mats.joint, joint);
  for (let x = -42; x <= 42; x += 6) for (const [z0, z1] of [[-34, -5.6], [5.6, 34]] as const) B(0.03, 0.006, z1 - z0, x, 0.004, (z0 + z1) / 2, mats.joint, joint);
  for (let i = 0; i < 14; i++) { const x = range(rng, -44, 44), z = (rng() < 0.5 ? -1 : 1) * range(rng, 7, 32); B(range(rng, 1.2, 3.4), 0.006, 0.05, x, 0.005, z, mats.joint, 0x1e1c1a, range(rng, 0, PI)); }
  // pedestrian walkway along the warehouse front + hatched keep-clear zones at both doors
  for (const z of [-12.7, -13.5]) B(34, 0.02, 0.12, -8, 0.035, z, mats.marking, 0xf2d13c);
  for (const dx of [-15.5, -0.5]) batch.add(P.box(5, 0.012, 1.6), mats.hatchDecal, P.M(dx, 0.03, -12.2));
  // ground stencils
  const flat = (x: number, z: number, ry: number) => P.mul(P.M(x, 0.045, z, ry), P.M(0, 0, 0, 0, -PI / 2));
  P.stencil(k, flat(-38, 2.8, PI / 2), 3.2, 'SLOW', 0xe8e6de);
  P.stencil(k, flat(38, -2.8, -PI / 2), 3.2, 'SLOW', 0xe8e6de);
  P.stencil(k, flat(14, 0, PI / 2), 3.6, 'KEEP CLEAR', 0xf2d13c);
  P.stencil(k, flat(-8, -10.6, 0), 3.4, 'ZONE C', 0xf2d13c);
  // parking bays (south-east yard)
  for (let x = 14; x <= 28; x += 3.5) B(0.12, 0.02, 5, x, 0.035, 16.5, mats.marking, 0xe8e6de);
  B(14.12, 0.02, 0.12, 21, 0.035, 14, mats.marking, 0xe8e6de);
  P.stencil(k, flat(15.75, 18, PI), 1.6, 'BAY 1'); P.stencil(k, flat(19.25, 18, PI), 1.6, 'BAY 2');

  // ------------------------------------------------------------ perimeter: precast wall with panel joints, south gate
  const wallC = 0xd8d4cc;
  const wallSeg = (x0: number, x1: number, z: number) => { B(x1 - x0, 3.2, 0.4, (x0 + x1) / 2, 1.6, z, mats.wallPanel, wallC); B(x1 - x0, 0.12, 0.5, (x0 + x1) / 2, 3.26, z, mats.concrete, 0xbab6ae); };
  wallSeg(-46, 46, -34); wallSeg(-46, 26, 34); wallSeg(33, 46, 34);
  for (const s of [-1, 1]) { B(0.4, 3.2, 68, s * 46, 1.6, 0, mats.wallPanel, wallC, 0); B(0.5, 0.12, 68, s * 46, 3.26, 0, mats.concrete, 0xbab6ae); }
  for (let x = -42; x <= 42; x += 4) for (const z of [-33.79, 33.79]) if (z < 0 || x < 26 || x > 33) B(0.05, 3.1, 0.012, x, 1.6, z, mats.joint, 0x55504a);
  for (let z = -30; z <= 30; z += 4) for (const x of [-45.79, 45.79]) B(0.012, 3.1, 0.05, x, 1.6, z, mats.joint, 0x55504a);
  // sliding gate in the south wall gap (x 26…33): steel frame + vertical bars, closed
  for (const x of [25.8, 33.2]) { B(0.45, 3.6, 0.45, x, 1.8, 34, mats.concrete, 0xb8b4ac); }
  B(7.0, 0.12, 0.08, 29.5, 0.25, 33.9, mats.paint, 0x5a6066); B(7.0, 0.12, 0.08, 29.5, 2.2, 33.9, mats.paint, 0x5a6066);
  for (let x = 26.2; x <= 32.8; x += 0.22) B(0.035, 1.95, 0.035, x, 1.23, 33.9, mats.paint, 0x5a6066);
  solid(29.5, 0, 34, 7, 2.4, 0.4, 'gate');
  P.stencil(k, P.M(22, 2.2, 33.78, PI), 2.4, 'GATE 3', 0x2a2a2a);

  // ------------------------------------------------------------ north: warehouse
  {
    const x = -8, z = -22, w = 34, d = 16, h = 7.5;
    const clad = mats.cladding;
    B(w, h, 0.3, x, h / 2, z - d / 2, clad, 0xc4c8cc); solid(x, 0, z - d / 2, w, h, 0.3, 'wall');
    for (const s of [-1, 1]) { B(0.3, h, d, x + s * w / 2, h / 2, z, clad, 0xb8bec4); solid(x + s * w / 2, 0, z, 0.3, h, d, 'wall'); }
    const segs: [number, number][] = [[-17, -10], [-5, 5], [10, 17]];
    for (const [a, bb] of segs) { B(bb - a, h, 0.3, x + (a + bb) / 2, h / 2, z + d / 2, clad, 0xccd0d4); solid(x + (a + bb) / 2, 0, z + d / 2, bb - a, h, 0.3, 'wall'); }
    for (const dx of [-7.5, 7.5]) {
      B(5, h - 4.2, 0.3, x + dx, 4.2 + (h - 4.2) / 2, z + d / 2, clad, 0xa8b0b6);
      // roll-up door: drum housing above the opening, guide rails, hatch-painted jambs, half-raised shutter on one door
      batch.add(P.cyl(0.32, 0.32, 5.2, 16), mats.paint, P.M(x + dx, 4.55, z + d / 2 + 0.35, 0, 0, PI / 2), 0x8a9096);
      for (const s of [-1, 1]) { B(0.12, 4.2, 0.16, x + dx + s * 2.56, 2.1, z + d / 2 + 0.16, mats.paint, 0x6a7078); batch.add(P.box(0.3, 1.2, 0.04), mats.hatch, P.M(x + dx + s * 2.7, 0.6, z + d / 2 + 0.17)); }
      if (dx > 0) { batch.add(P.corrugated(5, 1.6, 0.1, 0.02), mats.paint, P.M(x + dx, 2.6, z + d / 2 + 0.12), 0x9aa2a8); B(5, 0.08, 0.1, x + dx, 2.6, z + d / 2 + 0.14, mats.paint, 0x3a3e42); }
    }
    // light-grey liner panels on the inner faces: the hall only gets sky fill, so it needs brighter walls to read
    const liner = 0xe2e5e8, li = 0.17, lm = mats.liner;
    B(w - 0.4, h - 0.9, 0.03, x, 0.9 + (h - 0.9) / 2, z - d / 2 + li, lm, liner);
    for (const s of [-1, 1]) B(0.03, h - 0.9, d - 0.4, x - s * (-w / 2 + li), 0.9 + (h - 0.9) / 2, z, lm, liner);
    for (const [a, bb] of segs) B(bb - a - 0.2, h - 0.9, 0.03, x + (a + bb) / 2, 0.9 + (h - 0.9) / 2, z + d / 2 - li, lm, liner);
    for (const dx of [-7.5, 7.5]) B(5, h - 4.2 - 0.1, 0.03, x + dx, 4.2 + (h - 4.2) / 2, z + d / 2 - li, lm, liner);
    // inner concrete upstand (the bottom 0.9 m), as in a real portal-frame shed
    B(w - 0.4, 0.9, 0.06, x, 0.45, z - d / 2 + li, mats.concrete, 0xb8b4ac);
    for (const s of [-1, 1]) B(0.06, 0.9, d - 0.4, x - s * (-w / 2 + li), 0.45, z, mats.concrete, 0xb8b4ac);
    for (const [a, bb] of segs) B(bb - a - 0.2, 0.9, 0.06, x + (a + bb) / 2, 0.45, z + d / 2 - li, mats.concrete, 0xb8b4ac);
    // concrete plinth band + exterior portal columns break the long flat cladding
    for (const [px, pz, sx, sz] of [[x, z - d / 2 - 0.2, w + 0.7, 0.12], [x - w / 2 - 0.2, z, 0.12, d], [x + w / 2 + 0.2, z, 0.12, d]] as const) B(sx, 0.9, sz, px, 0.45, pz, mats.concrete, 0xb4b0a8);
    for (const [a, bb] of segs) B(bb - a, 0.9, 0.12, x + (a + bb) / 2, 0.45, z + d / 2 + 0.2, mats.concrete, 0xb4b0a8);
    for (let i = 0; i <= 6; i++) { const cx = x - w / 2 + i * (w / 6); for (const s of [-1, 1]) { if (s > 0 && segs.every(([a, bb]) => cx - x < a - 0.2 || cx - x > bb + 0.2)) continue; B(0.34, h, 0.22, cx, h / 2, z + s * (d / 2 + 0.26), mats.paint, 0x4e5a66); solid(cx, 0, z + s * (d / 2 + 0.26), 0.34, h, 0.22, 'column'); } }
    // eaves gutter + downpipes, pitched roof, skylights
    for (const s of [-1, 1]) { B(w + 1.1, 0.22, 0.26, x, h + 0.02, z + s * (d / 2 + 0.36), mats.metal, 0x8c9399); for (const px of [x - w / 2 + 0.3, x + w / 2 - 0.3]) batch.add(P.cyl(0.08, 0.08, h, 10), mats.metal, P.M(px, h / 2, z + s * (d / 2 + 0.38)), 0x8c9399); }
    for (const s of [-1, 1]) batch.add(P.box(w + 1, 0.18, 9.4), clad, P.M(x, h + 1.35, z + s * 4.1, 0, s * 0.32), 0x9ea6ac);
    for (const s of [-1, 1]) batch.add(P.box(w - 0.4, 0.02, 8.4), mats.liner, P.M(x, h + 1.2, z + s * 4.0, 0, s * 0.32), 0xdfe3e6); // underside liner
    for (let i = -2; i <= 2; i++) B(3.4, 0.1, 2.2, x + i * 6, h + 2.15, z, mats.skylight);
    // interior: back-wall racking (collides), stocked with cartons, totes and drums
    for (let i = 0; i < 5; i++) {
      const rx = x - 12 + i * 6, rz = z - 5.6;
      for (const s of [-1, 1]) for (const t of [-1, 1]) B(0.12, 4.4, 0.12, rx + s * 2.25, 2.2, rz + t * 0.5, mats.paint, 0xd06a1e);
      for (const y of [0.15, 1.6, 3.05]) { for (const t of [-1, 1]) B(4.6, 0.12, 0.08, rx, y, rz + t * 0.5, mats.paint, 0x2d5a8a); B(4.5, 0.03, 1.0, rx, y + 0.06, rz, mats.wood, 0xcbbda4); }
      solid(rx, 0, rz, 4.7, 4.4, 1.2, 'rack');
      for (const [sy, slot] of [[0.21, 0], [1.66, 1], [3.11, 2]] as const) {
        const kind = (i + slot) % 3;
        for (const s of [-1.1, 1.1]) {
          const m = P.M(rx + s, sy, rz, range(rng, -0.08, 0.08));
          if (kind === 0) { for (let c = 0; c < 2; c++) for (let r2 = 0; r2 < 2; r2++) put('carton', P.mul(m, P.M((c - 0.5) * 0.42, r2 * 0.34, 0, range(rng, -0.1, 0.1)))); }
          else if (kind === 1) { put('ibc', P.mul(m, P.M(-0.25, 0, 0))); put('ibc', P.mul(m, P.M(0.25, 0, 0, PI))); }
          else for (const o of [-0.3, 0.3]) put(pick(barrels), P.mul(m, P.M(o, 0, 0, rng() * 6)));
        }
      }
    }
    // mid-floor island: pallets of cement + crate stacks split the hall into two aisles
    for (const [ix, ry] of [[-19, 0], [-11, 0.05], [-5, -0.04], [3, 0]] as const) cementPallet(ix, z - 0.5, ry, 6);
    crateStack(-15, z + 0.2, 0.1); crateStack(-1, z - 0.4, -0.06);
    // interior work lights on the side walls
    for (const s of [-1, 1]) for (const zz of [z - 4, z + 4]) put('floodHead', P.mul(P.M(x + s * (w / 2 - 0.2), 5.6, zz, -s * PI / 2), P.M(0, 0, 0, 0, 0.35)));
    put('floodStand', P.M(x - 7.5 + 3.6, 0, z + d / 2 + 1.6, PI + 0.4));
    shapes.push({ x, z, sx: w, sz: d, c: '#9aa4ae' });
    // exterior services: cabinets + condensers on the east wall, hydrant by the west door
    putSolid('ubox2', x + w / 2 + 0.55, z + 2.5, PI / 2); putSolid('ubox1', x + w / 2 + 0.55, z + 4.0, PI / 2);
    putSolid('aircon', x + w / 2 + 0.6, z - 3, PI / 2); putSolid('aircon', x + w / 2 + 0.6, z - 5, PI / 2);
    putSolid('hydrant', x - 13.6, z + d / 2 + 1.3, 0);
    // pipe run along the facade (horizontal model segments on brackets)
    pipeRun(x - w / 2 + 1, x + w / 2 - 1, 6.4, z + d / 2 + 0.55);
  }
  // back service alley (z −34…−30): drums, cabinets, tyres hugging the perimeter wall
  barrelPallet(-20, -33.25, 0); barrelPallet(-4, -33.25, 0.05); tyrePile(-11, -33.3);
  putSolid('ubox1', 4, -33.4, 0); putSolid('ubox2', 5.2, -33.4, 0);
  // north-west yard: one 40 ft box along z + loose cover; spawn sits behind it
  P.containerStack(k, -35.5, -22, PI / 2, 40, 1, [0x2e8a4a], 1); shapes.push({ x: -35.5, z: -22, sx: 2.44, sz: 12.2, c: '#2e8a4a' });
  cementPallet(-30, -30.5, 0.1, 5); cementPallet(-29.2, -15.5, -0.2, 6); tyrePile(-41.8, -31.5);
  P.jersey(k, -30, -24, 0); P.jersey(k, -30, -19.5, 0.08);

  // ------------------------------------------------------------ north-east: pipe rack + bunded tank farm
  for (let x = 9.5; x <= 28.5; x += 4.75) { B(0.25, 3.4, 0.25, x, 1.7, -27, mats.paint, 0x6a7078); B(0.2, 0.2, 1.6, x, 3.4, -27, mats.paint, 0x6a7078); solid(x, 0, -27, 0.25, 3.4, 0.25, 'rack'); }
  for (const [dz, r, c] of [[-0.45, 0.18, 0x9aa3ab], [0, 0.13, 0xc7a23a], [0.45, 0.18, 0x8a929a]] as const) batch.add(P.cyl(r, r, 19.5, 14), mats.metal, P.M(19, 3.5 + r, -27 + dz, 0, 0, PI / 2), c);
  batch.add(P.cyl(0.18, 0.18, 3.4, 14), mats.metal, P.M(28.9, 1.9, -27.45), 0x9aa3ab);
  P.tank(k, 30, -21, 3.4, 6.5, 0xd8dde2, 'T-101', 2.4); P.tank(k, 39.5, -20, 2.7, 5.5, 0xc8d2da, 'T-102', 2.8);
  shapes.push({ x: 30, z: -21, sx: 7.8, sz: 7.8, c: '#b8c0c8' }, { x: 39.5, z: -20, sx: 6.4, sz: 6.4, c: '#b8c0c8' });
  // bund wall: 1.0 m crouch cover with chamfered coping, gaps west + south as connectors
  const bund = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    batch.add(bundGeo(len), mats.concrete, P.M(cx, 0, cz, ry), 0x9c9890);
    P.footprint(k, cx, cz, 0.34, len, 0, 1.0, ry, 'bund');
  };
  bund(23.2, -31.6, 23.2, -21); bund(23.2, -17.6, 23.2, -13.2);
  bund(23.2, -13.2, 29.2, -13.2); bund(32.4, -13.2, 40.2, -13.2); bund(43.2, -13.2, 45.6, -13.2);
  bund(23.2, -31.6, 45.6, -31.6);
  P.stencil(k, P.M(36, 0.55, -13.02), 1.2, 'T-103', 0x2a2a2a);
  barrelPallet(43.6, -27, 1.2); barrelPallet(26, -29.6, 0.3); putSolid('propane', 44.8, -15.0); put('propane', P.M(44.4, 0, -15.4, 1)); put('propane', P.M(44.9, 0, -15.6, 2.1));
  // between warehouse and tanks
  P.containerStack(k, 16, -19, PI / 2, 20, 1, [0xe07a1e], 2); shapes.push({ x: 16, z: -19, sx: 2.44, sz: 6.06, c: '#e07a1e' });
  cratePile(12.4, -30.6); putSolid('ubox2', 20.5, -33.4, 0);
  for (const [ix, iz] of [[19.6, -16.4], [20.1, -15.9], [19.7, -15.3]] as const) put('ibc', P.M(ix, 0, iz, rng() * 0.6));
  solid(19.85, 0, -15.9, 1.2, 0.45, 1.6, 'ibc');
  put('floodStand', P.M(12.2, 0, -14.6, 0.8));

  // ------------------------------------------------------------ mid: container walls, parked trailer, gantry crane, chicane
  P.containerStack(k, -30, -9, 0, 40, 2, [0x1f6fb2, 0xc23a22], 0); shapes.push({ x: -30, z: -9, sx: 12.2, sz: 2.44, c: '#1f6fb2' });
  P.containerStack(k, -30, 9, 0, 40, 2, [0x2a8a9a, 0x7a3a8a], 3); shapes.push({ x: -30, z: 9, sx: 12.2, sz: 2.44, c: '#2a8a9a' });
  P.containerStack(k, -4, -9.2, 0.03, 20, 1, [0xc23a22], 1); shapes.push({ x: -4, z: -9.2, sx: 6.06, sz: 2.44, c: '#c23a22' });
  P.containerStack(k, 4, 9.4, -0.04, 20, 1, [0x7a3a8a], 2); shapes.push({ x: 4, z: 9.4, sx: 6.06, sz: 2.44, c: '#7a3a8a' });
  P.containerStack(k, 34, -9.4, 0, 20, 2, [0x2e8a4a, 0xe07a1e], 0); shapes.push({ x: 34, z: -9.4, sx: 6.06, sz: 2.44, c: '#2e8a4a' });
  trailer(-8, -2.6, 0x1f6fb2);
  gantry(14, 0);
  // dropped 20 ft box + barrier lines: with the trailer and the hanging box they leave no clear 90 m corridor down the lane
  P.containerStack(k, 30, 2.6, 0.06, 20, 1, [0x6b6f74], 3); shapes.push({ x: 30, z: 2.6, sx: 6.06, sz: 2.44, c: '#6b6f74' });
  for (let i = 0; i < 3; i++) putSolid('barrier', -37.6 + i * 1.6, -4.6, 0, 'barrier');
  for (let i = 0; i < 3; i++) putSolid('barrier', 38.4 + i * 1.6, 4.6, 0, 'barrier');
  for (const [cx, cz] of [[26.4, 4.2], [36.6, 3.4], [-39.6, -3.6], [8.6, -4.6], [19.4, 4.6]] as const) P.cone(k, cx, cz);
  for (const x of [-20, -16, 26, 30, 40]) P.bollard(k, x, -6.1);
  for (const x of [-20, -16, 12, 26, 40]) P.bollard(k, x, 6.1);
  barrelPallet(6, -8.2, 0.1); barrelPallet(26, 8.4, -0.3); cementPallet(22.2, -8.6, 1.57, 6); cementPallet(-18, 8.6, 0.05, 5);
  crateStack(-15.6, -8.6, 0.02); putSolid('ibc', 8.2, 9.8, 0.4);

  // ------------------------------------------------------------ south: container maze (1-high), cover field, guard booth
  P.containerStack(k, -38.2, 17.5, PI / 2, 20, 1, [0xc23a22], 3); shapes.push({ x: -38.2, z: 17.5, sx: 2.44, sz: 6.06, c: '#c23a22' });
  P.containerStack(k, -30, 21.6, 0, 20, 1, [0x1f6fb2], 0); shapes.push({ x: -30, z: 21.6, sx: 6.06, sz: 2.44, c: '#1f6fb2' });
  P.containerStack(k, -21.6, 16.2, PI / 2, 20, 1, [0xe07a1e], 1); shapes.push({ x: -21.6, z: 16.2, sx: 2.44, sz: 6.06, c: '#e07a1e' });
  P.containerStack(k, -33.5, 29.2, 0.02, 20, 1, [0x2e8a4a], 2); shapes.push({ x: -33.5, z: 29.2, sx: 6.06, sz: 2.44, c: '#2e8a4a' });
  P.containerStack(k, -18.5, 27.6, PI / 2 + 0.05, 20, 1, [0x6b6f74], 0); shapes.push({ x: -18.5, z: 27.6, sx: 2.44, sz: 6.06, c: '#6b6f74' });
  crateStack(-10, 17.6, 0.15); crateStack(-26, 26.4, -0.1); cratePile(-37, 24.2);
  cementPallet(-4, 23.8, 0, 6); cementPallet(-2.6, 23.8, 0.04, 4); cementPallet(6.6, 13.6, 0.5, 6);
  for (let i = 0; i < 3; i++) putSolid('barrier2', 1 + i * 1.62, 18.2, 0.12, 'barrier');
  P.jersey(k, 11.5, 27, PI / 2); P.jersey(k, 14.5, 27, PI / 2);
  tyrePile(9, 22.6); tyrePile(-13.4, 31.6); barrelPallet(-12.4, 25, 0.4); barrelPallet(3, 30.6, 0);
  cartonPallet(13.2, 20.6, 0.1); cartonPallet(13.2, 22, -0.05);
  // guard booth by the gate: rendered block walls, window band, flat roof with overhang
  {
    const x = 37.2, z = 27.6, w = 3.4, d = 2.6, h = 2.7;
    for (const [px, pz, sx, sz] of [[x, z - d / 2, w, 0.2], [x - w / 2, z, 0.2, d], [x + w / 2, z, 0.2, d]] as const) B(sx, 1.0, sz, px, 0.5, pz, mats.concrete, 0xe6e0d2);
    B(w, 1.0, 0.2, x, 0.5, z + d / 2, mats.concrete, 0xe6e0d2);
    for (const [px, pz, sx, sz] of [[x, z - d / 2, w, 0.08], [x, z + d / 2, w, 0.08], [x - w / 2, z, 0.08, d], [x + w / 2, z, 0.08, d]] as const) B(sx, 1.3, sz, px, 1.65, pz, mats.glass);
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) B(0.18, h, 0.18, x + cx * w / 2, h / 2, z + cz * d / 2, mats.paint, 0x5a6066);
    B(w, 0.4, d, x, h - 0.2, z, mats.concrete, 0xe6e0d2);
    B(w + 0.9, 0.16, d + 0.9, x, h + 0.08, z, mats.paint, 0x5a6066);
    solid(x, 0, z, w + 0.2, h, d + 0.2, 'booth');
    put('aircon', P.M(x + w / 2 + 0.2, 1.7, z + 0.2, PI / 2));
    shapes.push({ x, z, sx: w, sz: d, c: '#c9c2b0' });
    // boom barrier across the gate approach
    B(0.3, 1.0, 0.3, 33.6, 0.5, 30.6, mats.paint, 0xd8d8d8); solid(33.6, 0, 30.6, 0.3, 1.0, 0.3, 'boom');
    for (let i = 0; i < 6; i++) B(1.05, 0.08, 0.08, 33 - i * 1.05, 0.95, 30.6, mats.paint, i % 2 ? 0xd82a1a : 0xf0f0f0);
    solid(30.45, 0.9, 30.6, 6.3, 0.1, 0.1, 'boom');
    putSolid('trash', 41, 29.6, PI); putSolid('hydrant', 35.0, 32.6, PI);
    for (const [px, pz] of [[44.8, 32.6], [45.1, 32.1], [44.5, 32.2]] as const) put('propane', P.M(px, 0, pz, rng() * 6));
    solid(44.8, 0, 32.3, 1.0, 0.55, 1.0, 'propane');
    put('floodStand', P.M(32.4, 0, 25.2, -0.6));
  }
  putSolid('ubox1', 44.4 + 1.1, 12, -PI / 2); putSolid('ubox2', 44.4 + 1.1, 13.4, -PI / 2);
  putSolid('trash', 26.4, 13.2, 0.3);
  crateStack(30.5, 19.2, 0.2); P.jersey(k, 40.8, 18.6, 0.1);

  // ------------------------------------------------------------ yard masts: galvanised poles with Poly Haven flood heads
  for (const [x, z, ry] of [[-44.6, -12.4, PI / 2], [-44.6, 32.6, PI * 0.75], [0, 32.6, PI], [44.6, 4.6, -PI / 2], [-25.8, -32.8, 0], [21.5, -32.6, 0.2]] as const) mast(x, z, ry);

  // ------------------------------------------------------------ grime decals: oil pools, drips, rust bleed, tyre scuffs
  const stain = (x: number, z: number, kind: number, s: number, ry = rng() * PI * 2, y = 0.03) =>
    batch.add(P.quad(s, s, stainUV(kind)), mats.stain, P.mul(P.M(x, y, z, ry), P.M(0, 0, 0, 0, -PI / 2)));
  for (const [x, z] of [[-10.5, -2.6], [-5, -2.2], [12, -3], [16, 2.8], [-26, 1.2], [30, -1.4], [3, 2.4]] as const) stain(x + range(rng, -1, 1), z, 0, range(rng, 1.4, 2.6));
  for (const [x, z] of [[-20, 1.8], [8, -3.4], [24, 2.2], [-40, -3]] as const) stain(x, z, 1, range(rng, 3, 4.5), range(rng, -0.2, 0.2) + (rng() < 0.5 ? 0 : PI));
  for (const [x, z] of [[-30, -7.4], [-30, 7.4], [34, -7.8], [-4, -7.7], [4, 7.9], [-35.5, -15.6], [16, -15.8], [-38.2, 14.2]] as const) stain(x + range(rng, -2, 2), z, 2, range(rng, 1.6, 2.8));
  for (const [x, z, ry] of [[-30, 3.6, PI / 2], [6, -2.4, -PI / 2], [26, 3, PI / 2], [-16, -3.4, 0.4], [38, 0.6, -2.6]] as const) stain(x, z, 3, range(rng, 4, 6), ry);
  for (let i = 0; i < 18; i++) { const x = range(rng, -42, 42), z = (rng() < 0.5 ? -1 : 1) * range(rng, 7, 31); if (!col.blocked(x, z, 0.8)) stain(x, z, i % 3 === 0 ? 2 : 0, range(rng, 0.8, 1.8)); }

  // ------------------------------------------------------------ far skyline (outside the walls, low detail, in the haze)
  skyline();

  return {
    shapes,
    dyn: [[-12, -12.6, false], [6, 4, true], [21.6, -10.8, true], [-26, 13.4, false], [24, 25, false], [-3, 13.2, true]],
    // both short ends, behind cover
    spawns: [[-42.6, 28], [-42.6, 12.8], [-42.4, -27], [-43, -7.6], [42.8, 26], [42.6, 16.4], [42.8, -9.6], [42.4, 8.2]],
  };

  // ============================================================ builders
  function pallet(x: number, z: number, ry: number) { const m = P.M(x, 0, z, ry); P.pallet(k, m); return m; }
  /** 4 drums on a EUR pallet: ~1.03 m crouch cover */
  function barrelPallet(x: number, z: number, ry: number) {
    const m = pallet(x, z, ry);
    for (const [ox, oz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.22], [0.3, 0.22]] as const) put(pick(barrels), P.mul(m, P.M(ox, 0.144, oz, rng() * 6)));
    P.footprint(k, x, z, 1.25, 0.9, 0, 1.03, ry, 'drums');
  }
  /** cement bags, two per layer, layers alternate a few cm: 6 layers ≈ 1.22 m */
  function cementPallet(x: number, z: number, ry: number, layers: number) {
    const m = pallet(x, z, ry);
    for (let l = 0; l < layers; l++) for (const ox of [-0.25, 0.25]) put('cement', P.mul(m, P.M(ox + range(rng, -0.03, 0.03), 0.144 + l * 0.175, range(rng, -0.04, 0.04), range(rng, -0.06, 0.06) + (l % 2 ? PI : 0))));
    P.footprint(k, x, z, 1.2, 0.8, 0, 0.144 + layers * 0.175, ry, 'bags');
  }
  function cartonPallet(x: number, z: number, ry: number) {
    const m = pallet(x, z, ry);
    for (let l = 0; l < 3; l++) for (const ox of [-0.4, 0, 0.4]) if (l < 2 || ox < 0.2) put('carton', P.mul(m, P.M(ox, 0.144 + l * 0.34, 0, range(rng, -0.05, 0.05))));
    P.footprint(k, x, z, 1.2, 0.8, 0, 1.17, ry, 'cartons');
  }
  /** 2 × 3 long crates (1.06 × 1.17 × 1.38) with a small crate on top */
  function crateStack(x: number, z: number, ry: number) {
    const m = P.M(x, 0, z, ry);
    for (let l = 0; l < 3; l++) for (const ox of [-0.265, 0.265]) put('crate2', P.mul(m, P.M(ox + range(rng, -0.02, 0.02), l * 0.46, range(rng, -0.03, 0.03), range(rng, -0.02, 0.02))));
    put('crate1', P.mul(m, P.M(range(rng, -0.1, 0.1), 1.38, range(rng, -0.25, 0.25), PI / 2 + range(rng, -0.3, 0.3))));
    P.footprint(k, x, z, 1.1, 1.22, 0, 1.38, ry, 'crates');
  }
  /** loose small crates against a wall */
  function cratePile(x: number, z: number) {
    put('crate1', P.M(x, 0, z, 0.1)); put('crate1', P.M(x + 0.9, 0, z + 0.05, -0.08)); put('crate1', P.M(x + 0.45, 0.35, z, 0.2));
    solid(x + 0.45, 0, z, 1.8, 0.7, 0.5, 'crates');
  }
  /** tyres lying flat, stacked, plus one leaning */
  function tyrePile(x: number, z: number) {
    for (let i = 0; i < 4; i++) put('tyre', P.M(x + range(rng, -0.05, 0.05), 0.08 + i * 0.16, z + range(rng, -0.05, 0.05), rng() * 6, PI / 2));
    put('tyre', P.mul(P.M(x + 0.62, 0.3, z, rng()), P.M(0, 0, 0, 0, 0, 0.28)));
    col.addCyl(x, z, 0.32, 0, 0.66, 'tyres');
  }
  /** horizontal pipe from x0 to x1 at height y, built from 1.95 m Poly Haven segments, on wall brackets */
  function pipeRun(x0: number, x1: number, y: number, z: number) {
    const L = 1.95;
    for (let x = x0 + L; x <= x1 + 0.01; x += L) put('pipe', P.M(x, y, z, 0, 0, PI / 2), 1);
    for (let x = x0 + 0.5; x < x1; x += 3.9) B(0.08, 0.36, 0.5, x, y - 0.05, z - 0.2, mats.metal, 0x777b7f);
  }
  /** New-Jersey style bund wall with chamfered coping, length along local Z */
  function bundGeo(len: number) {
    const s = new THREE.Shape();
    s.moveTo(-0.17, 0); s.lineTo(0.17, 0); s.lineTo(0.17, 0.92); s.lineTo(0.09, 1.0); s.lineTo(-0.09, 1.0); s.lineTo(-0.17, 0.92); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    return g;
  }
  /** 12.2 m skeletal trailer on landing legs carrying a 40 ft box; real truck tyres from the tyre model */
  function trailer(x: number, z: number, color: number) {
    const L = 12.4, y = 1.32, steel = 0x2c2e30;
    for (const s of [-1, 1]) { B(L, 0.32, 0.14, x, y - 0.16, z + s * 0.5, mats.paint, steel); B(L - 0.4, 0.1, 0.1, x, y - 0.44, z + s * 0.5, mats.paint, steel); }
    for (let i = 0; i <= 8; i++) B(0.1, 0.12, 2.3, x - L / 2 + 0.3 + i * (L - 0.6) / 8, y - 0.1, z, mats.paint, steel);
    // landing legs near the kingpin end (+x), crank handle
    for (const s of [-1, 1]) { B(0.14, y - 0.32, 0.14, x + L / 2 - 2.6, (y - 0.32) / 2, z + s * 0.9, mats.paint, 0x555a5e); B(0.36, 0.05, 0.36, x + L / 2 - 2.6, 0.025, z + s * 0.9, mats.metal, 0x444444); }
    B(0.5, 0.04, 0.04, x + L / 2 - 2.6, 0.85, z - 1.12, mats.metal, 0x333333);
    // tri-axle bogie with dual wheels (tyre model scaled to ~1.0 m), mudguards, rear light bar
    for (const ax of [-L / 2 + 1.2, -L / 2 + 2.5, -L / 2 + 3.8]) {
      batch.add(P.cyl(0.07, 0.07, 2.3, 10), mats.metal, P.M(x + ax, 0.52, z, 0, PI / 2), 0x333333);
      for (const s of [-1, 1]) for (const o of [0.72, 1.0]) put('tyre', P.mul(P.M(x + ax, 0.52, z + s * o), P.M(0, 0, 0, 0, 0, 0)).multiply(new THREE.Matrix4().makeScale(1.72, 1.72, 1.65)), 0.8);
      for (const s of [-1, 1]) B(1.15, 0.05, 0.62, x + ax, 1.1, z + s * 0.86, mats.paint, 0x1c1c1c);
    }
    B(0.08, 0.14, 2.4, x - L / 2 - 0.02, 0.95, z, mats.paint, 0x8a1a12);
    // 40 ft box, slightly offset on the twist-locks
    P.containerStack(k, x, z, 0, 40, 1, [color], 2, y);
    shapes.push({ x, z, sx: L, sz: 2.44, c: '#1f6fb2' });
    solid(x, 0, z, L, y + 2.6, 2.5, 'trailer');
  }
  /** rubber-tyred gantry crane straddling the truck lane (span along z), legs just outside the lane edges */
  function gantry(x: number, z: number) {
    const yel = 0xe8b400, H = 15, half = 7.2, gx = 4.2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const lx = x + sx * gx, lz = z + sz * half;
      batch.add(P.box(0.8, H, 0.8), mats.paint, P.M(lx, H / 2 + 0.9, lz), yel);
      solid(lx, 0, lz, 0.9, H, 0.9, 'crane');
      // bogie: housing + two big tyres
      B(1.9, 0.7, 0.9, lx, 0.95, lz, mats.paint, 0xd9a800);
      for (const o of [-0.55, 0.55]) put('tyre', P.mul(P.M(lx + o, 0.52, lz), new THREE.Matrix4().makeScale(1.75, 1.75, 2.4)), 0.85);
      batch.add(P.box(1.2, 0.012, 1.2), mats.hatchDecal, P.M(lx, 0.03, lz));
    }
    for (const sx of [-1, 1]) {
      B(0.9, 1.4, 2 * half + 1.6, x + sx * gx, H + 0.6, z, mats.paint, yel);       // main girders along z
      B(0.6, 0.6, 2 * half, x + sx * gx, 3.4, z, mats.paint, 0xd9a800);          // sill beams (head clearance)
      const br = Math.hypot(2 * half, H - 3.7);
      batch.add(P.box(0.3, 0.3, br), mats.paint, P.M(x + sx * gx, (H + 3.7) / 2, z, 0, -Math.atan2(H - 3.7, 2 * half)), 0xd9a800); // diagonal bracing
    }
    for (const sz of [-1, 1]) B(2 * gx + 0.9, 1.1, 0.8, x, H + 0.4, z + sz * half, mats.paint, yel); // end portals
    // trolley + cab + hanging spreader
    B(2 * gx - 0.6, 1.0, 3.0, x, H + 1.7, z, mats.paint, 0x333333);
    B(2.0, 2.0, 2.0, x + gx - 1.2, H - 1.4, z + half - 1.4, mats.glass);
    B(2.1, 0.2, 2.1, x + gx - 1.2, H - 0.3, z + half - 1.4, mats.paint, yel);
    // spreader holding a 20 ft box at knee height: a wall you can shoot (and see feet) under
    const by = 0.9, top = by + 2.59 + 0.35, cl = H + 1.2 - top;
    for (const o of [-2.2, -0.8, 0.8, 2.2]) batch.add(P.cyl(0.025, 0.025, cl, 6), mats.metal, P.M(x + o, top + cl / 2, z), 0x222222);
    B(6.1, 0.35, 2.3, x, top - 0.17, z, mats.paint, 0xe8b400);
    P.containerStack(k, x, z, 0, 20, 1, [0xc23a22], 1, by);
    shapes.push({ x, z, sx: 2 * gx + 1, sz: 2 * half + 1, c: '#e8b400' });
  }
  /** 10 m galvanised mast with a cross arm and three flood heads aimed into the yard (local +Z) */
  function mast(x: number, z: number, ry: number) {
    const m = P.M(x, 0, z, ry), g = 0x9a9c9e;
    batch.add(P.cyl(0.38, 0.42, 0.6, 16), mats.concrete, P.mul(m, P.M(0, 0.3, 0)), 0xb5b2aa);
    batch.add(P.cyl(0.08, 0.15, 9.6, 12), mats.metal, P.mul(m, P.M(0, 0.6 + 4.8, 0)), g);
    batch.add(P.box(2.2, 0.12, 0.12), mats.metal, P.mul(m, P.M(0, 10.1, 0.12)), g);
    for (const ox of [-0.85, 0, 0.85]) put('floodHead', P.mul(m, P.M(ox, 10.2, 0.25, 0, 0.55)).multiply(new THREE.Matrix4().makeScale(2.2, 2.2, 2.2)), 1);
    batch.add(P.box(0.4, 0.6, 0.25), mats.metal, P.mul(m, P.M(0, 1.6, -0.2)), 0x6c6f72); // control box
    col.addCyl(x, z, 0.4, 0, 10, 'pole');
  }
  /** low-detail silhouettes beyond the perimeter: sheds, stacked boxes, quay cranes */
  function skyline() {
    const r = rng, cols = [0x1f6fb2, 0xc23a22, 0x2e8a4a, 0xe07a1e, 0x6b6f74, 0x2a8a9a, 0xb8b0a0];
    for (const [x, z, w, d, h] of [[-34, -78, 40, 18, 12], [26, -84, 32, 22, 15], [-96, 10, 20, 44, 11], [94, -18, 22, 36, 13], [70, 72, 30, 20, 10]] as const) {
      B(w, h, d, x, h / 2, z, mats.cladding, 0xa8b0b6);
      for (const s of [-1, 1]) batch.add(P.box(w + 0.6, 0.2, d / 2 + 0.6), mats.cladding, P.M(x, h + d * 0.08, z + s * d / 4, 0, s * 0.16), 0x8e969c);
    }
    // container blocks: 3–4 high rows, one box per container
    for (const [x0, z0, rows, along] of [[-92, -52, 6, 'x'], [74, 26, 5, 'z'], [-84, 58, 6, 'x'], [80, -62, 4, 'z']] as const)
      for (let i = 0; i < rows; i++) for (let j = 0; j < 3; j++) {
        const lv = 2 + Math.floor(r() * 3);
        for (let l = 0; l < lv; l++) {
          const x = along === 'x' ? x0 + i * 12.6 : x0 + j * 2.6, z = along === 'x' ? z0 + j * 2.6 : z0 + i * 12.6;
          B(along === 'x' ? 12.19 : 2.44, 2.59, along === 'x' ? 2.44 : 12.19, x, 1.3 + l * 2.6, z, mats.paint, cols[Math.floor(r() * cols.length)]);
        }
      }
    // ship-to-shore cranes on the far quay
    for (const x of [-40, -6, 28]) {
      const z = -185, c = 0xb85a3e;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(1.4, 34, 1.4, x + sx * 8, 17, z + sz * 7, mats.paint, c);
      B(18, 2.4, 2.2, x, 34, z, mats.paint, c);
      B(2.4, 2.2, 74, x, 46, z + 12, mats.paint, c);
      batch.add(P.box(1.2, 1.2, 26), mats.paint, P.M(x, 52, z - 8, 0, -0.5), c);
    }
  }
}
