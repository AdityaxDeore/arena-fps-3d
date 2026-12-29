// Synth SFX (no audio files).
let AC: AudioContext | null = null;
export function beep(freq: number, dur: number, type: OscillatorType, gain = 0.12, slide = 0) {
  try {
    AC ??= new AudioContext();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), AC.currentTime + dur);
    g.gain.setValueAtTime(gain, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  } catch { /* audio unavailable */ }
}
export const sfx = {
  shoot: () => { beep(160, 0.14, 'sawtooth', 0.2, -110); beep(900, 0.05, 'square', 0.06, -600); },
  hit: () => beep(1250, 0.07, 'sine', 0.1),
  hurt: () => beep(220, 0.18, 'triangle', 0.16, -120),
  reload: () => beep(500, 0.1, 'square', 0.07),
  botShot: (dist: number) => beep(140, 0.12, 'sawtooth', Math.max(0.02, 0.14 - dist * 0.003), -90),
};

// ---------------------------------------------------------------- gun synthesis
type ShotSnd = { f: number; body: number; tail: number; lp: number; g: number; crack: number; type?: OscillatorType };
let noise: AudioBuffer | null = null;
function noiseSrc(c: AudioContext) {
  if (!noise) { noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = c.createBufferSource(); s.buffer = noise; s.loop = true; return s;
}
/** one gunshot: tonal thump sweeping down + low-passed noise tail + a short high-passed crack; `vol` scales with distance */
export function gunShot(s: ShotSnd, vol = 1) {
  try {
    AC ??= new AudioContext();
    const c = AC, t = c.currentTime, out = c.createGain(); out.gain.value = vol; out.connect(c.destination);
    const o = c.createOscillator(), og = c.createGain();
    o.type = s.type ?? 'sine'; o.frequency.setValueAtTime(s.f * 1.8, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, s.f * 0.35), t + s.body);
    og.gain.setValueAtTime(s.g * 0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + s.body); o.connect(og).connect(out); o.start(t); o.stop(t + s.body + 0.02);
    const n = noiseSrc(c), lp = c.createBiquadFilter(), ng = c.createGain();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(s.lp, t); lp.frequency.exponentialRampToValueAtTime(Math.max(200, s.lp * 0.2), t + s.tail);
    ng.gain.setValueAtTime(s.g, t); ng.gain.exponentialRampToValueAtTime(0.001, t + s.tail); n.connect(lp).connect(ng).connect(out); n.start(t, Math.random()); n.stop(t + s.tail + 0.02);
    if (s.crack > 0) {
      const k = noiseSrc(c), hp = c.createBiquadFilter(), kg = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 2500; kg.gain.setValueAtTime(s.g * s.crack, t); kg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      k.connect(hp).connect(kg).connect(out); k.start(t, Math.random()); k.stop(t + 0.04);
    }
  } catch { /* audio unavailable */ }
}
/** mechanical one-shots: magazine/bolt clicks, pump slide, explosion; reload choreography per class */
export const gunSfx = {
  click: (f = 1800, g = 0.06) => beep(f, 0.025, 'square', g),
  bolt: () => { beep(900, 0.03, 'square', 0.07); setTimeout(() => beep(520, 0.05, 'square', 0.08), 120); setTimeout(() => beep(1100, 0.03, 'square', 0.06), 260); },
  pump: () => { beep(300, 0.05, 'square', 0.08, -80); setTimeout(() => beep(420, 0.05, 'square', 0.08, 80), 140); },
  shell: () => beep(1400, 0.03, 'triangle', 0.06),
  boom: (vol = 1) => gunShot({ f: 55, body: 0.5, tail: 0.9, lp: 900, g: 0.45 * vol, crack: 0.2, type: 'triangle' }, 1),
  /** mag out → mag in → charge; shotguns thumb shells in one by one then rack */
  reload(cls: string, secs: number) {
    const at = (f: number, fn: () => void) => setTimeout(fn, f * secs * 1000);
    if (cls === 'SHOTGUN') { for (let i = 0; i < 5; i++) at(0.15 + i * 0.16, () => gunSfx.shell()); at(0.95, () => gunSfx.pump()); return; }
    at(0.05, () => gunSfx.click(900, 0.07)); at(0.55, () => gunSfx.click(1500, 0.08));
    if (cls !== 'PISTOL') at(0.9, () => gunSfx.bolt());
  },
};
