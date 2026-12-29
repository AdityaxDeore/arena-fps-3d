// v8 canyon ring: photoscanned cliffs / talus / boulders in an ellipse outside the perimeter wall, plus instanced pebbles.
// THREE.LOD per piece (LOD0 only on desktop tiers; phones use LOD1 near / LOD2 far with the shared crackRock PBR set).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mulberry32 } from '../core/rng';
import type { PBRSet } from './assets';
import man from './v8_manifest.json';

const BASE = import.meta.env.BASE_URL + 'assets/models/v8/';
type Key = 'cliffStrata' | 'cliffBlock' | 'talusWall' | 'boulderA' | 'boulderB';

export async function buildCanyon(scene: THREE.Scene, rock: PBRSet, hx: number, hz: number, lowTier: boolean, pebbleCount: number) {
  const draco = new DRACOLoader();
  const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  // one shared rock material for every LOD: the crackRock set (uvs are metres)
  const mat = new THREE.MeshStandardMaterial({ map: rock.map, normalMap: rock.normalMap, aoMap: rock.arm, roughnessMap: rock.arm, metalnessMap: rock.arm, roughness: 1, metalness: 0, color: 0xe8d2b4 });
  mat.metalness = 0; mat.envMapIntensity = 0.9;
  const geo = async (k: string) => { let g: THREE.BufferGeometry | undefined; (await loader.loadAsync(BASE + k + '.glb')).scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !g) g = m.geometry; }); return g!; };
  const keys: Key[] = ['cliffStrata', 'cliffBlock', 'talusWall', 'boulderA', 'boulderB'];
  const lods = Object.fromEntries(await Promise.all(keys.map(async k => [k, await Promise.all([0, 1, 2].map(l => (lowTier && l === 0 ? geo(k + '_lod1') : geo(`${k}_lod${l}`))))] as const))) as Record<Key, THREE.BufferGeometry[]>;
  const rng = mulberry32(8080);
  const group = new THREE.Group(); group.name = 'canyon';
  const place = (k: Key, x: number, z: number, ry: number, s: number, d: [number, number]) => {
    const lod = new THREE.LOD();
    lods[k].forEach((g, i) => { const m = new THREE.Mesh(g, mat); m.castShadow = i < 2 && !lowTier; m.receiveShadow = true; lod.addLevel(m, i === 0 ? 0 : i === 1 ? d[0] : d[1]); });
    lod.position.set(x, -0.15, z); lod.rotation.y = ry; lod.scale.setScalar(s); lod.updateMatrix(); lod.matrixAutoUpdate = false;
    group.add(lod);
  };
  // cliff band: walk the ellipse, each piece facing the arena centre, sized by its along-ring length
  const A = hx + 34, B = hz + 34, wide: Record<string, number> = { cliffBlock: 20.2, cliffStrata: 10.2, talusWall: 8.3 };
  const seq: Key[] = ['cliffBlock', 'cliffStrata', 'talusWall', 'cliffBlock', 'talusWall', 'cliffStrata'];
  let th = 0, i = 0;
  while (th < Math.PI * 2 - 0.05 && i < 64) {
    const k = seq[i++ % seq.length], s = 0.95 + rng() * 0.35, w = wide[k] * s;
    const x = Math.cos(th) * A, z = Math.sin(th) * B;
    // inward normal of the ellipse → model +Z (front) faces the centre
    place(k, x, z, Math.atan2(-x / (A * A), -z / (B * B)), s, [55, 110]);
    th += w * 0.92 / Math.hypot(-Math.sin(th) * A, Math.cos(th) * B);
  }
  // boulders in the gap between wall and cliffs
  for (let n = 0; n < 34; n++) {
    const t = rng() * Math.PI * 2, f = 0.5 + rng() * 0.38, x = Math.cos(t) * (hx + 6 + (A - hx - 6) * f), z = Math.sin(t) * (hz + 6 + (B - hz - 6) * f);
    place(rng() < 0.5 ? 'boulderA' : 'boulderB', x, z, rng() * 6.28, 1.3 + rng() * 1.6, [35, 70]);
  }
  scene.add(group);
  // pebble scatter (one instanced draw call)
  let pebbles = 0;
  if (pebbleCount > 0) {
    const pg = await geo('pebble'), im = new THREE.InstancedMesh(pg, mat, pebbleCount), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let n = 0; n < pebbleCount; n++) {
      const t = rng() * Math.PI * 2, f = 0.12 + rng() * 0.88, x = Math.cos(t) * (hx + 3 + (A - hx) * f), z = Math.sin(t) * (hz + 3 + (B - hz) * f);
      e.set(rng() * 6, rng() * 6, rng() * 6); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3().setScalar(0.12 + rng() * 0.3)); im.setMatrixAt(n, m4);
    }
    im.receiveShadow = true; im.frustumCulled = false; scene.add(im); pebbles = pebbleCount;
  }
  return { group, pebbles, lodTris: (k: Key) => man[k].tris };
}
