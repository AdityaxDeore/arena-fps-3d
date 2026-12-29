// v8 gate. Usage: npx vite preview --port 8951 &  node scripts/shot8.mjs [GAME|SHEET]
// GAME  → docs/v8-A-spawn.png, v8-B-centre.png, v8-C-lane.png (gameplay camera, same 3 angles every chunk) + draw-call / tri report
// SHEET → docs/v8-ASSETS-4ANGLE.png: warehouse, container, crate stack, sandbags + drums, spawn house, blast wall / barrier, 4 orbit angles each
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const url = process.env.URL || 'http://localhost:8951/';
const only = process.argv[2];
const PHONE = only === 'PHONE';
const want = k => only === k || (!only && k === 'GAME');
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const ctx = await b.newContext(PHONE ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errs.push('pageerror ' + e)); pg.on('console', m => { if (m.type() === 'warning' && /canyon|drones/.test(m.text())) errs.push('warn ' + m.text()); if (m.type() === 'error') errs.push('error ' + m.text()); });
await pg.addInitScript(() => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: PHONE ? 'low' : 'med' })));
await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' });
await pg.waitForFunction(() => window.__qa?.state().mode === 'play', null, { timeout: 300000, polling: 500 });
const out = {};
await pg.waitForFunction(() => window.__qa.droneAlive() > 0, null, { timeout: 120000, polling: 500 }).catch(() => {});

if (want('PHONE')) {
  await pg.evaluate(() => { window.__qa.live(); window.__qa.view(-12.6, 0.4, -Math.PI / 2 + 0.12, -0.02); });
  await pg.waitForTimeout(2500); await pg.screenshot({ path: 'docs/v8-PHONE.png', timeout: 120000 });
  const s = await pg.evaluate(() => window.__qa.state()); out.phone = { calls: s.calls, tris: s.frameTris, drones: await pg.evaluate(() => window.__qa.droneAlive()) };
}
if (want('GAME') || want('D')) {
  await pg.evaluate(() => { window.__qa.live(); window.__qa.cam(18, 5, 8, -0.38, 0.08, 72); });
  await pg.waitForTimeout(2500); await pg.screenshot({ path: 'docs/v8-D-cliff-drone.png', timeout: 120000 });
  { const s = await pg.evaluate(() => window.__qa.state()); out['D-cliff-drone'] = { calls: s.calls, tris: s.frameTris, drones: await pg.evaluate(() => window.__qa.droneAlive()) }; }
  const shots = only === 'D' ? {} : {
    'A-spawn': { view: [-35.8, 5.8, -1.35, -0.04], weapon: 0, bots: [] },
    'B-centre': { view: [-12.6, 0.4, -Math.PI / 2 + 0.12, -0.02], weapon: 0, bots: [[9, 1.5]] },
    'C-lane': { view: [-30, 22, -2.2, 0.02], weapon: 5, bots: [[10, 1.2]] },
  };
  for (const [name, a] of Object.entries(shots)) {
    await pg.evaluate(async a => { window.__qa.live(); window.__qa.view(...a.view); await window.__qa.weapon(a.weapon); a.bots.forEach((q, i) => window.__qa.placeAhead(q[2] ?? i, q[0], q[1])); }, a);
    await pg.waitForTimeout(2500);
    await pg.screenshot({ path: `docs/v8-${name}.png`, timeout: 120000 });
    const s = await pg.evaluate(() => window.__qa.state());
    out[name] = { calls: s.calls, tris: s.frameTris };
  }
}

