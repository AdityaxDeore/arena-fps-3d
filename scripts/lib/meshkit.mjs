// Offline mesh-authoring helpers for the v8 hero props (drone, rifle detail): three.js geometry → glTF primitives,
// exact sharp-edge distance (edge wear), lofted tubes, tapered/rounded profiles. Node only, no DOM.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** non-indexed → indexed, normals/uv kept, everything else dropped */
export function clean(g) {
  let o = g.index ? g : mergeVertices(g, 1e-6);
  for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv'].includes(k)) o.deleteAttribute(k);
  if (!o.attributes.normal) o.computeVertexNormals();
  if (!o.attributes.uv) o.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(o.attributes.position.count * 2), 2));
  return o;
}

/** transform + collect */
export class Parts {
  constructor() { this.byMat = new Map(); }
  /** add a part (transformed by m); every part gets its own sharp-edge distance field (`edist`) */
  add(mat, geo, m, sharpDeg = 32) {
    let g = clean(geo.clone());
    if (m) g.applyMatrix4(m);
    g = edgeDist(g, sharpDeg);
    if (!this.byMat.has(mat)) this.byMat.set(mat, []);
    this.byMat.get(mat).push(g);
    return g;
  }
  merged() {
    const out = new Map();
    for (const [mat, gs] of this.byMat) out.set(mat, mergeGeometries(gs, false));
    return out;
  }
}

export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : s);
  return m;
};
export const mul = (...ms) => ms.reduce((a, b) => a.clone().multiply(b));

/**
 * Exact per-fragment distance (metres) to the nearest SHARP edge of the triangle, for edge wear that stays crisp on
 * low-poly hard-surface meshes (vertex convexity smears across big faces). Output is non-indexed; attribute `edist`
 * (vec3): at triangle corner j, component i = height of the triangle over edge i when j == i, else 0, so the interpolated
 * component is the distance to edge i. Edges whose dihedral angle is below `sharpDeg` (smooth / coplanar diagonals)
 * get a constant 9 m, i.e. never wear. Open (boundary) edges count as sharp.
 */
export function edgeDist(geo, sharpDeg = 32) {
  const g = (geo.index ? geo : mergeVertices(geo, 1e-6)).clone();
  const pos = g.attributes.position, idx = g.index.array, T = idx.length / 3;
  const key = i => `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const wid = new Int32Array(pos.count), wmap = new Map();
  for (let i = 0; i < pos.count; i++) { const k = key(i); let w = wmap.get(k); if (w === undefined) { w = wmap.size; wmap.set(k, w); } wid[i] = w; }
  const P = i => new THREE.Vector3().fromBufferAttribute(pos, i);
  const fn = [], edges = new Map();
  for (let t = 0; t < T; t++) {
    const a = P(idx[t * 3]), b = P(idx[t * 3 + 1]), c = P(idx[t * 3 + 2]);
    fn.push(new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize());
    for (let e = 0; e < 3; e++) {
      const u = wid[idx[t * 3 + e]], v = wid[idx[t * 3 + (e + 1) % 3]], k = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (!edges.has(k)) edges.set(k, []); edges.get(k).push(t);
    }
  }
  const cos = Math.cos(THREE.MathUtils.degToRad(sharpDeg));
  const out = g.toNonIndexed();
  const ed = new Float32Array(T * 9);
  for (let t = 0; t < T; t++) {
    const v = [0, 1, 2].map(j => P(idx[t * 3 + j]));
    for (let e = 0; e < 3; e++) {
      // edge e runs from corner e to e+1; the opposite corner is o = e+2
      const o = (e + 2) % 3, u = wid[idx[t * 3 + e]], w = wid[idx[t * 3 + (e + 1) % 3]], k = u < w ? `${u}_${w}` : `${w}_${u}`;
      const tris = edges.get(k);
      const sharp = tris.length < 2 || tris.some(q => q !== t && fn[q].dot(fn[t]) < cos);
      const A = v[e], B = v[(e + 1) % 3], C = v[o];
      const len = A.distanceTo(B), area2 = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).length();
      const h = len > 1e-9 ? area2 / len : 0;
      for (let j = 0; j < 3; j++) ed[(t * 3 + j) * 3 + e] = sharp ? (j === o ? h : 0) : 9;
    }
  }
  out.setAttribute('edist', new THREE.BufferAttribute(ed, 3));
  return out;
}

/** loft a closed cross-section (array of [x, y] in the section plane) along +Z from z0 to z1; `prof(t)` → {sx, sy, x, y} */
export function loft(section, z0, z1, steps, prof = () => ({ sx: 1, sy: 1, x: 0, y: 0 }), caps = true) {
  const S = section.length, pos = [], idx = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = prof(t), z = z0 + (z1 - z0) * t;
    for (const [x, y] of section) pos.push(p.x + x * p.sx, p.y + y * p.sy, z);
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < S; j++) {
    const a = i * S + j, b = i * S + ((j + 1) % S), c = a + S, d = b + S;
    idx.push(a, c, b, b, c, d);
  }
  if (caps) for (const [ring, flip] of [[0, true], [steps, false]]) {
    const p = prof(ring / steps), cz = z0 + (z1 - z0) * (ring / steps), ci = pos.length / 3;
    pos.push(p.x, p.y, cz);
    for (let j = 0; j < S; j++) { const a = ring * S + j, b = ring * S + ((j + 1) % S); flip ? idx.push(ci, b, a) : idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  // smooth along the tube, split at the caps so the rim stays crisp
  return smoothBelow(g, 50);
}

/** recompute normals smoothing only across edges sharper than `deg` (keeps chamfers crisp, round tubes smooth) */
export function smoothBelow(geo, deg = 40) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count, cos = Math.cos(THREE.MathUtils.degToRad(deg));
  const fn = [];
  for (let t = 0; t < n; t += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, t), b = new THREE.Vector3().fromBufferAttribute(pos, t + 1), c = new THREE.Vector3().fromBufferAttribute(pos, t + 2);
    fn.push(new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize());
  }
  const buckets = new Map(), key = i => `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  for (let i = 0; i < n; i++) { const k = key(i); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(i); }
  const out = new Float32Array(n * 3);
  for (const list of buckets.values()) for (const i of list) {
    const me = fn[(i / 3) | 0], s = new THREE.Vector3();
    for (const j of list) { const o = fn[(j / 3) | 0]; if (o.dot(me) >= cos) s.add(o); }
    s.normalize(); out[i * 3] = s.x; out[i * 3 + 1] = s.y; out[i * 3 + 2] = s.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return mergeVertices(g, 1e-6);
}

/** rounded rectangle section (w × h, corner radius r, `seg` per corner), counter-clockwise */
export function rrect(w, h, r, seg = 3) {
  const pts = [], cx = w / 2 - r, cy = h / 2 - r;
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, 1.5 * Math.PI]])
    for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; pts.push([sx * cx + Math.cos(a) * r, sy * cy + Math.sin(a) * r]); }
  return pts;
}

/** lathe around Y from a [r, y] profile with crisp corners */
export function lathe(profile, seg = 32, deg = 35) {
  return smoothBelow(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), deg);
}

/** bounding-volume-friendly tri count */
export const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
