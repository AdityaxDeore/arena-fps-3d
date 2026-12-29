// Phone controls: floating left joystick (sprint at the rim), right-side drag look, hold-to-fire, ADS (tap = toggle, hold = while pressed),
// jump, crouch, reload, weapon cycle + 1–6 slots, pause. Each control tracks its own touch identifier, so move + look + fire work together.
// Built only on touch devices; every size / opacity comes from CSS variables the settings panel changes live.
export type TouchHooks = {
  move: (x: number, y: number, sprint: boolean) => void;
  look: (dx: number, dy: number) => void;
  fire: (down: boolean) => void;
  ads: (on: boolean) => void;
  adsOn: () => boolean;
  jump: () => void;
  crouch: () => void;
  reload: () => void;
  cycle: () => void;
  /** swap primary <-> secondary */
  swap: () => void;
  pause: () => void;
  playing: () => boolean;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export class TouchUI {
  private root!: HTMLDivElement;

  constructor(private h: TouchHooks) {
    this.build();
    this.bind();
  }

  show(on: boolean) { this.root.style.display = on ? 'block' : 'none'; }
  /** kept for callers: the weapon readout lives in the HUD now, not on the touch layer */
  setSlots(_a: string, _b: string) {}
  setActive(_i: number) {}
  /** size 0.8–1.4, opacity 0.2–0.9 */
  style(size: number, opacity: number) { this.root.style.setProperty('--tsz', String(size)); this.root.style.setProperty('--top', String(opacity)); }

  private btn(id: string, label: string, parent: HTMLElement = this.root) {
    const b = document.createElement('div'); b.className = 'tb'; b.id = id; b.innerHTML = label; b.dataset.tb = '1'; parent.appendChild(b); return b;
  }

  private build() {
    const r = this.root = document.getElementById('touch') as HTMLDivElement;
    r.innerHTML = '';
    const joy = document.createElement('div'); joy.id = 't-joy'; joy.innerHTML = '<div id="t-knob"></div>'; r.appendChild(joy);
    this.btn('t-fire', 'FIRE'); this.btn('t-ads', 'ADS'); this.btn('t-jump', 'JUMP'); this.btn('t-crouch', 'CROUCH'); this.btn('t-rld', 'RLD');
    const bar = document.createElement('div'); bar.id = 't-bar'; r.appendChild(bar);
    this.btn('t-pause', 'MENU', bar); this.btn('t-swap', 'SWAP', bar); this.btn('t-cyc', 'GUNS', bar);
    bar.querySelectorAll('.tb').forEach(e => ((e as HTMLElement).style.pointerEvents = 'auto'));
  }

  private bind() {
    const h = this.h, $ = (id: string) => document.getElementById(id)!;
    const press = (id: string, down: () => void, up?: () => void) => {
      const el = $(id);
      el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); down(); }, { passive: false });
      const end = (e: Event) => { e.preventDefault(); el.classList.remove('on'); up?.(); };
      el.addEventListener('touchend', end, { passive: false }); el.addEventListener('touchcancel', end, { passive: false });
    };
    press('t-fire', () => h.fire(true), () => h.fire(false));
    let adsT = 0, adsSwallow = false;
    press('t-ads', () => { adsT = performance.now(); if (h.adsOn()) { h.ads(false); adsSwallow = true; } else { h.ads(true); adsSwallow = false; } },
      () => { if (!adsSwallow && performance.now() - adsT > 320) h.ads(false); });
    press('t-jump', () => h.jump()); press('t-crouch', () => h.crouch());
    press('t-rld', () => h.reload()); press('t-pause', () => h.pause()); press('t-cyc', () => h.cycle());
    press('t-swap', () => h.swap());
    $('t-crouch').addEventListener('touchend', () => $('t-crouch').classList.toggle('on', document.body.dataset.crouch === '1'));

    // joystick + look: any touch not on a control; left 45 % of the screen steers, the rest looks
    const joy = $('t-joy'), knob = $('t-knob');
    let jid = -1, jx = 0, jy = 0, lid = -1, lx = 0, ly = 0;
    const ring = () => { const R = joy.getBoundingClientRect(); return R.width / 2; };
    const upd = (t: Touch) => {
      const rad = ring(), dx = clamp(t.clientX - jx, -rad, rad), dy = clamp(t.clientY - jy, -rad, rad), len = Math.hypot(dx, dy) || 1, m = Math.min(1, len / rad);
      const nx = dx / len * m, ny = dy / len * m;
      knob.style.transform = `translate(${nx * rad * 0.55}px,${ny * rad * 0.55}px)`;
      h.move(nx, ny, m > 0.93);
    };
    addEventListener('touchstart', e => {
      if (!h.playing()) return;
      for (const t of Array.from(e.changedTouches)) {
        if ((t.target as HTMLElement).closest?.('[data-tb]')) continue;
        if (t.clientX < innerWidth * 0.45 && jid < 0) {
          jid = t.identifier; const R = joy.getBoundingClientRect();
          // floating stick: the ring recentres under the thumb (kept inside the screen)
          jx = t.clientX; jy = t.clientY;
          joy.style.left = clamp(jx - R.width / 2, 4, innerWidth * 0.45 - R.width) + 'px'; joy.style.bottom = clamp(innerHeight - jy - R.height / 2, 4, innerHeight - R.height - 4) + 'px';
          upd(t);
        } else if (t.clientX >= innerWidth * 0.45 && lid < 0) { lid = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: true });
    addEventListener('touchmove', e => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === jid) upd(t);
        else if (t.identifier === lid) { h.look(t.clientX - lx, t.clientY - ly); lx = t.clientX; ly = t.clientY; }
      }
      if (h.playing()) e.preventDefault();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === jid) { jid = -1; h.move(0, 0, false); knob.style.transform = ''; joy.style.left = ''; joy.style.bottom = ''; }
        if (t.identifier === lid) lid = -1;
      }
    };
    addEventListener('touchend', end); addEventListener('touchcancel', end);
    // no pinch / double-tap zoom, no context menu while playing
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(ev, e => e.preventDefault());
  }
}
