// "Dockyard" TDM arena (docs/MAP_LAYOUT.md): 92 × 68 m, MIRROR-symmetric about x = 0 (west = blue, east = red).
//   authored for the WEST half with negative x; sym() replays it mirrored for the east half, so both teams get identical routes.
//   north lane  z −33…−12  container yard      · centre  x −14…14 warehouse with roof + gantries · south lane z 12…33 watchtower / sandbags / timber house
// Everything is seeded (kit.rng) and colliders come from fixed sizes, so every peer collides identically.
import * as THREE from 'three';
import * as P from './props';
import { Props, ModelKey, modelSize } from './models';
import { stainUV } from './textures';
import { range } from '../core/rng';
import { buildBackdrop } from './backdrop';

export type Shape = { x: number; z: number; sx: number; sz: number; c: string };
export type DockyardOut = { shapes: Shape[]; dyn: [number, number, boolean][]; spawns: [number, number][]; routes: [number, number][][] };
const PI = Math.PI;
const BLUE = 0x2c6cb5, RED = 0xb83a2a;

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
  const lane = new THREE.Mesh(metrePlane(96, 11), mats.asphalt);
  lane.rotation.x = -PI / 2; lane.position.y = 0.02; lane.receiveShadow = true; scene.add(lane);
  for (let x = -44; x <= 44; x += 4) if (Math.abs(x) > 15) B(2.2, 0.02, 0.16, x, 0.04, 0, mats.marking, 0xf2d13c);
  for (const z of [-5.15, 5.15]) for (const s of [-1, 1]) B(30, 0.02, 0.14, s * 30, 0.04, z, mats.marking, 0xe8e6de);
  const joint = 0x2e2b27;
  for (let z = -30; z <= 30; z += 6) if (Math.abs(z) > 6) B(92, 0.006, 0.03, 0, 0.004, z, mats.joint, joint);
  for (let x = -42; x <= 42; x += 6) for (const [z0, z1] of [[-34, -5.6], [5.6, 34]] as const) B(0.03, 0.006, z1 - z0, x, 0.004, (z0 + z1) / 2, mats.joint, joint);
  for (let i = 0; i < 14; i++) { const x = range(rng, -44, 44), z = (rng() < 0.5 ? -1 : 1) * range(rng, 7, 32); B(range(rng, 1.2, 3.4), 0.006, 0.05, x, 0.005, z, mats.joint, 0x1e1c1a, range(rng, 0, PI)); }
  // team safe-zone bars in front of each base
  for (const [s, c] of [[-1, BLUE], [1, RED]] as const) { B(0.45, 0.02, 24, s * 33.2, 0.04, 0, mats.marking, c); for (let z = -10; z <= 10; z += 2.5) B(1.6, 0.02, 0.18, s * 32.2, 0.045, z, mats.marking, c, 0.6); }
  const flat = (x: number, z: number, ry: number) => P.mul(P.M(x, 0.045, z, ry), P.M(0, 0, 0, 0, -PI / 2));
  P.stencil(k, flat(-27, 3.2, PI / 2), 3.4, 'KEEP CLEAR', 0xf2d13c); P.stencil(k, flat(27, -3.2, -PI / 2), 3.4, 'KEEP CLEAR', 0xf2d13c);

  // ------------------------------------------------------------ perimeter: precast wall with panel joints (reads as the arena boundary)
  const wallC = 0xdcccae;
  B(92, 3.2, 0.4, 0, 1.6, -34, mats.wallPanel, wallC); B(92, 0.12, 0.5, 0, 3.26, -34, mats.concrete, 0xbab6ae);
  B(92, 3.2, 0.4, 0, 1.6, 34, mats.wallPanel, wallC); B(92, 0.12, 0.5, 0, 3.26, 34, mats.concrete, 0xbab6ae);
  for (const s of [-1, 1]) { B(0.4, 3.2, 68, s * 46, 1.6, 0, mats.wallPanel, wallC); B(0.5, 0.12, 68, s * 46, 3.26, 0, mats.concrete, 0xbab6ae); }
  for (let x = -42; x <= 42; x += 4) for (const z of [-33.79, 33.79]) B(0.05, 3.1, 0.012, x, 1.6, z, mats.joint, 0x55504a);
  for (let z = -30; z <= 30; z += 4) for (const x of [-45.79, 45.79]) B(0.012, 3.1, 0.05, x, 1.6, z, mats.joint, 0x55504a);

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
  /** staggered sandbag wall from (x0,z0) to (x1,z1): rows × 0.22 m = half cover, collider along the line */
  function sandbags(x0: number, z0: number, x1: number, z1: number, rows = 5, y0 = 0) {
    const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0) - PI / 2, ux = (x1 - x0) / len, uz = (z1 - z0) / len, bl = 0.62;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bl / 2; const n = Math.ceil(len / bl);
      for (let i = 0; i < n; i++) {
        const t = Math.min(len - bl / 2, i * bl + bl / 2 - off + (r % 2 ? 0 : 0)); if (t < 0.15) continue;
        const sc = 0xb8a67a, v = range(rng, 0.82, 1.02);
        batch.add(P.box(bl * 0.97, 0.21, 0.4), mats.concrete, P.M(x0 + ux * t, y0 + 0.11 + r * 0.205, z0 + uz * t, ry + range(rng, -0.05, 0.05)), new THREE.Color(sc).multiplyScalar(v));
      }
    }
    P.footprint(k, (x0 + x1) / 2, (z0 + z1) / 2, len, 0.5, y0, rows * 0.205 + 0.03, ry, 'sandbags');
  }
  /** 1.1 m concrete low wall (crouch-peek cover) */
  const lowWall = (x: number, z: number, len: number, yaw: number) => { B(len, 1.1, 0.3, x, 0.55, z, mats.concrete, 0xa8a49c, yaw); B(len + 0.1, 0.1, 0.4, x, 1.15, z, mats.concrete, 0x9c9890, yaw); P.footprint(k, x, z, len, 0.4, 0, 1.2, yaw, 'lowwall'); };
  /** 2.4 m full-height concrete blast wall */
  const blast = (x: number, z: number, len: number, yaw: number, stripe?: number) => { B(len, 2.4, 0.4, x, 1.2, z, mats.concrete, 0xaaa69e, yaw); B(len + 0.1, 0.12, 0.5, x, 2.46, z, mats.concrete, 0x969288, yaw); if (stripe) B(len + 0.02, 0.5, 0.42, x, 1.7, z, mats.paint, stripe, yaw); P.footprint(k, x, z, len, 0.5, 0, 2.5, yaw, 'blast'); };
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
    // colliders in world space: two long walls + roof deck (walkable top, hollow inside)
    for (const sd of [-1, 1]) { const ox = -sn * sd * (hw - 0.1) , oz = -c * sd * (hw - 0.1); P.footprint(k, x + ox, z + oz, L, 0.2, 0, P.CH, yaw, 'container'); }
    P.footprint(k, x, z, L, P.CW, P.CH - 0.1, 0.1, yaw, 'container');
    shapes.push({ x, z, sx: Math.abs(c) * L + Math.abs(sn) * P.CW, sz: Math.abs(sn) * L + Math.abs(c) * P.CW, c: '#' + new THREE.Color(color).getHexString() });
  }
  function cont(sx: number, x: number, z: number, yaw: number, ft: 20 | 40, lv: number, cols: number[], brand: number) {
    const X = sx > 0 ? x : -x, Y = sx > 0 ? yaw : -yaw;
    P.containerStack(k, X, z, Y, ft, lv, cols, brand);
    const L = P.clen(ft), c = Math.abs(Math.cos(Y)), s = Math.abs(Math.sin(Y));
    shapes.push({ x: X, z, sx: c * L + s * P.CW, sz: s * L + c * P.CW, c: '#' + new THREE.Color(cols[0]).multiplyScalar(0.9).getHexString() });
  }
  const HX = 14, HZ = 10, HH = 6.2, WT = 0.3, GY = 3.0;

  // ------------------------------------------------------------ CENTRE: warehouse (28 × 20 × 6.2), 4 doors, roof + 2 gantries
  {
    const cl = mats.cladding, wc = 0xcdc3ae, hi = 0xdfe3e6, DW = 3;
    // concrete floor slab
    B(2 * HX - WT, 0.04, 2 * HZ - WT, 0, 0.02, 0, mats.concrete, 0xbfae90);
    for (const t of [-1, 1]) {
      // north/south faces (door x −3…3) and west/east faces (door z −3…3)
      for (const [a, b2] of [[-HX - WT / 2, -DW], [DW, HX + WT / 2]] as const) {
        blk(a, b2, t * HZ - WT / 2, t * HZ + WT / 2, 0, HH, cl, wc, 'wall', '#8a929a');
        B(b2 - a - 0.2, HH - 0.6, 0.03, (a + b2) / 2, 0.6 + (HH - 0.6) / 2, t * (HZ - WT / 2 - 0.02), mats.liner, hi);
      }
      blk(-DW, DW, t * HZ - WT / 2, t * HZ + WT / 2, 4.2, HH, cl, 0xb5ab94, 'wall');
      for (const [a, b2] of [[-HZ - WT / 2, -DW], [DW, HZ + WT / 2]] as const) {
        blk(t * HX - WT / 2, t * HX + WT / 2, a, b2, 0, HH, cl, wc, 'wall', '#8a929a');
        B(0.03, HH - 0.6, b2 - a - 0.2, t * (HX - WT / 2 - 0.02), 0.6 + (HH - 0.6) / 2, (a + b2) / 2, mats.liner, hi);
      }
      blk(t * HX - WT / 2, t * HX + WT / 2, -DW, DW, 4.2, HH, cl, 0xb5ab94, 'wall');
      // door frames: painted jamb posts + hazard-hatch kick strips
      for (const e of [-1, 1]) { B(0.3, 4.2, 0.4, e * DW, 2.1, t * HZ, mats.paint, 0x4e5a66); B(0.4, 4.2, 0.3, t * HX, 2.1, e * DW, mats.paint, 0x4e5a66); }
      B(2 * DW, 0.5, 0.42, 0, 4.0, t * HZ, mats.paint, t < 0 ? BLUE : RED); B(0.42, 0.5, 2 * DW, t * HX, 4.0, 0, mats.paint, t < 0 ? BLUE : RED);
    }
    // portal columns on the outside break the long flat cladding
    for (let i = -3; i <= 3; i++) for (const t of [-1, 1]) if (Math.abs(i * 4.67) > 3.6) B(0.34, HH, 0.22, i * 4.67, HH / 2, t * (HZ + 0.26), mats.paint, 0x4e5a66);
    // concrete plinth band
    for (const t of [-1, 1]) { B(2 * HX + 0.8, 0.9, 0.12, 0, 0.45, t * (HZ + 0.22), mats.concrete, 0xb4b0a8); B(0.12, 0.9, 2 * HZ + 0.4, t * (HX + 0.22), 0.45, 0, mats.concrete, 0xb4b0a8); }
    // roof slab with a 6 × 6 m open section over the centre
    const roofC = 0xa89f8c, RT = 0.3, RX = HX + 0.2, RZ = HZ + 0.2, HOLE = 3;
    const rp = (x0: number, x1: number, z0: number, z1: number) => { blk(x0, x1, z0, z1, HH - RT + 0.0, HH, cl, roofC, 'roof'); B(x1 - x0 - 0.1, 0.03, z1 - z0 - 0.1, (x0 + x1) / 2, HH - RT - 0.02, (z0 + z1) / 2, mats.liner, hi); };
    rp(-RX, RX, -RZ, -HOLE); rp(-RX, RX, HOLE, RZ); rp(-RX, -HOLE, -HOLE, HOLE); rp(HOLE, RX, -HOLE, HOLE);
    // kerb round the opening (visual) so it reads as a skylight well
    for (const [cx, cz, sx2, sz2] of [[0, -HOLE, 2 * HOLE + 0.3, 0.3], [0, HOLE, 2 * HOLE + 0.3, 0.3], [-HOLE, 0, 0.3, 2 * HOLE], [HOLE, 0, 0.3, 2 * HOLE]] as const) B(sx2, 0.22, sz2, cx, HH + 0.11, cz, mats.concrete, 0xb4b0a8);
    // parapet (1.1 m half cover); gaps at the four stair mouths
    const par = (x0: number, x1: number, z0: number, z1: number) => { blk(x0, x1, z0, z1, HH, HH + 1.1, cl, 0xb8bec4, 'parapet'); B(x1 - x0 + 0.06, 0.08, z1 - z0 + 0.06, (x0 + x1) / 2, HH + 1.14, (z0 + z1) / 2, mats.concrete, 0x9c9890); };
    for (const t of [-1, 1]) {
      const z0 = t * (HZ + 0.2) - (t > 0 ? 0.25 : 0), z1 = z0 + 0.25;
      for (const [a, b2] of [[-HX - 0.2, -6.7], [-3.9, 3.9], [6.7, HX + 0.2]] as const) par(a, b2, z0, z1);
      par(t * (HX + 0.2) - (t > 0 ? 0.25 : 0), t * (HX + 0.2) + (t > 0 ? 0 : 0.25), -HZ - 0.2, HZ + 0.2);
    }
    // roof furniture: AC units + a hatch block break the flat roof into fighting positions
    putSolid('aircon', -9, -5.5, 0, 'aircon', HH); putSolid('aircon', 9, -5.5, 0, 'aircon', HH);
    for (const sx of [-1, 1]) { blk(sx * 8 - 1.2, sx * 8 + 1.2, 4.6, 6.4, HH, HH + 1.5, cl, 0xb5ab94, 'hatch'); B(2.6, 0.08, 2.0, sx * 8, HH + 1.54, 5.5, mats.concrete, 0x8a8680); }
    for (const sx of [-1, 1]) putSolid('crate1', sx * 11.5, 0.5, 0.2 * sx, 'crate', HH);
    // stair flights up to the roof on the outside of both long faces (4 total, two per face)
    for (const t of [-1, 1]) for (const sx of [-1, 1]) {
      const z0 = t * (HZ + 0.2 + 1.1);
      stairs(sx * (HX - 0.0), z0, -sx, 0, 15, HH / 15, 0.55, 2.2, mats.concrete, 0xa8a49c, 'stairs');
      solid(sx * 4.875, 0, z0, 1.75, HH, 2.2, 'landing'); B(1.75, 0.12, 2.2, sx * 4.875, HH - 0.06, z0, mats.concrete, 0xa8a49c);
    }
    // two gantries (y 3.0) inside along both long walls, stairs at each end, 1.1 m solid guard on the open edge
    for (const t of [-1, 1]) {
      const gz0 = t * (HZ - WT / 2 - 1.6), gz1 = t * (HZ - WT / 2), z0 = Math.min(gz0, gz1), z1 = Math.max(gz0, gz1);
      blk(-9.8, 9.8, z0, z1, GY - 0.2, GY, mats.plate, 0x5a6066, 'gantry', '#5a6066');
      const ez = t * (HZ - WT / 2 - 1.6);
      blk(-9.8, 9.8, ez - 0.07, ez + 0.07, GY, GY + 1.1, mats.paint, 0xd9a800, 'rail');
      for (let x = -9; x <= 9; x += 3) B(0.3, GY - 0.2, 0.3, x, (GY - 0.2) / 2, ez - t * 0.2, mats.paint, 0x6a7078);
      for (const sx of [-1, 1]) { stairs(sx * (HX - WT / 2 - 0.05), t * (HZ - WT / 2 - 0.8), -sx, 0, 8, GY / 8, 0.5, 1.4, mats.plate, 0x5a6066, 'gstairs'); }
    }
    // north half: two interior containers hold E–W angles; south half: racking, barrels, pallets
    P.containerStack(k, -6, -4.3, 0, 20, 1, [0xc23a22], 1); P.containerStack(k, 6, -4.3, 0, 20, 1, [0x1f6fb2], 2);
    shapes.push({ x: -6, z: -4.3, sx: 6.1, sz: 2.5, c: '#c23a22' }, { x: 6, z: -4.3, sx: 6.1, sz: 2.5, c: '#1f6fb2' });
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const rx = sx * (6.5 + i * 3.4), rz = 7.7;
        for (const s of [-1, 1]) for (const t of [-1, 1]) B(0.12, 3.6, 0.12, rx + s * 1.5, 1.8, rz + t * 0.5, mats.paint, 0xd06a1e);
        for (const y of [0.15, 1.45, 2.75]) { for (const t of [-1, 1]) B(3.1, 0.12, 0.08, rx, y, rz + t * 0.5, mats.paint, 0x2d5a8a); B(3.0, 0.03, 1.0, rx, y + 0.06, rz, mats.wood, 0xcbbda4);
          for (const o of [-0.8, 0.8]) put('carton', P.M(rx + o, y + 0.07, rz + range(rng, -0.1, 0.1), range(rng, -0.1, 0.1))); }
        solid(rx, 0, rz, 3.2, 3.6, 1.2, 'rack');
      }
      barrelPallet(sx * 11.5, -7.5, 0.3); barrelPallet(sx * 12.2, 3.6, 0); cementPallet(sx * 2.6, 7.6, 0.1, 6); crateStack(sx * 2.2, -7.8, 0.2);
      put('floodHead', P.mul(P.M(sx * (HX - WT / 2 - 0.1), 5.2, 0, -sx * PI / 2), P.M(0, 0, 0, 0, 0.35)));
    }
    crateStack(0.2, 0.2, 0.3); putSolid('crate2', -2.0, -1.2, 0.5, 'crate'); putSolid('crate2', 1.9, 1.5, 0.2, 'crate'); putSolid('ibc', 0.4, -2.4, 0);
    // landmark band + banners
    B(2 * HX + 0.8, 0.5, 0.1, 0, HH - 0.7, -(HZ + 0.42), mats.paint, 0xe0d9c8);
    P.stencil(k, P.M(0, HH - 0.7, -(HZ + 0.5), PI), 6, 'ZONE C', 0x2a2a2a);
  }

  // ------------------------------------------------------------ both halves: bases, yards, plaza, south lane (west authored, east mirrored)
  const teamSpawns: [number, number][] = [];
  const sym = (fn: (s: number, X: (x: number) => number, team: number) => void) => { for (const s of [1, -1]) fn(s, (x: number) => (s > 0 ? x : -x), s > 0 ? BLUE : RED); };
  sym((s, X, team) => {
    /** mirrored axis-aligned solid (bounds given in west coordinates) */
    const W = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, mat: THREE.Material, c: THREE.ColorRepresentation, tag = 'wall', mini?: string) =>
      s > 0 ? blk(x0, x1, z0, z1, y0, y1, mat, c, tag, mini) : blk(-x1, -x0, z0, z1, y0, y1, mat, c, tag, mini);
    const crate = (x: number, z: number, ry: number) => crateStack(X(x), z, s * ry);
    const bagWall = (x0: number, z0: number, x1: number, z1: number, rows = 5, y0 = 0) => sandbags(X(x0), z0, X(x1), z1, rows, y0);
    const WALL = 0xd2cbbb, stripe = team;

    // ---- spawn base: 8 × 14 block house, 3 exits (centre door east + two side doors N/S), team stripe + banners
    const bx0 = -45.6, bx1 = -37.6, bz0 = -7, bz1 = 7, BH = 3.4, T = 0.3;
    W(bx0, bx0 + T, bz0, bz1, 0, BH, mats.concrete, WALL, 'wall', '#aaa'); // back wall
    W(bx1 - T, bx1, bz0, -1.7, 0, BH, mats.concrete, WALL, 'wall', '#aaa'); W(bx1 - T, bx1, 1.7, bz1, 0, BH, mats.concrete, WALL, 'wall', '#aaa'); W(bx1 - T, bx1, -1.7, 1.7, 2.6, BH, mats.concrete, WALL, 'wall');
    for (const t of [-1, 1]) {
      const zz0 = t < 0 ? bz0 : bz1 - T, zz1 = t < 0 ? bz0 + T : bz1;
      W(bx0, -43.0, zz0, zz1, 0, BH, mats.concrete, WALL, 'wall', '#aaa'); W(-40.4, bx1, zz0, zz1, 0, BH, mats.concrete, WALL, 'wall', '#aaa'); W(-43.0, -40.4, zz0, zz1, 2.5, BH, mats.concrete, WALL, 'wall');
    }
    W(bx0 - 0.15, bx1 + 0.15, bz0 - 0.15, bz1 + 0.15, BH, BH + 0.25, mats.concrete, 0x8c8880, 'roof'); // roof slab + overhang
    // team colour: painted band under the roof line + door surrounds + two vertical banners flanking the centre door
    for (const t of [-1, 1]) { B(8.6, 0.55, 0.06, X(-41.6), BH - 0.5, t * (bz1 + 0.17), mats.paint, team); }
    B(0.06, 0.55, 14.4, X(bx1 + 0.17), BH - 0.5, 0, mats.paint, team);
    for (const t of [-1, 1]) { B(0.05, 2.4, 1.1, X(bx1 + 0.15), 1.6, t * 3.0, mats.paint, team); B(0.06, 0.3, 1.1, X(bx1 + 0.16), 0.5, t * 3.0, mats.paint, 0xe8e0cc); }
    // interior dressing: ammo + supply crates, shelving, fuel cans, a cot-height table
    putSolid('ubox1', X(-44.9), -5.8, s * PI / 2); putSolid('ubox2', X(-44.9), 5.6, s * PI / 2); putSolid('crate1', X(-44.4), -4.6, 0.2); putSolid('crate1', X(-44.4), 4.4, -0.2);
    put('jerry', P.M(X(-43.6), 0, -6.2, 1)); put('jerry', P.M(X(-43.3), 0, -6.4, 2)); put('oiltin', P.M(X(-43.6), 0, 6.3, 0));
    cartonPallet(X(-39.0), -5.4, 0.3 * s); cartonPallet(X(-39.0), 5.4, -0.3 * s);
    B(1.4, 0.12, 0.7, X(-44.9), 0.8, 0, mats.wood, 0x8a7a62); B(0.1, 0.8, 0.6, X(-44.4), 0.4, 0.15, mats.wood, 0x6a5a48); solid(X(-44.9), 0, 0, 1.4, 0.9, 0.7, 'table');
    for (const [zz, ry2] of [[-2.2, 0], [2.2, 0]] as const) put('barrel2', P.M(X(-44.9), 0, zz, ry2));
    // blast wall in front of the centre door: no sightline into the base from the plaza, exits open round both ends
    W(-34.9, -34.5, -4.4, 4.4, 0, 2.6, mats.concrete, 0xa8a49c, 'blast', '#808890'); W(-34.95, -34.45, -4.4, 4.4, 1.5, 2.0, mats.paint, team, 'stripe');
    for (const t of [-1, 1]) lowWall(X(-36.0), t * 6.2, 2.6, 0); // low walls tighten the two corner exits
    // spawn points (inside, none in line with the centre door)
    for (const [px, pz] of [[-43.0, -3.6], [-43.0, 3.6], [-41.4, -4.4], [-41.4, 4.4], [-43.4, 0.2]] as const) teamSpawns.push([X(px), pz]);

    // ---- plaza between base and warehouse: sandbag nest, crate clusters, low walls, barrel pallets (cover every ≤ 12 m)
    bagWall(-24.5, -3.2, -24.5, 3.2); bagWall(-24.5, -3.2, -22.6, -3.2, 3); bagWall(-24.5, 3.2, -22.6, 3.2, 3);
    crate(-29.5, -7.4, 0.1); crate(-29.5, 7.4, -0.1); lowWall(X(-21), -8.2, 3.6, 0); lowWall(X(-21), 8.2, 3.6, 0);
    barrelPallet(X(-18.5), -3.9, 0.2); barrelPallet(X(-18.5), 3.9, -0.2); tyrePile(X(-30.5), -10.4); tyrePile(X(-30.5), 10.4);
    P.jersey(k, X(-27.5), -2.9, PI / 2 * s); P.jersey(k, X(-27.5), 2.9, PI / 2 * s);
    blast(X(-22.5), -11.0, 4.0, 0, team); blast(X(-22.5), 11.0, 4.0, 0, team);

    // ---- NORTH LANE: container yard (1–2 high, a doorless run-through, ramps to tops, offset cover breaks the long line)
    cont(s, -28, -16.4, 0, 40, 2, [0x1f6fb2, 0xc23a22], 0);
    cont(s, -12.5, -17.2, 0, 20, 1, [0xe07a1e], 1);
    cont(s, -30, -29.2, 0, 40, 1, [0x3f7f4a], 2);
    cont(s, -16, -27.4, PI / 2, 20, 1, [0xc23a22], 3);
    cont(s, -21, -22.4, PI / 2, 20, 1, [0x1f8f9a], 0);
    cont(s, -8, -27.8, 0.04, 20, 2, [0xd9a21b, 0x8c4a2a], 1);
    if (s > 0) tunnelBox(-37.5, -17.5, PI / 2, 0xb04a2a); else tunnelBox(37.5, -17.5, PI / 2, 0x2a6a9a);
    // ramps up to container tops (rise 2.59): from the lane onto the 1-high boxes
    stairs(X(-18.8), -17.2, s * 1, 0, 6, 0.4318, 0.55, 1.8, mats.plate, 0x6a625a, 'ramp'); // up onto the 20 ft box at x −12.5 (top y 2.59)
    stairs(X(-20.6), -29.2, -s, 0, 6, 0.4318, 0.55, 1.8, mats.plate, 0x6a625a, 'ramp'); // on to the 40 ft green box
    cratePile(X(-33), -12.4);
    barrelPallet(X(-5), -22, 0.4); barrelPallet(X(-13.5), -32.0, 0.1); cementPallet(X(-3.6), -30.5, 0.2, 6); tyrePile(X(-21.5), -32.2);
    P.jersey(k, X(-37), -24, PI / 2); P.jersey(k, X(-37), -27.2, PI / 2 * 1.04); P.jersey(k, X(-3), -16.8, 0.1);
    lowWall(X(-9.8), -23.5, 3.2, PI / 2);

    // ---- SOUTH LANE: watchtower + sandbag nests + timber house
    // watchtower: 4 legs, deck y 4.8 with sandbag parapet, canopy, stairs up the west side
    {
      const tx0 = -22.2, tx1 = -17.2, tz0 = 21.5, tz1 = 26.5, DY = 4.8;
      for (const lx of [tx0 + 0.3, tx1 - 0.3]) for (const lz of [tz0 + 0.3, tz1 - 0.3]) { W(lx - 0.25, lx + 0.25, lz - 0.25, lz + 0.25, 0, DY, mats.wood, 0x6e5a42, 'leg'); }
      for (const lz of [tz0 + 0.3, tz1 - 0.3]) for (const sg of [-1, 1]) { const dx = tx1 - tx0 - 0.6, dy = 3.6; batch.add(P.box(Math.hypot(dx, dy) - 0.2, 0.14, 0.12), mats.wood, P.M(X((tx0 + tx1) / 2), 2.6, lz, 0, 0, sg * Math.atan2(dy, dx) * s), 0x5e4c38); }
      W(tx0, tx1, tz0, tz1, DY - 0.25, DY, mats.wood, 0x85705a, 'deck', '#6e5a42');
      bagWall(tx0 + 0.25, tz0 + 0.25, tx1 - 0.25, tz0 + 0.25, 5, DY); bagWall(tx0 + 0.25, tz1 - 0.25, tx1 - 0.25, tz1 - 0.25, 5, DY);
      bagWall(tx1 - 0.25, tz0 + 0.25, tx1 - 0.25, tz1 - 0.25, 5, DY); bagWall(tx0 + 0.25, tz0 + 0.25, tx0 + 0.25, 22.3, 5, DY); bagWall(tx0 + 0.25, 24.1, tx0 + 0.25, tz1 - 0.25, 5, DY);
      for (const lx of [tx0 + 0.15, tx1 - 0.15]) for (const lz of [tz0 + 0.15, tz1 - 0.15]) B(0.14, 2.6, 0.14, X(lx), DY + 1.3 + 0.9, lz, mats.wood, 0x5e4c38);
      W(tx0 - 0.3, tx1 + 0.3, tz0 - 0.3, tz1 + 0.3, DY + 2.9, DY + 3.1, mats.paint, 0x7a7468, 'canopy'); // metal canopy
      W(tx0 - 0.4, tx1 + 0.4, tz0 - 0.1, tz0 + 0.1, DY + 2.6, DY + 3.0, mats.paint, team, 'band');
      stairs(X(-29.4), 23.2, s * 1, 0, 12, DY / 12, 0.6, 1.7, mats.wood, 0x85705a, 'tstairs');
      B(0.1, 1.2, 8, X(-26), DY / 2 + 1.1, 24.1 - 0.9, mats.wood, 0x6e5a42); // handrail visual (stairs side)
      shapes.push({ x: X((tx0 + tx1) / 2), z: 24, sx: tx1 - tx0, sz: 5, c: '#7a644a' });
    }
    // timber house (enterable, 3 openings)
    {
      const hx0 = -34.5, hx1 = -28.5, hz0 = 15.5, hz1 = 21, HT = 0.25, HHt = 2.8, wood = 0x9a8c74;
      W(hx0, hx0 + HT, hz0, 17.4, 0, HHt, mats.wood, wood, 'wall', '#8a7a62'); W(hx0, hx0 + HT, 18.6, hz1, 0, HHt, mats.wood, wood, 'wall', '#8a7a62'); // window gap west (legs too, sill below)
      W(hx0, hx0 + HT, 17.4, 18.6, 0, 1.0, mats.wood, wood, 'sill'); W(hx0, hx0 + HT, 17.4, 18.6, 2.0, HHt, mats.wood, wood, 'lintel');
      W(hx1 - HT, hx1, hz0, 17.3, 0, HHt, mats.wood, wood, 'wall', '#8a7a62'); W(hx1 - HT, hx1, 19.1, hz1, 0, HHt, mats.wood, wood, 'wall', '#8a7a62'); W(hx1 - HT, hx1, 17.3, 19.1, 2.3, HHt, mats.wood, wood, 'lintel'); // east door
      W(hx0, -32.2, hz0, hz0 + HT, 0, HHt, mats.wood, wood, 'wall', '#8a7a62'); W(-30.8, hx1, hz0, hz0 + HT, 0, HHt, mats.wood, wood, 'wall', '#8a7a62'); W(-32.2, -30.8, hz0, hz0 + HT, 2.3, HHt, mats.wood, wood, 'lintel'); // north door
      W(hx0, hx1, hz1 - HT, hz1, 0, HHt, mats.wood, wood, 'wall', '#8a7a62');
      W(hx0 - 0.4, hx1 + 0.4, hz0 - 0.4, hz1 + 0.4, HHt, HHt + 0.2, mats.wood, 0x6c5a44, 'roof');
      for (const px of [hx0, hx1 - 0.05]) for (let z = hz0 + 0.6; z < hz1; z += 1.3) B(0.08, HHt, 0.1, X(px + 0.1), HHt / 2, z, mats.wood, 0x6e5a42);
      putSolid('crate1', X(-32.3), 19.9, 0.3); putSolid('crate1', X(-30.2), 20.0, 0.1, 'crate'); put('trashbag', P.M(X(-33.5), 0, 20.4, 1));
      B(0.9, 0.9, 0.9, X(-29.4), 0.45, 15.9, mats.wood, 0x8a7a62); // crate by door visual
    }
    bagWall(-24, 14.2, -24, 18.4); bagWall(-24, 18.4, -26.2, 18.4, 3); bagWall(-35, 26.6, -31, 26.6); bagWall(-9, 17.4, -5.4, 17.4); bagWall(-5.4, 17.4, -5.4, 19.8, 3);
    crate(-28.8, 29.6, 0.2); crate(-13.8, 29.5, -0.1); crate(-9, 24.5, 0.3); crate(-24, 12.4, -0.1); cratePile(X(-14.6), 16.4);
    cont(s, -34, 30.6, 0, 20, 1, [0x2a5f8f], 3); stairs(X(-27.7), 30.6, -s, 0, 6, 0.4318, 0.55, 1.8, mats.plate, 0x6a625a, 'ramp');
    cont(s, -12.5, 24.8, PI / 2, 20, 1, [0x1f6fb2], 0);
    barrelPallet(X(-17.4), 31, 0.2); barrelPallet(X(-6.5), 30.5, -0.2); tyrePile(X(-27), 32.2); tyrePile(X(-13), 14.2); cementPallet(X(-3), 27.6, 0, 6); barrelPallet(X(-31), 12.8, 0.4);
    P.jersey(k, X(-20), 15.2, 0); P.jersey(k, X(-10), 21.2, PI / 2); lowWall(X(-3.6), 14.2, 3.4, 0);
    putSolid('hydrant', X(-35.5), 12.2, 0); putSolid('trash', X(-40), 10.5, s * 0.4);
    // masts (flood heads) at each end
    for (const [mx, mz, ry] of [[-44.6, -12.4, PI / 2], [-44.6, 12.4, PI / 2], [-25.8, -32.8, 0], [-25.8, 32.6, PI]] as const) mast(X(mx), mz, s > 0 ? ry : -ry);
  });
  // central cover outside the warehouse side doors (breaks N/S alley sightlines at x = 0)
  for (const t of [-1, 1]) { crateStack(t * 1.1, t * 14.6, 0.2 * t); crateStack(t * -2.4, t * 15.6, -0.1); }
  P.containerStack(k, 0, -23, PI / 2, 20, 2, [0x6b6f74, 0xc23a22], 2); shapes.push({ x: 0, z: -23, sx: 2.5, sz: 6.1, c: '#6b6f74' });
  sandbags(-2.5, 28, 2.5, 28, 5); sandbags(-2.5, 28, -2.5, 25.5, 3); sandbags(2.5, 28, 2.5, 25.5, 3);
  P.jersey(k, -6, -31, 0); P.jersey(k, 6, -31, 0); barrelPallet(0, -31.6, 0.1); tyrePile(0, 20);
  for (const [x, z] of [[-9.6, -12.8], [9.6, -12.8]] as const) put('floodStand', P.M(x, 0, z, PI));

  // ------------------------------------------------------------ grime decals
  const stain = (x: number, z: number, kind: number, s: number, ry = rng() * PI * 2, y = 0.03) =>
    batch.add(P.quad(s, s, stainUV(kind)), mats.stain, P.mul(P.M(x, y, z, ry), P.M(0, 0, 0, 0, -PI / 2)));
  for (const [x, z] of [[-30, 1.2], [30, -1.4], [-22, -4.4], [22, 4.4], [-16, 0], [16, 0]] as const) stain(x + range(rng, -1, 1), z, 0, range(rng, 1.4, 2.6));
  for (const [x, z] of [[-26, 0], [26, 0], [-40, 3], [40, -3]] as const) stain(x, z, 1, range(rng, 3, 4.5), range(rng, -0.2, 0.2) + (rng() < 0.5 ? 0 : PI));
  for (const [x, z] of [[-28, -14], [28, -14], [-12, -15], [12, -15], [-30, -27], [30, -27]] as const) stain(x + range(rng, -2, 2), z, 2, range(rng, 1.6, 2.8));
  for (const [x, z, ry] of [[-34, 3.6, PI / 2], [34, -3.6, -PI / 2], [-20, 2, 0.4], [20, -2, 2.6]] as const) stain(x, z, 3, range(rng, 4, 6), ry);
  for (let i = 0; i < 18; i++) { const x = range(rng, -42, 42), z = (rng() < 0.5 ? -1 : 1) * range(rng, 7, 31); if (!col.blocked(x, z, 0.8)) stain(x, z, i % 3 === 0 ? 2 : 0, range(rng, 0.8, 1.8)); }

  buildBackdrop(k, scene);

  // team-side bot routes (authored for the WEST team, east mirrors x). Straight legs, verified by __qa.routes().
  const routes: [number, number][][] = [
    // 0 centre: base door → plaza (round the sandbag nest) → warehouse west door → through the hall → east door
    [[-41, 0], [-36.4, 0], [-36.4, -5.4], [-33, -5.4], [-28, -5.4], [-21, -5.4], [-16, -5.4], [-16, -1], [-8, 0], [-4, 3.6], [4, 3.6], [8, 0], [15, 0]],
    // 1 north: side door → tunnel-free alley under the container yard → past the hall's north door
    [[-41.7, -4.6], [-41.7, -9.4], [-36, -11.6], [-30, -12.6], [-20, -13.6], [-12, -13.6], [-6, -13.6], [0, -13.0], [8, -13.0], [16, -14]],
    // 2 south: side door → plaza edge → flank past the sandbag nests
    [[-41.7, 4.6], [-41.7, 9.0], [-36, 9.8], [-27, 9.8], [-19, 10.4], [-10, 10.8], [-8, 13.2], [0, 13.2], [8, 13.2], [14, 12]],
    // 3 roof: plaza → north stair flight → roof landing → roof (parapet gap) → across to the far side
    [[-36.4, -5.4], [-33, -5.4], [-29.5, -9.6], [-19, -9.6], [-17, -11.3], [-6, -11.3], [-4.9, -11.3], [-4.9, -8.4], [-3, -7], [3, -7], [8, -7]],
    // 4 watchtower: west of the timber house, up the wooden stairs to the sandbagged deck
    [[-36.4, 5.4], [-33, 5.4], [-30, 9.6], [-37, 10.6], [-37, 24], [-31, 24], [-29.6, 23.2], [-24, 23.2], [-19.6, 24]],
    // 5 container yard: tunnel run-through → corridor between the stacks → alley → centre
    [[-41.7, -4.6], [-41.7, -9.4], [-37.5, -12.5], [-37.5, -22.2], [-33, -22.4], [-24.5, -22.4], [-24.5, -18.5], [-21, -18.6], [-14, -19.2], [-8, -20.2], [-4, -18.6], [8, -18.6]],
  ];
  return {
    shapes,
    dyn: [[-24, -6, false], [24, 6, true], [-8.4, -21, true], [8.4, 21.6, false], [-17.5, 18.5, false], [17.5, -18.8, true]],
    spawns: [...teamSpawns],
    routes,
  };

  // ============================================================ builders
  function pallet(x: number, z: number, ry: number) { const m = P.M(x, 0, z, ry); P.pallet(k, m); return m; }
  function barrelPallet(x: number, z: number, ry: number) {
    const m = pallet(x, z, ry);
    for (const [ox, oz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.22], [0.3, 0.22]] as const) put(pick(barrels), P.mul(m, P.M(ox, 0.144, oz, rng() * 6)));
    P.footprint(k, x, z, 1.25, 0.9, 0, 1.03, ry, 'drums');
  }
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
  /** 2 × 3 long crates with a small crate on top: 1.38 m, mantle-able with one jump (stackable step) */
  function crateStack(x: number, z: number, ry: number) {
    const m = P.M(x, 0, z, ry);
    for (let l = 0; l < 3; l++) for (const ox of [-0.265, 0.265]) put('crate2', P.mul(m, P.M(ox + range(rng, -0.02, 0.02), l * 0.46, range(rng, -0.03, 0.03), range(rng, -0.02, 0.02))));
    put('crate1', P.mul(m, P.M(range(rng, -0.1, 0.1), 1.38, range(rng, -0.25, 0.25), PI / 2 + range(rng, -0.3, 0.3))));
    P.footprint(k, x, z, 1.1, 1.22, 0, 1.38, ry, 'crates');
  }
  function cratePile(x: number, z: number) {
    put('crate1', P.M(x, 0, z, 0.1)); put('crate1', P.M(x + 0.9, 0, z + 0.05, -0.08)); put('crate1', P.M(x + 0.45, 0.35, z, 0.2));
    solid(x + 0.45, 0, z, 1.8, 0.7, 0.5, 'crates');
  }
  function tyrePile(x: number, z: number) {
    for (let i = 0; i < 4; i++) put('tyre', P.M(x + range(rng, -0.05, 0.05), 0.08 + i * 0.16, z + range(rng, -0.05, 0.05), rng() * 6, PI / 2));
    put('tyre', P.mul(P.M(x + 0.62, 0.3, z, rng()), P.M(0, 0, 0, 0, 0, 0.28)));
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
