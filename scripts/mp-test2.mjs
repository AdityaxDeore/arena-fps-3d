// Two-browser join+ping test, CPU-light: a protocol-only host page (real PeerJS/WebRTC, same
// messages as the game host) + the real game as guest. Two full game clients starve headless
// SwiftShader on this VM, so the host side is the wire protocol only. Local broker: npx peer --port 9000.
import { chromium } from 'playwright-core';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const base = process.env.QA_URL || 'http://127.0.0.1:8952/?peerhost=127.0.0.1&peerport=9000';
const code = 'MP' + Math.random().toString(36).slice(2, 7).toUpperCase();
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--ignore-certificate-errors'] });
const errors = [];
// --- light host ---
const host = await browser.newPage();
host.on('pageerror', e => errors.push('host: ' + String(e)));
await host.goto('http://127.0.0.1:8952/', { waitUntil: 'domcontentloaded' });
await host.addScriptTag({ path: 'node_modules/peerjs/dist/peerjs.min.js' });
await host.evaluate((code) => {
  window.__host = { got: [], rtts: [], open: false };
  const peer = new Peer('arena-fps-3d-' + code, { host: '127.0.0.1', port: 9000, path: '/', secure: false, debug: 0 });
  peer.on('open', () => { window.__host.open = true; });
  peer.on('connection', (c) => {
    let seq = 0; const t0 = performance.now();
    c.on('data', (m) => {
      window.__host.got.push(m.t);
      if (m.t === 'ping') c.send({ t: 'pong', id: 'host-LIGHTHOST', ts: m.ts });
      if (m.t === 'pong') window.__host.rtts.push(Math.round(performance.now() - m.ts));
    });
    const iv = setInterval(() => {
      if (!c.open) return;
      const t = (performance.now() - t0) / 1000;
      c.send({ t: 'state', id: 'host-LIGHTHOST', name: 'LIGHTHOST', p: [Math.sin(t) * 10, 0, Math.cos(t) * 6], yaw: t, hp: 100, k: 0, d: 0, team: 'A', seq: ++seq, ts: performance.now(), ping: 0 });
      if (seq % 20 === 0) c.send({ t: 'ping', id: 'host-LIGHTHOST', ts: performance.now() });
    }, 50);
    c.on('close', () => clearInterval(iv));
  });
}, code);
await host.waitForFunction(() => window.__host.open, null, { timeout: 30000, polling: 250 });
console.log('light host open, code', code);
// --- real game guest ---
const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
const guest = await ctx.newPage();
guest.on('console', m => { if (m.type() === 'error') errors.push('guest: ' + m.text()); });
guest.on('pageerror', e => errors.push('guest: ' + String(e)));
await guest.addInitScript(() => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: 'low', fps: true })));
await guest.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 });
await guest.waitForFunction(() => window.__qa?.net, null, { timeout: 300000, polling: 500 });
await guest.fill('#name', 'GUESTQA'); await guest.fill('#room', code);
await guest.click('#join');
let joined = false;
for (let i = 0; i < 90; i++) {
  const g = await guest.evaluate(() => window.__qa.net()).catch(() => null);
  if (g?.mode === 'play' && g.others.length >= 1 && typeof g.myPing === 'number') { joined = true; break; }
  await guest.waitForTimeout(1000);
}
console.log('joined', joined);
const samples = [];
for (let i = 0; i < 8; i++) {
  await guest.waitForTimeout(1000);
  const g = await guest.evaluate(() => window.__qa.net());
  samples.push({ pingMs: g.myPing, hud: g.pingHud, hostSeen: g.others.map(o => ({ name: o.name, pos: o.pos.map(n => +n.toFixed(1)) })) });
}
console.log('guest samples', JSON.stringify(samples, null, 1));
console.log('host got', JSON.stringify(await host.evaluate(() => ({ msgs: window.__host.got.length, kinds: [...new Set(window.__host.got)], rtts: window.__host.rtts }))));
await guest.keyboard.down('Tab'); await guest.waitForTimeout(800);
await guest.screenshot({ path: 'docs/mp-guest-ping.png', timeout: 90000 });
await guest.keyboard.up('Tab');
console.log('errors', JSON.stringify(errors.slice(0, 8)));
await browser.close();
process.exit(joined ? 0 : 1);
