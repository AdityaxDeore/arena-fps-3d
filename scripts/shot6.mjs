// v6 screenshot QA for the TDM arena + phone UI. Usage: npx vite preview --port 8951 &  then  node scripts/shot6.mjs
// → docs/v6-{A-spawn,B-centre,C-lane,TOP,PHONE}.png, reachability + bot-route report, console errors.
import { chromium } from 'playwright-core';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const url = process.env.URL || 'http://localhost:8951/';
const only = process.argv[2];
// view = [x, z, yaw, pitch]
const ANGLES = {
  'A-spawn': { view: [-35.8, 5.8, -1.35, -0.04], weapon: 0, bots: [] },
  'B-centre': { view: [-12.6, 0.4, -Math.PI / 2 + 0.12, -0.02], weapon: 0, bots: [[9, 1.5]] },
  'C-lane': { view: [-30, 22, -2.2, 0.02], weapon: 5, bots: [[10, 1.2]] },
  'D-contact8': { view: [-37, -12.4, -Math.PI / 2 + 0.05, 0.0], weapon: 0, bots: [[8, 1.5, 2], [8, -1.5, 0]] },
  'D-contact25': { view: [-40, -10.4, -Math.PI / 2 + 0.03, 0.0], weapon: 0, bots: [[25, 2.2, 2], [25, -2.2, 0]] },
  'C2-yard': { view: [-37, -12.4, -Math.PI / 2 + 0.05, 0.0], weapon: 0, bots: [[14, 1.2]] },
};
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const watch = pg => { pg.on('pageerror', e => errs.push('pageerror ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push('error ' + m.text()); }); };
const ready = pg => pg.waitForFunction(() => window.__qa?.state().mode === 'play', null, { timeout: 300000, polling: 500 });
const out = {};
{
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } }); watch(pg);
  await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' }); await ready(pg);
  out.reach = await pg.evaluate(() => window.__qa.reach());
  out.routes = await pg.evaluate(() => window.__qa.routes());
  for (const [k, a] of Object.entries(ANGLES)) {
    if (only && only !== k) continue;
    const placed = await pg.evaluate(async a => { window.__qa.view(...a.view); await window.__qa.weapon(a.weapon); return a.bots.map((b, i) => window.__qa.placeAhead(b[2] ?? i, b[0], b[1])); }, a);
    await pg.waitForTimeout(2500);
    await pg.screenshot({ path: `docs/v6-${k}.png`, timeout: 120000 });
    out[k] = { placed, calls: (await pg.evaluate(() => window.__qa.state())).calls, tris: (await pg.evaluate(() => window.__qa.state())).frameTris };
  }
  if (!only || only === 'TOP') {
    await pg.evaluate(() => window.__qa.top(true)); await pg.waitForTimeout(2500);
    await pg.screenshot({ path: 'docs/v6-TOP.png', timeout: 120000 });
    const s = await pg.evaluate(() => window.__qa.state()); out.TOP = { calls: s.calls, tris: s.frameTris, mapTris: s.tris, props: s.props };
  }
  // ---- weapon contact sheet: every viewmodel at the gameplay camera (hip), cropped to the lower-right, tiled 5 × 4 with sharp
  if (!only || only === 'ARSENAL') {
    await pg.evaluate(() => { window.__qa.top(false); window.__qa.live(); window.__qa.view(-35.8, 5.8, -1.35, -0.04); });
    const n = await pg.evaluate(() => window.__qa.count()), tiles = [];
    const t0 = Date.now(); const before = await pg.evaluate(() => window.__qa.loaded());
    for (let i = 0; i < n; i++) {
      const name = await pg.evaluate(i => window.__qa.weapon(i), i); await pg.waitForTimeout(500);
      tiles.push({ name, buf: await pg.screenshot({ clip: { x: 520, y: 330, width: 760, height: 390 }, timeout: 120000 }) });
    }
    out.arsenal = { loadedBefore: before, loadedAfter: await pg.evaluate(() => window.__qa.loaded()), secs: (Date.now() - t0) / 1000 };
    const sharp = (await import('sharp')).default, W = 380, H = 195, cols = 5;
    const comps = await Promise.all(tiles.map(async (t, i) => {
      const img = await sharp(t.buf).resize(W, H).toBuffer();
      const label = Buffer.from(`<svg width="${W}" height="22"><rect width="${W}" height="22" fill="#000" opacity=".6"/><text x="8" y="16" font-family="sans-serif" font-size="14" font-weight="700" fill="#fff">${i + 1}  ${t.name}</text></svg>`);
      return [{ input: img, left: (i % cols) * W, top: Math.floor(i / cols) * H }, { input: label, left: (i % cols) * W, top: Math.floor(i / cols) * H }];
    }));
    await sharp({ create: { width: W * cols, height: H * Math.ceil(n / cols), channels: 3, background: '#222' } }).composite(comps.flat()).png().toFile('docs/v6-ARSENAL.png');
    await pg.evaluate(() => window.__qa.weapon(0));
  }
  // ---- PC weapon wheel overlay + tap grid + frame stats
  if (!only || only === 'WHEEL') {
    await pg.evaluate(() => { window.__qa.view(-35.8, 5.8, -1.35, -0.04); window.__qa.wheel(true); window.__qa.wheelHover(60, -40); });
    await pg.waitForTimeout(600); await pg.screenshot({ path: 'docs/v6-WHEEL.png', timeout: 120000 });
    await pg.evaluate(() => window.__qa.wheel(false));
  }
  await pg.close();
}
// ---- start-screen loadout picker (menu mode, no ?qa)
if (!only || only === 'LOADOUT') {
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } }); watch(pg);
  await pg.goto(url, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => window.__qa, null, { timeout: 300000, polling: 500 });
  await pg.waitForTimeout(1500); await pg.screenshot({ path: 'docs/v6-MENU.png', timeout: 120000 });
  await pg.click('.slotrow button >> nth=0'); await pg.waitForTimeout(500);
  await pg.screenshot({ path: 'docs/v6-LOADOUT.png', timeout: 120000 });
  await pg.close();
}
if (!only || only === 'PHONE') {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); watch(pg);
  // headless Chromium reports few cores → Low; a mid-range phone (8 cores) starts at Med, so shoot that
  await pg.addInitScript(() => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: 'med' })));
  await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' }); await ready(pg);
  await pg.evaluate(() => window.__qa.view(-30, -2, -Math.PI / 2 + 0.05, -0.02)); await pg.waitForTimeout(3000);
  await pg.screenshot({ path: 'docs/v6-PHONE.png', timeout: 120000 });
  out.phone = await pg.evaluate(() => { const s = window.__qa.state(); return { tier: s.tier, dpr: s.dpr, shadow: s.shadow, post: s.post, touchUI: getComputedStyle(document.getElementById('touch')).display }; });
  // phone weapon grid: tap GUNS, check overlay, tap a gun, confirm it equipped and the overlay closed
  await pg.evaluate(() => window.__qa.view(-30, -2, -Math.PI / 2 + 0.05, -0.02));
  await pg.tap('#t-cyc'); await pg.waitForTimeout(600);
  await pg.screenshot({ path: 'docs/v6-PHONE-GRID.png', timeout: 120000 });
  await pg.tap('#gungrid .gb >> nth=1'); await pg.waitForTimeout(2500);
  out.phoneGrid = await pg.evaluate(() => ({ gun: window.__qa.state().weapon, gridOpen: getComputedStyle(document.getElementById('gungrid')).display }));
  await pg.screenshot({ path: 'docs/v6-PHONE-AK.png', timeout: 120000 });
  await ctx.close();
}
console.log(JSON.stringify(out));
console.log('console errors:', errs.length); errs.slice(0, 10).forEach(e => console.log(' ', e.slice(0, 300)));
await b.close();
process.exit(errs.length ? 1 : 0);
