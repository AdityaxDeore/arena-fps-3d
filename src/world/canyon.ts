// v8 canyon: photoscanned cliffs / talus / boulders in two ranks outside the perimeter wall (east sector open to the
// harbour), a far wall across the water, plus instanced pebbles.
// THREE.LOD per piece (LOD0 only on desktop tiers; phones use LOD1 near / LOD2 far with the shared crackRock PBR set).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mulberry32 } from '../core/rng';
import type { PBRSet } from './assets';
import { WEAR_NOISE } from './wear';
import man from './v8_manifest.json';

const BASE = import.meta.env.BASE_URL + 'assets/models/v8/';
type Key = 'cliffStrata' | 'cliffBlock' | 'talusWall' | 'boulderA' | 'boulderB';

/** world-space sedimentary layering on the shared rock material: warped horizontal strata (cream / rust bands),
 *  desert-varnish streaks down the faces, a darker dusty foot, and a 3.7x crackRock detail layer so the scan's own
 *  texture still reads when the pieces are scaled up to canyon size */
function strata(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = s => {
    s.fragmentShader = WEAR_NOISE + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 cw = cameraPosition + transpose(mat3(viewMatrix)) * (-vViewPosition);
    float warp = wrN(cw.xz * 0.035) * 4.0 + wrN(cw.xz * 0.19) * 0.9;
    float yy = cw.y + warp;
    float band = wrN(vec2(yy * 0.42, 0.5)), fine = wrN(vec2(yy * 2.6, 3.3));
    vec3 layer = mix(vec3(1.06, 0.98, 0.9), vec3(0.84, 0.68, 0.56), smoothstep(0.32, 0.68, band));
    layer *= 0.88 + 0.24 * fine;
    #ifdef USE_MAP
      vec3 det = texture2D(map, vMapUv * 3.7).rgb;
      layer *= mix(vec3(1.0), det / max(dot(det, vec3(0.333)), 0.05), 0.55);
    #endif
    float varn = smoothstep(0.6, 0.88, wrN(vec2((cw.x + cw.z) * 0.75, cw.y * 0.06 + wrN(cw.xz * 0.3) * 0.6)));
    layer *= 1.0 - 0.32 * varn * smoothstep(2.0, 10.0, cw.y);
    layer *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 3.0, cw.y));
    diffuseColor.rgb *= layer;
  }`);
  };
  m.customProgramCacheKey = () => 'canyon-strata';
}

export async function buildCanyon(scene: THREE.Scene, rock: PBRSet, hx: number, hz: number, lowTier: boolean, pebbleCount: number) {
  const draco = new DRACOLoader();
  const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  // one shared rock material for every LOD: the crackRock set (uvs are metres). Sandstone: dielectric, rough (ARM G 0.86-0.98)
  const mat = new THREE.MeshStandardMaterial({ map: rock.map, normalMap: rock.normalMap, aoMap: rock.arm, roughnessMap: rock.arm, roughness: 1, metalness: 0, color: 0xcbbca9 });
  mat.envMapIntensity = 0.85; strata(mat);
  const geo = async (k: string) => { let g: THREE.BufferGeometry | undefined; (await loader.loadAsync(BASE + k + '.glb')).scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !g) g = m.geometry; }); return g!; };
  const keys: Key[] = ['cliffStrata', 'cliffBlock', 'talusWall', 'boulderA', 'boulderB'];
  const lods = Object.fromEntries(await Promise.all(keys.map(async k => [k, await Promise.all([0, 1, 2].map(l => (lowTier && l === 0 ? geo(k + '_lod1') : geo(`${k}_lod${l}`))))] as const))) as Record<Key, THREE.BufferGeometry[]>;
  const rng = mulberry32(8080);
  const group = new THREE.Group(); group.name = 'canyon';
  let placed = 0;
  const place = (k: Key, x: number, z: number, ry: number, s: number, d: [number, number], y = -0.15, shadow = false, sy = s) => {
    const lod = new THREE.LOD();
    lods[k].forEach((g, i) => {
      if (d[0] === 0 && i === 0) return; // far ranks never need LOD0
      const m = new THREE.Mesh(g, mat); m.castShadow = shadow && i < 2 && !lowTier; m.receiveShadow = i < 2;
      lod.addLevel(m, i === 0 ? 0 : i === 1 ? d[0] : d[1]);
    });
    lod.position.set(x, y, z); lod.rotation.y = ry; lod.scale.set(s, sy, s); lod.updateMatrix(); lod.matrixAutoUpdate = false;
    group.add(lod); placed++;
  };
  // superellipse ring (n = 4): straight-ish along the walls, rounded corners, so it keeps its distance at the diagonals
  const N = 4;
  const ring = (A: number, B: number, t: number): [number, number] => { const c = Math.cos(t), s = Math.sin(t); return [A * Math.sign(c) * Math.abs(c) ** (2 / N), B * Math.sign(s) * Math.abs(s) ** (2 / N)]; };
  const face = (x: number, z: number, A: number, B: number) => Math.atan2(-Math.sign(x) * Math.abs(x / A) ** (N - 1) / A, -Math.sign(z) * Math.abs(z / B) ** (N - 1) / B);
  const advance = (A: number, B: number, t: number, dist: number) => { let [px, pz] = ring(A, B, t), acc = 0; while (acc < dist) { t += 0.002; const [x, z] = ring(A, B, t); acc += Math.hypot(x - px, z - pz); px = x; pz = z; } return t; };
  const outside = (x: number, z: number) => Math.abs(x) > hx + 1.8 || Math.abs(z) > hz + 1.8;
  // near canyon wall: ellipse 20 m outside the perimeter wall on the north / west / south; the east sector stays open
  // onto the harbour (quay, cranes, ship). Pieces are 2.3-3.2x the scans (17-40 m faces), overlapping so no sky gaps.
  const A = hx + 20, B = hz + 20, wide: Record<string, number> = { cliffBlock: 20.2, cliffStrata: 10.2, talusWall: 8.3 };
  const seq: Key[] = ['cliffBlock', 'cliffStrata', 'cliffBlock', 'cliffStrata', 'cliffStrata'];
  const OPEN = 0.95; // half-angle of the open east sector (rad)
  let th = OPEN, i = 0;
  while (th < Math.PI * 2 - OPEN && i < 64) {
    const k = seq[i++ % seq.length], s = 2.3 + rng() * 0.9, w = wide[k] * s;
    const [x, z] = ring(A, B, th);
    place(k, x, z, face(x, z, A, B) + (rng() - 0.5) * 0.25, s, [62, 140], -0.6, false, s * (k === 'cliffBlock' ? 1.25 : 1));
    // talus apron at the foot, pulled toward the arena
    const tx = x * 0.9, tz = z * 0.9;
    if (rng() < 0.8) place('talusWall', tx, tz, face(tx, tz, A, B) + (rng() - 0.5) * 0.6, 1.3 + rng() * 0.6, [45, 95], -0.3);
    th = advance(A, B, th, w * 0.7);
  }
  // second, taller rank behind the first: layered depth into the haze (LOD1/2 only)
  {
    const A2 = A + 26, B2 = B + 26; let t2 = OPEN - 0.15, j = 0;
    while (t2 < Math.PI * 2 - OPEN + 0.15 && j < 40) {
      const k: Key = j++ % 2 ? 'cliffStrata' : 'cliffBlock', s = 3.6 + rng() * 1.2, w = wide[k] * s;
      const [x, z] = ring(A2, B2, t2);
      place(k, x, z, face(x, z, A2, B2), s, [0, 150], -1, false, s * 1.35);
      t2 = advance(A2, B2, t2, w * 0.75);
    }
  }
  // far canyon wall across the harbour (east), deep in the haze
  for (let n = 0; n < 6; n++) {
    const z = -260 + n * 104 + (rng() - 0.5) * 20, x = 300 + (rng() - 0.5) * 30;
    place(n % 2 ? 'cliffStrata' : 'cliffBlock', x, z, -Math.PI / 2 + (rng() - 0.5) * 0.3, 7 + rng() * 2, [0, 0.01], -3, false, 8 + rng() * 2);
  }
  // boulders in the gap between wall and cliffs (they cast shadows: they are close to play space)
  for (let n = 0, tries = 0; n < 30 && tries < 400; tries++) {
    let t = rng() * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) < OPEN) t += Math.PI;
    const f = 0.62 + rng() * 0.25, [rx, rz] = ring(A, B, t), x = rx * f, z = rz * f;
    if (!outside(x - Math.sign(x) * 2.5, z - Math.sign(z) * 2.5)) continue;
    n++;
    place(rng() < 0.5 ? 'boulderA' : 'boulderB', x, z, rng() * 6.28, 1.3 + rng() * 1.6, [35, 70], -0.15, true);
  }
  scene.add(group);
  // pebble scatter (one instanced draw call)
  let pebbles = 0;
  if (pebbleCount > 0) {
    const pg = await geo('pebble'); if (!pg.attributes.normal) pg.computeVertexNormals();
    const im = new THREE.InstancedMesh(pg, mat, pebbleCount), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let n = 0;
    for (let tries = 0; n < pebbleCount && tries < pebbleCount * 8; tries++) {
      const t = rng() * Math.PI * 2, f = 0.6 + rng() * 0.32, [rx, rz] = ring(A, B, t), x = rx * f, z = rz * f;
      if (!outside(x, z)) continue;
      e.set(rng() * 6, rng() * 6, rng() * 6); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3().setScalar(0.12 + rng() * 0.3)); im.setMatrixAt(n++, m4);
    }
    im.count = n; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); pebbles = n;
  }
  return { group, pebbles, placed, lodTris: (k: Key) => man[k].tris };
}
