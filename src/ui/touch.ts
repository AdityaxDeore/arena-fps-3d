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
  pick: (i: number) => void;
  pause: () => void;
  playing: () => boolean;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const SLOTS = ['PRIMARY', 'SECONDARY'];
const CSS = `
#touch{position:fixed;inset:0;display:none;pointer-events:none;z-index:4;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;
  --sl:env(safe-area-inset-left,0px);--sr:env(safe-area-inset-right,0px);--sb:env(safe-area-inset-bottom,0px);--st:env(safe-area-inset-top,0px)}
#touch .tb{position:absolute;pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;border-radius:50%;
  width:calc(var(--tsz,1)*clamp(52px,13vmin,68px));height:calc(var(--tsz,1)*clamp(52px,13vmin,68px));background:rgba(20,22,26,calc(var(--top,.5)*.8));
  border:2px solid rgba(255,255,255,calc(var(--top,.5)*.8));color:rgba(255,255,255,calc(.4 + var(--top,.5)*.8));font:800 clamp(10px,2.8vmin,13px)/1 Inter,system-ui,sans-serif;letter-spacing:.5px;
  -webkit-tap-highlight-color:transparent}
#touch .tb.on,#touch .tb:active{background:rgba(255,122,47,.55)}
#touch #t-fire{width:calc(var(--tsz,1)*clamp(76px,21vmin,104px));height:calc(var(--tsz,1)*clamp(76px,21vmin,104px));right:calc(var(--sr) + 4vw);bottom:calc(var(--sb) + 14vh);background:rgba(190,60,30,calc(var(--top,.5)*.9));font-size:clamp(12px,3.4vmin,16px)}
#touch #t-ads{right:calc(var(--sr) + 4vw + clamp(92px,25vmin,124px));bottom:calc(var(--sb) + 19vh)}
#touch #t-jump{right:calc(var(--sr) + 4vw + clamp(14px,4vmin,26px));bottom:calc(var(--sb) + 14vh + clamp(86px,24vmin,116px))}
#touch #t-crouch{right:calc(var(--sr) + 4vw + clamp(92px,25vmin,124px));bottom:calc(var(--sb) + 19vh + clamp(60px,16vmin,80px))}
#touch #t-rld{right:calc(var(--sr) + 4vw + clamp(118px,32vmin,156px));bottom:calc(var(--sb) + 8vh)}
#touch #t-joy{position:absolute;left:calc(var(--sl) + 5vw);bottom:calc(var(--sb) + 12vh);width:calc(var(--tsz,1)*clamp(104px,28vmin,138px));height:calc(var(--tsz,1)*clamp(104px,28vmin,138px));border-radius:50%;pointer-events:none;
  background:rgba(20,22,26,calc(var(--top,.5)*.5));border:2px solid rgba(255,255,255,calc(var(--top,.5)*.8))}
#touch #t-knob{position:absolute;left:50%;top:50%;width:42%;height:42%;margin:-21% 0 0 -21%;border-radius:50%;background:rgba(255,255,255,calc(var(--top,.5)*.9))}
#touch #t-bar{position:absolute;top:calc(var(--st) + 6px);left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none}
#touch #t-bar .tb{position:static;width:calc(var(--tsz,1)*clamp(38px,9.5vmin,48px));height:calc(var(--tsz,1)*clamp(34px,8.5vmin,42px));border-radius:10px;font-size:clamp(8px,2.2vmin,10px)}
#touch #t-bar .tb b{display:block;font-size:clamp(11px,3vmin,14px)}
@media (pointer:coarse){
  #stats{left:calc(env(safe-area-inset-left,0px) + 12px);bottom:calc(env(safe-area-inset-bottom,0px) + 4px);font-size:clamp(11px,3vmin,14px)}
  #ammo{right:calc(env(safe-area-inset-right,0px) + 14px);bottom:auto;top:calc(env(safe-area-inset-top,0px) + 62px);font-size:clamp(20px,6vmin,30px)}
  #weapon{right:calc(env(safe-area-inset-right,0px) + 14px);bottom:auto;top:calc(env(safe-area-inset-top,0px) + 46px);font-size:clamp(9px,2.6vmin,12px)}
  #map{right:calc(env(safe-area-inset-right,0px) + 10px);top:calc(env(safe-area-inset-top,0px) + 92px);bottom:auto;width:min(118px,22vmin * 1.35);height:auto;aspect-ratio:160/116}
  #feed{right:calc(env(safe-area-inset-right,0px) + 14px);top:calc(env(safe-area-inset-top,0px) + 4px);font-size:clamp(9px,2.6vmin,12px);line-height:1.45;max-width:30vw}
  #board{left:calc(env(safe-area-inset-left,0px) + 10px);top:calc(env(safe-area-inset-top,0px) + 6px);font-size:clamp(10px,2.8vmin,13px);padding:4px 8px}
}`;

export class TouchUI {
  private root!: HTMLDivElement;
  private slotEls: HTMLElement[] = [];

  constructor(private h: TouchHooks) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.build();
    this.bind();
  }

  show(on: boolean) { this.root.style.display = on ? 'block' : 'none'; }
  /** loadout slot labels (first word of the gun name) */
  setSlots(a: string, b: string) { [a, b].forEach((n, i) => { this.slotEls[i].innerHTML = `<span><b>${i + 1}</b>${n.split(' ')[0].slice(0, 6)}</span>`; }); }
  setActive(i: number) { this.slotEls.forEach((e, k) => e.classList.toggle('on', k === i)); }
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
    this.btn('t-pause', '<b>≡</b>', bar);
    SLOTS.forEach((n, i) => this.slotEls.push(this.btn('t-s' + i, `<span><b>${i + 1}</b>${n}</span>`, bar)));
    this.btn('t-cyc', '<b>▦</b>GUNS', bar);
    this.slotEls[0].classList.add('on');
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
    SLOTS.forEach((_, i) => press('t-s' + i, () => h.pick(i)));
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
