// Arsenal UI: radial weapon wheel (PC: hold Q, mouse direction picks), tap grid (phone), loadout picker with stat bars (start screen).
// Plain DOM + CSS (no canvas): zero cost while closed. Everything the touch layer must ignore carries data-tb.
import { WEAPONS, CLASSES, WHEEL_ORDER, MODE_LABEL, clsOf, statBars, type Loadout } from '../world/arsenal';

const CSS = `
#wheel{position:fixed;inset:0;display:none;z-index:8;pointer-events:none;font:700 12px Inter,system-ui,sans-serif;color:#f3efe4;background:radial-gradient(circle at 50% 50%,rgba(12,12,14,.62),rgba(12,12,14,.18) 62%)}
#wheel .wi{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:5px 9px;border-radius:8px;background:rgba(24,24,26,.78);border-left:4px solid var(--c);white-space:nowrap;letter-spacing:.4px;transition:transform .06s,background .06s}
#wheel .wi.hot{background:rgba(204,120,92,.92);color:#fff;transform:translate(-50%,-50%) scale(1.16)}
#wheel .wi.cur{outline:1px solid rgba(255,255,255,.7)}
#wheel .wc{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:10px;letter-spacing:2px;opacity:.75}
#wheel #wh-mid{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;width:190px}
#wheel #wh-mid b{display:block;font-size:20px;letter-spacing:1px}
.gunbars{display:grid;grid-template-columns:62px 1fr;gap:3px 8px;align-items:center;font-size:10px;letter-spacing:1px;opacity:.9;margin-top:6px}
.gunbars i{display:block;height:5px;border-radius:3px;background:rgba(255,255,255,.14);position:relative;overflow:hidden}
.gunbars i::after{content:'';position:absolute;inset:0;width:var(--v);background:#cc785c;border-radius:3px}
#gungrid{position:fixed;inset:0;display:none;z-index:9;background:rgba(14,14,16,.9);color:#f3efe4;font-family:Inter,system-ui,sans-serif;overflow:auto;-webkit-overflow-scrolling:touch;padding:calc(env(safe-area-inset-top,0px) + 10px) calc(env(safe-area-inset-right,0px) + 14px) 14px calc(env(safe-area-inset-left,0px) + 14px)}
#gungrid h2{margin:2px 0 10px;font-size:15px;letter-spacing:3px;display:flex;justify-content:space-between;align-items:center}
#gungrid .gx{padding:10px 18px;border-radius:10px;background:#cc785c;color:#fff;font-weight:800;letter-spacing:1px;border:0;cursor:pointer}
#gungrid .gc{font-size:10px;letter-spacing:3px;margin:12px 0 6px;opacity:.85}
#gungrid .gg{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
#gungrid .gb{min-height:58px;padding:8px 10px;border-radius:10px;background:#232326;border:1px solid #3a3a3e;border-left:5px solid var(--c);color:inherit;text-align:left;font:700 13px Inter,system-ui,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent}
#gungrid .gb small{display:block;font-weight:500;opacity:.65;font-size:10px;margin-top:3px;letter-spacing:1px}
#gungrid .gb.cur{border-color:#cc785c;background:#33261f}
#gungrid .gb.sel{outline:2px solid #fff}
#gungrid .gs{position:sticky;bottom:0;margin-top:12px;padding:10px 12px;border-radius:10px;background:#1d1d20;border:1px solid #3a3a3e;font-size:12px}
.slotrow{display:flex;gap:8px;margin:6px 0}
.slotrow button{flex:1;padding:9px 8px;border-radius:9px;background:#26262a;border:1px solid #444;color:#f3efe4;font:700 12px Inter,system-ui,sans-serif;text-align:left;cursor:pointer}
.slotrow button small{display:block;opacity:.6;font-size:9px;letter-spacing:2px;margin-bottom:2px}
`;

const bars = (i: number) => {
  const w = WEAPONS[i], b = statBars(w);
  return `<div class="gunbars"><span>DAMAGE</span><i style="--v:${b.damage * 100}%"></i><span>RATE</span><i style="--v:${b.rate * 100}%"></i><span>RANGE</span><i style="--v:${b.range * 100}%"></i><span>CONTROL</span><i style="--v:${b.control * 100}%"></i></div>`;
};
const sub = (i: number) => { const w = WEAPONS[i]; return `${clsOf(w.cls).label} · ${MODE_LABEL[w.mode]} · ${w.mag}`; };

export class ArsenalUI {
  private wheel: HTMLDivElement; private items: HTMLDivElement[] = []; private mid: HTMLDivElement;
  private grid: HTMLDivElement;
  private vx = 0; private vy = 0; private hot = -1; private cur = 0; wheelOpen = false;

  constructor(private o: { onHover: (i: number) => void }) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.wheel = document.createElement('div'); this.wheel.id = 'wheel'; this.wheel.dataset.tb = '1';
    this.mid = document.createElement('div'); this.mid.id = 'wh-mid'; this.wheel.appendChild(this.mid);
    const n = WHEEL_ORDER.length, R = Math.min(230, Math.min(innerWidth, innerHeight) * 0.4);
    WHEEL_ORDER.forEach((wi, k) => {
      const w = WEAPONS[wi], a = (k / n) * Math.PI * 2 - Math.PI / 2;
      const el = document.createElement('div'); el.className = 'wi'; el.textContent = w.name; el.style.setProperty('--c', clsOf(w.cls).color);
      el.style.left = `calc(50% + ${Math.cos(a) * R * 1.25}px)`; el.style.top = `calc(50% + ${Math.sin(a) * R}px)`;
      this.wheel.appendChild(el); this.items.push(el);
    });
    // class captions at the middle of each group's arc
    let k0 = 0;
    for (const c of CLASSES) {
      const cnt = WEAPONS.filter(w => w.cls === c.id).length, a = ((k0 + (cnt - 1) / 2) / n) * Math.PI * 2 - Math.PI / 2; k0 += cnt;
      const el = document.createElement('div'); el.className = 'wc'; el.textContent = c.label; el.style.color = c.color;
      el.style.left = `calc(50% + ${Math.cos(a) * R * 0.66 * 1.25}px)`; el.style.top = `calc(50% + ${Math.sin(a) * R * 0.66}px)`; this.wheel.appendChild(el);
    }
    document.body.appendChild(this.wheel);
    this.grid = document.createElement('div'); this.grid.id = 'gungrid'; this.grid.dataset.tb = '1'; document.body.appendChild(this.grid);
  }

  // ---------------------------------------------------------------- radial wheel
  openWheel(current: number) {
    this.cur = current; this.vx = this.vy = 0; this.hot = -1; this.wheelOpen = true; this.wheel.style.display = 'block';
    this.items.forEach((e, k) => e.classList.toggle('cur', WHEEL_ORDER[k] === current));
    this.mid.innerHTML = `<b>${WEAPONS[current].name}</b><span style="opacity:.7">${sub(current)}</span>${bars(current)}`;
  }
  /** feed raw mouse movement; the pointer vector is clamped to a 90 px disc and its direction picks the slot */
  moveWheel(dx: number, dy: number) {
    if (!this.wheelOpen) return;
    this.vx += dx; this.vy += dy; const len = Math.hypot(this.vx, this.vy), cap = 90;
    if (len > cap) { this.vx *= cap / len; this.vy *= cap / len; }
    if (len < 22) return;
    const n = WHEEL_ORDER.length, a = (Math.atan2(this.vy, this.vx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2), k = Math.round(a / (Math.PI * 2) * n) % n;
    if (k !== this.hot) {
      this.items[this.hot]?.classList.remove('hot'); this.hot = k; this.items[k].classList.add('hot');
      const wi = WHEEL_ORDER[k]; this.o.onHover(wi);
      this.mid.innerHTML = `<b>${WEAPONS[wi].name}</b><span style="opacity:.7">${sub(wi)}</span>${bars(wi)}`;
    }
  }
  /** returns the weapon index under the pointer, or null when released in the dead zone (keeps the current gun) */
  closeWheel(): number | null {
    this.wheelOpen = false; this.wheel.style.display = 'none';
    const r = this.hot >= 0 ? WHEEL_ORDER[this.hot] : null; this.items[this.hot]?.classList.remove('hot'); this.hot = -1; return r;
  }

  // ---------------------------------------------------------------- tap grid (phone in-match, and the loadout picker)
  get gridOpen() { return this.grid.style.display === 'block'; }
  closeGrid() { this.grid.style.display = 'none'; }
  /** in-match: tap a gun to equip */
  openPicker(current: number, onPick: (i: number) => void, onHover?: (i: number) => void) {
    this.buildGrid('ARSENAL', current, [], i => { onPick(i); this.closeGrid(); }, onHover);
  }
  /** start screen: choose primary / secondary */
  openLoadout(l: Loadout, onChange: (l: Loadout) => void) {
    let slot: 'primary' | 'secondary' = 'primary';
    const draw = () => this.buildGrid('LOADOUT — tap a gun for ' + slot.toUpperCase(), l[slot], [l.primary, l.secondary], i => { l[slot] = i; onChange(l); slot = slot === 'primary' ? 'secondary' : 'primary'; draw(); },
      undefined, () => { slot = slot === 'primary' ? 'secondary' : 'primary'; draw(); }, slot);
  }
  private buildGrid(title: string, current: number, marked: number[], onPick: (i: number) => void, onHover?: (i: number) => void, onToggle?: () => void, slot?: string) {
    const g = this.grid; g.innerHTML = '';
    const h = document.createElement('h2'); h.innerHTML = `<span>${title}</span>`;
    const x = document.createElement('button'); x.className = 'gx'; x.textContent = onToggle ? 'DONE' : 'CLOSE'; x.onclick = () => this.closeGrid(); h.appendChild(x); g.appendChild(h);
    if (onToggle) {
      const row = document.createElement('div'); row.className = 'slotrow';
      (['primary', 'secondary'] as const).forEach((s, k) => { const b = document.createElement('button'); b.innerHTML = `<small>${s.toUpperCase()}${slot === s ? ' · SELECTING' : ''}</small>${WEAPONS[marked[k]].name}`; if (slot === s) b.style.borderColor = '#cc785c'; b.onclick = () => { if (slot !== s) onToggle(); }; row.appendChild(b); });
      g.appendChild(row);
    }
    const stats = document.createElement('div'); stats.className = 'gs'; stats.innerHTML = `<b>${WEAPONS[current].name}</b> <span style="opacity:.6">${sub(current)}</span>${bars(current)}`;
    for (const c of CLASSES) {
      const head = document.createElement('div'); head.className = 'gc'; head.textContent = c.label; head.style.color = c.color; g.appendChild(head);
      const gg = document.createElement('div'); gg.className = 'gg'; g.appendChild(gg);
      WEAPONS.forEach((w, i) => {
        if (w.cls !== c.id) return;
        const b = document.createElement('button'); b.className = 'gb' + (i === current ? ' cur' : '') + (marked.includes(i) ? ' sel' : ''); b.style.setProperty('--c', c.color);
        b.innerHTML = `${w.name}<small>${MODE_LABEL[w.mode]} · ${w.mag} RND</small>`;
        const show = () => { stats.innerHTML = `<b>${w.name}</b> <span style="opacity:.6">${sub(i)}</span>${bars(i)}`; onHover?.(i); };
        b.onmouseenter = show; b.onfocus = show; b.onclick = () => { show(); onPick(i); };
        gg.appendChild(b);
      });
    }
    g.appendChild(stats); g.style.display = 'block';
  }
}

/** start-screen loadout widget: two slot buttons that open the picker */
export function mountLoadout(host: HTMLElement, ui: ArsenalUI, l: Loadout, save: (l: Loadout) => void) {
  const wrap = document.createElement('div'); host.replaceWith(wrap);
  const row = document.createElement('div'); row.className = 'slotrow'; wrap.appendChild(row);
  const presets = document.createElement('div'); presets.className = 'slotrow'; wrap.appendChild(presets);
  const byName = (n: string) => WEAPONS.findIndex(w => w.name.includes(n));
  const draw = () => { row.innerHTML = ''; (['primary', 'secondary'] as const).forEach(s => {
    const b = document.createElement('button'); b.innerHTML = `<small>${s.toUpperCase()}</small>${WEAPONS[l[s]].name}`; b.onclick = () => ui.openLoadout(l, nl => { save(nl); draw(); }); row.appendChild(b); });
    presets.innerHTML = '';
    // BGMI standard pairings
    for (const [label, a, b2] of [['SMG + DMR', 'VECTOR', 'SKS'], ['AR + DMR', 'M416', 'SKS'], ['AR + SR', 'AKM', 'AWM']] as const) {
      const b = document.createElement('button'); b.innerHTML = `<small>PAIRING</small>${label}`;
      b.onclick = () => { l.primary = byName(a); l.secondary = byName(b2); save(l); draw(); }; presets.appendChild(b);
    } };
  draw();
}
