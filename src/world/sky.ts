// Golden-hour sky + aerial perspective (v8 gate A / G).
//   Dome   the Poly Haven HDRI drawn on a camera-following sphere at a controlled exposure (the raw sunset HDRI at
//          intensity 1 clips to white under ACES), with a gentle warm lift toward the horizon. Below ~3° it melts into
//          the same haze function the fog uses, so the horizon line and distant geometry always agree.
//   Haze   the shared fog chunks are patched so fog colour depends on view direction: neutral warm haze away from the
//          sun, orange forward-scattering glow toward it (web stand-in for atmospheric scattering). One varying, no pass.
// Colours are measured from the HDRI itself (horizon band, sun-side vs. overall), never hand-picked hex.
import * as THREE from 'three';

/** exposure of the sky dome relative to the HDRI (IBL stays at its own intensity) */
export const SKY_EXPOSURE = 0.42;

type Haze = { away: THREE.Color; sun: THREE.Color; dir: THREE.Vector3 };

/** mean horizon colour (0.5…3° elevation) overall and inside ±35° of the sun azimuth */
export function measureHaze(tex: THREE.DataTexture, sunDir: THREE.Vector3): Haze {
  const { data, width: w, height: h } = tex.image as { data: Uint16Array | Float32Array; width: number; height: number };
  const ch = data.length / (w * h), half = data instanceof Uint16Array;
  const rd = (i: number) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
  const sunAz = Math.atan2(sunDir.z, sunDir.x);
  const all = new THREE.Color(0, 0, 0), sun = new THREE.Color(0, 0, 0);
  let na = 0, ns = 0;
  const y0 = Math.floor(h / 2 - (h * 3) / 180), y1 = Math.floor(h / 2 - (h * 0.5) / 180);
  for (let y = y0; y <= y1; y++) for (let x = 0; x < w; x += 2) {
    const i = (y * w + x) * ch, r = rd(i), g = rd(i + 1), b = rd(i + 2);
    if (r + g + b > 30) continue; // skip the sun disc itself
    all.r += r; all.g += g; all.b += b; na++;
    const az = ((x + 0.5) / w - 0.5) * Math.PI * 2;
    let d = Math.abs(az - sunAz); if (d > Math.PI) d = Math.PI * 2 - d;
    if (d < 0.61) { sun.r += r; sun.g += g; sun.b += b; ns++; }
  }
  all.multiplyScalar(SKY_EXPOSURE / Math.max(1, na));
  sun.multiplyScalar(SKY_EXPOSURE / Math.max(1, ns));
  return { away: all, sun, dir: new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize() };
}

const v3 = (c: { r: number; g: number; b: number } | THREE.Vector3) =>
  'x' in c ? `vec3(${c.x.toFixed(4)},${c.y.toFixed(4)},${c.z.toFixed(4)})` : `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;

/** GLSL haze colour for a world-space view direction (shared by fog + dome) */
function hazeGLSL(hz: Haze) {
  return /* glsl */ `
vec3 hazeColor( vec3 dir, vec3 base ) {
  vec3 d = normalize( vec3( dir.x, 0.0, dir.z ) + 1e-5 );
  float mu = max( dot( d, ${v3(hz.dir)} ), 0.0 );
  float k = pow( mu, 2.2 ) * 0.75 + pow( mu, 12.0 ) * 0.25;
  return mix( base, ${v3(hz.sun)}, k );
}
`;
}

/** patch three's fog chunks (call before the first render so every program picks it up) */
export function installHaze(hz: Haze) {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogW;');
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvFogW = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;');
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogW;\n' + hazeGLSL(hz));
  C.fog_fragment = C.fog_fragment.replace('mix( gl_FragColor.rgb, fogColor, fogFactor )', 'mix( gl_FragColor.rgb, hazeColor( vFogW, fogColor ), fogFactor )');
}

/** HDRI dome at SKY_EXPOSURE, warm-lifted horizon, haze below the horizon line */
export function makeSkyDome(tex: THREE.Texture, hz: Haze) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { uSky: { value: tex }, uExp: { value: SKY_EXPOSURE }, uAway: { value: hz.away } },
    vertexShader: /* glsl */ `varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `#include <common>
uniform sampler2D uSky; uniform float uExp; uniform vec3 uAway; varying vec3 vDir;
${hazeGLSL(hz)}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = texture2D(uSky, equirectUv(vec3(d.x, max(d.y, 0.004), d.z))).rgb * uExp;
  // warm low-sky lift (dust in the lower atmosphere at golden hour): strongest a few degrees above the horizon
  float low = 1.0 - smoothstep(0.0, 0.5, d.y);
  vec3 dh = normalize(vec3(d.x, 0.0, d.z) + 1e-5);
  float side = dot(dh, ${v3(hz.dir)}) * 0.5 + 0.5;
  c *= mix(vec3(1.0), vec3(1.2, 0.9, 0.66), pow(low, 1.4) * (0.45 + 0.55 * side));
  // sun halo: the white-hot aureole of the raw HDRI pushed toward amber (dust-laden low sun)
  float halo = pow(max(dot(d, normalize(${v3(hz.dir)} + vec3(0.0, 0.11, 0.0))), 0.0), 6.0);
  c *= mix(vec3(1.0), vec3(1.12, 0.84, 0.6), halo);
  vec3 hzc = hazeColor(d, uAway);
  c = mix(c, hzc, (1.0 - smoothstep(0.0, 0.07, d.y)) * 0.85);
  if (d.y < 0.0) c = hzc;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 24), mat);
  dome.frustumCulled = false; dome.renderOrder = -10; dome.name = 'skyDome';
  dome.onBeforeRender = (_r, _s, cam) => { dome.position.copy(cam.position); dome.updateMatrixWorld(); };
  return dome;
}
