// Keyboard, mouse (pointer lock) and touch input.
const $ = (id: string) => document.getElementById(id)!;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type InputHooks = {
  playing: () => boolean;
  look: (dx: number, dy: number) => void; // radians
  reload: () => void;
  jump: () => void;
};

export class Input {
  readonly keys = new Set<string>();
  readonly isTouch = matchMedia('(pointer:coarse)').matches;
  firing = false;
  ads = false;
  joy = { x: 0, y: 0 };

  constructor(private canvas: HTMLCanvasElement, private h: InputHooks) {
    addEventListener('keydown', e => { this.keys.add(e.code); if (e.code === 'KeyR') h.reload(); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.firing = false; });
    canvas.addEventListener('click', () => { if (h.playing() && !this.isTouch) this.lock(); });
    document.addEventListener('mousemove', e => {
      if (document.pointerLockElement !== canvas) return;
      h.look(e.movementX * 0.0021, e.movementY * 0.0021);
    });
    addEventListener('mousedown', e => {
      if (!h.playing() || !document.pointerLockElement) return;
      if (e.button === 0) this.firing = true;
      if (e.button === 2) this.ads = true;
    });
    addEventListener('mouseup', e => { if (e.button === 0) this.firing = false; if (e.button === 2) this.ads = false; });
    addEventListener('contextmenu', e => e.preventDefault());
    this.bindTouch();
  }

  lock() { this.canvas.requestPointerLock?.(); }
  down(code: string) { return this.keys.has(code); }
  /** forward/strafe axes in [-1,1] (keyboard + virtual joystick) */
  axes() {
    const f = (this.down('KeyW') ? 1 : 0) - (this.down('KeyS') ? 1 : 0) - this.joy.y;
    const s = (this.down('KeyD') ? 1 : 0) - (this.down('KeyA') ? 1 : 0) + this.joy.x;
    return { f: clamp(f, -1, 1), s: clamp(s, -1, 1) };
  }

  private bindBtn(id: string, down: () => void, up?: () => void) {
    const el = $(id);
    el.addEventListener('touchstart', e => { e.preventDefault(); down(); }, { passive: false });
    el.addEventListener('touchend', e => { e.preventDefault(); up?.(); }, { passive: false });
  }

  private bindTouch() {
    this.bindBtn('fire', () => this.firing = true, () => this.firing = false);
    this.bindBtn('jump', () => this.h.jump());
    this.bindBtn('rld', () => this.h.reload());
    this.bindBtn('ads', () => this.ads = !this.ads);
    const joy = $('joy');
    let id: number | null = null;
    let look: { x: number; y: number } | null = null;
    joy.addEventListener('touchstart', e => { id = e.changedTouches[0].identifier; }, { passive: true });
    addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === id) {
          const r = joy.getBoundingClientRect();
          this.joy.x = clamp((t.clientX - (r.left + 55)) / 45, -1, 1);
          this.joy.y = clamp((t.clientY - (r.top + 55)) / 45, -1, 1);
        } else if (this.h.playing() && t.clientX > innerWidth * 0.4) {
          if (look) this.h.look((t.clientX - look.x) * 0.005, (t.clientY - look.y) * 0.005);
          look = { x: t.clientX, y: t.clientY };
        }
      }
    }, { passive: true });
    addEventListener('touchend', e => {
      for (const t of e.changedTouches) if (t.identifier === id) { id = null; this.joy.x = 0; this.joy.y = 0; }
      look = null;
    });
  }
}
