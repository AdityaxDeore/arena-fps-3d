// HDRI sky: equirect background + PMREM image-based lighting, with the sun direction and horizon
// haze colour measured from the HDRI itself so shadows and fog agree with the sky.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

export type SkyInfo = { sunDir: THREE.Vector3; horizon: THREE.Color; texture: THREE.DataTexture };

/** brightest texel → sun direction; mean of the first few degrees above the horizon → fog colour */
function analyse(tex: THREE.DataTexture): Omit<SkyInfo, 'texture'> {
  const { data, width: w, height: h } = tex.image as { data: Uint16Array | Float32Array; width: number; height: number };
  const ch = data.length / (w * h);
  const half = data instanceof Uint16Array;
  const rd = (i: number) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
  let best = -1, bx = 0, by = 0;
  for (let y = 0; y < h / 2; y += 2) for (let x = 0; x < w; x += 2) {
    const i = (y * w + x) * ch, l = rd(i) * 0.2126 + rd(i + 1) * 0.7152 + rd(i + 2) * 0.0722;
    if (l > best) { best = l; bx = x; by = y; }
  }
  // flipY texture: image row 0 is the zenith. Matches three's equirectUv(): u = atan(z,x)/2π + .5, v = asin(y)/π + .5
  const u = (bx + 0.5) / w, v = 1 - (by + 0.5) / h;
  const el = (v - 0.5) * Math.PI, az = (u - 0.5) * Math.PI * 2;
  const sunDir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
  const horizon = new THREE.Color(0, 0, 0);
  const y0 = Math.floor(h / 2 - (h * 3) / 180), y1 = Math.floor(h / 2 - (h * 0.5) / 180);
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = 0; x < w; x += 4) {
    const i = (y * w + x) * ch;
    horizon.r += rd(i); horizon.g += rd(i + 1); horizon.b += rd(i + 2); n++;
  }
  horizon.multiplyScalar(1 / Math.max(1, n));
  return { sunDir, horizon };
}

export async function loadSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene, url: string): Promise<SkyInfo> {
  const tex = await new HDRLoader().loadAsync(url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  scene.background = tex;
  scene.environment = env;
  return { ...analyse(tex), texture: tex };
}
