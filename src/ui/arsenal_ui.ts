// Arsenal UI: radial weapon wheel (PC: hold Q, mouse direction picks), full-screen loadout / tap grid (start screen + phone GUNS).
// Plain DOM + SVG, styled by src/ui/ui.css (tokens at :root): zero cost while closed. Everything the touch layer must ignore carries data-tb.
import { WEAPONS, CLASSES, WHEEL_ORDER, MODE_LABEL, clsOf, statBars, type Loadout, type Weapon } from '../world/arsenal';

const TABS = ['AR', 'SMG', 'SR', 'DMR', 'LMG', 'SHOTGUN', 'PISTOL', 'SPECIAL'] as const;
type Tab = (typeof TABS)[number];
const CLS_TAB: Record<string, Tab> = { AR: 'AR', SMG: 'SMG', SNIPER: 'SR', LMG: 'LMG', SHOTGUN: 'SHOTGUN', PISTOL: 'PISTOL', SPECIAL: 'SPECIAL' };
/** class tab of a gun: the SKS is a designated marksman rifle, the rest follow their arsenal class */
export const tabOf = (w: Weapon): Tab => (w.name.includes('SKS') ? 'DMR' : CLS_TAB[w.cls]);
const SHORT: Record<string, string> = { 'DESERT EAGLE': 'DEAGLE', FLAMETHROWER: 'FLAME', 'GRENADE LAUNCHER': 'LAUNCH' };
const short = (w: Weapon) => SHORT[w.name] ?? w.name.split(' ')[0];

const stats = (i: number) => {
  const b = statBars(WEAPONS[i]);
  return `<div class="stats"><span>DMG</span><i style="--v:${(b.damage * 100).toFixed(0)}%"></i><span>RATE</span><i style="--v:${(b.rate * 100).toFixed(0)}%"></i><span>RANGE</span><i style="--v:${(b.range * 100).toFixed(0)}%"></i><span>CTRL</span><i style="--v:${(b.control * 100).toFixed(0)}%"></i></div>`;
};
const meta = (i: number) => { const w = WEAPONS[i]; return `${tabOf(w)} · ${MODE_LABEL[w.mode]} · ${w.mag} RND`; };
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** BGMI standard pairings */
const PAIRINGS: [string, string, string][] = [['SMG + DMR', 'VECTOR', 'SKS'], ['AR + DMR', 'M416', 'SKS'], ['AR + SR', 'AKM', 'AWM']];
const byName = (n: string) => WEAPONS.findIndex(w => w.name.includes(n));
function pairingRow(l: Loadout, apply: () => void) {
  const row = document.createElement('div'); row.className = 'pair';
  row.innerHTML = '<span class="lbl">Pairing</span>';
  for (const [label, a, b] of PAIRINGS) {
    const x = document.createElement('button'); x.type = 'button'; x.className = 'btn quiet sm'; x.textContent = label;
    x.onclick = () => { l.primary = byName(a); l.secondary = byName(b); apply(); };
    row.appendChild(x);
  }
  return row;
}

const ring = (a: number, r: number) => [Math.cos(a) * r, Math.sin(a) * r] as const;
function sector(a: number, hw: number, r0: number, r1: number) {
  const [x0, y0] = ring(a - hw, r1), [x1, y1] = ring(a + hw, r1), [x2, y2] = ring(a + hw, r0), [x3, y3] = ring(a - hw, r0);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r1} ${r1} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}A${r0} ${r0} 0 0 0 ${x3.toFixed(1)} ${y3.toFixed(1)}Z`;
}

export class ArsenalUI {
  private wheel: HTMLDivElement; private segs: SVGPathElement[] = []; private lbls: SVGTextElement[] = []; private mid: HTMLDivElement;
  private grid: HTMLDivElement;
  private vx = 0; private vy = 0; private hot = -1; private cur = 0; wheelOpen = false;

  constructor(private o: { onHover: (i: number) => void }) {
    this.wheel = document.createElement('div'); this.wheel.id = 'wheel'; this.wheel.dataset.tb = '1';
    const n = WHEEL_ORDER.length, hw = Math.PI / n - 0.014, R0 = 128, R1 = 232;
    let svg = '<svg viewBox="-300 -300 600 600" aria-hidden="true">';
    WHEEL_ORDER.forEach((wi, k) => {
      const a = (k / n) * Math.PI * 2 - Math.PI / 2, [tx, ty] = ring(a, 180);
      svg += `<path class="seg-p" d="${sector(a, hw, R0, R1)}"/><text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}">${esc(short(WEAPONS[wi]))}</text>`;
    });
    // class captions outside the ring + a tick at every class boundary
    let k0 = 0;
    for (const c of CLASSES) {
      const cnt = WEAPONS.filter(w => w.cls === c.id).length, am = ((k0 + (cnt - 1) / 2) / n) * Math.PI * 2 - Math.PI / 2, ab = ((k0 - 0.5) / n) * Math.PI * 2 - Math.PI / 2; k0 += cnt;
      const [lx, ly] = ring(am, 258), [t0x, t0y] = ring(ab, R1 + 2), [t1x, t1y] = ring(ab, R1 + 14);
      svg += `<text class="cls" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}">${esc(c.label)}</text><path d="M${t0x.toFixed(1)} ${t0y.toFixed(1)}L${t1x.toFixed(1)} ${t1y.toFixed(1)}" stroke="#827f71" stroke-width="1.5"/>`;
    }
    svg += '</svg>';
    this.wheel.innerHTML = svg;
    this.segs = Array.from(this.wheel.querySelectorAll<SVGPathElement>('.seg-p'));
    this.lbls = Array.from(this.wheel.querySelectorAll<SVGTextElement>('text:not(.cls)'));
    this.mid = document.createElement('div'); this.mid.id = 'wh-mid'; this.wheel.appendChild(this.mid);
    document.body.appendChild(this.wheel);
    this.grid = document.createElement('div'); this.grid.id = 'gungrid'; this.grid.dataset.tb = '1'; document.body.appendChild(this.grid);
  }

  private midHtml(i: number) { return `<b>${esc(WEAPONS[i].name)}</b><span class="m">${esc(meta(i))}</span>${stats(i)}`; }

  // ---------------------------------------------------------------- radial wheel
  openWheel(current: number) {
    this.cur = current; this.vx = this.vy = 0; this.hot = -1; this.wheelOpen = true; this.wheel.style.display = 'block';
    this.segs.forEach((e, k) => e.classList.toggle('cur', WHEEL_ORDER[k] === current));
    this.mid.innerHTML = this.midHtml(current);
  }
  /** feed raw mouse movement; the pointer vector is clamped to a 90 px disc and its direction picks the slot */
  moveWheel(dx: number, dy: number) {
    if (!this.wheelOpen) return;
    this.vx += dx; this.vy += dy; const len = Math.hypot(this.vx, this.vy), cap = 90;
    if (len > cap) { this.vx *= cap / len; this.vy *= cap / len; }
    if (len < 22) return;
    const n = WHEEL_ORDER.length, a = (Math.atan2(this.vy, this.vx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2), k = Math.round(a / (Math.PI * 2) * n) % n;
    if (k !== this.hot) {
      this.setHot(this.hot, false); this.hot = k; this.setHot(k, true);
      const wi = WHEEL_ORDER[k]; this.o.onHover(wi);
      this.mid.innerHTML = this.midHtml(wi);
    }
  }
  private setHot(k: number, on: boolean) { if (k < 0) return; this.segs[k].classList.toggle('hot', on); this.lbls[k].classList.toggle('hotl', on); }
  /** returns the weapon index under the pointer, or null when released in the dead zone (keeps the current gun) */
  closeWheel(): number | null {
    this.wheelOpen = false; this.wheel.style.display = 'none';
    const r = this.hot >= 0 ? WHEEL_ORDER[this.hot] : null; this.setHot(this.hot, false); this.hot = -1; return r;
  }

  // ---------------------------------------------------------------- full-screen panel (loadout on the start screen, tap grid in match)
  get gridOpen() { return this.grid.classList.contains('open'); }
  closeGrid() { this.grid.classList.remove('open'); }
  /** in-match: tap a gun to equip */
  openPicker(current: number, onPick: (i: number) => void, onHover?: (i: number) => void) {
    this.panel({ title: 'ARSENAL', current, onPick: i => { onPick(i); this.closeGrid(); }, onHover });
  }
  /** start screen: choose primary / secondary */
  openLoadout(l: Loadout, onChange: (l: Loadout) => void) {
    this.panel({ title: 'LOADOUT', current: l.primary, loadout: l, onPick: () => {}, onChange });
  }
  private panel(o: { title: string; current: number; onPick: (i: number) => void; onHover?: (i: number) => void; loadout?: Loadout; onChange?: (l: Loadout) => void }) {
    const g = this.grid, l = o.loadout;
    let slot: 'primary' | 'secondary' = 'primary';
    let tab: Tab = tabOf(WEAPONS[o.current]);
    const draw = () => {
      g.innerHTML = '';
      const head = document.createElement('div'); head.className = 'gh';
      head.innerHTML = `<h2>${o.title}</h2>`;
      const x = document.createElement('button'); x.type = 'button'; x.className = 'btn gx' + (l ? ' primary' : ''); x.textContent = l ? 'Done' : 'Close'; x.onclick = () => this.closeGrid(); head.appendChild(x); g.appendChild(head);
      if (l) {
        const sum = document.createElement('div'); sum.className = 'gsum';
        (['primary', 'secondary'] as const).forEach(s => {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'slot' + (slot === s ? ' on' : '');
          b.innerHTML = `<small>${s.toUpperCase()}${slot === s ? ' · PICK BELOW' : ''}</small><b>${esc(WEAPONS[l[s]].name)}</b>`;
          b.onclick = () => { slot = s; tab = tabOf(WEAPONS[l[s]]); draw(); }; sum.appendChild(b);
        });
        sum.appendChild(pairingRow(l, () => { o.onChange!(l); tab = tabOf(WEAPONS[l[slot]]); draw(); }));
        g.appendChild(sum);
      }
      const tabs = document.createElement('div'); tabs.className = 'tabs'; tabs.setAttribute('role', 'tablist');
      for (const t of TABS) {
        const n = WEAPONS.filter(w => tabOf(w) === t).length, b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t === tab));
        b.innerHTML = `${t}<small>${n}</small>`; b.onclick = () => { tab = t; draw(); }; tabs.appendChild(b);
      }
      g.appendChild(tabs);
      const body = document.createElement('div'); body.className = 'gbody'; const gg = document.createElement('div'); gg.className = 'gg'; body.appendChild(gg); g.appendChild(body);
      WEAPONS.forEach((w, i) => {
        if (tabOf(w) !== tab) return;
        const sel = l ? (l.primary === i ? 'PRIMARY' : l.secondary === i ? 'SECONDARY' : '') : (i === o.current ? 'CURRENT' : '');
        const b = document.createElement('button'); b.type = 'button'; b.className = 'gcard' + (sel ? ' sel' : '');
        b.innerHTML = `${sel ? `<span class="tg${sel === 'SECONDARY' ? ' s' : ''}">${sel}</span>` : ''}<div><h3>${esc(w.name)}</h3><div class="m">${esc(meta(i))}</div></div>${stats(i)}`;
        const hover = () => o.onHover?.(i);
        b.onmouseenter = hover; b.onfocus = hover;
        b.onclick = () => {
          if (l) { l[slot] = i; o.onChange!(l); slot = slot === 'primary' ? 'secondary' : 'primary'; draw(); } else o.onPick(i);
        };
        gg.appendChild(b);
      });
      g.classList.add('open');
    };
    draw();
  }
}

/** start-screen loadout widget: two slot buttons that open the panel + three pairing presets */
export function mountLoadout(host: HTMLElement, ui: ArsenalUI, l: Loadout, save: (l: Loadout) => void) {
  const wrap = document.createElement('div'); wrap.style.cssText = 'display:flex;flex-direction:column;gap:6px'; host.replaceWith(wrap);
  const row = document.createElement('div'); row.className = 'slots'; wrap.appendChild(row);
  const draw = () => {
    row.innerHTML = '';
    (['primary', 'secondary'] as const).forEach(s => {
      const w = WEAPONS[l[s]], b = document.createElement('button'); b.type = 'button'; b.className = 'slot';
      b.innerHTML = `<small>${s.toUpperCase()}</small><b>${esc(w.name)}</b><span>${esc(meta(l[s]))}</span>`;
      b.onclick = () => ui.openLoadout(l, nl => { save(nl); draw(); });
      row.appendChild(b);
    });
  };
  wrap.appendChild(pairingRow(l, () => { save(l); draw(); }));
  draw();
}
