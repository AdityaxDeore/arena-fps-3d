// Device heuristics + persisted player settings (sensitivity, quality override, touch size/opacity, fps meter).
export const isTouchDevice = matchMedia('(pointer:coarse)').matches;
export type QualityPref = 'auto' | 'low' | 'med' | 'high';
export type Prefs = { sens: number; quality: QualityPref; touchSize: number; touchOpacity: number; fps: boolean };
const KEY = 'sp.prefs.v1';
const DEFAULTS: Prefs = { sens: 1, quality: 'auto', touchSize: 1, touchOpacity: 0.5, fps: false };

export const prefs: Prefs = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
})();
export const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };
export const prefTier = (q: QualityPref) => (q === 'high' ? 2 : q === 'med' ? 1 : q === 'low' ? 0 : -1);

/** starting tier (0 low · 1 med · 2 high) from device memory / cores / form factor; the FPS controller moves it from there */
export function deviceTier(): number {
  const mem = (navigator as { deviceMemory?: number }).deviceMemory, cores = navigator.hardwareConcurrency || 4;
  if (isTouchDevice) return (mem !== undefined && mem <= 3) || cores <= 4 ? 0 : 1;
  return (mem !== undefined && mem <= 4) || cores <= 4 ? 1 : 2;
}
/** texture downscale divisor: low-end phones (or an explicit Low override) get half-resolution textures */
export const texDiv = () => ((prefs.quality === 'low' || (prefs.quality === 'auto' && isTouchDevice && deviceTier() === 0)) ? 2 : 1);
