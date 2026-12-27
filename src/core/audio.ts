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
