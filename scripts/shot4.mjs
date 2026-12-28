// v4 screenshot QA: the same 3 gameplay angles every chunk (docs/PLAN_V4.md §2) + console error capture + budgets.
// Usage: npx vite preview --port 8951 &  then  node scripts/shot4.mjs c1   → docs/v4-c1-{A-spawn,B-lane,C-contact}.png
import { chromium } from 'playwright-core';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const tag = process.argv[2] || 'cX';
// view = [x, z, yaw, pitch]; bots = [distance ahead, metres to the right] (stepped closer until free + visible)
const ANGLES = {
  'A-spawn': { view: [-42.6, 28, -1.25, -0.04], weapon: 0, bots: [[9, -1.2], [16, 1.6]] },
  'B-lane': { view: [-38, 2, -Math.PI / 2, -0.02], weapon: 1, bots: [[12, -1.5], [25, 2]] },
  'C-contact': { view: [2, 13, 2.7, -0.06], weapon: 0, bots: [[4.5, 0.6]] },
};
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
pg.on('pageerror', e => errs.push('pageerror ' + e));
pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text()); });
await pg.goto('http://localhost:8951/?qa=1', { waitUntil: 'domcontentloaded' });
await pg.waitForFunction(() => window.__qa?.state().mode === 'play', null, { timeout: 240000, polling: 500 });
const report = {};
for (const [k, a] of Object.entries(ANGLES)) {
  const placed = await pg.evaluate(a => {
    window.__qa.view(...a.view);
    window.__qa.weapon(a.weapon);
    return a.bots.map(([d, s], i) => window.__qa.placeAhead(i, d, s));
  }, a);
  await pg.waitForTimeout(3000); // idle clip blends in, shadows + LOD settle
  const path = `docs/v4-${tag}-${k}.png`;
  await pg.screenshot({ path, timeout: 120000 });
  const s = await pg.evaluate(() => window.__qa.state());
  report[k] = { path, placed, weapon: s.weapon, calls: s.calls, frameTris: s.frameTris };
}
console.log(JSON.stringify({ report, state: await pg.evaluate(() => window.__qa.state()) }, null, 1));
console.log('console errors/warnings:', errs.length); errs.slice(0, 12).forEach(e => console.log(' ', e.slice(0, 300)));
await b.close();
process.exit(errs.some(e => e.startsWith('pageerror') || e.startsWith('error')) ? 1 : 0);
