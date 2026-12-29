// Renderer + post stack with Low / Med / High tiers and an adaptive controller:
//   resolution scale first (fast, invisible-ish), tier step-down when the floor is reached, slow step-up when there is headroom.
//   low  : direct render, no post · med : SMAA only (desktop) / direct (phone) · high : bloom + SMAA (desktop) / SMAA (phone)
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { isTouchDevice, deviceTier, prefs, prefTier } from './quality';

export const TIER_NAMES = ['low', 'med', 'high'] as const;
/** device-pixel-ratio cap per tier: phone High 1.5, Low 1.0; desktop High 2 */
const DPR_CAP = isTouchDevice ? [1, 1.25, 1.5] : [1.25, 1.75, 2];
const MIN_SCALE = 0.6;

export class Gfx {
  readonly renderer: THREE.WebGLRenderer;
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly smaa: SMAAPass;
  tier = deviceTier();
  auto = prefs.quality === 'auto';
  /** dynamic resolution multiplier on top of the tier's DPR cap */
  scale = 1;
  fps = 60;
  /** particle / effect budget multiplier for the current tier */
  get particles() { return [0.4, 0.7, 1][this.tier]; }
  private hooks: ((t: number) => void)[] = [];
  private acc = 0; private frames = 0; private lastChange = 0; private ceiling = 2; private ceilingUntil = 0;

  constructor(public scene: THREE.Scene, public camera: THREE.PerspectiveCamera) {
    // MSAA only where the direct path is used on a capable GPU; phones in Low skip it
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: !isTouchDevice || this.tier > 0, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    document.body.appendChild(r.domElement);
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.2, 0.45, 0.93);
    this.composer.addPass(this.bloom);
    this.smaa = new SMAAPass();
    this.composer.addPass(this.smaa);
    this.composer.addPass(new OutputPass());
    addEventListener('resize', () => this.resize());
    const forced = prefTier(prefs.quality);
    if (forced >= 0) this.tier = forced;
    this.applyTier(this.tier);
  }

  onTier(fn: (t: number) => void) { this.hooks.push(fn); fn(this.tier); }
  get usePost() { return isTouchDevice ? this.tier > 1 : this.tier > 0; }

  applyTier(t: number, keepScale = false) {
    this.tier = THREE.MathUtils.clamp(t, 0, 2);
    if (!keepScale) this.scale = 1;
    this.bloom.enabled = !isTouchDevice && this.tier > 1;
    this.smaa.enabled = true;
    this.applyDpr();
    for (const h of this.hooks) h(this.tier);
  }

  private applyDpr() {
    const pr = Math.max(0.75, Math.min(devicePixelRatio || 1, DPR_CAP[this.tier]) * this.scale);
    this.renderer.setPixelRatio(pr); this.composer.setPixelRatio(pr);
    this.resize();
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** 1.5 s FPS windows: below 48 → shrink resolution (then drop a tier at the floor); above 57 for a while → grow it back / climb a tier */
  adapt(dt: number, now: number) {
    this.acc += dt; this.frames++;
    if (this.acc < 1.5) return;
    this.fps = this.frames / this.acc;
    const fps = this.fps;
    this.acc = 0; this.frames = 0;
    if (!this.auto || document.hidden) return;
    if (now > this.ceilingUntil) this.ceiling = 2;
    if (fps < 48) {
      this.lastChange = now;
      if (this.scale > MIN_SCALE + 0.01) { this.scale = Math.max(MIN_SCALE, this.scale - 0.125); this.applyDpr(); }
      else if (this.tier > 0) { this.ceiling = this.tier - 1; this.ceilingUntil = now + 30; this.applyTier(this.tier - 1); }
    } else if (fps > 57 && now - this.lastChange > 4 && now > 6) {
      if (this.scale < 1) { this.lastChange = now; this.scale = Math.min(1, this.scale + 0.125); this.applyDpr(); }
      else if (this.tier < this.ceiling && now - this.lastChange > 10) { this.lastChange = now; this.applyTier(this.tier + 1); }
    }
  }

  render() {
    if (this.usePost) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
