// Static world collision: axis-aligned boxes + vertical cylinders.
// Entities are vertical capsules approximated as a circle (radius r) spanning [feetY, feetY + h].
import * as THREE from 'three';

export type Box = { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number; tag?: string };
export type Cyl = { x: number; z: number; r: number; minY: number; maxY: number; tag?: string };

/** obstacles whose top is within STEP of the feet are walkable (step-up), not walls */
export const STEP = 0.45;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class CollisionWorld {
  boxes: Box[] = [];
  cyls: Cyl[] = [];
  bounds = { minX: -40, maxX: 40, minZ: -30, maxZ: 30 };

  /** box by centre XZ, base Y and size */
  addBox(cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, tag?: string): Box {
    const b = { minX: cx - sx / 2, maxX: cx + sx / 2, minY: y0, maxY: y0 + sy, minZ: cz - sz / 2, maxZ: cz + sz / 2, tag };
    this.boxes.push(b);
    return b;
  }
  addCyl(x: number, z: number, r: number, y0: number, h: number, tag?: string): Cyl {
    const c = { x, z, r, minY: y0, maxY: y0 + h, tag };
    this.cyls.push(c);
    return c;
  }

  /** push the capsule horizontally out of anything it can't step onto */
  resolve(p: THREE.Vector3, r: number, h: number) {
    const B = this.bounds;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const b of this.boxes) {
        if (b.maxY <= p.y + STEP || b.minY >= p.y + h) continue;
        if (p.x < b.minX - r || p.x > b.maxX + r || p.z < b.minZ - r || p.z > b.maxZ + r) continue;
        const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        moved = true;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r;
        } else {
          const l = p.x - b.minX, rr = b.maxX - p.x, n = p.z - b.minZ, s = b.maxZ - p.z;
          const m = Math.min(l, rr, n, s);
          if (m === l) p.x = b.minX - r; else if (m === rr) p.x = b.maxX + r;
          else if (m === n) p.z = b.minZ - r; else p.z = b.maxZ + r;
        }
      }
      for (const c of this.cyls) {
        if (c.maxY <= p.y + STEP || c.minY >= p.y + h) continue;
        const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        moved = true;
        const d = Math.sqrt(d2) || 1e-5;
        p.x = c.x + (dx / d) * rr; p.z = c.z + (dz / d) * rr;
      }
      if (!moved) break;
    }
    p.x = clamp(p.x, B.minX + r, B.maxX - r);
    p.z = clamp(p.z, B.minZ + r, B.maxZ - r);
  }

  /** highest walkable surface under the capsule (0 = ground) */
  groundAt(p: THREE.Vector3, r: number): number {
    let g = 0;
    const rr = r * 0.6;
    for (const b of this.boxes) {
      if (b.maxY > p.y + STEP || b.maxY <= g) continue;
      const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
      if ((p.x - cx) ** 2 + (p.z - cz) ** 2 < rr * rr) g = b.maxY;
    }
    for (const c of this.cyls) {
      if (c.maxY > p.y + STEP || c.maxY <= g) continue;
      if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < c.r * c.r) g = c.maxY;
    }
    return g;
  }

  /** true if a capsule standing at (x, y, z) overlaps a wall */
  blocked(x: number, z: number, r: number, y = 0, h = 1.8): boolean {
    const p = new THREE.Vector3(x, y, z);
    this.resolve(p, r, h);
    return Math.hypot(p.x - x, p.z - z) > 1e-3;
  }

  /** distance to the first static hit along a normalised ray (ground plane included), or maxD */
  raycast(o: THREE.Vector3, d: THREE.Vector3, maxD: number): number {
    let best = maxD, tag: string | undefined = undefined;
    if (d.y < -1e-6) { const t = -o.y / d.y; if (t >= 0 && t < best) { best = t; tag = 'ground'; } }
    for (const b of this.boxes) {
      const t = rayBox(o, d, b, best);
      if (t < best) { best = t; tag = b.tag; }
    }
    for (const c of this.cyls) {
      const t = rayCyl(o, d, c, best);
      if (t < best) { best = t; tag = c.tag; }
    }
    this.lastTag = best < maxD ? tag ?? 'wall' : undefined;
    return best;
  }
  /** collider tag of the surface the last raycast() hit ('ground' for the floor plane, undefined for a miss) */
  lastTag: string | undefined;

  /** clear line of sight between two points */
  los(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const d = b.clone().sub(a);
    const len = d.length();
    if (len < 1e-4) return true;
    d.divideScalar(len);
    return this.raycast(a, d, len) >= len - 0.05;
  }
}

function rayBox(o: THREE.Vector3, d: THREE.Vector3, b: Box, maxD: number): number {
  let t0 = 0, t1 = maxD;
  const os = [o.x, o.y, o.z], ds = [d.x, d.y, d.z];
  const mn = [b.minX, b.minY, b.minZ], mx = [b.maxX, b.maxY, b.maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ds[i]) < 1e-9) {
      if (os[i] < mn[i] || os[i] > mx[i]) return Infinity;
      continue;
    }
    const inv = 1 / ds[i];
    let a = (mn[i] - os[i]) * inv, c = (mx[i] - os[i]) * inv;
    if (a > c) { const s = a; a = c; c = s; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t1 < t0) return Infinity;
  }
  return t0;
}

function rayCyl(o: THREE.Vector3, d: THREE.Vector3, c: Cyl, maxD: number): number {
  const fx = o.x - c.x, fz = o.z - c.z;
  let best = Infinity;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = 2 * (fx * d.x + fz * d.z), cc = fx * fx + fz * fz - c.r * c.r;
    const disc = b * b - 4 * a * cc;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && t < maxD) { const y = o.y + d.y * t; if (y >= c.minY && y <= c.maxY) best = t; }
    }
  }
  if (Math.abs(d.y) > 1e-9) { // top cap
    const t = (c.maxY - o.y) / d.y;
    if (t >= 0 && t < Math.min(best, maxD)) {
      const x = fx + d.x * t, z = fz + d.z * t;
      if (x * x + z * z <= c.r * c.r) best = t;
    }
  }
  return best;
}
