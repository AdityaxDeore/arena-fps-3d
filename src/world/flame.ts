// Flamethrower jet: one pooled THREE.Points (a single draw call), particles leave the nozzle inside a cone,
// slow down, rise, and shift yellow-white → orange → sooty red as they age. Damage is applied by the caller
// (cone test against enemies) so this stays presentation-only and identical for local and remote shooters.
import * as THREE from 'three';

const N = 220;
const LIFE = 0.75;
export const FLAME_RANGE = 11;
export const FLAME_CONE = 0.2; // half-angle, rad

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class FlameJet {
  readonly points: THREE.Points;
  private pos = new Float32Array(N * 3);
  private col = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private age = new Float32Array(N).fill(LIFE + 1);
  private head = 0;
  private acc = 0;

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.75, sizeAttenuation: true, vertexColors: true, map: softDot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.points.frustumCulled = false;
    for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -999;
    scene.add(this.points);
  }

  /** emit for `dt` seconds of burn: ~220 particles/s fan out along `dir` inside the cone */
  emit(origin: THREE.Vector3, dir: THREE.Vector3, dt: number, speedK = 1, spread = 1) {
    this.acc += dt * 260;
    while (this.acc >= 1) {
      this.acc -= 1;
      const i = this.head; this.head = (this.head + 1) % N;
      const sp = (11 + Math.random() * 5) * speedK, a = Math.random() * Math.PI * 2, r = Math.random() * FLAME_CONE * 0.9 * spread;
      const jx = Math.cos(a) * r, jy = Math.sin(a) * r;
      this.pos.set([origin.x, origin.y, origin.z], i * 3);
      this.vel[i * 3] = (dir.x + jx) * sp; this.vel[i * 3 + 1] = (dir.y + jy) * sp; this.vel[i * 3 + 2] = (dir.z + jx * 0.5) * sp;
      this.age[i] = Math.random() * 0.05;
    }
  }

  update(dt: number) {
    for (let i = 0; i < N; i++) {
      const a = this.age[i];
      if (a > LIFE) { this.pos[i * 3 + 1] = -999; continue; }
      this.age[i] = a + dt;
      const drag = Math.exp(-dt * 2.6);
      this.vel[i * 3] *= drag; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag + 2.2 * dt; this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = a / LIFE, fade = (1 - t) * (1 - t);
      // white-yellow core → orange → deep red, dimming (additive, so dim = transparent)
      this.col[i * 3] = fade * (1.0 - 0.15 * t); this.col[i * 3 + 1] = fade * Math.max(0, 0.85 - 1.0 * t); this.col[i * 3 + 2] = fade * Math.max(0, 0.45 - 0.9 * t);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
