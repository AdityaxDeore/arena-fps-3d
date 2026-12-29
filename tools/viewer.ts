// Hero-asset turntable for the screenshot gate: one GLB, four angles (2 × 2 viewports), golden-hour HDRI + matched sun,
// the same runtime material prep the game uses (?kind=drone|rifle|raw). Served by `vite` (dev) at /tools/viewer.html.
//   ?src=assets/models/v8/drone_lod0.glb&kind=drone&fit=1.2
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { prepDrone } from '../src/world/drones';
import { prepRifle } from '../src/world/rifle_hd';
import manifest from '../src/world/asset_manifest.json';

const q = new URLSearchParams(location.search);
const src = q.get('src') || 'assets/models/v8/drone_lod0.glb', kind = q.get('kind') || 'raw', fit = +(q.get('fit') || 1.15);
const W = innerWidth, H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true });
r.setSize(W, H); r.setPixelRatio(1); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setScissorTest(true);
document.body.appendChild(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x24221f);
const base = '../public/';
const hdr = await new HDRLoader().loadAsync(base + manifest.hdri.sky.file);
hdr.mapping = THREE.EquirectangularReflectionMapping;
const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentIntensity = 0.9;
const sun = new THREE.DirectionalLight(0xffc489, 3.2); sun.position.set(-3, 1.4, 2.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
scene.add(sun, new THREE.HemisphereLight(0x9fb4d6, 0x6a5440, 0.6));
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader()).setMeshoptDecoder(MeshoptDecoder);
const g = await loader.loadAsync(base + src);
const root = g.scene;
if (kind === 'drone') prepDrone(root);
if (kind === 'rifle') await prepRifle(root, base);
root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.receiveShadow = true; } });
scene.add(root);
const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2;
const floor = new THREE.Mesh(new THREE.CircleGeometry(rad * 6, 48), new THREE.MeshStandardMaterial({ color: 0x8a7458, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = box.min.y - 0.002; floor.receiveShadow = true; scene.add(floor);
sun.target.position.copy(c); scene.add(sun.target);
const sc = sun.shadow.camera as THREE.OrthographicCamera; sc.left = sc.bottom = -rad * 2; sc.right = sc.top = rad * 2; sc.far = 50; sun.position.copy(c).add(new THREE.Vector3(-3, 1.4, 2.2).normalize().multiplyScalar(10));
// angles: [azimuth from +Z, elevation, label]
const views: [number, number, string][] = kind === 'rifle'
  ? [[0, 0.04, 'RIGHT SIDE'], [Math.PI, 0.04, 'LEFT SIDE'], [0.75, 0.5, 'TOP 3/4 MUZZLE'], [Math.PI + 0.8, 0.3, 'REAR 3/4']]
  : [[0.6, 0.18, 'FRONT 3/4'], [Math.PI * 0.5, 0.05, 'SIDE'], [Math.PI * 1.2, 0.75, 'TOP 3/4'], [Math.PI * 0.9, -0.25, 'UNDER (GIMBAL)']];
const cam = new THREE.PerspectiveCamera(30, (W / 2) / (H / 2), 0.01, 100);
const lab = document.getElementById('lab')!;
let t = 0;
function frame() {
  t += 1 / 60;
  root.traverse(o => { if (o.name === 'rotor') o.rotation.y = t * 0.6; });
  views.forEach(([az, el, name], i) => {
    const x = (i % 2) * W / 2, y = (1 - Math.floor(i / 2)) * H / 2;
    const d = (rad * fit) / Math.tan(THREE.MathUtils.degToRad(15));
    cam.position.set(c.x + Math.sin(az) * Math.cos(el) * d, c.y + Math.sin(el) * d, c.z + Math.cos(az) * Math.cos(el) * d);
    cam.lookAt(c);
    r.setViewport(x, y, W / 2, H / 2); r.setScissor(x, y, W / 2, H / 2);
    r.render(scene, cam);
  });
}
lab.innerHTML = views.map(([, , n], i) => `<div style="left:${(i % 2) * 50}%;top:${Math.floor(i / 2) * 50}%">${n} · ${src.split('/').pop()}</div>`).join('');
let tris = 0; root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
for (let i = 0; i < 3; i++) frame();
(window as unknown as { __viewer: object }).__viewer = { ready: true, tris };
