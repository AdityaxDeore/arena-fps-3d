// Shared PBR materials for the map. Few materials → few merged meshes → low draw calls.
import * as THREE from 'three';
import * as T from './textures';

export type Mats = ReturnType<typeof makeMats>;

export function makeMats() {
  const slab = T.concreteSlab(), asph = T.asphalt(), gr = T.grime(), wall = T.concreteWall(), wd = T.wood();
  const wear = T.paintWear(), hatchTex = T.hatch(), atlas = T.stencilAtlas();
  const std = (name: string, p: THREE.MeshStandardMaterialParameters) => Object.assign(new THREE.MeshStandardMaterial(p), { name });
  const decal = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  return {
    ground: std('ground', { ...slab, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.6, 0.6) }),
    asphalt: std('asphalt', { ...asph, roughness: 0.92, metalness: 0, ...decal, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    /** painted steel: containers, crane, tanks, pipes (colour via vertex colours) */
    paint: std('paint', { vertexColors: true, map: gr.map, roughnessMap: gr.roughnessMap, roughness: 0.85, metalness: 0.35 }),
    /** bare / galvanised steel: cladding, rails, ladders, poles */
    metal: std('metal', { vertexColors: true, map: gr.map, roughness: 0.42, metalness: 0.85 }),
    concrete: std('concrete', { vertexColors: true, ...wall, roughness: 0.92, metalness: 0 }),
    wood: std('wood', { vertexColors: true, ...wd, roughness: 0.86, metalness: 0 }),
    hatch: std('hatch', { map: hatchTex, roughness: 0.6, metalness: 0.25 }),
    marking: std('marking', { vertexColors: true, alphaMap: wear, alphaTest: 0.5, roughness: 0.7, metalness: 0, ...decal }),
    hatchDecal: std('hatchDecal', { map: hatchTex, alphaMap: wear, alphaTest: 0.5, roughness: 0.65, ...decal }),
    stencil: std('stencil', { vertexColors: true, map: atlas, alphaTest: 0.5, roughness: 0.75, metalness: 0.1, ...decal }),
    glass: std('glass', { color: 0x223040, roughness: 0.06, metalness: 0.9 }),
    skylight: std('skylight', { color: 0xdfe6ea, emissive: 0xb8c6d2, emissiveIntensity: 0.45, roughness: 0.35, metalness: 0 }),
    lamp: std('lamp', { color: 0xfff6e0, emissive: 0xffe8c0, emissiveIntensity: 1.4, roughness: 0.4 }),
    rubber: std('rubber', { color: 0x161616, roughness: 0.95, metalness: 0 }),
    far: Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true }), { name: 'far' }),
  };
}
