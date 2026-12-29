// The 20-gun arena arsenal: stats, recoil, sound and hand-class per gun. Models live in public/assets/gear/<gear>.glb
// (Quaternius Ultimate Gun Pack base meshes + Blender modifications, blender/prep_arsenal.py; M4/P90/M249 via prep_weapons.py;
// AWM + Glock are Poly Haven; flamethrower is original Blender work). Only the loadout guns load upfront, the rest stream on first equip.
import type { GunKey } from './gear';

export type Cls = 'AR' | 'SNIPER' | 'SMG' | 'LMG' | 'SHOTGUN' | 'PISTOL' | 'SPECIAL';
export const CLASSES: { id: Cls; label: string; color: string }[] = [
  { id: 'AR', label: 'ASSAULT', color: '#d8a24a' }, { id: 'SNIPER', label: 'SNIPER', color: '#6fa8dc' }, { id: 'SMG', label: 'SMG', color: '#9acb6a' },
  { id: 'LMG', label: 'LMG', color: '#cc785c' }, { id: 'SHOTGUN', label: 'SHOTGUN', color: '#d8738a' }, { id: 'PISTOL', label: 'PISTOL', color: '#b9a6d8' }, { id: 'SPECIAL', label: 'SPECIAL', color: '#e0c050' },
];
export type Mode = 'AUTO' | 'SEMI' | 'BOLT' | 'DOUBLE' | 'FLAME' | 'LAUNCH';
/** synthesized shot: body = tonal thump (f Hz sweeping down), noise = broadband tail through a low-pass at lp Hz, crack = high noise transient */
export type Snd = { f: number; body: number; tail: number; lp: number; g: number; crack: number; type?: OscillatorType };

export type Weapon = {
  name: string; cls: Cls; gear: GunKey; mode: Mode;
  /** body-damage multiplier on the 26 hp base (head ×68/26); per pellet for shotguns */
  dmg: number; rate: number; mag: number; reload: number; spread: number; zoom: number;
  /** camera kick per shot, viewmodel kick scale, recovery speed, sideways jitter */
  recoil: number; kick: number; rec: number; jitter: number;
  move: number; range: number; pellets?: number; scope?: boolean;
  sightDrop: number; pistol?: boolean; flame?: boolean; launcher?: boolean;
  snd: Snd; /** extra sound after the shot: bolt cycle / pump */ cycle?: 'bolt' | 'pump';
};

const W = (name: string, cls: Cls, gear: GunKey, mode: Mode, o: Omit<Weapon, 'name' | 'cls' | 'gear' | 'mode'>): Weapon => ({ name, cls, gear, mode, ...o });

export const WEAPONS: Weapon[] = [
  // ---- assault rifles
  W('M4 CARBINE', 'AR', 'm4', 'AUTO', { dmg: 0.85, rate: 0.08, mag: 30, reload: 2.0, spread: 0.011, zoom: 1.5, recoil: 0.3, kick: 1, rec: 7, jitter: 0.002, move: 1, range: 60, sightDrop: 0.012, snd: { f: 170, body: 0.1, tail: 0.14, lp: 3200, g: 0.2, crack: 0.5 } }),
  W('AKM', 'AR', 'ak47', 'AUTO', { dmg: 1.12, rate: 0.1, mag: 30, reload: 2.5, spread: 0.014, zoom: 1.5, recoil: 0.44, kick: 1.4, rec: 5.5, jitter: 0.005, move: 0.96, range: 62, sightDrop: 0.012, snd: { f: 130, body: 0.13, tail: 0.2, lp: 2300, g: 0.24, crack: 0.55, type: 'sawtooth' } }),
  W('SCAR', 'AR', 'scar', 'AUTO', { dmg: 1.2, rate: 0.115, mag: 20, reload: 2.3, spread: 0.01, zoom: 1.6, recoil: 0.36, kick: 1.3, rec: 6.5, jitter: 0.003, move: 0.95, range: 70, sightDrop: 0.012, snd: { f: 115, body: 0.14, tail: 0.22, lp: 2000, g: 0.25, crack: 0.5 } }),
  W('AUG', 'AR', 'aug', 'AUTO', { dmg: 0.8, rate: 0.082, mag: 30, reload: 2.1, spread: 0.008, zoom: 2.0, recoil: 0.2, kick: 0.8, rec: 8, jitter: 0.001, move: 1, range: 65, sightDrop: 0.02, snd: { f: 200, body: 0.09, tail: 0.12, lp: 4200, g: 0.18, crack: 0.6 } }),
  W('M416', 'AR', 'm416', 'AUTO', { dmg: 0.82, rate: 0.075, mag: 30, reload: 2.2, spread: 0.009, zoom: 1.5, recoil: 0.25, kick: 0.9, rec: 8, jitter: 0.0015, move: 0.99, range: 62, sightDrop: 0.012, snd: { f: 150, body: 0.1, tail: 0.1, lp: 1800, g: 0.15, crack: 0.2 } }),
  // ---- snipers / marksman
  W('AWM SNIPER', 'SNIPER', 'sniper', 'BOLT', { dmg: 3.4, rate: 1.4, mag: 5, reload: 2.8, spread: 0.0012, zoom: 3.6, recoil: 0.9, kick: 2.2, rec: 4, jitter: 0, move: 0.85, range: 200, sightDrop: 0.03, scope: true, cycle: 'bolt', snd: { f: 85, body: 0.3, tail: 0.5, lp: 1500, g: 0.3, crack: 0.8 } }),
  W('KAR98', 'SNIPER', 'kar98', 'BOLT', { dmg: 2.45, rate: 1.1, mag: 5, reload: 3.0, spread: 0.002, zoom: 1.9, recoil: 0.75, kick: 2, rec: 4.5, jitter: 0, move: 0.92, range: 150, sightDrop: 0.012, cycle: 'bolt', snd: { f: 100, body: 0.24, tail: 0.4, lp: 1800, g: 0.28, crack: 0.7 } }),
  W('SKS DMR', 'SNIPER', 'dragunov', 'SEMI', { dmg: 1.55, rate: 0.24, mag: 10, reload: 2.8, spread: 0.003, zoom: 2.4, recoil: 0.5, kick: 1.5, rec: 5, jitter: 0.001, move: 0.92, range: 140, sightDrop: 0.022, scope: true, snd: { f: 110, body: 0.2, tail: 0.32, lp: 2000, g: 0.26, crack: 0.65 } }),
  // ---- SMGs
  W('P90 SMG', 'SMG', 'p90', 'AUTO', { dmg: 0.55, rate: 0.067, mag: 50, reload: 2.2, spread: 0.018, zoom: 1.3, recoil: 0.16, kick: 0.6, rec: 9, jitter: 0.001, move: 1.08, range: 32, sightDrop: 0.01, snd: { f: 280, body: 0.06, tail: 0.07, lp: 5200, g: 0.12, crack: 0.5, type: 'square' } }),
  W('MP5K', 'SMG', 'mp5', 'AUTO', { dmg: 0.62, rate: 0.075, mag: 30, reload: 2.0, spread: 0.014, zoom: 1.35, recoil: 0.17, kick: 0.7, rec: 9, jitter: 0.001, move: 1.06, range: 36, sightDrop: 0.012, snd: { f: 230, body: 0.07, tail: 0.09, lp: 3800, g: 0.15, crack: 0.45 } }),
  W('UZI', 'SMG', 'uzi', 'AUTO', { dmg: 0.5, rate: 0.058, mag: 32, reload: 1.8, spread: 0.028, zoom: 1.25, recoil: 0.2, kick: 0.9, rec: 8, jitter: 0.004, move: 1.12, range: 26, sightDrop: 0.01, snd: { f: 330, body: 0.05, tail: 0.06, lp: 4800, g: 0.13, crack: 0.4, type: 'square' } }),
  W('VECTOR', 'SMG', 'vector', 'AUTO', { dmg: 0.55, rate: 0.05, mag: 25, reload: 1.9, spread: 0.02, zoom: 1.3, recoil: 0.14, kick: 0.5, rec: 11, jitter: 0.001, move: 1.07, range: 30, sightDrop: 0.01, snd: { f: 190, body: 0.05, tail: 0.06, lp: 1400, g: 0.1, crack: 0.15 } }),
  // ---- LMG
  W('M249 LMG', 'LMG', 'm249', 'AUTO', { dmg: 0.75, rate: 0.085, mag: 100, reload: 5.0, spread: 0.024, zoom: 1.25, recoil: 0.22, kick: 1.1, rec: 6, jitter: 0.003, move: 0.82, range: 70, sightDrop: 0.02, snd: { f: 120, body: 0.14, tail: 0.18, lp: 2500, g: 0.22, crack: 0.45, type: 'sawtooth' } }),
  W('MG3', 'LMG', 'mg3', 'AUTO', { dmg: 0.95, rate: 0.055, mag: 75, reload: 6.0, spread: 0.03, zoom: 1.2, recoil: 0.3, kick: 1.3, rec: 5, jitter: 0.006, move: 0.78, range: 70, sightDrop: 0.05, snd: { f: 95, body: 0.1, tail: 0.14, lp: 2200, g: 0.26, crack: 0.6, type: 'sawtooth' } }),
  // ---- shotguns (damage is per pellet)
  W('S686 DOUBLE', 'SHOTGUN', 's686', 'DOUBLE', { dmg: 0.62, rate: 0.55, mag: 2, reload: 2.4, spread: 0.075, zoom: 1.2, recoil: 0.85, kick: 2.4, rec: 5, jitter: 0.004, move: 0.98, range: 20, pellets: 8, sightDrop: 0.01, snd: { f: 70, body: 0.22, tail: 0.36, lp: 1600, g: 0.34, crack: 0.8, type: 'triangle' } }),
  W('S12K', 'SHOTGUN', 'aa12', 'SEMI', { dmg: 0.42, rate: 0.28, mag: 5, reload: 2.6, spread: 0.055, zoom: 1.2, recoil: 0.4, kick: 1.5, rec: 6, jitter: 0.004, move: 0.92, range: 22, pellets: 6, sightDrop: 0.012, snd: { f: 85, body: 0.15, tail: 0.24, lp: 2200, g: 0.28, crack: 0.65, type: 'triangle' } }),
  // ---- pistols
  W('DESERT EAGLE', 'PISTOL', 'deagle', 'SEMI', { dmg: 1.8, rate: 0.32, mag: 7, reload: 1.7, spread: 0.008, zoom: 1.3, recoil: 0.78, kick: 2, rec: 6, jitter: 0.001, move: 1.03, range: 60, pistol: true, sightDrop: 0.01, snd: { f: 105, body: 0.2, tail: 0.3, lp: 2600, g: 0.3, crack: 0.8 } }),
  W('GLOCK 17', 'PISTOL', 'pistol', 'SEMI', { dmg: 0.62, rate: 0.09, mag: 17, reload: 1.4, spread: 0.014, zoom: 1.3, recoil: 0.22, kick: 0.9, rec: 9, jitter: 0.001, move: 1.05, range: 35, pistol: true, sightDrop: 0.004, snd: { f: 190, body: 0.07, tail: 0.1, lp: 3400, g: 0.16, crack: 0.5 } }),
  // ---- special
  W('FLAMETHROWER', 'SPECIAL', 'flame', 'FLAME', { dmg: 0, rate: 0.05, mag: 100, reload: 3.0, spread: 0, zoom: 1.1, recoil: 0, kick: 0, rec: 7, jitter: 0, move: 0.9, range: 12, flame: true, sightDrop: 0.02, snd: { f: 90, body: 0.14, tail: 0.1, lp: 900, g: 0.05, crack: 0, type: 'sawtooth' } }),
  W('GRENADE LAUNCHER', 'SPECIAL', 'launcher', 'LAUNCH', { dmg: 3.6, rate: 0.9, mag: 4, reload: 3.4, spread: 0.004, zoom: 1.25, recoil: 0.9, kick: 2.2, rec: 4.5, jitter: 0, move: 0.88, range: 70, launcher: true, sightDrop: 0.04, snd: { f: 62, body: 0.2, tail: 0.2, lp: 700, g: 0.3, crack: 0.1, type: 'triangle' } }),
];

export const MODE_LABEL: Record<Mode, string> = { AUTO: 'AUTO', SEMI: 'SEMI', BOLT: 'BOLT', DOUBLE: 'BREAK', FLAME: 'JET', LAUNCH: '40MM' };
export const clsOf = (c: Cls) => CLASSES.find(x => x.id === c)!;
/** wheel order: grouped by class, master order inside a class */
export const WHEEL_ORDER: number[] = CLASSES.flatMap(c => WEAPONS.map((w, i) => [w, i] as const).filter(([w]) => w.cls === c.id).map(([, i]) => i));

/** 0–1 bars for the loadout menu: damage per trigger pull, fire rate, effective range, control (low recoil + tight spread) */
export function statBars(w: Weapon) {
  const perShot = w.flame ? 14 : 26 * w.dmg * (w.pellets ?? 1) * (w.pellets ? 0.55 : 1);
  return {
    damage: Math.min(1, perShot / 90),
    rate: Math.min(1, (w.flame ? 12 : 1 / w.rate) / 16),
    range: Math.min(1, w.range / 140),
    control: Math.max(0.05, Math.min(1, 1 - w.recoil * 0.75 - w.spread * 6)),
  };
}
/** range falloff multiplier: shotguns lose their punch fast, rifles barely at all */
export function falloff(w: Weapon, dist: number) {
  if (w.pellets) return Math.max(0.08, 1 - dist / (w.range * 1.1));
  return dist <= w.range ? 1 : Math.max(0.6, 1 - (dist - w.range) / (w.range * 2));
}

// ------------------------------------------------------------------ loadout (localStorage)
export type Loadout = { primary: number; secondary: number };
const LK = 'sp.loadout.v2';
export function loadLoadout(): Loadout {
  try { const j = JSON.parse(localStorage.getItem(LK) || ''); if (WEAPONS[j.primary] && WEAPONS[j.secondary]) return j; } catch { /* default */ }
  return { primary: 0, secondary: WEAPONS.findIndex(w => w.gear === 'pistol') };
}
export const saveLoadout = (l: Loadout) => { try { localStorage.setItem(LK, JSON.stringify(l)); } catch { /* private mode */ } };
