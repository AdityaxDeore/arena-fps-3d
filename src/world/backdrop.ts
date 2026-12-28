// Everything beyond the perimeter wall, seen through the haze (docs/PLAN_V4.md §2, chunk 1 item 6):
//   east   x 46…132 container stacks + crane apron; quay edge at x = QX with fenders and bollards; harbour water;
//          3 ship-to-shore cranes (one boom raised) working a berthed ~300 m container ship
//   south  sheds, a chimney and a city skyline 200–450 m out, low hills behind
//   north/west  sheds and container blocks
// Real-world proportions (STS crane: 30.5 m rail gauge, 18 m leg spacing, boom at 46 m, 60 m outreach, apex 76 m;
// ship: 300 × 44 m, 14 m freeboard). Distant geometry uses the untextured `far` material so it never shimmers,
// and the scene's exponential fog gives the aerial perspective.
import * as THREE from 'three';
import * as P from './props';
import { mulberry32, range } from '../core/rng';

export const QX = 132;            // quay edge (x); water beyond
export const WATER_Y = -2.4;      // harbour level below the yard slab
const PI = Math.PI;
const Y = new THREE.Vector3(0, 1, 0);

export function buildBackdrop(k: P.Kit, scene: THREE.Scene) {
  const { b: batch, m: mats } = k;
  const r = mulberry32(4242);
  const far = mats.far, glass = mats.farGlass;
  batch.shadow(far, false, true); batch.shadow(glass, false, false);
  const B = (sx: number, sy: number, sz: number, x: number, y: number, z: number, c: THREE.ColorRepresentation, ry = 0, mat: THREE.Material = far) => batch.add(P.box(sx, sy, sz), mat, P.M(x, y, z, ry), c);
  /** square-section member from a to b */
  const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, c: THREE.ColorRepresentation) => {
    const d = b.clone().sub(a), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
    batch.add(P.box(w, h, len), far, new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(1, 1, 1)), c);
  };
  /** round tension member / rope from a to b */
  const rod = (a: THREE.Vector3, b: THREE.Vector3, rad: number, c: THREE.ColorRepresentation) => {
    const d = b.clone().sub(a), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d.normalize());
    batch.add(P.cyl(rad, rad, len, 6), far, new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(1, 1, 1)), c);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const BOX_COLS = [0x8b3a2e, 0x2c4a6a, 0x3d6d6c, 0x4a5a3a, 0x6a6c6a, 0x9a7a3a, 0x6a2e2a, 0x46647e, 0xa9a59a, 0x7a4a2a, 0x355a48];
  const boxCol = () => P.faded(BOX_COLS[Math.floor(r() * BOX_COLS.length)]).multiplyScalar(range(r, 0.85, 1.1));

  // ---------------------------------------------------------------- quay: concrete face, cope, fenders, bollards
  B(1.2, -WATER_Y + 1.5, 900, QX + 0.6, (WATER_Y - 1.5) / 2, 0, 0x8e8a82);              // quay wall face
  B(0.5, 0.25, 900, QX - 0.25, 0.12, 0, 0xc9b14a);                                     // painted cope edge
  for (let z = -440; z <= 440; z += 16) {
    B(0.9, 2.4, 1.6, QX + 1.6, -1.2, z, 0x1a1a1a);                                     // cell fenders
    batch.add(P.cyl(0.22, 0.3, 0.55, 10), far, P.M(QX - 1.2, 0.27, z + 8), 0x2a2c2e);  // bollards
  }
  // crane rails
  for (const x of [QX - 4, QX - 4 - 30.5]) B(0.3, 0.08, 900, x, 0.04, 0, 0x3b3a38);

  // ---------------------------------------------------------------- harbour water
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1600), mats.water);
  water.rotation.x = -PI / 2; water.position.set(QX + 700, WATER_Y, 0); water.receiveShadow = false;
  scene.add(water);

  // ---------------------------------------------------------------- container ship berthed alongside
  ship(QX + 2.5 + 22, -10, 300);

  // ---------------------------------------------------------------- ship-to-shore cranes
  sts(-82, false); sts(-14, false); sts(54, true);

  // ---------------------------------------------------------------- yard stacks between the wall and the crane apron
  for (const [x0, z0, rows, bays] of [[56, -120, 6, 8], [56, 30, 6, 7], [-120, -60, 6, 6], [-112, 60, 6, 5], [-40, -110, 6, 6], [20, -118, 5, 6]] as const)
    for (let i = 0; i < bays; i++) for (let j = 0; j < rows; j++) {
      const lv = 1 + Math.floor(r() * 4);
      for (let l = 0; l < lv; l++) B(2.44, 2.59, 12.19, x0 + j * 2.75, 1.3 + l * 2.6, z0 + i * 12.8, boxCol());
    }
  // RTG cranes over the east stacks (yellow-grey portal frames)
  for (const z of [-60, 84]) for (const x of [55, 76]) {
    for (const s of [-1, 1]) for (const t of [-1, 1]) B(0.9, 18, 0.9, x + s * 11.5, 9, z + t * 4, 0xc9a43a);
    for (const t of [-1, 1]) B(24, 1.4, 1.2, x, 18.4, z + t * 4, 0xc9a43a);
    B(4, 2.4, 9, x + 6, 19.8, z, 0xd8d6cf);
  }

  // ---------------------------------------------------------------- sheds (pitched roofs) north / west / south
  for (const [x, z, w, d, h, c] of [[-40, -78, 44, 20, 12, 0xa4abb0], [26, -86, 32, 22, 15, 0x8f979c], [-104, 6, 22, 46, 11, 0xb3aa98], [-58, 78, 38, 22, 10, 0x9aa3a8], [62, 80, 30, 20, 10, 0xa8a196], [-150, 120, 60, 30, 14, 0x9c9a92]] as const) {
    B(w, h, d, x, h / 2, z, c);
    for (const s of [-1, 1]) batch.add(P.box(w + 0.6, 0.25, d / 2 + 0.6), far, P.M(x, h + d * 0.08, z + s * d / 4, 0, s * 0.16), 0x7d858a);
    for (let i = -2; i <= 2; i++) B(4.5, 4.8, 0.2, x + i * (w / 5), 2.4, z + d / 2 + 0.05, 0x5a6066);   // roller doors
    B(w * 0.9, 0.9, 0.12, x, h - 1.4, z + d / 2 + 0.05, 0, 0, glass);                                       // clerestory band
  }

  // ---------------------------------------------------------------- south: chimney + gas holder + city skyline + hills
  {
    const cx = -150, cz = 210;
    batch.add(P.cyl(2.2, 3.4, 82, 20), far, P.M(cx, 41, cz), 0xb8b2a6);
    for (const y of [70, 76]) batch.add(P.cyl(2.35, 2.35, 3, 20), far, P.M(cx, y, cz), 0xa83a2a);
    batch.add(P.cyl(14, 14, 22, 28), far, P.M(cx + 50, 11, cz - 20), 0x8a9296);
    for (let a = 0; a < 12; a++) batch.add(P.box(0.6, 24, 0.6), far, P.M(cx + 50 + Math.cos(a / 12 * PI * 2) * 14.4, 12, cz - 20 + Math.sin(a / 12 * PI * 2) * 14.4), 0x6a7074);
  }
  for (let i = 0; i < 46; i++) {
    const x = range(r, -420, 110), z = range(r, 230, 470), w = range(r, 16, 34), d = range(r, 14, 30);
    const h = (z > 330 ? range(r, 30, 95) : range(r, 14, 48)) * (Math.abs(x + 150) < 120 ? 1.2 : 0.8);
    const c = new THREE.Color().setHSL(range(r, 0.06, 0.6), range(r, 0.03, 0.12), range(r, 0.42, 0.68));
    B(w, h, d, x, h / 2, z, c, range(r, -0.2, 0.2));
    // window bands (dark glazing every 3.4 m floor) on the two faces that look at the yard
    const ry = 0;
    for (let y = 4; y < h - 2; y += 3.4) B(w * 0.86, 1.5, d + 0.3, x, y, z, 0, ry, glass);
    if (r() < 0.4) B(w * 0.4, 3, d * 0.4, x, h + 1.5, z, 0x6a6e70);                          // rooftop plant
  }
  // hills: low noisy ridge far south / south-west, melting into the haze
  {
    const W = 1600, D = 260, nx = 120, nz = 18;
    const g = new THREE.PlaneGeometry(W, D, nx, nz); g.rotateX(-PI / 2);
    const p = g.attributes.position, n2 = mulberry32(77);
    const ph = [n2() * 6, n2() * 6, n2() * 6];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), t = (z + D / 2) / D; // 0 front … 1 back
      const ridge = 0.55 + 0.25 * Math.sin(x / 140 + ph[0]) + 0.13 * Math.sin(x / 53 + ph[1]) + 0.07 * Math.sin(x / 21 + ph[2]);
      p.setY(i, Math.max(0, ridge * 95 * Math.sin(Math.min(1, t * 1.25) * PI * 0.5) - 4));
    }
    g.computeVertexNormals();
    batch.add(g, far, P.M(-200, 0, 640), 0x5d6a52);
  }

  // ================================================================ builders
  /** container ship alongside the quay: stern at zc − L/2, bow toward +z */
  function ship(cx: number, zc: number, L: number) {
    const HB = 22, FB = 14, deck = WATER_Y + FB, stations = 64, levels = 7;
    const z0 = zc - L / 2;
    /** half-beam at hull station t (0 stern → 1 bow) and height fraction v (0 below waterline → 1 deck) */
    const half = (t: number, v: number) => {
      const stern = Math.min(1, 0.82 + t * 6), bowT = Math.max(0, (t - 0.74) / 0.26);
      const bow = Math.cos(Math.pow(bowT, 1.35 - 0.5 * v) * PI * 0.5);
      return HB * stern * Math.max(0.02, bow) * (0.96 + 0.04 * v);
    };
    const rake = (v: number) => v * v * 9; // stem rakes forward toward the deck
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const hullC = new THREE.Color(0x26323d), boot = new THREE.Color(0x5e2620), white = new THREE.Color(0xd8d6cf);
    const ring = (t: number, v: number, s: number) => {
      const y = WATER_Y - 3 + v * (FB + 3);
      const zz = z0 + t * L + (t > 0.74 ? rake(v) * ((t - 0.74) / 0.26) : 0);
      pos.push(cx + s * half(t, v), y, zz);
      const c = y < WATER_Y + 0.9 ? boot : y > deck - 0.9 ? white : hullC;
      col.push(c.r, c.g, c.b);
    };
    for (const s of [-1, 1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= stations; i++) for (let j = 0; j <= levels; j++) ring(i / stations, j / levels, s);
      for (let i = 0; i < stations; i++) for (let j = 0; j < levels; j++) {
        const a = base + i * (levels + 1) + j, b = a + levels + 1;
        if (s > 0) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    // deck + transom (flat)
    const deckBase = pos.length / 3;
    for (let i = 0; i <= stations; i++) for (const s of [-1, 1]) {
      const t = i / stations; pos.push(cx + s * half(t, 1), deck, z0 + t * L + (t > 0.74 ? rake(1) * ((t - 0.74) / 0.26) : 0)); col.push(0.36, 0.35, 0.33);
    }
    for (let i = 0; i < stations; i++) { const a = deckBase + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const tr = pos.length / 3;
    for (const [s, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) { pos.push(cx + s * half(0, v), WATER_Y - 3 + v * (FB + 3), z0); col.push(hullC.r, hullC.g, hullC.b); }
    idx.push(tr, tr + 2, tr + 1, tr + 1, tr + 2, tr + 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const hull = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'hull', vertexColors: true, roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide }));
    hull.matrixAutoUpdate = false; scene.add(hull);

    // accommodation block + bridge with full-beam wings + funnel, ~20 % from the stern
    const za = z0 + L * 0.2;
    for (let l = 0; l < 9; l++) { const w = 30 - l * 0.6; B(w, 3.6, 13, cx, deck + 1.8 + l * 3.6, za, white); B(w + 0.1, 1.4, 13.1, cx, deck + 2.2 + l * 3.6, za, 0, 0, glass); }
    const bridgeY = deck + 9 * 3.6 + 1.8;
    B(2 * HB + 2, 3.4, 10, cx, bridgeY, za + 1.5, white); B(2 * HB + 2.1, 1.6, 10.1, cx, bridgeY + 0.4, za + 1.5, 0, 0, glass);
    B(16, 0.5, 8, cx, bridgeY + 2, za, 0x9a9a96);
    beam(V(cx, bridgeY + 2, za - 2), V(cx, bridgeY + 13, za - 2), 0.6, 0.6, 0xd0d0ca);                   // radar mast
    B(7, 0.3, 0.6, cx, bridgeY + 11, za - 2, 0xd0d0ca);
    B(9, 16, 10, cx, deck + 8, za - 13, 0xd8d6cf); B(9.2, 3, 10.2, cx, deck + 17, za - 13, 0x2a2a2a);  // funnel
    // container bays (40 ft along z) aft and forward of the accommodation, hatch covers below
    const bay = 13.1;
    const bays: number[] = [];
    for (let z = z0 + L * 0.05; z < za - 32; z += bay) bays.push(z);
    for (let z = za + 9; z < z0 + L * 0.86; z += bay) bays.push(z);
    for (const zb of bays) {
      const t = (zb + bay / 2 - z0) / L, hb = Math.min(half(t, 1), half(Math.min(1, t + 0.02), 1)) - 1.2;
      const rows = Math.max(2, Math.floor((2 * hb) / 2.5)), w = rows * 2.5;
      B(w + 0.6, 1.2, 12.5, cx, deck + 0.6, zb + bay / 2, 0x4a4e52);                                    // hatch cover
      const tiers = 3 + Math.floor(r() * 5);
      for (let i = 0; i < rows; i++) {
        const xx = cx - w / 2 + 1.25 + i * 2.5, n = Math.max(1, tiers - (r() < 0.25 ? Math.floor(r() * 3) : 0));
        for (let l = 0; l < n; l++) B(2.44, 2.59, 12.19, xx, deck + 1.2 + 1.3 + l * 2.6, zb + bay / 2, boxCol());
      }
      B(w + 1.2, 6, 0.6, cx, deck + 3, zb + 0.3, 0x8a8e88);                                              // lashing bridge
    }
    // forecastle breakwater + foremast
    const zf = z0 + L * 0.9;
    for (const s of [-1, 1]) beam(V(cx + s * 12, deck + 2, zf - 4), V(cx, deck + 2, zf + 4), 0.6, 4, white);
    beam(V(cx, deck, z0 + L * 0.95), V(cx, deck + 14, z0 + L * 0.95), 0.6, 0.6, 0xd0d0ca);
  }

  /** ship-to-shore container crane on the quay at z; `raised` = boom stowed up */
  function sts(z: number, raised: boolean) {
    const xw = QX - 4, xl = xw - 30.5, hz = 9, top = 46, red = 0x9c4836, wht = 0xcfcfc8, dark = 0x2e3032;
    for (const x of [xw, xl]) {
      for (const s of [-1, 1]) {
        beam(V(x, 1.6, z + s * hz), V(x, top - 1, z + s * hz * 0.85), 1.7, 1.7, red);                     // legs (slight taper inboard)
        for (const t of [-1, 1]) B(2.6, 1.3, 2.2, x, 0.65, z + s * hz + t * 1.6, dark);                    // travel bogies
      }
      B(1.5, 1.5, 2 * hz + 4, x, 1.9, z, red);                                                              // sill beam
      beam(V(x, 16, z - hz), V(x, top - 2, z + hz * 0.85), 0.8, 0.8, red);                                // X bracing in the leg frame
      beam(V(x, 16, z + hz), V(x, top - 2, z - hz * 0.85), 0.8, 0.8, red);
      B(1.6, 1.6, 2 * hz * 0.85 + 1.6, x, top - 1, z, red);                                                 // upper tie
    }
    for (const s of [-1, 1]) B(30.5 + 1.6, 2.2, 1.6, (xw + xl) / 2, 17, z + s * hz, red);                  // portal beams
    // trolley girders over the backreach + boom over the water (two box girders 9 m apart)
    const back = xl - 18, out = xw + 62, hinge = V(xw, top + 1, z);
    for (const s of [-1, 1]) {
      B(xw - back, 2.6, 1.6, (xw + back) / 2, top + 1, z + s * 4.5, wht);
      if (raised) beam(hinge.clone().add(V(0, 0, s * 4.5)), hinge.clone().add(V(Math.cos(1.33) * 62, Math.sin(1.33) * 62, s * 4.5)), 1.6, 2.4, wht);
      else B(out - xw, 2.4, 1.6, (out + xw) / 2, top + 1, z + s * 4.5, wht);
    }
    // boom side lattice: verticals + diagonals every 6 m (reads as a truss at distance)
    if (!raised) for (let x = xw + 3; x < out - 2; x += 6) for (const s of [-1, 1]) {
      beam(V(x, top + 2.2, z + s * 4.5), V(x + 3, top + 5.5, z + s * 4.5), 0.35, 0.35, wht);
      beam(V(x + 3, top + 5.5, z + s * 4.5), V(x + 6, top + 2.2, z + s * 4.5), 0.35, 0.35, wht);
      if (x + 6 < out) beam(V(x + 3, top + 5.5, z - 4.5), V(x + 3, top + 5.5, z + 4.5), 0.3, 0.3, wht);
    }
    // A-frame apex + fore / back stays
    const apex = V(xw - 6, 76, z);
    for (const s of [-1, 1]) {
      beam(V(xw, top + 2, z + s * hz * 0.85), apex.clone().add(V(0, 0, s * 3)), 1.3, 1.3, red);
      beam(V(xl + 4, top + 2, z + s * hz * 0.85), apex.clone().add(V(0, 0, s * 3)), 1.3, 1.3, red);
      if (!raised) for (const fx of [xw + 26, xw + 46, out - 2]) rod(apex.clone().add(V(0, 0, s * 3)), V(fx, top + 2.4, z + s * 4.5), 0.18, 0x6a6a66);
      else rod(apex.clone().add(V(0, 0, s * 3)), hinge.clone().add(V(Math.cos(1.33) * 60, Math.sin(1.33) * 60, s * 4.5)), 0.18, 0x6a6a66);
      rod(apex.clone().add(V(0, 0, s * 3)), V(back + 2, top + 2.4, z + s * 4.5), 0.18, 0x6a6a66);
    }
    B(2, 2, 2 * 3 + 2, apex.x, apex.y, z, red);
    batch.add(P.box(0.6, 0.6, 0.6), mats.lamp, P.M(apex.x, apex.y + 1.4, z), 0xff3020);                     // obstruction light
    // machinery house on the backreach, stair tower on the landside leg
    B(14, 7, 11, back + 9, top + 6, z, 0xd6d4cc); B(14.1, 1.1, 11.1, back + 9, top + 6.5, z, 0, 0, glass);
    for (let y = 3; y < top - 2; y += 3.2) B(2.6, 0.2, 2.6, xl - 2.6, y, z - hz - 1.6, 0x8a8a84);
    beam(V(xl - 2.6, 0, z - hz - 1.6), V(xl - 2.6, top, z - hz - 1.6), 0.25, 0.25, 0x8a8a84);
    if (!raised) {
      // trolley + operator cab + hoist ropes + spreader carrying a box down to the ship
      const tx = xw + 20 + r() * 20;
      B(9, 3, 10.5, tx, top + 3.6, z, 0xd6d4cc);
      B(3.2, 2.6, 3, tx - 2, top - 2.4, z - 3, 0xd6d4cc); B(3.3, 1.4, 3.1, tx - 2, top - 2.2, z - 3, 0, 0, glass);
      const hy = 20 + r() * 12;
      for (const s of [-1, 1]) for (const t of [-1, 1]) rod(V(tx + s * 0.9, top + 2, z + t * 2.5), V(tx + s * 0.9, hy + 1.6, z + t * 2.5), 0.05, 0x2a2a2a);
      B(2.6, 0.6, 12.5, tx, hy + 1.3, z, 0xc9a43a);
      B(2.44, 2.59, 12.19, tx, hy - 0.3, z, boxCol());
    }
  }
}
