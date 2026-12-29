// "Dockyard" TDM arena (docs/MAP_LAYOUT.md): 76 × 52 m, MIRROR-symmetric about x = 0 (west = blue, east = red).
//   Proportions follow BGMI's compact Warehouse TDM (spawn houses at the short ends, one central warehouse, container / crate cover between).
//   Everything is derived from player height 1.8 m and the ISO 20 ft container 6.058 × 2.438 × 2.591 m (no official BGMI numbers exist).
//   authored for the WEST half with negative x; sym() replays it mirrored for the east half, so both teams get identical routes.
// Everything is seeded (kit.rng) and colliders come from fixed sizes, so every peer collides identically.
import * as THREE from 'three';
import * as P from './props';
import { Props, ModelKey, modelSize } from './models';
import { stainUV } from './textures';
import { range } from '../core/rng';
import { buildBackdrop } from './backdrop';
import * as D from './detail';

export type Shape = { x: number; z: number; sx: number; sz: number; c: string };
export type DockyardOut = { shapes: Shape[]; dyn: [number, number, boolean][]; spawns: [number, number][]; routes: [number, number][][] };
/** playable half-extents: perimeter wall centres at x = ±MAP_HX, z = ±MAP_HZ */
export const MAP_HX = 38, MAP_HZ = 26;
/** the numbers the docs table and the elevation diagram are generated from */
export const DIMS = { mapX: 2 * MAP_HX, mapZ: 2 * MAP_HZ, whX: 24, whZ: 16, whH: 7.2, parapet: 1.1, door: [2.4, 3.0], gantry: 3.4,
  houseX: 8, houseZ: 10, houseH: 4.2, blastH: 2.4, ctn: [6.058, 2.438, 2.591], crate: 1.1, barrel: 0.9, crouch: 1.1, stand: 1.6, full: 2.4, player: 1.8 };
const PI = Math.PI;
const BLUE = 0x2c6cb5, RED = 0xb83a2a;
const WARM = [0x8a4a32, 0x5a6a3a, 0x7a6a48, 0x4a5a64, 0x9a7a3a, 0x6a3a2e]; // faded olive / rust / sand / slate container palette

export function buildDockyard(k: P.Kit, props: Props, scene: THREE.Scene, metrePlane: (w: number, h: number) => THREE.BufferGeometry): DockyardOut {
  const { b: batch, m: mats, col, rng } = k;
  const shapes: Shape[] = [];
  const B = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material, c?: THREE.ColorRepresentation, ry = 0) => batch.add(P.box(sx, sy, sz), mat, P.M(x, y, z, ry), c);
  const shade = () => range(rng, 0.88, 1.06);
  const put = (key: ModelKey, m: THREE.Matrix4, s = shade()) => { props.add(key, m, s); return m; };
  const putSolid = (key: ModelKey, x: number, z: number, yaw = 0, tag = key as string, y = 0) => {
    const s = modelSize(key); put(key, P.M(x, y, z, yaw)); P.footprint(k, x, z, s.x, s.z, y, s.y, yaw, tag);
  };
  const barrels: ModelKey[] = ['barrel1', 'barrel2', 'barrel3'];
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length) % a.length];
  /** axis-aligned solid: visual + collider (+ optional minimap shape) from bounds */
  const blk = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, mat: THREE.Material, c: THREE.ColorRepresentation, tag = 'wall', mini?: string) => {
    const sx = x1 - x0, sz = z1 - z0, sy = y1 - y0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    B(sx, sy, sz, cx, y0 + sy / 2, cz, mat, c); col.addBox(cx, y0, cz, sx, sy, sz, tag);
    if (mini) shapes.push({ x: cx, z: cz, sx, sz, c: mini });
  };
  /** collider only */
  const solid = (x: number, y0: number, z: number, sx: number, sy: number, sz: number, tag: string) => col.addBox(x, y0, z, sx, sy, sz, tag);

  // ------------------------------------------------------------ ground: asphalt lane, slab joints, team paint
  const lane = new THREE.Mesh(metrePlane(2 * MAP_HX, 6.4), mats.asphalt);
  lane.rotation.x = -PI / 2; lane.position.y = 0.02; lane.receiveShadow = true; scene.add(lane);
  for (const sz of [-1, 1]) {
    const edge = new THREE.Mesh(metrePlane(2 * MAP_HX, 1.1), mats.sandEdge);
    edge.rotation.x = -PI / 2; edge.rotation.z = sz > 0 ? 0 : PI; edge.position.set(0, 0.026, sz * 3.2 + sz * 0.15); edge.receiveShadow = true; scene.add(edge);
  }
  for (let x = -36; x <= 36; x += 4) if (Math.abs(x) > 13) B(2.2, 0.02, 0.16, x, 0.04, 0, mats.marking, 0xf2d13c);
  const joint = 0x2e2b27;
  for (let z = -24; z <= 24; z += 6) if (Math.abs(z) > 4) B(2 * MAP_HX, 0.006, 0.03, 0, 0.004, z, mats.joint, joint);
  for (let x = -36; x <= 36; x += 6) for (const [z0, z1] of [[-MAP_HZ, -3.4], [3.4, MAP_HZ]] as const) B(0.03, 0.006, z1 - z0, x, 0.004, (z0 + z1) / 2, mats.joint, joint);
  for (let i = 0; i < 12; i++) { const x = range(rng, -36, 36), z = (rng() < 0.5 ? -1 : 1) * range(rng, 5, 24); B(range(rng, 1.2, 3.4), 0.006, 0.05, x, 0.005, z, mats.joint, 0x1e1c1a, range(rng, 0, PI)); }
  // team safe-zone bars in front of each spawn house
  for (const [s, c] of [[-1, BLUE], [1, RED]] as const) { B(0.4, 0.02, 14, s * 26.2, 0.04, 0, mats.marking, c); }
  const flat = (x: number, z: number, ry: number) => P.mul(P.M(x, 0.045, z, ry), P.M(0, 0, 0, 0, -PI / 2));
  P.stencil(k, flat(-19.5, 2.2, PI / 2), 3.0, 'KEEP CLEAR', 0xf2d13c); P.stencil(k, flat(19.5, -2.2, -PI / 2), 3.0, 'KEEP CLEAR', 0xf2d13c);

  // ------------------------------------------------------------ perimeter: precast wall with panel joints (reads as the arena boundary)
  const wallC = 0xdcccae, PH = 3.6;
  for (const s of [-1, 1]) {
    B(2 * MAP_HX, PH, 0.4, 0, PH / 2, s * MAP_HZ, mats.wallPanel, wallC); B(2 * MAP_HX, 0.12, 0.5, 0, PH + 0.06, s * MAP_HZ, mats.concrete, 0xbab6ae);
    B(0.4, PH, 2 * MAP_HZ, s * MAP_HX, PH / 2, 0, mats.wallPanel, wallC); B(0.5, 0.12, 2 * MAP_HZ, s * MAP_HX, PH + 0.06, 0, mats.concrete, 0xbab6ae);
  }
  for (let x = -34; x <= 34; x += 4) for (const z of [-MAP_HZ + 0.21, MAP_HZ - 0.21]) B(0.05, PH - 0.1, 0.012, x, PH / 2, z, mats.joint, 0x55504a);
  for (let z = -22; z <= 22; z += 4) for (const x of [-MAP_HX + 0.21, MAP_HX - 0.21]) B(0.012, PH - 0.1, 0.05, x, PH / 2, z, mats.joint, 0x55504a);

  // ------------------------------------------------------------ helpers
  /** straight stair/ramp flight: stepped concrete solid (visual = collider), axis (ax,az) unit, rises n × riser */
  function stairs(x0: number, z0: number, ax: number, az: number, n: number, riser: number, tread: number, w: number, mat: THREE.Material, c: THREE.ColorRepresentation, tag = 'stairs') {
    const len = n * tread, rise = n * riser;
    for (let i = 0; i < n; i++) { const d = (i + 0.5) * tread; solid(x0 + ax * d, 0, z0 + az * d, ax ? tread : w, (i + 1) * riser, ax ? w : tread, tag); }
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(len, 0); sh.lineTo(len, rise);
    for (let i = n - 1; i >= 0; i--) { sh.lineTo(i * tread, (i + 1) * riser); sh.lineTo(i * tread, i * riser); }
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2);
    batch.add(g, mat, P.M(x0, 0, z0, Math.atan2(-az, ax)), c);
  }
  /** BGMI board ramp: a plank pair leaning on a container face. Visual = tilted boards + cleats on stilts; collider = fine steps under the plank (14 × 0.185 m) */
  function boardRamp(x0: number, z0: number, ax: number, az: number, run: number, rise: number, w = 1.7) {
    const n = 14, tread = run / n, riser = rise / n, ang = Math.atan2(rise, run), len = Math.hypot(run, rise);
    for (let i = 0; i < n; i++) { const d = (i + 0.5) * tread; solid(x0 + ax * d, 0, z0 + az * d, ax ? tread : w, (i + 1) * riser, ax ? w : tread, 'ramp'); }
    const cx = x0 + ax * run / 2, cz = z0 + az * run / 2, yaw = Math.atan2(-az, ax);
    const base = P.M(cx, rise / 2 + riser * 0.5 + 0.02, cz, yaw, 0, 0);
    const tilt = P.mul(base, P.M(0, 0, 0, 0, 0, ang));
    for (const sd of [-1, 1]) batch.add(P.box(len, 0.05, w / 2 - 0.04), mats.wood, P.mul(tilt, P.M(0, 0, sd * (w / 4))), 0x9a8460);
    for (let i = 1; i < 9; i++) batch.add(P.box(0.06, 0.04, w), mats.wood, P.mul(tilt, P.M(-len / 2 + i * len / 9, 0.04, 0)), 0x6e5a42);
    for (const sd of [-1, 1]) batch.add(P.box(len, 0.1, 0.05), mats.wood, P.mul(tilt, P.M(0, -0.05, sd * (w / 2 - 0.03))), 0x5e4c38);
    for (const e of [0.5, run - 0.5]) for (const sd of [-1, 1]) {
      const h = e / run * rise + riser * 0.5;
      batch.add(P.box(0.08, h, 0.08), mats.wood, P.M(x0 + ax * e + (az ? 0 : 0), h / 2, z0 + az * e, yaw).multiply(P.M(0, 0, sd * (w / 2 - 0.05))), 0x5e4c38);
    }
  }
  /** staggered sandbag wall from (x0,z0) to (x1,z1): rows × 0.205 m (5 rows = 1.03 m crouch cover), collider along the line */
  function sandbags(x0: number, z0: number, x1: number, z1: number, rows = 5, y0 = 0) {
    const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0) - PI / 2, ux = (x1 - x0) / len, uz = (z1 - z0) / len, bl = 0.62;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bl / 2; const n = Math.ceil(len / bl);
      for (let i = 0; i < n; i++) {
        const t = Math.min(len - bl / 2, i * bl + bl / 2 - off); if (t < 0.15) continue;
        const sc = 0xb8a67a, v = range(rng, 0.82, 1.02);
        batch.add(P.sandbagGeo(), mats.sandbag, P.M(x0 + ux * t, y0 + 0.105 + r * 0.2, z0 + uz * t, ry + range(rng, -0.07, 0.07), range(rng, -0.04, 0.04), range(rng, -0.05, 0.05)), new THREE.Color(sc).multiplyScalar(v * 1.05));
      }
    }
    P.footprint(k, (x0 + x1) / 2, (z0 + z1) / 2, len, 0.5, y0, rows * 0.205 + 0.03, ry, 'sandbags');
    shapes.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: Math.abs(x1 - x0) + 0.5, sz: Math.abs(z1 - z0) + 0.5, c: '#8a7c5c' });
  }
  /** 1.1 m (crouch) or 1.6 m (stand) concrete low wall */
  const lowWall = (x: number, z: number, len: number, yaw: number, h = 1.1) => {
    B(len, h, 0.3, x, h / 2, z, mats.slab, 0xb4b0a8, yaw); B(len + 0.1, 0.1, 0.4, x, h + 0.05, z, mats.slab, 0xa6a29a, yaw);
    chamfer(x, h + 0.005, z, len + 0.1, 0.2, yaw); wallJoints(x, z, len, h, 0.3, yaw);
    if (len > 2.4) stencilWall(x, h * 0.55, z, 0.17, yaw, len);
    P.footprint(k, x, z, len, 0.4, 0, h + 0.1, yaw, 'lowwall');
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); shapes.push({ x, z, sx: c * len + s * 0.4, sz: s * len + c * 0.4, c: '#8a867e' });
  };
  /** 2.4 m full-height concrete blast wall */
  const blast = (x: number, z: number, len: number, yaw: number, stripe?: number) => {
    B(len, 2.4, 0.4, x, 1.2, z, mats.slab, 0xb0aca4, yaw); B(len + 0.1, 0.12, 0.5, x, 2.46, z, mats.slab, 0x9c988e, yaw);
    chamfer(x, 2.405, z, len + 0.1, 0.26, yaw); wallJoints(x, z, len, 2.4, 0.4, yaw); stencilWall(x, 1.0, z, 0.21, yaw, len); B(len, 0.16, 0.5, x, 0.08, z, mats.slab, 0x9c988e, yaw); if (stripe) B(len + 0.02, 0.5, 0.42, x, 1.7, z, mats.paint, stripe, yaw);
    P.footprint(k, x, z, len, 0.5, 0, 2.5, yaw, 'blast');
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); shapes.push({ x, z, sx: c * len + s * 0.5, sz: s * len + c * 0.5, c: '#7c7a74' });
  };
  /** 45° rails along both top edges of a wall piece (reads as a chamfered cap) */
  const chamfer = (x: number, y: number, z: number, len: number, off: number, yaw: number) => {
    for (const sd of [-1, 1]) batch.add(P.box(len, 0.07, 0.07), mats.slab, P.mul(P.M(x, y, z, yaw), P.M(0, 0, sd * off, 0, PI / 4)), 0x9c988e);
  };
  /** vertical expansion joints every 3 m + ends, both faces */
  const wallJoints = (x: number, z: number, len: number, h: number, th: number, yaw: number) => {
    for (let u = -len / 2 + 0.01; u <= len / 2 + 0.001; u += Math.max(1.5, len / Math.max(1, Math.round(len / 3)))) for (const sd of [-1, 1])
      batch.add(P.box(0.025, h - 0.05, 0.012), mats.joint, P.mul(P.M(x, 0, z, yaw), P.M(u, h / 2, sd * (th / 2 + 0.001))), 0x1e1c1a);
  };
  /** unit number stencil on both faces (each faces outward) */
  const stencilWall = (x: number, y: number, z: number, th: number, yaw: number, len: number) => {
    const lab = ['B01', 'B02', 'B03', 'C01', 'C02', 'A03'][Math.floor(rng() * 6)] as P.Label, w = Math.min(1.1, len * 0.4);
    P.stencil(k, P.mul(P.M(x, y, z, yaw), P.M(len * 0.12, 0, th + 0.002)), w, lab, 0x2b2a28);
    P.stencil(k, P.mul(P.M(x, y, z, yaw + PI), P.M(len * 0.12, 0, th + 0.002)), w, lab, 0x2b2a28);
  };
  /** exact 1.1 m cube crate (crouch cover); levels stack to 2.2 m */
  const cube = (x: number, z: number, levels = 1, yaw = 0) => {
    for (let l = 0; l < levels; l++) P.crate({ ...k, col: l === 0 ? col : dummyCol }, x, z, 1.1, 1.1, 1.1, yaw + l * 0.12, l * 1.1);
    if (levels > 1) col.addBox(x, 0, z, 1.1, levels * 1.1, 1.1, 'crates');
    shapes.push({ x, z, sx: 1.1, sz: 1.1, c: '#7a6a4e' });
  };
  const dummyCol = { addBox: () => 0 } as unknown as typeof col;
  /** 2 × 2 drum block, `layers` × 0.88 m (2 layers = 1.76 m stand cover) */
  const drums = (x: number, z: number, layers = 2, ry = 0) => {
    for (let l = 0; l < layers; l++) for (const [ox, oz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) put(pick(barrels), P.M(x + ox, l * 0.9, z + oz, rng() * 6));
    P.footprint(k, x, z, 1.25, 1.25, 0, layers * 0.9, ry, 'drums'); shapes.push({ x, z, sx: 1.25, sz: 1.25, c: '#6a6a5e' });
  };
  /** open-ended (doorless) 20 ft container to run through: two corrugated walls + roof + floor, hollow collider */
  function tunnelBox(x: number, z: number, yaw: number, color: number) {
    const L = P.clen(20), hw = P.CW / 2, c = Math.cos(yaw), sn = Math.sin(yaw), base = P.faded(color);
    const m = P.M(x, 0, z, yaw);
    for (const sd of [-1, 1]) {
      batch.add(P.corrugated(L, P.CH - 0.1), mats.paint, P.mul(m, P.M(0, 0.05, sd * (hw - 0.04), sd > 0 ? 0 : PI)), base);
      batch.add(P.box(L, 0.16, 0.14), mats.paint, P.mul(m, P.M(0, 0.1, sd * (hw - 0.07))), base.clone().multiplyScalar(0.72));
      batch.add(P.box(L, 0.13, 0.14), mats.paint, P.mul(m, P.M(0, P.CH - 0.07, sd * (hw - 0.07))), base.clone().multiplyScalar(0.72));
      for (const e of [-1, 1]) batch.add(P.box(0.2, P.CH, 0.2), mats.paint, P.mul(m, P.M(e * (L / 2 - 0.1), P.CH / 2, sd * (hw - 0.1))), base.clone().multiplyScalar(0.72));
    }
    batch.add(P.box(L, 0.05, P.CW), mats.plate, P.mul(m, P.M(0, 0.03, 0)), 0x6a625a);
    batch.add(P.box(L, 0.05, P.CW), mats.paint, P.mul(m, P.M(0, P.CH - 0.03, 0)), base);
    for (const sd of [-1, 1]) { const ox = -sn * sd * (hw - 0.1), oz = -c * sd * (hw - 0.1); P.footprint(k, x + ox, z + oz, L, 0.2, 0, P.CH, yaw, 'container'); }
    P.footprint(k, x, z, L, P.CW, P.CH - 0.1, 0.1, yaw, 'container');
    shapes.push({ x, z, sx: Math.abs(c) * L + Math.abs(sn) * P.CW, sz: Math.abs(sn) * L + Math.abs(c) * P.CW, c: '#' + new THREE.Color(color).getHexString() });
  }
  function cont(sx: number, x: number, z: number, yaw: number, ft: 20 | 40, lv: number, cols: number[], brand: number) {
    const X = sx > 0 ? x : -x, Y = sx > 0 ? yaw : -yaw;
    P.containerStack(k, X, z, Y, ft, lv, cols, brand);
    const L = P.clen(ft), c = Math.abs(Math.cos(Y)), s = Math.abs(Math.sin(Y));
    shapes.push({ x: X, z, sx: c * L + s * P.CW, sz: s * L + c * P.CW, c: '#' + new THREE.Color(cols[0]).multiplyScalar(0.9).getHexString() });
  }
  const HX = 12, HZ = 8, HH = 7.2, WT = 0.3, GY = 3.4, DW = 1.2, DH = 3.0;

  // ------------------------------------------------------------ CENTRE: warehouse (24 × 16 × 7.2), 4 doors 2.4 × 3.0, roof + 2 gantries
  {
    const cl = mats.cladding, wc = 0xcdc3ae, hi = 0xdfe3e6;
    B(2 * HX - WT, 0.04, 2 * HZ - WT, 0, 0.02, 0, mats.floorIn, 0xd8d2c4);
    D.warehouseShell(k, { HX, HZ, HH, WT, DH, DW, blue: BLUE, red: RED });
    for (const t of [-1, 1]) {
      // north/south faces (door x −DW…DW) and west/east faces (door z −DW…DW)
      for (const [a, b2] of [[-HX - WT / 2, -DW], [DW, HX + WT / 2]] as const) {
        blk(a, b2, t * HZ - WT / 2, t * HZ + WT / 2, 0, HH, cl, wc, 'wall', '#8a8a82');
        B(b2 - a - 0.2, HH - 0.6, 0.03, (a + b2) / 2, 0.6 + (HH - 0.6) / 2, t * (HZ - WT / 2 - 0.02), mats.liner, hi);
      }
      blk(-DW, DW, t * HZ - WT / 2, t * HZ + WT / 2, DH, HH, cl, 0xb5ab94, 'wall');
      for (const [a, b2] of [[-HZ - WT / 2, -DW], [DW, HZ + WT / 2]] as const) {
        blk(t * HX - WT / 2, t * HX + WT / 2, a, b2, 0, HH, cl, wc, 'wall', '#8a8a82');
        B(0.03, HH - 0.6, b2 - a - 0.2, t * (HX - WT / 2 - 0.02), 0.6 + (HH - 0.6) / 2, (a + b2) / 2, mats.liner, hi);
      }
      blk(t * HX - WT / 2, t * HX + WT / 2, -DW, DW, DH, HH, cl, 0xb5ab94, 'wall');
      for (const e of [-1, 1]) { B(0.3, DH, 0.4, e * DW, DH / 2, t * HZ, mats.paint, 0x4e5a66); B(0.4, DH, 0.3, t * HX, DH / 2, e * DW, mats.paint, 0x4e5a66); }
      B(2 * DW, 0.4, 0.42, 0, DH + 0.25, t * HZ, mats.paint, t < 0 ? BLUE : RED); B(0.42, 0.4, 2 * DW, t * HX, DH + 0.25, 0, mats.paint, t < 0 ? BLUE : RED);
    }
    for (let i = -2; i <= 2; i++) for (const t of [-1, 1]) if (Math.abs(i * 4.8) > 2.2) B(0.34, HH, 0.22, i * 4.8, HH / 2, t * (HZ + 0.26), mats.paint, 0x4e5a66);
    for (const t of [-1, 1]) { B(2 * HX + 0.8, 0.9, 0.12, 0, 0.45, t * (HZ + 0.22), mats.slab, 0xb4b0a8); B(0.12, 0.9, 2 * HZ + 0.4, t * (HX + 0.22), 0.45, 0, mats.slab, 0xb4b0a8); }
    // roof slab with a 6 × 6 m open section over the centre
    const roofC = 0xc9c6bd, RT = 0.3, RX = HX + 0.2, RZ = HZ + 0.2, HOLE = 3;
    const rp = (x0: number, x1: number, z0: number, z1: number) => { blk(x0, x1, z0, z1, HH - RT, HH, mats.roofing, roofC, 'roof'); B(x1 - x0 - 0.1, 0.03, z1 - z0 - 0.1, (x0 + x1) / 2, HH - RT - 0.02, (z0 + z1) / 2, mats.liner, hi); };
    rp(-RX, RX, -RZ, -HOLE); rp(-RX, RX, HOLE, RZ); rp(-RX, -HOLE, -HOLE, HOLE); rp(HOLE, RX, -HOLE, HOLE);
    for (const [cx, cz, sx2, sz2] of [[0, -HOLE, 2 * HOLE + 0.3, 0.3], [0, HOLE, 2 * HOLE + 0.3, 0.3], [-HOLE, 0, 0.3, 2 * HOLE], [HOLE, 0, 0.3, 2 * HOLE]] as const) B(sx2, 0.22, sz2, cx, HH + 0.11, cz, mats.slab, 0xb4b0a8);
    // parapet (1.1 m half cover); gaps at the four stair mouths (x ±4.0…±6.5)
    const par = (x0: number, x1: number, z0: number, z1: number) => { blk(x0, x1, z0, z1, HH, HH + 1.1, cl, 0xb8bec4, 'parapet'); B(x1 - x0 + 0.06, 0.08, z1 - z0 + 0.06, (x0 + x1) / 2, HH + 1.14, (z0 + z1) / 2, mats.slab, 0x9c9890); };
    for (const t of [-1, 1]) {
      const z0 = t * (HZ + 0.2) - (t > 0 ? 0.25 : 0), z1 = z0 + 0.25;
      for (const [a, b2] of [[-HX - 0.2, -6.5], [-4.0, 4.0], [6.5, HX + 0.2]] as const) par(a, b2, z0, z1);
      par(t * (HX + 0.2) - (t > 0 ? 0.25 : 0), t * (HX + 0.2) + (t > 0 ? 0 : 0.25), -HZ - 0.2, HZ + 0.2);
    }
    D.roofDetail(k, HH, solid);
    // roof furniture: AC units + hatch blocks break the flat roof into fighting positions
    putSolid('aircon', -8.5, -4.6, 0, 'aircon', HH); putSolid('aircon', 8.5, -4.6, 0, 'aircon', HH);
    for (const sx of [-1, 1]) { blk(sx * 8.2 - 1.1, sx * 8.2 + 1.1, 3.6, 5.2, HH, HH + 1.5, cl, 0xb5ab94, 'hatch'); B(2.4, 0.08, 1.8, sx * 8.2, HH + 1.54, 4.4, mats.slab, 0x8a8680); }
    // stair flights to the roof on the outside of both long faces (4 total): 16 × 0.45 m rise, landing meets the parapet gap
    for (const t of [-1, 1]) for (const sx of [-1, 1]) {
      const z0 = t * (HZ + 0.2 + 1.1);
      stairs(sx * 12.5, z0, -sx, 0, 16, HH / 16, 0.4, 2.0, mats.slab, 0xa8a49c, 'stairs');
      solid(sx * 5.2, 0, z0, 1.8, HH, 2.0, 'landing'); B(1.8, 0.12, 2.0, sx * 5.2, HH - 0.06, z0, mats.slab, 0xa8a49c);
    }
    // two gantries (y 3.4) inside along both long walls, steep stairs at each end, 1.1 m solid guard on the open edge
    for (const t of [-1, 1]) {
      const gz0 = t * (HZ - WT / 2 - 1.5), gz1 = t * (HZ - WT / 2), z0 = Math.min(gz0, gz1), z1 = Math.max(gz0, gz1);
      blk(-8.2, 8.2, z0, z1, GY - 0.2, GY, mats.plate, 0x5a6066, 'gantry', '#5a6066');
      const ez = t * (HZ - WT / 2 - 1.5);
      blk(-8.2, 8.2, ez - 0.07, ez + 0.07, GY, GY + 1.1, mats.paint, 0xd9a800, 'rail');
      for (let x = -7.5; x <= 7.6; x += 3) B(0.3, GY - 0.2, 0.3, x, (GY - 0.2) / 2, ez - t * 0.2, mats.paint, 0x6a7078);
      for (const sx of [-1, 1]) stairs(sx * 8.2, t * (HZ - WT / 2 - 0.75), sx, 0, 9, GY / 9, 0.4, 1.4, mats.plate, 0x5a6066, 'gstairs');
    }
    // two parallel interior containers (peek lanes: 3.2 m N–S gap on the centre line, 8.9 m hall to the south) + crate stacks 1.1 / 2.2
    P.containerStack(k, -4.6, -3.2, 0, 20, 1, [0x8a4a32], 1); P.containerStack(k, 4.6, -3.2, 0, 20, 1, [0x4a5a64], 2);
    shapes.push({ x: -4.6, z: -3.2, sx: 6.1, sz: 2.5, c: '#8a4a32' }, { x: 4.6, z: -3.2, sx: 6.1, sz: 2.5, c: '#4a5a64' });
    // centre pickup point (M249-style spot): 2 crates + 1 stacked on the centre line, painted square on the slab
    cube(0, -0.6, 2); cube(0, 0.6, 2); B(2.4, 0.01, 2.4, 0, 0.05, 0, mats.marking, 0xf2d13c);
    for (const sx of [-1, 1]) {
      cube(sx * 8.6, 4.4, 1); cube(sx * 8.6, 5.6, 2); cube(sx * 3.4, 5.2, 1); cube(sx * 3.4, 6.5, 1);
      drums(sx * 10.6, -5.6, 1); drums(sx * 10.4, 1.8, 2);
      put('floodHead', P.mul(P.M(sx * (HX - WT / 2 - 0.1), 5.6, 0, -sx * PI / 2), P.M(0, 0, 0, 0, 0.35)));
    }
    B(2 * HX + 0.8, 0.5, 0.1, 0, HH - 0.7, -(HZ + 0.42), mats.paint, 0xe0d9c8);
    P.stencil(k, P.M(0, HH - 0.7, -(HZ + 0.5), PI), 5, 'ZONE C', 0x2a2a2a);
  }

  // ------------------------------------------------------------ both halves (west authored, east mirrored)
  const teamSpawns: [number, number][] = [];
  const sym = (fn: (s: number, X: (x: number) => number, team: number) => void) => { for (const s of [1, -1]) fn(s, (x: number) => (s > 0 ? x : -x), s > 0 ? BLUE : RED); };
  sym((s, X, team) => {
    /** mirrored axis-aligned solid (bounds given in west coordinates) */
    const W = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, mat: THREE.Material, c: THREE.ColorRepresentation, tag = 'wall', mini?: string) =>
      s > 0 ? blk(x0, x1, z0, z1, y0, y1, mat, c, tag, mini) : blk(-x1, -x0, z0, z1, y0, y1, mat, c, tag, mini);
    const bagWall = (x0: number, z0: number, x1: number, z1: number, rows = 5, y0 = 0) => sandbags(X(x0), z0, X(x1), z1, rows, y0);
    const ramp = (x0: number, z0: number, ax: number, az: number, run: number, rise: number) => boardRamp(X(x0), z0, s * ax, az, run, rise);
    const WALL = 0xbfbbb2;

    // ---- spawn house 8 (x) × 10 (z) × 4.2 m: back wall at the perimeter, centre door east, two side doors (N/S), team band + banners
    const bx0 = -37.5, bx1 = -29.5, bz0 = -5, bz1 = 5, BH = DIMS.houseH, T = 0.3;
    W(bx0, bx0 + T, bz0, bz1, 0, BH, mats.plaster, WALL, 'wall', '#9a968c');
    W(bx1 - T, bx1, bz0, -1.2, 0, BH, mats.plaster, WALL, 'wall', '#9a968c'); W(bx1 - T, bx1, 1.2, bz1, 0, BH, mats.plaster, WALL, 'wall', '#9a968c'); W(bx1 - T, bx1, -1.2, 1.2, DH, BH, mats.plaster, WALL, 'wall');
    for (const t of [-1, 1]) {
      const zz0 = t < 0 ? bz0 : bz1 - T, zz1 = t < 0 ? bz0 + T : bz1;
      W(bx0, -34.6, zz0, zz1, 0, BH, mats.plaster, WALL, 'wall', '#9a968c'); W(-32.2, bx1, zz0, zz1, 0, BH, mats.plaster, WALL, 'wall', '#9a968c'); W(-34.6, -32.2, zz0, zz1, DH, BH, mats.plaster, WALL, 'wall');
    }
    W(bx0 - 0.15, bx1 + 0.15, bz0 - 0.15, bz1 + 0.15, BH, BH + 0.2, mats.plaster, 0xb8b2a4, 'roof');
    B(bx1 - bx0 + 0.3, 0.05, bz1 - bz0 + 0.3, X((bx0 + bx1) / 2), BH + 0.225, 0, mats.roofing, 0xc9c6bd);
    D.houseShell(k, { cx: X((bx0 + bx1) / 2), BH, DH, team, mirror: s, doorX: X(-33.4) });
    for (const t of [-1, 1]) B(8.6, 0.5, 0.06, X(-33.5), BH - 0.45, t * (bz1 + 0.17), mats.paint, team);
    B(0.06, 0.5, 10.4, X(bx1 + 0.17), BH - 0.45, 0, mats.paint, team);
    for (const t of [-1, 1]) { B(0.05, 2.2, 1.0, X(bx1 + 0.15), 1.5, t * 2.6, mats.paint, team); B(0.06, 0.3, 1.0, X(bx1 + 0.16), 0.5, t * 2.6, mats.paint, 0xe8e0cc); }
    // interior dressing
    putSolid('ubox1', X(-36.8), -4.2, s * PI / 2); putSolid('ubox2', X(-36.8), 4.0, s * PI / 2); putSolid('crate1', X(-36.4), -2.8, 0.2); putSolid('crate1', X(-36.4), 2.6, -0.2);
    put('jerry', P.M(X(-35.6), 0, -4.4, 1)); put('oiltin', P.M(X(-35.6), 0, 4.4, 0));
    B(1.2, 0.12, 0.7, X(-36.8), 0.8, 0, mats.wood, 0x8a7a62); B(0.1, 0.8, 0.6, X(-36.4), 0.4, 0.15, mats.wood, 0x6a5a48); solid(X(-36.8), 0, 0, 1.2, 0.9, 0.7, 'table');
    // 2.4 m blast wall in front of the centre door (no sightline into the spawn); exits open round both ends
    W(-27.35, -26.95, -2.2, 2.2, 0, DIMS.blastH, mats.slab, 0xb0aca4, 'blast', '#7c7a74'); W(-27.4, -26.9, -2.2, 2.2, 1.4, 1.9, mats.paint, team, 'stripe');
    // spawn points inside (none in line with the centre door)
    for (const [px, pz] of [[-33.2, -3.2], [-33.2, 3.2], [-31.6, -3.6], [-31.6, 3.6], [-34.4, 0.2]] as const) teamSpawns.push([X(px), pz]);

    // ---- front of the house: 20 ft containers on the z axis with BGMI board ramps leaning on their outer ends
    cont(s, -23.5, -6.5, PI / 2, 20, 1, [WARM[1]], 0); cont(s, -23.5, 6.5, PI / 2, 20, 1, [WARM[0]], 1);
    ramp(-23.5, -14.1, 0, 1, 4.6, DIMS.ctn[2]); ramp(-23.5, 14.1, 0, -1, 4.6, DIMS.ctn[2]);
    // plaza between the containers and the hall: two 1.1 m crates with a 2.7 m gap, stand-height wall pieces beside the door lane
    cube(X(-17.8), -1.9, 1, 0.1); cube(X(-17.8), 1.9, 1, -0.1); lowWall(X(-15.4), -5.6, 2.8, PI / 2, 1.6); lowWall(X(-15.4), 5.6, 2.8, PI / 2, 1.6);
    cube(X(-30.5), -7.6, 1, 0.2); cube(X(-30.5), 7.6, 2, -0.2);

    // ---- NORTH lane (z < 0): lane A 8.8 m (z −8…−16.8) in front of the hall, lane B 6.8 m (z −19.8…−26) behind the container row
    cont(s, -21, -18.2, 0, 40, 1, [WARM[2]], 2); ramp(-9.9, -18.2, -1, 0, 4.8, DIMS.ctn[2]);
    cont(s, -33.2, -17.6, 0, 20, 2, [WARM[3], WARM[5]], 3);
    cont(s, -8.5, -22.6, 0, 20, 1, [WARM[4]], 1);
    if (s > 0) tunnelBox(-33.6, -22.9, 0, 0x6a5a3a); else tunnelBox(33.6, -22.9, 0, 0x3a5a6a);
    cube(X(-10.5), -10.9, 2, 0.3); cube(X(-6), -11.4, 2, -0.2); drums(X(-6.4), -14.4, 2); drums(X(-17), -12.6, 2); lowWall(X(-31), -11.4, 3.0, 0, 1.1);
    drums(X(-27.5), -23.4, 2); cube(X(-16), -23.6, 1, 0.2); cube(X(-14.7), -23.3, 1, 0.0);
    P.jersey(k, X(-3.6), -17.4, 0.0); shapes.push({ x: X(-3.6), z: -17.4, sx: 3, sz: 0.6, c: '#8a867e' });

    // ---- SOUTH lane (z > 0): train-carriage style 40 ft run, 2-high stack, sandbag nests and barrel blocks
    cont(s, -17.5, 18.6, 0, 40, 1, [WARM[5]], 0); ramp(-7.0, 18.6, -1, 0, 4.4, DIMS.ctn[2]);
    cont(s, -31.5, 17.8, 0, 20, 2, [WARM[1], WARM[2]], 1);
    cont(s, -6.5, 22.8, 0, 20, 1, [WARM[3]], 3);
    cube(X(-12), 12.8, 2, 0.1); cube(X(-12), 14.0, 2, -0.2); blast(X(-26), 21.4, 2.8, PI / 2, team); drums(X(-6.2), 14.4, 2); lowWall(X(-31), 11.8, 3.0, 0, 1.6);
    bagWall(-9, 13.4, -9, 11.6, 5); bagWall(-9, 13.4, -6.4, 13.4, 5); drums(X(-9), 17.0, 2); cube(X(-20.5), 11.2, 2, 0.1); cube(X(-20.5), 12.4, 2, -0.1); cube(X(-6), 11.4, 2, 0.2); lowWall(X(-27), 12.9, 5.0, 0, 1.6); cube(X(-28.6), -18.2, 2, 0.1);
    cube(X(-36), 24.0, 1, 0.0); tyrePile(X(-14.8), 23.4); tyrePile(X(-3.4), 22.8);
    putSolid('hydrant', X(-36.6), 8.4, 0); putSolid('trash', X(-36.4), -11.0, s * 0.4);
    // masts (flood heads) at each end
    for (const [mx, mz, ry] of [[-36.6, -10.6, PI / 2], [-36.6, 10.6, PI / 2], [-18, -25.0, 0], [-18, 25.0, PI]] as const) mast(X(mx), mz, s > 0 ? ry : -ry);
  });
  // central cover outside the hall's N/S doors (3.6 m door lane) and the lane break at x = 0
  for (const t of [-1, 1]) { cube(-2.3, t * 10.4, 2, 0.1 * t); cube(2.3, t * 10.4, 1, -0.1 * t); }
  P.containerStack(k, 0, -20.6, PI / 2, 20, 2, [0x6b6f74, 0x8a4a32], 2); shapes.push({ x: 0, z: -20.6, sx: 2.5, sz: 6.1, c: '#6b6f74' });
  P.containerStack(k, 0, 20.6, PI / 2, 20, 2, [0x5a6a3a, 0x7a6a48], 1); shapes.push({ x: 0, z: 20.6, sx: 2.5, sz: 6.1, c: '#5a6a3a' });
  P.jersey(k, -6, -25, 0); P.jersey(k, 6, -25, 0); drums(0, -24.4, 2); drums(0, 24.4, 1);

  // ------------------------------------------------------------ grime decals
  const stain = (x: number, z: number, kind: number, s: number, ry = rng() * PI * 2, y = 0.03) =>
    batch.add(P.quad(s, s, stainUV(kind)), mats.stain, P.mul(P.M(x, y, z, ry), P.M(0, 0, 0, 0, -PI / 2)));
  for (const [x, z] of [[-24, 1.2], [24, -1.4], [-18, -2.4], [18, 2.4]] as const) stain(x + range(rng, -1, 1), z, 0, range(rng, 1.4, 2.6));
  for (const [x, z] of [[-20, 0], [20, 0], [-34, 2]] as const) stain(x, z, 1, range(rng, 3, 4.5), range(rng, -0.2, 0.2) + (rng() < 0.5 ? 0 : PI));
  for (const [x, z] of [[-22, -14], [22, -14], [-12, -13], [12, -13], [-22, 14], [22, 14]] as const) stain(x + range(rng, -2, 2), z, 2, range(rng, 1.6, 2.8));
  for (let i = 0; i < 14; i++) { const x = range(rng, -35, 35), z = (rng() < 0.5 ? -1 : 1) * range(rng, 5, 24); if (!col.blocked(x, z, 0.8)) stain(x, z, i % 3 === 0 ? 2 : 0, range(rng, 0.8, 1.8)); }

  buildBackdrop(k, scene);

  // team-side bot routes (authored for the WEST team, east mirrors x). Straight legs, verified by __qa.routes().
  const routes: [number, number][][] = [
    // 0 centre: house door → round the blast wall → plaza gap between the crates → hall west door → through the hall → east side
    [[-31, 0], [-28.4, 0], [-28.4, -3.0], [-26, -3.0], [-26, 0], [-19.5, 0], [-13, 0], [-8, 0.2], [-2, 2.4], [2, 2.4], [8, 0.2], [13, 0]],
    // 1 north lane A: side door → round the container ramp (north side) → hall north face → past the N door
    [[-33.4, -5.6], [-33.4, -9.2], [-28.5, -9.8], [-27, -15.4], [-13, -15.4], [-11, -12.8], [-4, -12.8], [0, -12.8], [6, -12.4]],
    // 2 south lane A: mirror image of 1 across the hall
    [[-33.4, 5.6], [-33.4, 13.6], [-28, 14.8], [-27, 15.8], [-20, 15.8], [-14, 15.8], [-7, 15.8], [0, 15.4], [4.5, 15.6]],
    // 3 roof: plaza → hall corner → north stair flight → landing → roof → across
    [[-26, -2.6], [-20.5, -2.6], [-16.5, -3.5], [-14.3, -3.8], [-13.4, -9.3], [-12.3, -9.3], [-6.1, -9.3], [-5.2, -9.3], [-5.2, -7.2], [-3, -6.2], [3, -6.2], [8, -6.2]],
    // 4 south yard: side door → lane B behind the carriage container → centre
    [[-33.4, 5.6], [-33.4, 9.6], [-36.9, 12.4], [-36.9, 20.6], [-30, 24.0], [-24, 24.0], [-20, 23.0], [-14, 21.2], [-9, 20.6], [-4.5, 20.6]],
    // 5 north yard: tunnel run-through → lane B → centre
    [[-33.4, -5.6], [-33.4, -9.2], [-36.9, -13.4], [-36.9, -22.9], [-30, -22.9], [-24, -22.8], [-19, -22.4], [-13, -21.6], [-6, -20.2], [-4, -18.4]],
  ];
  return {
    shapes,
    dyn: [[-21, -3.6, false], [21, 3.6, true], [-7.4, -17.6, true], [7.4, 17.8, false], [-26, 14, false], [26, -14, true]],
    spawns: [...teamSpawns],
    routes,
  };

  // ============================================================ builders
  function tyrePile(x: number, z: number) {
    for (let i = 0; i < 4; i++) put('tyre', P.M(x + range(rng, -0.05, 0.05), 0.08 + i * 0.16, z + range(rng, -0.05, 0.05), rng() * 6, PI / 2));
    col.addCyl(x, z, 0.32, 0, 0.66, 'tyres');
  }
  /** 10 m galvanised mast with a cross arm and three flood heads aimed into the yard (local +Z) */
  function mast(x: number, z: number, ry: number) {
    const m = P.M(x, 0, z, ry), g = 0x9a9c9e;
    batch.add(P.cyl(0.38, 0.42, 0.6, 16), mats.concrete, P.mul(m, P.M(0, 0.3, 0)), 0xb5b2aa);
    batch.add(P.cyl(0.08, 0.15, 9.6, 12), mats.metal, P.mul(m, P.M(0, 0.6 + 4.8, 0)), g);
    batch.add(P.box(2.2, 0.12, 0.12), mats.metal, P.mul(m, P.M(0, 10.1, 0.12)), g);
    for (const ox of [-0.85, 0, 0.85]) put('floodHead', P.mul(m, P.M(ox, 10.2, 0.25, 0, 0.55)).multiply(new THREE.Matrix4().makeScale(2.2, 2.2, 2.2)), 1);
    col.addCyl(x, z, 0.4, 0, 10, 'pole');
  }
}
