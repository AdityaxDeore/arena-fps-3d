// v5 screenshot QA for the TDM arena + phone UI. Usage: npx vite preview --port 8951 &  then  node scripts/shot5.mjs
// → docs/v5-{A-spawn,B-centre,C-lane,TOP,PHONE}.png, reachability + bot-route report, console errors.
import { chromium } from 'playwright-core';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const url = process.env.URL || 'http://localhost:8951/';
const only = process.argv[2];
// view = [x, z, yaw, pitch]
const ANGLES = {
  'A-spawn': { view: [-35.8, 5.8, -1.35, -0.04], weapon: 0, bots: [] },
  'B-centre': { view: [-12.6, 0.4, -Math.PI / 2 + 0.12, -0.02], weapon: 0, bots: [[9, 1.5]] },
  'C-lane': { view: [-30, 22, -2.2, 0.02], weapon: 1, bots: [[10, 1.2]] },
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
    const placed = await pg.evaluate(a => { window.__qa.view(...a.view); window.__qa.weapon(a.weapon); return a.bots.map(([d, s], i) => window.__qa.placeAhead(i, d, s)); }, a);
    await pg.waitForTimeout(2500);
    await pg.screenshot({ path: `docs/v5-${k}.png`, timeout: 120000 });
    out[k] = { placed, calls: (await pg.evaluate(() => window.__qa.state())).calls, tris: (await pg.evaluate(() => window.__qa.state())).frameTris };
  }
  if (!only || only === 'TOP') {
    await pg.evaluate(() => window.__qa.top(true)); await pg.waitForTimeout(2500);
    await pg.screenshot({ path: 'docs/v5-TOP.png', timeout: 120000 });
    const s = await pg.evaluate(() => window.__qa.state()); out.TOP = { calls: s.calls, tris: s.frameTris, mapTris: s.tris, props: s.props };
  }
  await pg.close();
}
if (!only || only === 'PHONE') {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); watch(pg);
  // headless Chromium reports few cores → Low; a mid-range phone (8 cores) starts at Med, so shoot that
  await pg.addInitScript(() => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: 'med' })));
  await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' }); await ready(pg);
  await pg.evaluate(() => window.__qa.view(-30, -2, -Math.PI / 2 + 0.05, -0.02)); await pg.waitForTimeout(3000);
  await pg.screenshot({ path: 'docs/v5-PHONE.png', timeout: 120000 });
  out.phone = await pg.evaluate(() => { const s = window.__qa.state(); return { tier: s.tier, dpr: s.dpr, shadow: s.shadow, post: s.post, touchUI: getComputedStyle(document.getElementById('touch')).display }; });
  await ctx.close();
}
console.log(JSON.stringify(out));
console.log('console errors:', errs.length); errs.slice(0, 10).forEach(e => console.log(' ', e.slice(0, 300)));
await b.close();
process.exit(errs.length ? 1 : 0);
