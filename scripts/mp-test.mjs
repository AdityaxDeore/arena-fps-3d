// Two-browser PeerJS test: host + guest join same room, measure displayed ping, sync, screenshots.
import { chromium } from 'playwright-core';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const base = process.env.QA_URL || 'http://127.0.0.1:8952/?peerhost=127.0.0.1&peerport=9000';
const code = 'MP' + Math.random().toString(36).slice(2, 7).toUpperCase();
const args = ['--no-sandbox', '--use-angle=swiftshader', '--disable-gpu-sandbox', '--ignore-certificate-errors'];
if (process.env.PROXY) args.push('--proxy-server=' + process.env.PROXY);
const browser = await chromium.launch({ executablePath: exe, args });
const errors = [];
async function client(name) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: 'low', fps: true })));
  page.on('console', m => { if (m.type() === 'error') errors.push(name + ': ' + m.text()); });
  page.on('pageerror', e => errors.push(name + ': ' + String(e)));
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__qa?.net, null, { timeout: 300000, polling: 500 });
  await page.fill('#name', name); await page.fill('#room', code);
  return page;
}
const host = await client('HOSTQA');
await host.click('#host');
await host.waitForFunction(() => window.__qa.net().mode === 'play', null, { timeout: 60000, polling: 500 }).catch(() => {});
console.log('host', JSON.stringify(await host.evaluate(() => window.__qa.net())));
const guestP = client('GUESTQA');
const guest = await guestP;
await guest.bringToFront();
await guest.click('#join');
let joined = false;
for (let i = 0; i < 60; i++) {
  const g = await guest.evaluate(() => window.__qa.net()).catch(() => null);
  if (g?.mode === 'play' && g.others.length >= 1) { joined = true; break; }
  await guest.waitForTimeout(1000);
}
console.log('joined', joined, 'code', code);
// move host forward, sample guest ping + host position seen by guest over time
await host.keyboard.down('KeyW');
const samples = [];
for (let i = 0; i < 8; i++) {
  await guest.waitForTimeout(1000);
  const g = await guest.evaluate(() => window.__qa.net());
  samples.push({ ping: g.myPing, hud: g.pingHud, others: g.others.map(o => ({ name: o.name, pos: o.pos.map(n => +n.toFixed(1)), ping: o.ping })) });
}
await host.keyboard.up('KeyW');
console.log('samples', JSON.stringify(samples, null, 1));
console.log('hostNet', JSON.stringify(await host.evaluate(() => window.__qa.net())));
console.log('guestNet', JSON.stringify(await guest.evaluate(() => window.__qa.net())));
// scoreboard with ping column
await guest.keyboard.down('Tab'); await guest.waitForTimeout(700);
await guest.screenshot({ path: 'docs/mp-guest-ping.png', timeout: 90000 });
await guest.keyboard.up('Tab');
await host.screenshot({ path: 'docs/mp-host.png', timeout: 90000 });
console.log('errors', JSON.stringify(errors.slice(0, 10)));
await browser.close();
process.exit(joined && samples.some(s => typeof s.ping === 'number') ? 0 : 1);
