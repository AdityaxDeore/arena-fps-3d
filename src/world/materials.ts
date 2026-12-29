// Shared PBR materials for the map, built from CC0 photoscanned texture sets (see CREDITS.md).
// Few materials → few merged meshes → low draw calls. Vertex colours tint the greyscaled "tintable" sets.
import * as THREE from 'three';
import * as T from './textures';
import type { PBRSet, TexKey, Decals } from './assets';
import * as W from './weather';

export type Mats = ReturnType<typeof makeMats>;

/** tintable diffuses are normalised to ~0.6 linear mean; this gain makes a vertex colour read as the paint colour */
const TINT_GAIN = 1.6;

export function makeMats(tex: Record<TexKey, PBRSet>, dec: Decals) {
  const wear = T.paintWear(), hatchTex = T.hatch(), atlas = T.stencilAtlas(), stains = T.stainAtlas();
  const std = (name: string, p: THREE.MeshStandardMaterialParameters) => Object.assign(new THREE.MeshStandardMaterial(p), { name });
  const decal = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  /** full PBR from a set: ARM drives AO (R), roughness (G), metalness (B) */
  const pbr = (k: TexKey, o: { tint?: boolean; vc?: boolean; normal?: number; ao?: number; metal?: number } = {}): THREE.MeshStandardMaterialParameters => {
    const s = tex[k], n = o.normal ?? 1;
    return {
      map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(n, n),
      roughnessMap: s.arm, metalnessMap: s.arm, aoMap: s.arm, aoMapIntensity: o.ao ?? 1,
      roughness: 1, metalness: o.metal ?? 1, vertexColors: !!(o.tint || o.vc),
      // vc: colour photos (not greyscaled) get a plain vertex-colour multiply, no gain
      color: o.tint ? new THREE.Color(TINT_GAIN, TINT_GAIN, TINT_GAIN) : 0xffffff,
    };
  };
  return {
    ground: W.ground(std('ground', pbr('ground')), 0),
    /** sand drifted over the lane edge: ground set with a soft alpha ramp across 1.1 m (uv.v in metres) */
    sandEdge: std('sandEdge', { ...pbr('ground'), alphaMap: T.edgeFade(1.1), transparent: true, depthWrite: false, ...decal, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    asphalt: W.ground(std('asphalt', { ...pbr('asphalt'), ...decal, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 1),
    /** container shells: painted steel + rust streaks / rail rust / base grime / roof dust (weather.ts) */
    container: W.container(std('container', pbr('paint', { tint: true })), tex.rust, dec),
    /** ambientCG AsphaltDamage001: broken patches + cracks, blended over slabs and asphalt */
    crack: std('crack', { map: dec.crack, normalMap: dec.crackN, normalScale: new THREE.Vector2(1.2, 1.2), transparent: true, depthWrite: false, roughness: 0.92, metalness: 0, ...decal, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    /** ambientCG ManholeCover011: cast-iron drain grates, flush with the slab */
    drain: std('drain', { map: dec.drain, normalMap: dec.drainN, alphaTest: 0.5, roughness: 0.62, metalness: 0.55, ...decal, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }),
    /** distant scenery (cranes, ship, skyline): untextured painted steel, so nothing shimmers at 150–400 m */
    far: std('far', { vertexColors: true, roughness: 0.62, metalness: 0.25 }),
    /** lit window bands / glazing on far buildings and the ship bridge */
    water: W.water(),
    farGlass: std('farGlass', { color: 0x1c2630, roughness: 0.12, metalness: 0.8 }),
    /** painted steel: containers, tanks, crane, pipes (colour via vertex colours) */
    paint: std('paint', pbr('paint', { tint: true })),
    /** rusted steel: oil drums */
    rust: std('rust', pbr('rust', { tint: true })),
    /** galvanised steel: rails, ladders, poles */
    metal: std('metal', pbr('metal', { tint: true })),
    /** painted sheet: mostly dielectric so shaded interior faces still pick up sky fill */
    cladding: std('cladding', { ...pbr('cladding', { vc: true, metal: 0.05, ao: 0.35 }), emissive: 0x101216 }),
    /** roof/wall liner seen from inside: a faint emissive lift stands in for floor bounce (no GI, and the pure-sky HDRI is dark below) */
    liner: std('liner', { ...pbr('cladding', { vc: true, metal: 0.15, ao: 0.4 }), emissive: 0x24272a }),
    /** v7 CC0 sets: roof sheeting, formwork concrete, plaster walls, warehouse floor slab, sandbag hessian */
    roofing: std('roofing', { ...pbr('roofing', { vc: true, metal: 0.25, ao: 0.5 }), emissive: 0x0c0e10 }),
    slab: std('slab', pbr('slab', { tint: true })),
    plaster: std('plaster', pbr('plaster', { vc: true })),
    floorIn: std('floorIn', { ...pbr('floorIn', { vc: true }), emissive: 0x16181a }),
    sandbag: std('sandbag', { ...pbr('hessian', { vc: true }), metalness: 0 }),
    plate: std('plate', pbr('plate', { tint: true })),
    concrete: std('concrete', pbr('concrete', { tint: true })),
    wallPanel: std('wallPanel', pbr('wallPanel', { tint: true })),
    wood: std('wood', pbr('wood', { vc: true })),
    foliage: std('foliage', { vertexColors: true, roughness: 0.9, metalness: 0 }),
    hatch: std('hatch', { map: hatchTex, roughness: 0.6, metalness: 0.25 }),
    marking: std('marking', { vertexColors: true, alphaMap: wear, alphaTest: 0.5, roughness: 0.7, metalness: 0, ...decal }),
    hatchDecal: std('hatchDecal', { map: hatchTex, alphaMap: wear, alphaTest: 0.5, roughness: 0.65, ...decal }),
    stencil: std('stencil', { vertexColors: true, map: atlas, color: 0xb8b8b8, alphaTest: 0.5, roughness: 0.75, metalness: 0.1, ...decal }),
    /** ground grime decals (oil, drips, rust bleed, tyre scuffs): blended, no depth write */
    stain: std('stain', { map: stains, transparent: true, depthWrite: false, roughness: 0.35, metalness: 0, ...decal, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    /** saw-cut slab joints + sealant: dark, broken by the wear mask */
    joint: std('joint', { vertexColors: true, alphaMap: wear, alphaTest: 0.35, roughness: 0.95, metalness: 0, ...decal }),
    glass: std('glass', { color: 0x223040, roughness: 0.06, metalness: 0.9 }),
    skylight: std('skylight', { color: 0xdfe6ea, emissive: 0xb8c6d2, emissiveIntensity: 0.45, roughness: 0.35, metalness: 0 }),
    lamp: std('lamp', { color: 0xfff6e0, emissive: 0xffe8c0, emissiveIntensity: 1.4, roughness: 0.4 }),
    rubber: std('rubber', { color: 0x161616, roughness: 0.95, metalness: 0 }),
  };
}
