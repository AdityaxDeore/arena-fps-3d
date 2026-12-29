// CC0 hero gear (see CREDITS.md), optimised by scripts/optimize_gear.mjs into public/assets/gear/:
//   pistol.glb  Poly Haven service_pistol           → PX-9 viewmodel
//   sniper.glb  Poly Haven bolt_action_rifle_7_62   → LONGSHOT viewmodel
//   soldier.glb Quaternius SWAT (skinned, 9 clips)  → bots + remote players
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { trackTexture, type PBRSet } from './assets';

const BASE = import.meta.env.BASE_URL + 'assets/gear/';
export type GunKey = 'pistol' | 'sniper' | 'm4' | 'p90' | 'm249' | 'flame' | 'ak47' | 'scar' | 'aug' | 'm416' | 'kar98' | 'dragunov' | 'mp5' | 'uzi' | 'vector' | 'mg3' | 's686' | 'aa12' | 'deagle' | 'launcher';
/** the first-person arms were baked for two grips only; every rifle-class gun reuses the rifle arms, re-seated by its fist offset */
export type ArmsKey = 'pistol' | 'sniper';
export type Gear = { guns: Partial<Record<GunKey, THREE.Object3D>>; /** streams a gun GLB on first use (cached) */ loadGun: (k: GunKey) => Promise<THREE.Object3D>; arms: Record<ArmsKey, THREE.Object3D>; soldier: THREE.Object3D; clips: THREE.AnimationClip[] };

const meshes = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverse(c => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; };
const matsOf = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];

/** soldier + arms + the always-needed guns (the AWM is the bots' carried rifle) load upfront together with the loadout picks;
 *  every other gun streams on first equip / wheel hover and is cached */
export async function loadGear(extra: GunKey[] = [], onProgress?: (f: number) => void): Promise<Gear> {
  const draco = new DRACOLoader();
  const mgr = new THREE.LoadingManager();
  if (onProgress) mgr.onProgress = (_u, n, total) => onProgress(n / total);
  const loader = new GLTFLoader(mgr).setDRACOLoader(draco);
  const guns: Partial<Record<GunKey, THREE.Object3D>> = {}, pending = new Map<GunKey, Promise<THREE.Object3D>>();
  const track = (g: THREE.Object3D) => { for (const m of meshes(g)) for (const mat of matsOf(m)) for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap]) if (t) trackTexture(t); };
  const loadGun = (k: GunKey) => {
    if (guns[k]) return Promise.resolve(guns[k]!);
    let p = pending.get(k);
    if (!p) { p = loader.loadAsync(BASE + k + '.glb').then(g => { track(g.scene); guns[k] = g.scene; return g.scene; }); pending.set(k, p); }
    return p;
  };
  const start = [...new Set<GunKey>(['pistol', 'sniper', 'm4', ...extra])];
  const [soldier, armsP, armsS] = await Promise.all([loader.loadAsync(BASE + 'soldier.glb'), loader.loadAsync(BASE + 'arms_pistol.glb'), loader.loadAsync(BASE + 'arms_sniper.glb'), ...start.map(loadGun)]);
  track(soldier.scene);
  return { guns, loadGun, arms: { pistol: armsP.scene, sniper: armsS.scene }, soldier: soldier.scene, clips: soldier.animations };
}

/**
 * A weapon turned into camera space: muzzle along −Z, centred on x, rear end at z = 0, and the sight line
 * (`sightDrop` below the top of the model) at y = 0. Place the returned group at the hold point; ADS then just
 * moves the viewmodel by −hold so the sight lands on the crosshair.
 */
export function viewGun(src: THREE.Object3D, sightDrop: number, fist: [number, number, number] = [0, 0, 0]) {
  const holder = new THREE.Group(), gun = src.clone(true);
  gun.rotation.y = Math.PI / 2; // native muzzle +X → −Z
  holder.add(gun);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gun);
  gun.position.set(-(box.min.x + box.max.x) / 2, -(box.max.y - sightDrop), -box.max.z);
  for (const m of meshes(gun)) { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; }
  gun.updateMatrix();
  /** firing-fist centre in the holder's frame (the baked arms are seated by the difference to the rifle's) */
  return { obj: holder, gun, length: box.max.z - box.min.z, fist: new THREE.Vector3(...fist).applyMatrix4(gun.matrix) };
}

export type Clip = 'Idle_Gun' | 'Idle_Gun_Shoot' | 'Walk' | 'Run_Shoot' | 'Run_Back' | 'Run_Left' | 'Run_Right' | 'Death' | 'HitRecieve';

/** one animated character instance; picks its clip from measured velocity + alive/shooting state */
export class Body {
  private actions = new Map<string, THREE.AnimationAction>();
  private cur: THREE.AnimationAction | null = null;
  private curName = '';
  private want = '';
  private wantT = 0;
  private prev = new THREE.Vector3(NaN, 0, 0);
  private vel = new THREE.Vector3();
  private shotT = 0;
  /** seconds since death (0 while alive) */
  deadFor = 0;

  /** runs after the mixer each frame (arm IK onto the carried rifle) */
  rig: ((alive: boolean) => void) | null = null;
  /** team rim intensity (1 alive → 0 dead) */
  rimU: { value: number } | null = null;

  constructor(readonly root: THREE.Group, private mixer: THREE.AnimationMixer, clips: THREE.AnimationClip[]) {
    for (const c of clips) this.actions.set(c.name.split('|').pop()!, mixer.clipAction(c));
    const death = this.actions.get('Death');
    if (death) { death.setLoop(THREE.LoopOnce, 1); death.clampWhenFinished = true; }
    this.play('Idle_Gun', 0);
  }

  private play(name: Clip, fade = 0.2) {
    if (name === this.curName) return;
    const a = this.actions.get(name) ?? this.actions.get('Idle_Gun');
    if (!a) return;
    a.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur && this.cur !== a) this.cur.fadeOut(fade);
    this.cur = a; this.curName = name;
  }

  /** call when this character fires (bot shot / remote `shoot` message) */
  shot() { this.shotT = 0.35; }

  update(dt: number, pos: THREE.Vector3, yaw: number, alive: boolean) {
    this.root.position.copy(pos);
    this.root.rotation.y = yaw;
    // velocity from the position delta: works the same for bots, 60 ms network updates and QA placement
    if (dt > 0) {
      const jump = Number.isNaN(this.prev.x) || this.prev.distanceToSquared(pos) > 9; // teleport / respawn
      const v = jump ? new THREE.Vector3() : pos.clone().sub(this.prev).divideScalar(dt);
      v.y = 0;
      this.vel.lerp(v, 1 - Math.exp(-dt * 8));
    }
    this.prev.copy(pos);
    this.shotT = Math.max(0, this.shotT - dt);
    if (!alive) {
      this.deadFor += dt;
      this.want = 'Death'; this.play('Death', 0.12);
    } else {
      this.deadFor = 0;
      // local frame of a +Z-facing character turned by yaw: forward (sin, cos), right (−cos, sin)
      const f = this.vel.x * Math.sin(yaw) + this.vel.z * Math.cos(yaw);
      const s = -this.vel.x * Math.cos(yaw) + this.vel.z * Math.sin(yaw);
      const speed = Math.hypot(f, s);
      let next: Clip;
      if (speed < 0.6) next = this.shotT > 0 ? 'Idle_Gun_Shoot' : 'Idle_Gun';
      else if (Math.abs(s) > Math.abs(f) * 1.2) next = s > 0 ? 'Run_Right' : 'Run_Left';
      else if (f < 0) next = 'Run_Back';
      else next = speed > 2.6 ? 'Run_Shoot' : 'Walk';
      // hysteresis: a clip must be wanted for 0.12 s before we cross-fade to it (noisy network velocities)
      if (next !== this.want) { this.want = next; this.wantT = 0; } else this.wantT += dt;
      if (this.curName === 'Death' || this.wantT > 0.12) this.play(next);
    }
    if (this.rimU) this.rimU.value += ((alive ? 1 : 0) - this.rimU.value) * Math.min(1, dt * 6);
    this.mixer.update(dt);
    this.rig?.(alive);
  }
}

// ---------------------------------------------------------------- soldiers
/** bone lookup that ignores the '.' GLTFLoader strips from names like "UpperArm.L" */
const boneKey = (s: string) => s.replace(/[.\s_]/g, '');
const wpos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
const mtx = (p: [number, number, number]) => new THREE.Matrix4().makeTranslation(p[0], p[1], p[2]);

/** rifle grip frame in model space (native muzzle +X, up +Y): firing fist on the stock wrist, support fist at the magwell */
/** rifle fist in the bolt rifle's native frame; the new guns are exported with the fist at their origin */
export const RIFLE_FIST: [number, number, number] = [-0.33, -0.005, 0.007];
const RIFLE = { grip: [-0.33, -0.005, 0.007] as [number, number, number], support: [-0.17, -0.015, 0.007] as [number, number, number] };
/** the Quaternius rig's arms are stylised-short (0.40 m shoulder→wrist); lengthening the forearm/hand offsets brings
 *  them to ~0.5 m so both hands reach a shouldered rifle */
const ARM_STRETCH = 1.25;

/** rotate `bone` (world-space delta) so its child moves from where it is toward `target` */
function aimBone(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3) {
  const b = wpos(bone), from = wpos(child).sub(b).normalize(), to = target.clone().sub(b).normalize();
  const dq = new THREE.Quaternion().setFromUnitVectors(from, to);
  const wq = bone.getWorldQuaternion(new THREE.Quaternion()), pq = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(dq.multiply(wq)));
  bone.updateMatrixWorld(true);
}
const _tp = new THREE.Vector3(), _tq = new THREE.Quaternion(), _ts = new THREE.Vector3();
/** analytic two-bone IK: wrist to `target` (position + orientation), elbow bent toward `pole`; returns the reach error (m) */
function twoBoneIK(upper: THREE.Object3D, lower: THREE.Object3D, wrist: THREE.Object3D, target: THREE.Matrix4, pole: THREE.Vector3) {
  target.decompose(_tp, _tq, _ts);
  const a = wpos(upper), l1 = a.distanceTo(wpos(lower)), l2 = wpos(lower).distanceTo(wpos(wrist));
  const toT = _tp.clone().sub(a), d = THREE.MathUtils.clamp(toT.length(), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.999);
  const dir = toT.normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = pole.clone().sub(a); bend.addScaledVector(dir, -bend.dot(dir)).normalize();
  const elbow = a.clone().addScaledVector(dir, cosA * l1).addScaledVector(bend, sinA * l1);
  aimBone(upper, lower, elbow);
  aimBone(lower, wrist, a.clone().addScaledVector(dir, d));
  const lq = lower.getWorldQuaternion(new THREE.Quaternion());
  wrist.quaternion.copy(lq.invert().multiply(_tq));
  wrist.updateMatrixWorld(true);
  return a.addScaledVector(dir, d).distanceTo(_tp);
}

/** soldier material patch: armband accent (per-vertex mask) + a fresnel team rim added to the emissive term.
 *  The rim hugs silhouette edges (power 3), grows ~60 % toward 40 m for readability, stays well under the bloom threshold,
 *  lives in the material (zero extra passes / draw calls) and is depth-tested like any mesh, so it never shows through walls. */
const RIM: Record<'hostile' | 'friendly', { color: number; k: number }> = {
  hostile: { color: 0xff3a22, k: 0.5 },
  friendly: { color: 0x3a82ff, k: 0.5 },
};
function soldierShader(m: THREE.MeshStandardMaterial, accent: THREE.Color | null, team: Team, rimU: { value: number }) {
  const rim = RIM[team], rc = new THREE.Color(rim.color);
  m.onBeforeCompile = s => {
    s.uniforms.uTeam = { value: accent ?? new THREE.Color(0) };
    s.uniforms.uRimC = { value: rc }; s.uniforms.uRimK = { value: rim.k }; s.uniforms.uRimOn = rimU;
    s.vertexShader = 'attribute float accent;\nvarying float vAccent;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAccent = accent;');
    s.fragmentShader = 'uniform vec3 uTeam, uRimC;\nuniform float uRimK, uRimOn;\nvarying float vAccent;\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (accent ? 'diffuseColor.rgb = mix(diffuseColor.rgb, uTeam, smoothstep(0.35, 0.65, vAccent));' : ''))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fr = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        float far = 1.0 + 0.6 * smoothstep(8.0, 40.0, length(vViewPosition));
        totalEmissiveRadiance += uRimC * fr * uRimK * far * uRimOn; }`);
  };
  m.customProgramCacheKey = () => 'soldier-rim' + (accent ? '-accent' : '');
}

export type Team = 'hostile' | 'friendly';
/** uniforms are neutral field colours; the team colour is only the armbands (+ name tag) */
const UNIFORM: Record<Team, { cloth: number; gear: number; accent: number }> = {
  hostile: { cloth: 0x6b6650, gear: 0x2e2c27, accent: 0xa8402e },   // olive drab, red armband
  friendly: { cloth: 0x4b5361, gear: 0x262a2e, accent: 0x2e6aa8 },  // slate grey-blue, blue armband
};
type Sets = { fabric?: PBRSet; leather?: PBRSet; polymer?: PBRSet };
function tiled(s: PBRSet | undefined, rep: number) {
  if (!s) return null;
  const c = (t: THREE.Texture) => { const x = t.clone(); x.repeat.setScalar(rep); x.needsUpdate = true; trackTexture(x); return x; };
  return { normalMap: c(s.normalMap), roughnessMap: c(s.arm) };
}

/** shared, normalised soldier template; `spawn` clones skeleton + per-team materials and shoulders a rifle */
export class Soldiers {
  private template = new THREE.Group();
  private mats = new Map<string, THREE.Material>();
  private cloth: ReturnType<typeof tiled>; private leather: ReturnType<typeof tiled>;
  /** firing-hand wrist relative to a forward-pointing grip frame (Idle_Gun_Shoot pose) */
  private handR = new THREE.Matrix4();
  /** right→left bone-local mirror (sign matrix) measured from the symmetric idle pose */
  private mirror = new THREE.Matrix4();
  /** rifle model matrix relative to the Chest bone: shouldered, bore along the character's forward */
  private rifleChest = new THREE.Matrix4();
  readonly tris: number;
  readonly info: Record<string, unknown> = {};

  constructor(private gear: Gear, sets: Sets) {
    this.cloth = tiled(sets.fabric, 2.5); this.leather = tiled(sets.leather ?? sets.polymer, 3);
    const fit = new THREE.Group();
    fit.add(gear.soldier);
    this.template.add(fit);
    const box = new THREE.Box3(), size = new THREE.Vector3();
    const measure = () => { this.template.updateMatrixWorld(true); box.setFromObject(fit, true); box.getSize(size); };
    measure();
    if (size.z > size.y * 1.15 && size.z >= size.x * 0.9) { fit.rotation.x = -Math.PI / 2; measure(); }
    fit.scale.multiplyScalar(1.8 / size.y);
    measure();
    fit.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    this.template.updateMatrixWorld(true);
    let tris = 0;
    for (const m of meshes(fit)) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    this.tris = tris;
    for (const m of meshes(fit)) if ((m as THREE.SkinnedMesh).isSkinnedMesh) this.bakeAccent(m as THREE.SkinnedMesh);
    this.measure();
  }

  private bone(root: THREE.Object3D, name: string) {
    let out: THREE.Object3D | undefined;
    root.traverse(o => { if (!out && boneKey(o.name) === name) out = o; });
    if (!out) throw new Error('soldier bone missing: ' + name);
    return out;
  }

  /** accent = 1 on a 9 cm band around each upper arm (bind pose), 0 elsewhere */
  private bakeAccent(mesh: THREE.SkinnedMesh) {
    const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const bones = mesh.skeleton.bones, inv = mesh.skeleton.boneInverses;
    const bindPos = (i: number) => new THREE.Vector3().setFromMatrixPosition(inv[i].clone().invert());
    const upper = new Map<number, [THREE.Vector3, THREE.Vector3]>();
    bones.forEach((b, i) => {
      const k = boneKey(b.name);
      if (k === 'UpperArmL' || k === 'UpperArmR') {
        const lo = bones.findIndex(x => boneKey(x.name) === 'LowerArm' + k.slice(-1));
        if (lo >= 0) upper.set(i, [bindPos(i), bindPos(lo)]);
      }
    });
    const acc = new Float32Array(pos.count), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      let best = 0, bw = -1;
      for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; best = si.getComponent(i, c); } }
      const seg = upper.get(best);
      if (!seg) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix);
      const ab = seg[1].clone().sub(seg[0]), t = v.clone().sub(seg[0]).dot(ab) / ab.lengthSq();
      if (t > 0.3 && t < 0.3 + 0.09 / ab.length()) acc[i] = 1;
    }
    g.setAttribute('accent', new THREE.BufferAttribute(acc, 1));
  }

  /** a posed copy of the template (clip `name` at time t), matrices updated, unparented (world = character space) */
  private posed(name = 'Idle_Gun', t = 0) {
    const root = cloneSkinned(this.template) as THREE.Group;
    const mixer = new THREE.AnimationMixer(root);
    const clip = this.gear.clips.find(c => c.name.endsWith(name)) ?? this.gear.clips[0];
    mixer.clipAction(clip).play();
    mixer.update(t);
    root.updateMatrixWorld(true);
    return root;
  }
  private fist(root: THREE.Object3D, s: 'L' | 'R') {
    const p = wpos(this.bone(root, 'Wrist' + s));
    for (const f of ['Index2', 'Middle2', 'Ring2', 'Pinky2']) p.add(wpos(this.bone(root, f + s)));
    return p.divideScalar(5);
  }

  private measure() {
    // firing hand: the pack's pistol clip holds the gun forward at chest height → hand relative to a forward grip frame
    const shoot = this.posed('Idle_Gun_Shoot', 0);
    const fwd = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(this.fist(shoot, 'R'));
    this.handR.multiplyMatrices(fwd.clone().invert(), this.bone(shoot, 'WristR').matrixWorld);
    // bone-local mirror: wristL ≈ Mx · wristR · mirror in the near-symmetric idle pose
    const idle = this.posed('Idle_Gun', 0);
    const rot = (o: THREE.Object3D) => new THREE.Matrix4().extractRotation(o.matrixWorld);
    const mx = new THREE.Matrix4().makeScale(-1, 1, 1);
    const m = mx.multiply(rot(this.bone(idle, 'WristR'))).invert().multiply(rot(this.bone(idle, 'WristL')));
    const e = m.elements.map(v => Math.round(v));
    this.mirror.fromArray(e);
    // shouldered rifle: butt in the right shoulder pocket, bore 6° inboard, at chest height
    const sh = wpos(this.bone(idle, 'UpperArmR'));
    const x = new THREE.Vector3(0.1, -0.02, 1).normalize(), up = new THREE.Vector3(0, 1, 0);
    const z = new THREE.Vector3().crossVectors(x, up).normalize(), y = new THREE.Vector3().crossVectors(z, x);
    const butt = sh.clone().add(new THREE.Vector3(0.03, -0.05, 0.05));
    const rifle = new THREE.Matrix4().makeBasis(x, y, z).setPosition(butt).multiply(mtx([0.635, 0.03, -0.007]));
    this.rifleChest.multiplyMatrices(this.bone(idle, 'Chest').matrixWorld.clone().invert(), rifle);
    Object.assign(this.info, { mirror: e.filter((_, i) => i % 4 < 3 && i < 12) });
  }

  private material(src: THREE.MeshStandardMaterial, team: Team) {
    const key = src.name + ':' + team;
    let m = this.mats.get(key) as THREE.MeshStandardMaterial | undefined;
    if (m) return m;
    m = src.clone();
    const u = UNIFORM[team];
    const detail = (d: ReturnType<typeof tiled>, n: number) => { if (d) { m!.normalMap = d.normalMap; m!.normalScale.setScalar(n); m!.roughnessMap = d.roughnessMap; } };
    m.metalness = 0;
    if (src.name === 'Swat') { m.color.set(u.cloth); m.roughness = 1; detail(this.cloth, 0.7); m.userData.accent = u.accent; }
    else if (src.name === 'Swat_Black') { m.color.set(u.gear); m.roughness = 0.95; detail(this.leather, 0.6); m.userData.accent = u.accent; }
    else if (src.name === 'Skin') { m.roughness = 0.62; m.color.multiplyScalar(0.92); }
    else if (src.name === 'Visor') { m.color.set(0x0b0d10); m.roughness = 0.12; m.metalness = 0.4; }
    m.needsUpdate = true;
    this.mats.set(key, m);
    return m;
  }

  spawn(team: Team): Body {
    const rimU = { value: 1 };
    const root = cloneSkinned(this.template) as THREE.Group;
    for (const m of meshes(root)) {
      // per-body clone: the rim fades per body on death; programs are shared through the cache key
      const mk = (x: THREE.Material) => { const b = this.material(x as THREE.MeshStandardMaterial, team), c = b.clone(); soldierShader(c, b.userData.accent !== undefined ? new THREE.Color(b.userData.accent) : null, team, rimU); return c; };
      m.material = Array.isArray(m.material) ? m.material.map(mk) : mk(m.material);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    }
    const B = (n: string) => this.bone(root, n);
    const rifle = this.gear.guns.sniper!.clone(true);
    rifle.matrixAutoUpdate = false; rifle.matrix.copy(this.rifleChest);
    rifle.traverse(o => { o.castShadow = true; });
    B('Chest').add(rifle);
    const body = new Body(root, new THREE.AnimationMixer(root), this.gear.clips);
    body.rimU = rimU;
    const arm = { R: [B('UpperArmR'), B('LowerArmR'), B('WristR')], L: [B('UpperArmL'), B('LowerArmL'), B('WristL')] };
    const base = new Map<THREE.Object3D, THREE.Vector3>();
    for (const s of ['R', 'L'] as const) for (const b of arm[s].slice(1)) base.set(b, b.position.clone());
    const flipZ = new THREE.Matrix4().makeScale(1, 1, -1), grip = mtx(RIFLE.grip), sup = mtx(RIFLE.support);
    const tR = new THREE.Matrix4(), tL = new THREE.Matrix4(), pole = new THREE.Vector3();
    body.rig = alive => {
      for (const [b, p] of base) b.position.copy(p).multiplyScalar(ARM_STRETCH);
      root.updateMatrixWorld(true);
      if (!alive) return; // death clip plays free; the rifle stays slung on the chest
      const rw = rifle.matrixWorld;
      tR.multiplyMatrices(rw, grip).multiply(this.handR);
      tL.multiplyMatrices(rw, sup).multiply(flipZ).multiply(this.handR).multiply(this.mirror);
      // elbows: right one out and down, support elbow tucked under the rifle
      twoBoneIK(arm.R[0], arm.R[1], arm.R[2], tR, root.localToWorld(pole.set(-0.45, 0.85, 0.1)));
      twoBoneIK(arm.L[0], arm.L[1], arm.L[2], tL, root.localToWorld(pole.set(0.15, 0.8, 0.2)));
    };
    return body;
  }

  /** baked CC0 first-person arms for a gun (camera space, see blender/prep_arms.py) with the friendly uniform */
  arms(key: ArmsKey, shift?: THREE.Vector3) {
    const a = this.gear.arms[key].clone(true);
    if (shift) a.position.copy(shift);
    for (const m of meshes(a)) {
      m.castShadow = m.receiveShadow = false; m.frustumCulled = false;
      const src = m.material as THREE.MeshStandardMaterial, glove = src.name === 'Glove';
      const k = 'fp:' + src.name;
      let mat = this.mats.get(k) as THREE.MeshStandardMaterial | undefined;
      if (!mat) {
        const d = glove ? this.leather : this.cloth;
        mat = new THREE.MeshStandardMaterial({ name: k, color: glove ? 0x2b2824 : UNIFORM.friendly.cloth, roughness: glove ? 0.94 : 1, metalness: 0, envMapIntensity: glove ? 0.35 : 1,
          normalMap: d?.normalMap ?? null, roughnessMap: glove ? null : d?.roughnessMap ?? null, normalScale: new THREE.Vector2(0.8, 0.8) });
        this.mats.set(k, mat);
      }
      m.material = mat;
    }
    return a;
  }
}
