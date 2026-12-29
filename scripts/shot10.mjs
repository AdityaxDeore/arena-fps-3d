// v8b screenshot gate (fixed cameras, same every chunk). Needs `npx vite preview --port 8951` on a fresh `npm run build`.
//   node scripts/shot10.mjs        → docs/v8b-A-spawn / B-centre / C-lane / D-cliff-drone / E-rifle (crop of A, 2x) + stats
//   node scripts/shot10.mjs PHONE  → docs/v8b-PHONE.png (844×390 touch, Low tier) + stats
// Stats: frame-wide draw calls (shadow + scene + post), triangles, tier, DPR, and FPS over 4 s.
// FPS here is SwiftShader (CPU rasteriser): it says nothing about a real GPU, it only catches regressions.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const url = process.env.URL || 'http://localhost:8951/';
const PHONE = process.argv[2] === 'PHONE';
const only = PHONE ? null : process.argv[2];
const P = process.env.PREFIX || 'v8b';
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], warns = [];
const ctx = await b.newContext(PHONE ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errs.push('pageerror ' + e));
pg.on('console', m => { if (m.type() === 'error') errs.push('error ' + m.text()); if (m.type() === 'warning') warns.push(m.text()); });
await pg.addInitScript(ph => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: ph ? 'low' : 'med' })), PHONE);
await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' });
await pg.waitForFunction(() => window.__qa?.state().mode === 'play', null, { timeout: 300000, polling: 500 });
await pg.waitForFunction(() => window.__qa.droneAlive() > 0, null, { timeout: 120000, polling: 500 }).catch(() => {});
await pg.waitForTimeout(3000);
const out = { sky: await pg.evaluate(() => window.__sky) };
const stats = async () => {
  const f0 = await pg.evaluate(() => { window.__fc = 0; const t = () => { window.__fc++; requestAnimationFrame(t); }; requestAnimationFrame(t); return performance.now(); });
  await pg.waitForTimeout(4000);
  const s = await pg.evaluate(f0 => { const s = window.__qa.state(); return { calls: s.calls, tris: s.frameTris, tier: s.tier, dpr: s.dpr, post: s.post, fps: +(window.__fc / ((performance.now() - f0) / 1000)).toFixed(1) }; }, f0);
  return s;
};
const shot = async (name, setup, crop) => {
  await pg.evaluate(setup.fn, setup.arg);
  await pg.waitForTimeout(2500);
  const path = `docs/${P}-${name}.png`;
  await pg.screenshot({ path, timeout: 120000 });
  out[name] = await stats();
  if (crop) await sharp(path).extract(crop.r).resize(crop.w).toFile(`docs/${P}-${crop.name}.png`);
};
const view = { fn: async a => { window.__qa.live(); window.__qa.view(...a.view); await window.__qa.weapon(a.weapon); a.bots.forEach((q, i) => window.__qa.placeAhead(i, q[0], q[1])); }, };
if (PHONE) {
  await shot('PHONE', { ...view, arg: { view: [-12.6, 0.4, -Math.PI / 2 + 0.12, -0.02], weapon: 0, bots: [[9, 1.5]] } });
} else {
  const A = [['A-spawn', [-35.8, 5.8, -1.35, -0.04], 0, []], ['B-centre', [-12.6, 0.4, -Math.PI / 2 + 0.12, -0.02], 0, [[9, 1.5]]], ['C-lane', [-30, 22, -2.2, 0.02], 5, [[10, 1.2]]]];
  for (const [name, v, w, bots] of A) {
    if (only && only !== name[0]) continue;
    await shot(name, { ...view, arg: { view: v, weapon: w, bots } }, name === 'A-spawn' ? { name: 'E-rifle', r: { left: 640, top: 400, width: 640, height: 400 }, w: 1280 } : null);
  }
  if (!only || only === 'D') {
    // cliff + drone contact: camera on the east container stack looking north-north-east, drone 0 held 12 m ahead facing it
    await shot('D-cliff-drone', { fn: async () => { window.__qa.live(); await window.__qa.weapon(0); window.__qa.dronePin(0, [21.0, 6.3, 0.6], -0.38); window.__qa.cam(18, 5, 8, -0.38, 0.06, 72); } });
    await pg.evaluate(() => window.__qa.dronePin(0, null));
  }
}
console.log(JSON.stringify(out, null, 1));
console.log('errors', errs.length); errs.slice(0, 8).forEach(e => console.log(' ', e.slice(0, 300)));
console.log('warnings', warns.length); [...new Set(warns)].slice(0, 6).forEach(e => console.log(' ', e.slice(0, 200)));
await b.close();
