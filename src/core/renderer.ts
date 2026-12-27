// Renderer + post stack (Render → UnrealBloom → SMAA → Output/ACES) with quality tiers and an adaptive FPS controller.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const TIER_NAMES = ['smooth', 'high', 'ultra'] as const;

export class Gfx {
  readonly renderer: THREE.WebGLRenderer;
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly smaa: SMAAPass;
  tier = 1;
  auto = true;
  private hooks: ((t: number) => void)[] = [];
  private acc = 0; private frames = 0; private lastChange = 0; private ceiling = 2; private ceilingUntil = 0;

  constructor(public scene: THREE.Scene, public camera: THREE.PerspectiveCamera) {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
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
    this.resize();
  }

  onTier(fn: (t: number) => void) { this.hooks.push(fn); fn(this.tier); }

  applyTier(t: number) {
    this.tier = THREE.MathUtils.clamp(t, 0, 2);
    const dpr = devicePixelRatio || 1;
    const pr = [Math.min(dpr, 1), Math.min(dpr, 1.5), Math.min(dpr, 2)][this.tier];
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.bloom.enabled = this.tier > 0;
    this.smaa.enabled = this.tier > 0;
    for (const h of this.hooks) h(this.tier);
    this.resize();
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Measure FPS over 2.5 s windows; step tiers down fast, up slowly, and don't bounce back to a tier that was too slow. */
  adapt(dt: number, now: number) {
    this.acc += dt; this.frames++;
    if (this.acc < 2.5) return;
    const fps = this.frames / this.acc;
    this.acc = 0; this.frames = 0;
    if (!this.auto || document.hidden) return;
    if (now > this.ceilingUntil) this.ceiling = 2;
    if (fps < 45 && this.tier > 0) {
      this.ceiling = this.tier - 1; this.ceilingUntil = now + 30000;
      this.lastChange = now; this.applyTier(this.tier - 1);
    } else if (fps > 58 && this.tier < this.ceiling && now - this.lastChange > 8000 && now > 9000) {
      this.lastChange = now; this.applyTier(this.tier + 1);
    }
  }

  render() {
    if (this.tier > 0) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
