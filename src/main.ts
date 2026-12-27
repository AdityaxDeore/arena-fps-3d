import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import Peer, { DataConnection } from 'peerjs';
import { roomPeerId, validMsg, relayTargets, damageFor, Msg } from './net';

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x2a1830, 0.0065);
const camera = new THREE.PerspectiveCamera(74, 1, 0.05, 400);

// dusk sky dome (procedural gradient + sun glow)
const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 48, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 v; void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 v; void main(){ float h=normalize(v).y;
    vec3 c=mix(vec3(1.,.42,.16),vec3(.16,.1,.3),smoothstep(-.02,.42,h));
    c=mix(c,vec3(.03,.03,.1),smoothstep(.4,.9,h));
    float s=pow(max(dot(normalize(v),normalize(vec3(-.55,.12,-.8))),0.),420.);
    c+=vec3(1.,.5,.22)*s*3.; gl_FragColor=vec4(c,1.);}`
}));
scene.add(sky);
const sun = new THREE.DirectionalLight(0xff8a4a, 3.0);
sun.position.set(-55, 26, -80); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, far: 220 });
sun.shadow.bias = -0.0004; scene.add(sun);
scene.add(new THREE.HemisphereLight(0x7a6ab0, 0x1c1420, 0.85));
for (const [x, z] of [[-20, -20], [20, -20], [-20, 20], [20, 20]] as const) {
  const p = new THREE.PointLight(0xffc98a, 170, 55, 1.9); p.position.set(x, 10, z); scene.add(p);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(7.5, 10, 40, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  cone.position.set(x, 5, z); scene.add(cone);
}
// wet concrete: planar reflection under translucent rough concrete
const mirror = new Reflector(new THREE.PlaneGeometry(120, 120), {
  clipBias: 0.003, textureWidth: 1024, textureHeight: 1024, color: 0x777788 });
mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0.01; scene.add(mirror);
function noiseTex(base: string, fleck: string, n = 9000) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!; g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < n; i++) { g.fillStyle = fleck; g.globalAlpha = Math.random() * 0.5; g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
  g.globalAlpha = 0.9; g.strokeStyle = '#101014'; g.lineWidth = 5;
  g.strokeRect(0, 0, 512, 512); g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 16);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120),
  new THREE.MeshStandardMaterial({ map: noiseTex('#34333c', '#6a6878'), roughness: 0.42, metalness: 0.25, transparent: true, opacity: 0.62 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = 0.03; ground.receiveShadow = true; scene.add(ground);
// puddles
for (let i = 0; i < 22; i++) {
  const p = new THREE.Mesh(new THREE.CircleGeometry(0.8 + Math.random() * 2.2, 36),
    new THREE.MeshStandardMaterial({ color: 0x2a3048, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.75 }));
  p.rotation.x = -Math.PI / 2; p.position.set((Math.random() - .5) * 42, 0.045, (Math.random() - .5) * 42); scene.add(p);
}
// dust particles
const dustGeo = new THREE.BufferGeometry();
{ const a = new Float32Array(900 * 3); for (let i = 0; i < 900; i++) { a[i*3] = (Math.random()-.5)*60; a[i*3+1] = Math.random()*9; a[i*3+2] = (Math.random()-.5)*60; }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(a, 3)); }
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffc9a0, size: 0.055, transparent: true, opacity: 0.55 }));
scene.add(dust);
// stars
{ const a = new Float32Array(700 * 3); for (let i = 0; i < 700; i++) { const v = new THREE.Vector3().randomDirection(); v.y = Math.abs(v.y) * .8 + .18; v.multiplyScalar(300); a.set([v.x, v.y, v.z], i*3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcdd8ff, size: 1.4, sizeAttenuation: false, fog: false }))); }

// colliders (match Blender layout approx)
const colliders: { x: number; z: number; r: number }[] = [];
const layout: [number, number, number][] = [[-14,-10,3.4],[-14,2,3.4],[-6,-16,3.4],[8,-14,3.4],[16,-4,3.4],[14,10,3.4],[2,14,3.4],[-12,13,3.4],[0,0,3.4],[-4,7,3.4],[11,4,3.4],[-18,18,2.2]];
layout.forEach(([x, z, r]) => colliders.push({ x, z, r }));

const loader = new GLTFLoader();
let loaded = 0, charProto: THREE.Group | null = null, rifleProto: THREE.Group | null = null, tris = 0;
function countTris(o: THREE.Object3D) { o.traverse((m: any) => { if (m.isMesh) { const g = m.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; m.castShadow = true; m.receiveShadow = true; } }); }
async function loadAll() {
  const prog = (f: number) => { loaded = f; $('load').textContent = Math.round(f * 100) + '%'; };
  const arena = await loader.loadAsync('models/arena.glb', e => e.total && prog(e.loaded / e.total * 0.7));
  countTris(arena.scene);
  arena.scene.updateMatrixWorld(true);
  const byMat = new Map<string, { mat: any; geos: THREE.BufferGeometry[] }>();
  arena.scene.traverse((m: any) => {
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const key = m.material.uuid;
    if (!byMat.has(key)) byMat.set(key, { mat: m.material, geos: [] });
    byMat.get(key)!.geos.push(g);
  });
  for (const { mat, geos } of byMat.values()) {
    const merged = mergeGeometries(geos, false);
    if (merged) { const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; scene.add(mesh); }
  }
  prog(0.8);
  const rifle = await loader.loadAsync('models/rifle.glb'); rifleProto = rifle.scene; countTris(rifleProto); prog(0.9);
  const ch = await loader.loadAsync('models/character.glb'); charProto = ch.scene; countTris(charProto); prog(1);
  $('load').textContent = 'ready — ' + Math.round(tris).toLocaleString() + ' tris';
  makeViewmodel(); spawnBots();
}
const viewmodel = new THREE.Group();
function makeViewmodel() {
  if (!rifleProto) return;
  const r = rifleProto.clone(true);
  r.rotation.y = Math.PI / 2; r.position.set(0.2, -0.2, -0.65); r.scale.setScalar(0.85);
  viewmodel.add(r); camera.add(viewmodel); scene.add(camera);
  const flash = new THREE.PointLight(0xffb060, 0, 9); flash.position.set(0.24, -0.16, -1.5); viewmodel.add(flash);
  (viewmodel as any).flash = flash;
}

// ---- entities ----
type Ent = { id: string; name: string; pos: THREE.Vector3; yaw: number; hp: number; k: number; d: number;
  mesh?: THREE.Group; bot?: boolean; target?: THREE.Vector3; shootT?: number; strafe?: number; lastSeen?: number };
const me: Ent = { id: 'me', name: 'ADITYA', pos: new THREE.Vector3(0, 0, 19), yaw: Math.PI, hp: 100, k: 0, d: 0 };
const others = new Map<string, Ent>();
const bots: Ent[] = [];
const spawns = [[0,19],[-18,-18],[18,-18],[-18,18],[18,18],[0,-19],[19,0],[-19,0]] as const;
function spawnPos() { const s = spawns[Math.floor(Math.random() * spawns.length)]; return new THREE.Vector3(s[0], 0, s[1]); }
function makeMesh(name: string, color: number) {
  const g = new THREE.Group();
  if (charProto) { const c = charProto.clone(true); c.rotation.y = Math.PI; g.add(c); }
  const tag = document.createElement('canvas'); tag.width = 256; tag.height = 48;
  const ctx = tag.getContext('2d')!; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(28, 4, 200, 40); ctx.fillStyle = '#fff'; ctx.fillText(name, 128, 36);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(tag), transparent: true, depthTest: false }));
  sp.scale.set(1.7, 0.32, 1); sp.position.y = 2.35; g.add(sp);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
  scene.add(g); return g;
}
function spawnBots() {
  const names = ['VIPER', 'GHOST', 'RAZOR', 'HAVOC', 'ONYX'];
  names.forEach((n, i) => {
    const b: Ent = { id: 'bot' + i, name: n, pos: spawnPos(), yaw: 0, hp: 100, k: 0, d: 0, bot: true, shootT: 2 + i, strafe: 1 };
    b.mesh = makeMesh(n, 0xff5533); bots.push(b);
  });
}

// ---- audio (synth) ----
let AC: AudioContext | null = null;
function beep(freq: number, dur: number, type: OscillatorType, gain = 0.12, slide = 0) {
  try { AC ??= new AudioContext(); const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq; if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), AC.currentTime + dur);
    g.gain.setValueAtTime(gain, AC.currentTime); g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur); } catch {}
}
const sShoot = () => { beep(160, 0.14, 'sawtooth', 0.2, -110); beep(900, 0.05, 'square', 0.06, -600); };
const sHit = () => beep(1250, 0.07, 'sine', 0.1);
const sHurt = () => beep(220, 0.18, 'triangle', 0.16, -120);

// ---- networking (PeerJS host-relay) ----
let peer: Peer | null = null, isHost = false, conns = new Map<string, DataConnection>(), hostConn: DataConnection | null = null;
let mode: 'menu' | 'play' = 'menu', netStatus = 'solo';
function send(m: Msg) {
  if (isHost) conns.forEach(c => c.open && c.send(m));
  else hostConn?.open && hostConn.send(m);
}
function onMsg(m: any, fromConn?: DataConnection) {
  if (!validMsg(m)) return;
  if (isHost && fromConn) { // relay to other guests
    for (const id of relayTargets(true, fromConn.peer, [...conns.keys()])) conns.get(id)?.send(m);
  }
  if (m.t === 'state' && m.id !== me.id) {
    let e = others.get(m.id);
    if (!e) { e = { id: m.id, name: m.name, pos: new THREE.Vector3(), yaw: 0, hp: 100, k: 0, d: 0 }; e.mesh = makeMesh(m.name, 0x33ccff); others.set(m.id, e); feed(m.name + ' entered the arena'); }
    e.pos.set(m.p[0], m.p[1], m.p[2]); e.yaw = m.yaw; e.hp = m.hp; e.k = m.k; e.d = m.d; e.lastSeen = performance.now();
  } else if (m.t === 'shoot' && m.id !== me.id) {
    tracer(new THREE.Vector3(...m.o), new THREE.Vector3(...m.dir), 0xffcc88);
  } else if (m.t === 'hit' && m.to === me.id) {
    hurt(m.dmg, m.from);
  } else if (m.t === 'death') {
    feed(nameOf(m.killer) + ' ▸ ' + nameOf(m.victim));
    const e = others.get(m.victim); if (e) e.hp = 0;
  } else if (m.t === 'bots' && !isHost) {
    m.bots.forEach(sb => { const b = bots.find(x => x.id === sb.id); if (b) { b.pos.set(sb.p[0], sb.p[1], sb.p[2]); b.yaw = sb.yaw; b.hp = sb.hp; } });
  }
}
const nameOf = (id: string) => id === me.id ? me.name : others.get(id)?.name || bots.find(b => b.id === id)?.name || id;
function startNet(host: boolean, code: string) {
  isHost = host; me.name = (($('name') as HTMLInputElement).value || 'PLAYER').toUpperCase();
  me.id = host ? 'host-' + me.name : 'p-' + Math.random().toString(36).slice(2, 8);
  $('status').textContent = host ? 'Creating room ' + code + '…' : 'Joining room ' + code + '…';
  peer = new Peer(host ? roomPeerId(code) : undefined as any, { debug: 0 });
  peer.on('open', () => {
    if (host) { netStatus = 'hosting ' + code; begin(); }
    else {
      hostConn = peer!.connect(roomPeerId(code), { reliable: true });
      hostConn.on('open', () => { netStatus = 'joined ' + code; send({ t: 'hello', id: me.id, name: me.name }); begin(); });
      hostConn.on('data', d => onMsg(d));
      hostConn.on('error', () => { $('status').textContent = 'Room not found — host it first, or play solo.'; });
      setTimeout(() => { if (mode === 'menu') $('status').textContent = 'Still connecting… check room code / host online.'; }, 6000);
    }
  });
  peer.on('connection', c => { conns.set(c.peer, c); c.on('data', d => onMsg(d, c)); c.on('close', () => conns.delete(c.peer)); });
  peer.on('error', (e: any) => { $('status').textContent = 'Network: ' + e.type + (e.type === 'unavailable-id' ? ' — room code taken, join instead.' : ''); });
}

// ---- gameplay ----
let pitch = 0, vy = 0, ammo = 30, reloading = 0, ads = false, firing = false, fireT = 0, recoil = 0, bob = 0;
const keys = new Set<string>(); let joyVec = { x: 0, y: 0 }, lookTouch: any = null;
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'KeyR') reload(); });
addEventListener('keyup', e => keys.delete(e.code));
renderer.domElement.addEventListener('click', () => { if (mode === 'play' && !isTouch) renderer.domElement.requestPointerLock(); });
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement) return;
  me.yaw -= e.movementX * 0.0021; pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0021, -1.35, 1.35);
});
addEventListener('mousedown', e => { if (mode === 'play' && document.pointerLockElement) { if (e.button === 0) firing = true; if (e.button === 2) ads = true; } });
addEventListener('mouseup', e => { if (e.button === 0) firing = false; if (e.button === 2) ads = false; });
addEventListener('contextmenu', e => e.preventDefault());
const isTouch = matchMedia('(pointer:coarse)').matches;
function reload() { if (ammo < 30 && !reloading) { reloading = 1.4; beep(500, .1, 'square', .07); } }
function feed(s: string) { const f = $('feed'); f.innerHTML = s + '<br/>' + f.innerHTML.split('<br/>').slice(0, 5).join('<br/>'); }
const tracers: { line: THREE.Line; life: number }[] = [];
function tracer(o: THREE.Vector3, dir: THREE.Vector3, color = 0xffdd99) {
  const end = o.clone().add(dir.clone().multiplyScalar(70));
  const g = new THREE.BufferGeometry().setFromPoints([o, end]);
  const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  scene.add(line); tracers.push({ line, life: 0.07 });
  // impact sparks
  const n = 14, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([end.x, end.y, end.z], i * 3);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffaa44, size: 0.09 }));
  scene.add(pts); setTimeout(() => { scene.remove(pts); pg.dispose(); }, 160);
}
function shoot() {
  if (ammo <= 0) { reload(); return; }
  ammo--; fireT = 0.115; recoil = Math.min(1, recoil + 0.35); sShoot();
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  dir.x += (Math.random() - .5) * (ads ? 0.002 : 0.012); dir.y += (Math.random() - .5) * (ads ? 0.002 : 0.012); dir.normalize();
  const origin = camera.position.clone();
  tracer(origin.clone().add(dir.clone().multiplyScalar(1.2)), dir);
  const flash = (viewmodel as any).flash; if (flash) flash.intensity = 26;
  send({ t: 'shoot', id: me.id, o: origin.toArray(), dir: dir.toArray() });
  // hit test: bots (local/host) + remote players
  const targets: Ent[] = [...(isHost || !peer ? bots : []), ...others.values()];
  let best: { e: Ent; dist: number; head: boolean } | null = null;
  for (const e of targets) {
    if (e.hp <= 0) continue;
    for (const [hy, head] of [[1.83, true], [1.25, false]] as const) {
      const c = e.pos.clone(); c.y = hy;
      const to = c.clone().sub(origin); const dist = to.length();
      const dot = to.normalize().dot(dir);
      const ang = Math.acos(THREE.MathUtils.clamp(dot, -1, 1));
      if (ang < Math.atan2(head ? 0.24 : 0.5, dist) && (!best || dist < best.dist)) best = { e, dist, head };
    }
  }
  if (best) {
    const dmg = damageFor(best.head, best.dist); sHit();
    $('hit').textContent = best.head ? 'HEADSHOT ' + dmg : 'HIT ' + dmg; $('hit').style.opacity = '1';
    setTimeout(() => $('hit').style.opacity = '0', 350);
    if (best.e.bot) damageBot(best.e, dmg); else send({ t: 'hit', from: me.id, to: best.e.id, dmg, head: best.head });
  }
}
function damageBot(b: Ent, dmg: number) {
  b.hp -= dmg;
  if (b.hp <= 0) { b.d++; me.k++; feed(me.name + ' ▸ ' + b.name); send({ t: 'death', victim: b.id, killer: me.id });
    setTimeout(() => { b.hp = 100; b.pos.copy(spawnPos()); }, 2500); }
}
function hurt(dmg: number, fromId: string) {
  if (me.hp <= 0) return; me.hp -= dmg; sHurt(); $('dmg').style.opacity = '1';
  setTimeout(() => $('dmg').style.opacity = '0', 220);
  if (me.hp <= 0) { me.d++; const killer = others.get(fromId) || bots.find(b => b.id === fromId); if (killer) killer.k++;
    feed(nameOf(fromId) + ' ▸ ' + me.name); send({ t: 'death', victim: me.id, killer: fromId });
    setTimeout(() => { me.hp = 100; me.pos.copy(spawnPos()); me.yaw = Math.atan2(me.pos.x, me.pos.z); ammo = 30; }, 2200); }
}
function collide(p: THREE.Vector3) {
  p.x = THREE.MathUtils.clamp(p.x, -21.5, 21.5); p.z = THREE.MathUtils.clamp(p.z, -21.5, 21.5);
  for (const c of colliders) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (d < c.r && d > 0.001) { p.x = c.x + dx / d * c.r; p.z = c.z + dz / d * c.r; }
  }
}
function updateBots(dt: number) {
  if (peer && !isHost) return; // guests receive bot snapshots
  for (const b of bots) {
    if (b.hp <= 0) continue;
    const toMe = me.pos.clone().sub(b.pos); const dist = toMe.length();
    b.yaw = Math.atan2(-toMe.x, -toMe.z) + Math.PI;
    if (Math.random() < dt * 0.4) b.strafe = Math.random() < .5 ? -1 : 1;
    const fwd = toMe.normalize();
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar((b.strafe || 1) * 0.7);
    const want = dist > 13 ? fwd : dist < 7 ? fwd.clone().negate() : new THREE.Vector3();
    b.pos.add(want.add(side).normalize().multiplyScalar(dt * 3.4));
    collide(b.pos);
    b.shootT = (b.shootT || 2) - dt;
    if (b.shootT <= 0 && dist < 34 && me.hp > 0) {
      b.shootT = 1.1 + Math.random() * 1.6;
      const o = b.pos.clone(); o.y = 1.45;
      const dir = camera.position.clone().sub(o).normalize();
      dir.x += (Math.random() - .5) * 0.09; dir.y += (Math.random() - .5) * 0.05; dir.normalize();
      tracer(o, dir, 0xff8866); beep(140, .12, 'sawtooth', Math.max(.02, .14 - dist * .003), -90);
      if (Math.random() < (dist < 14 ? 0.42 : 0.24)) hurt(9 + Math.random() * 8, b.id);
    }
  }
}

// ---- quality tiers ----
let tier = 1; // 0 smooth 1 high 2 ultra
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.38, 0.75, 0.82);
composer.addPass(bloom); composer.addPass(new SMAAPass()); composer.addPass(new OutputPass());
function applyTier(t: number) {
  tier = t;
  const pr = [Math.min(devicePixelRatio, 1), Math.min(devicePixelRatio, 1.5), Math.min(devicePixelRatio, 2)][t];
  renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
  bloom.enabled = t > 0; mirror.visible = t > 0;
  renderer.shadowMap.enabled = t > 0; sun.castShadow = t > 0;
  dust.visible = t > 0; onResize();
}
function onResize() {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', onResize); onResize();

function begin() {
  mode = 'play'; $('menu').style.display = 'none'; $('hud').style.display = 'block';
  if (isTouch) $('touch').style.display = 'block';
  me.pos.copy(spawnPos()); me.yaw = Math.atan2(me.pos.x, me.pos.z); pitch = 0; feed('Welcome, ' + me.name + ' — ' + netStatus);
  if (!isTouch) renderer.domElement.requestPointerLock();
}
$('host').onclick = () => startNet(true, ($('room') as HTMLInputElement).value || 'ARENA1');
$('join').onclick = () => startNet(false, ($('room') as HTMLInputElement).value || 'ARENA1');
$('solo').onclick = () => { me.name = (($('name') as HTMLInputElement).value || 'PLAYER').toUpperCase(); me.id = 'solo'; netStatus = 'solo vs bots'; begin(); };
($('quality') as HTMLSelectElement).onchange = e => {
  const v = (e.target as HTMLSelectElement).value;
  if (v !== 'auto') applyTier(v === 'ultra' ? 2 : v === 'high' ? 1 : 0);
};
// touch controls
function bindBtn(id: string, down: () => void, up?: () => void) {
  const el = $(id);
  el.addEventListener('touchstart', e => { e.preventDefault(); down(); }, { passive: false });
  el.addEventListener('touchend', e => { e.preventDefault(); up?.(); }, { passive: false });
}
bindBtn('fire', () => firing = true, () => firing = false);
bindBtn('jump', () => { if (me.pos.y === 0) vy = 5.2; });
bindBtn('rld', () => reload());
bindBtn('ads', () => ads = !ads);
{ const joy = $('joy'); let id: number | null = null;
  joy.addEventListener('touchstart', e => { id = e.changedTouches[0].identifier; }, { passive: true });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === id) { const r = joy.getBoundingClientRect();
        joyVec.x = THREE.MathUtils.clamp((t.clientX - (r.left + 55)) / 45, -1, 1);
        joyVec.y = THREE.MathUtils.clamp((t.clientY - (r.top + 55)) / 45, -1, 1); }
      else if (mode === 'play' && t.clientX > innerWidth * 0.4) {
        if (lookTouch) { me.yaw -= (t.clientX - lookTouch.x) * 0.005; pitch = THREE.MathUtils.clamp(pitch - (t.clientY - lookTouch.y) * 0.005, -1.35, 1.35); }
        lookTouch = { x: t.clientX, y: t.clientY };
      }
    }
  }, { passive: true });
  addEventListener('touchend', e => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; joyVec = { x: 0, y: 0 }; } lookTouch = null; });
}

// QA hooks
(window as any).__fps = { getState: () => ({ mode, hp: me.hp, ammo, k: me.k, bots: bots.length, others: others.size, tris: Math.round(tris), tier, netStatus }),
  startSolo: () => ($('solo') as HTMLButtonElement).click(), shoot: () => shoot() };
if (params.get('shot')) { const iv = setInterval(() => { if (loaded >= 1) { clearInterval(iv); ($('solo') as HTMLButtonElement).click(); } }, 300); }

loadAll().catch(e => { $('load').textContent = 'asset error: ' + e.message; });
applyTier(params.get('q') ? Number(params.get('q')) : 1);
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsT = 0, syncT = 0, menuA = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // auto quality
  fpsAcc += dt; fpsN++; fpsT += dt;
  if (fpsT > 2.5 && ($('quality') as HTMLSelectElement).value === 'auto') {
    const fps = fpsN / fpsAcc;
    if (fps < 42 && tier > 0) applyTier(tier - 1);
    else if (fps > 57 && tier < 2 && now > 9000) applyTier(tier + 1);
    fpsAcc = 0; fpsN = 0; fpsT = 0;
  }
  dust.rotation.y += dt * 0.008;
  for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].life -= dt; if (tracers[i].life <= 0) { scene.remove(tracers[i].line); tracers.splice(i, 1); } }
  const flash = (viewmodel as any).flash; if (flash) flash.intensity *= Math.pow(0.0001, dt * 3);
  if (mode === 'menu') {
    menuA += dt * 0.07;
    camera.position.set(Math.sin(menuA) * 30, 13 + Math.sin(now * 0.0003) * 2, Math.cos(menuA) * 30);
    camera.lookAt(0, 2.5, 0); viewmodel.visible = false;
  } else {
    viewmodel.visible = true;
    const sprint = keys.has('ShiftLeft') && !ads;
    const speed = (sprint ? 8.4 : 5.4) * (ads ? 0.55 : 1);
    const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - joyVec.y;
    const s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + joyVec.x;
    const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
    if (me.hp > 0) {
      me.pos.x += (-sin * f + cos * s) * speed * dt;
      me.pos.z += (-cos * f - sin * s) * speed * dt;
      collide(me.pos);
      if (keys.has('Space') && me.pos.y === 0) vy = 5.2;
    }
    vy -= 14 * dt; me.pos.y = Math.max(0, me.pos.y + vy * dt); if (me.pos.y === 0) vy = 0;
    bob += dt * (Math.abs(f) + Math.abs(s) > 0 ? speed * 1.6 : 0);
    recoil *= Math.pow(0.001, dt * 2.2);
    camera.position.set(me.pos.x, me.pos.y + 1.66 + Math.sin(bob) * 0.028, me.pos.z);
    camera.rotation.set(0, 0, 0); camera.rotateY(me.yaw); camera.rotateX(pitch + recoil * 0.028);
    camera.fov += ((ads ? 46 : sprint ? 80 : 74) - camera.fov) * dt * 10; camera.updateProjectionMatrix();
    viewmodel.position.set(ads ? -0.17 : 0, ads ? 0.115 : Math.sin(bob * 0.5) * 0.008, recoil * 0.07);
    viewmodel.rotation.x = recoil * 0.09;
    fireT -= dt;
    if (firing && fireT <= 0 && me.hp > 0) shoot();
    if (reloading > 0) { reloading -= dt; if (reloading <= 0) ammo = 30; }
    updateBots(dt);
    // sync @12Hz
    syncT -= dt;
    if (syncT <= 0 && peer) {
      syncT = 1 / 12;
      send({ t: 'state', id: me.id, name: me.name, p: [me.pos.x, me.pos.y, me.pos.z], yaw: me.yaw, hp: me.hp, k: me.k, d: me.d });
      if (isHost) send({ t: 'bots', bots: bots.map(b => ({ id: b.id, p: [b.pos.x, b.pos.y, b.pos.z], yaw: b.yaw, hp: b.hp })) });
    }
    // prune stale remotes
    for (const [id, e] of others) if (e.lastSeen && now - e.lastSeen > 6000) { if (e.mesh) scene.remove(e.mesh); others.delete(id); }
    // HUD
    $('stats').innerHTML = `❤ ${Math.max(0, Math.ceil(me.hp))} &nbsp; K ${me.k} / D ${me.d} &nbsp; <span style="opacity:.7">${netStatus}</span>`;
    $('ammo').textContent = reloading > 0 ? 'RLD…' : String(ammo);
    const rows = [me, ...others.values(), ...bots].sort((a, b) => b.k - a.k)
      .map(e => `${e.id === me.id ? '▶' : ''}${e.name} &nbsp; ${e.k}K/${e.d}D &nbsp; ${Math.max(0, Math.ceil(e.hp))}hp`).join('<br/>');
    $('board').innerHTML = rows;
    const mc = ($('map') as HTMLCanvasElement).getContext('2d')!;
    mc.clearRect(0, 0, 120, 120); mc.fillStyle = '#ffffff22';
    layout.forEach(([x, z]) => mc.fillRect(60 + x * 2.4 - 4, 60 + z * 2.4 - 4, 8, 8));
    const dot = (e: Ent, c: string) => { mc.fillStyle = c; mc.beginPath(); mc.arc(60 + e.pos.x * 2.4, 60 + e.pos.z * 2.4, 3.4, 0, 7); mc.fill(); };
    bots.forEach(b => b.hp > 0 && dot(b, '#ff6644')); others.forEach(e => dot(e, '#44ccff')); dot(me, '#fff');
  }
  for (const e of [...bots, ...others.values()]) {
    if (!e.mesh) continue;
    e.mesh.position.copy(e.pos); e.mesh.rotation.y = e.yaw + Math.PI;
    e.mesh.visible = e.hp > 0;
  }
  if (tier > 0) composer.render(); else renderer.render(scene, camera);
}
requestAnimationFrame(loop);
