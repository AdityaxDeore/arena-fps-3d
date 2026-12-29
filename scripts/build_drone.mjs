// Recon quadcopter (original design, authored as code because no Blender binary is available in this environment):
// lofted fuselage with a raised spine fairing and screwed side panels, 4 tapered carbon arms with hinge blocks,
// finned motor cans + machined bells, 2-blade twisted props (separate mesh, spun at runtime), tube landing skids,
// 2-axis gimbal with a red-lensed camera ball, GPS puck, strapped battery, vent grille, whip antennae.
// LOD chain is authored (segment counts + small-part culling), not decimated. Per-triangle sharp-edge distance (`_EDIST`) feeds the
// runtime edge-wear shader (src/world/wear.ts).  Run: node scripts/build_drone.mjs → public/assets/models/v8/drone_lod{0,1,2}.glb
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import path from 'node:path';
import fs from 'node:fs';
import { Parts, M, mul, loft, rrect, lathe, smoothBelow, tris } from './lib/meshkit.mjs';
import { writeGLB } from './lib/gltf_out.mjs';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const OUT = path.join(ROOT, 'public/assets/models/v8');
const PI = Math.PI;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// linear-space PBR factors (glTF)
const MATS = {
  shell: { color: [0.052, 0.056, 0.047], rough: 0.55, metal: 0 },      // olive-grey military paint (edge wear added at runtime)
  dark: { color: [0.028, 0.029, 0.031], rough: 0.42, metal: 0 },       // carbon / polymer
  metal: { color: [0.075, 0.075, 0.078], rough: 0.42, metal: 1 },          // grey-anodised machined aluminium
  motor: { color: [0.035, 0.035, 0.038], rough: 0.4, metal: 0.85 },      // dark anodised cans
  lens: { color: [0.35, 0.01, 0.005], rough: 0.04, metal: 0, emissive: [1, 0.06, 0.02] },
  glass: { color: [0.01, 0.011, 0.013], rough: 0.04, metal: 0.3 },
  led: { color: [0.2, 0.1, 0.01], rough: 0.3, metal: 0, emissive: [1, 0.35, 0.04] },
  rotor: { color: [0.03, 0.03, 0.032], rough: 0.38, metal: 0, double: true },
};

function build(q) {
  const P = new Parts(), R = new Parts();
  const seg = [28, 12, 6][q], cs = [3, 1, 1][q];
  // last arg was a convexity gain in the first pass; edge wear now comes from the exact sharp-edge distance (meshkit edgeDist)
  const add = (mat, g, m) => P.add(mat, g, m, 28);

  // ---------------------------------------------------------------- fuselage: lofted rounded section, tapered nose + tail
  const L0 = -0.3, L1 = 0.31;
  const env = t => Math.pow(Math.sin(PI * (0.035 + 0.93 * t)), 0.32);
  const W = t => (0.33 + 0.07 * Math.sin(PI * t)) * env(t) * (1 - 0.3 * ss(0.55, 1, t));
  const H = t => 0.165 * env(t) * (1 - 0.32 * ss(0.5, 1, t)) * (1 - 0.15 * ss(0.4, 0, t));
  const unit = rrect(1, 1, 0.26, cs + 1);
  add('shell', loft(unit, L0, L1, [30, 14, 7][q], t => ({ sx: W(t), sy: H(t), x: 0, y: 0.012 * ss(0.6, 1, t) - 0.006 * ss(0.3, 0, t) })), null, 2.6);
  // spine fairing (raised panel → real seam lines around it)
  const spine = rrect(1, 1, 0.4, cs + 1);
  add('shell', loft(spine, -0.2, 0.17, [16, 8, 4][q], t => ({ sx: 0.2 * (1 - 0.35 * ss(0.6, 1, t)), sy: 0.036 * Math.pow(Math.sin(PI * (0.06 + 0.88 * t)), 0.4), x: 0, y: H(0.5) / 2 + 0.004 })), null, 2.6);
  if (q < 2) {
    // side access panels with corner screws, both sides
    for (const s of [-1, 1]) {
      add('shell', new RoundedBoxGeometry(0.008, 0.052, 0.2, cs, 0.003), M(s * (W(0.45) / 2 + 0.002), 0.002, -0.02), 3);
      if (q === 0) for (const [y, z] of [[0.019, 0.08], [-0.019, 0.08], [0.019, -0.12], [-0.019, -0.12]])
        add('metal', new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 6), M(s * (W(0.45) / 2 + 0.007), y + 0.002, z, 0, 0, PI / 2));
    }
    // nose sensor window (dark glass band) + two obstacle sensors
    add('glass', new RoundedBoxGeometry(0.15, 0.022, 0.03, cs, 0.008), M(0, 0.006, L1 - 0.035, -0.25));
    for (const s of [-1, 1]) add('glass', new THREE.CylinderGeometry(0.011, 0.011, 0.01, seg / 2), M(s * 0.085, -0.008, L1 - 0.05, PI / 2 - 0.2, s * 0.5, 0));
    // vent grille: frame + slats ahead of the spine
    add('dark', new RoundedBoxGeometry(0.13, 0.01, 0.07, cs, 0.003), M(0, H(0.72) / 2 + 0.002, 0.2, 0.18));
    if (q === 0) for (let i = 0; i < 7; i++) add('metal', new THREE.BoxGeometry(0.11, 0.004, 0.004), M(0, H(0.72) / 2 + 0.008 - i * 0.0012, 0.177 + i * 0.008, 0.6));
  }

  // ---------------------------------------------------------------- top: strapped battery, GPS puck, antennae
  const top = H(0.5) / 2 + 0.04;
  add('dark', new RoundedBoxGeometry(0.14, 0.05, 0.2, cs, 0.012), M(0, top + 0.02, -0.04), 2.4);
  if (q < 2) {
    for (const z of [-0.1, 0.02]) add('dark', new RoundedBoxGeometry(0.152, 0.054, 0.018, cs, 0.004), M(0, top + 0.02, z));
    add('metal', new RoundedBoxGeometry(0.05, 0.012, 0.03, cs, 0.003), M(0, top + 0.05, 0.05));          // latch
  }
  add('dark', lathe([[0, 0], [0.036, 0], [0.04, 0.004], [0.038, 0.012], [0.02, 0.019], [0, 0.02]], seg), M(0, top + 0.045, -0.16));
  if (q < 2) for (const s of [-1, 1]) {
    const base = M(s * 0.07, top - 0.01, -0.2, -0.45, 0, s * 0.12);
    add('dark', new THREE.CylinderGeometry(0.011, 0.013, 0.016, seg / 2), base);
    add('dark', new THREE.CylinderGeometry(0.0032, 0.0042, 0.17, 6), mul(base, M(0, 0.09, 0)));
    add('dark', new THREE.SphereGeometry(0.006, 8, 6), mul(base, M(0, 0.176, 0)));
  }

  // ---------------------------------------------------------------- arms + motors (rotors go into their own mesh)
  const ARM_R = 0.47, rotorPos = [];
  for (const a of [PI / 4, 3 * PI / 4, 5 * PI / 4, 7 * PI / 4]) {
    const dx = Math.sin(a), dz = Math.cos(a), ry = a;           // arm points along (dx, dz)
    const root = M(dx * 0.14, 0.0, dz * 0.14, 0, ry, 0);
    // tapered rounded arm, 4° dihedral
    const sect = rrect(1, 1, 0.3, cs + 1);
    add('dark', loft(sect, 0, ARM_R - 0.14, [10, 5, 2][q], t => ({ sx: 0.052 - 0.018 * t, sy: 0.036 - 0.01 * t, x: 0, y: 0.03 * t })), mul(root, M(0, 0, 0, -0.07)), 2.4);
    // hinge block + screws at the root
    add('shell', new RoundedBoxGeometry(0.07, 0.05, 0.06, cs, 0.008), mul(root, M(0, 0.0, 0.03)));
    if (q === 0) for (const s of [-1, 1]) add('metal', new THREE.CylinderGeometry(0.006, 0.006, 0.004, 6), mul(root, M(s * 0.02, 0.026, 0.03)));
    if (q < 2) add('led', new THREE.BoxGeometry(0.01, 0.004, 0.016), mul(root, M(0, -0.02, 0.24)));
    // motor pod at the tip
    const tip = M(dx * ARM_R, 0.035, dz * ARM_R, 0, ry, 0);
    add('metal', lathe([[0, 0], [0.05, 0], [0.052, 0.004], [0.05, 0.01], [0, 0.01]], seg), mul(tip, M(0, -0.012, 0)));
    add('motor', lathe([[0.0, 0], [0.041, 0], [0.043, 0.004], [0.043, 0.042], [0.04, 0.046], [0.0, 0.046]], seg), tip);
    if (q < 2) { const nf = q === 0 ? 18 : 8; for (let i = 0; i < nf; i++) { const fa = (i / nf) * 2 * PI; add('motor', new THREE.BoxGeometry(0.004, 0.03, 0.012), mul(tip, M(Math.cos(fa) * 0.046, 0.022, Math.sin(fa) * 0.046, 0, -fa, 0))); } }
    add('metal', lathe([[0, 0], [0.044, 0], [0.044, 0.008], [0.036, 0.016], [0.018, 0.019], [0, 0.019]], seg), mul(tip, M(0, 0.046, 0)), 2.6);
    if (q === 0) for (let i = 0; i < 4; i++) { const sa = i * PI / 2 + PI / 4; add('motor', new THREE.CylinderGeometry(0.0035, 0.0035, 0.003, 6), mul(tip, M(Math.cos(sa) * 0.027, 0.064, Math.sin(sa) * 0.027))); }
    add('dark', new THREE.CylinderGeometry(0.03, 0.022, 0.03, seg / 2), mul(tip, M(0, -0.03, 0)));      // under-pod guard
    rotorPos.push([dx * ARM_R, 0.035 + 0.068, dz * ARM_R]);
  }

  // ---------------------------------------------------------------- landing skids (tube legs + skid bars + rubber feet)
  if (q < 2) for (const s of [-1, 1]) {
    for (const zz of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.09, -0.045, zz * 0.1), new THREE.Vector3(s * 0.13, -0.13, zz * 0.12), new THREE.Vector3(s * 0.16, -0.2, zz * 0.13)]);
      add('dark', new THREE.TubeGeometry(c, [12, 6][q], 0.008, [10, 6][q]), null, 1.6);
    }
    const skid = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.16, -0.185, -0.22), new THREE.Vector3(s * 0.16, -0.205, -0.17), new THREE.Vector3(s * 0.16, -0.205, 0.17), new THREE.Vector3(s * 0.16, -0.185, 0.22)]);
    add('dark', new THREE.TubeGeometry(skid, [24, 10][q], 0.009, [10, 6][q]), null, 1.6);
    if (q === 0) for (const z of [-0.12, 0.12]) add('dark', new THREE.CylinderGeometry(0.014, 0.014, 0.03, 12), M(s * 0.16, -0.206, z, PI / 2));
  }

  // ---------------------------------------------------------------- gimbal + camera ball with the red eye
  const gz = 0.17, gy = -0.065;
  add('dark', new RoundedBoxGeometry(0.1, 0.012, 0.08, cs, 0.003), M(0, gy, gz));
  if (q === 0) for (const [x, z] of [[-0.035, -0.028], [0.035, -0.028], [-0.035, 0.028], [0.035, 0.028]]) add('dark', new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), M(x, gy - 0.011, gz + z));
  add('metal', new RoundedBoxGeometry(0.13, 0.012, 0.04, cs, 0.004), M(0, gy - 0.022, gz), 2.2);
  for (const s of [-1, 1]) add('metal', new RoundedBoxGeometry(0.012, 0.075, 0.045, cs, 0.004), M(s * 0.059, gy - 0.06, gz), 2.2);
  const bc = M(0, gy - 0.085, gz, 0.15);                         // camera ball centre, pitched slightly down
  add('shell', new THREE.SphereGeometry(0.05, seg, Math.max(6, seg * 0.75)), bc, 1.2);
  for (const s of [-1, 1]) add('motor', new THREE.CylinderGeometry(0.018, 0.018, 0.012, seg / 2), mul(bc, M(s * 0.05, 0, 0, 0, 0, PI / 2)));
  add('motor', new THREE.CylinderGeometry(0.024, 0.026, 0.03, seg), mul(bc, M(0, 0, 0.05, PI / 2)));                    // lens barrel
  add('metal', new THREE.TorusGeometry(0.0215, 0.003, 6, seg), mul(bc, M(0, 0, 0.066)));                                 // rim
  add('lens', new THREE.SphereGeometry(0.02, seg, seg / 2, 0, 2 * PI, 0, PI * 0.42), mul(bc, M(0, 0, 0.056, PI / 2)));   // red eye
  if (q < 2) {
    add('motor', new THREE.CylinderGeometry(0.009, 0.009, 0.012, 12), mul(bc, M(0.028, 0.03, 0.04, PI / 2 + 0.3)));      // IR lens
    add('glass', new THREE.CircleGeometry(0.0075, 12), mul(bc, M(0.028, 0.032, 0.047, -0.3)));
  }

  // ---------------------------------------------------------------- rotor (one, instanced ×4 at runtime): hub + 2 twisted blades
  R.add('rotor', lathe([[0, 0], [0.017, 0], [0.018, 0.012], [0.012, 0.022], [0.004, 0.03], [0, 0.031]], seg), null);
  const blade = (sgn) => {
    const st = [14, 7, 3][q], sec = [10, 6, 4][q], pos = [], idx = [];
    for (let i = 0; i <= st; i++) {
      const t = i / st, r = 0.016 + t * 0.2, chord = 0.03 + 0.022 * Math.sin(PI * Math.min(1, t * 1.25)) - 0.012 * t, th = 0.004 * (1 - 0.6 * t);
      const tw = (0.38 - 0.28 * t) * sgn;
      for (let j = 0; j < sec; j++) {
        const u = (j / sec) * 2 * PI, cx = Math.cos(u) * chord / 2, cy = Math.sin(u) * th * (Math.cos(u) > 0 ? 0.6 : 1);
        // airfoil in (chord, thickness) rotated by twist about the radial axis
        pos.push(cx * Math.cos(tw) - cy * Math.sin(tw), 0.014 + cx * Math.sin(tw) + cy * Math.cos(tw), r * sgn);
      }
    }
    for (let i = 0; i < st; i++) for (let j = 0; j < sec; j++) { const a = i * sec + j, b = i * sec + (j + 1) % sec, c = a + sec, d = b + sec; sgn > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    return smoothBelow(g, 60);
  };
  R.add('rotor', blade(1), null); R.add('rotor', blade(-1), null);

  return { body: P.merged(), rotor: R.merged(), rotorPos };
}

fs.mkdirSync(OUT, { recursive: true });
const MAN = path.join(ROOT, 'src/world/v8_manifest.json');
const manifest = JSON.parse(fs.readFileSync(MAN, 'utf8'));
const counts = [];
for (let q = 0; q < 3; q++) {
  const { body, rotor, rotorPos } = build(q);
  const tb = [...body.values()].reduce((a, g) => a + tris(g), 0), tr = [...rotor.values()].reduce((a, g) => a + tris(g), 0);
  await writeGLB(path.join(OUT, `drone_lod${q}.glb`), [{ name: 'body', prims: body }, { name: 'rotor', prims: rotor }], MATS);
  counts.push(tb + 4 * tr);
  if (q === 0) manifest.drone = { rotorPos: rotorPos.map(p => p.map(v => +v.toFixed(4))), radius: 0.62 };
  console.log(`drone lod${q}: body ${tb} + 4 × rotor ${tr} = ${tb + 4 * tr} tris, ${(fs.statSync(path.join(OUT, `drone_lod${q}.glb`)).size / 1024).toFixed(0)} KB`);
}
manifest.drone.tris = counts;
fs.writeFileSync(MAN, JSON.stringify(manifest, null, 1) + '\n');
