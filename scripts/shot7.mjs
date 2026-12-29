// v7 screenshot gate: new UI (menu / loadout / HUD / phone) + 76×52 warehouse map. Usage: npx vite preview --port 8951 &  node scripts/shot7.mjs [MENU|LOADOUT|HUD|PHONE|TOP|HEIGHTS]
// → docs/v7-{MENU,LOADOUT,HUD,PHONE,TOP,HEIGHTS}.png (+ -PHONE variants, WHEEL, SCORE), HUD overlap report, console errors.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const url = process.env.URL || 'http://localhost:8951/';
const only = process.argv[2];
const want = k => !only || only === k;
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const watch = pg => { pg.on('pageerror', e => errs.push('pageerror ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push('error ' + m.text()); }); };
const ready = pg => pg.waitForFunction(() => window.__qa?.state().mode === 'play', null, { timeout: 300000, polling: 500 });
const medium = pg => pg.addInitScript(() => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: 'med' })));
const shot = (pg, name) => pg.screenshot({ path: `docs/v7-${name}.png`, timeout: 120000 });
const out = {};

// ---- menu + loadout (menu mode: no ?qa)
async function menuShots(vp, suffix, ctxOpts = {}) {
  const ctx = await b.newContext({ viewport: vp, ...ctxOpts });
  const pg = await ctx.newPage(); watch(pg); await medium(pg);
  await pg.goto(url, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => window.__qa, null, { timeout: 300000, polling: 500 });
  await pg.waitForTimeout(1800);
  out['menu' + suffix] = await pg.evaluate(() => {
    const col = document.querySelector('#menu .col'), h1 = document.querySelector('#menu h1').getBoundingClientRect();
    const kids = [...document.querySelectorAll('#menu button, #menu input, #menu h1, #menu .hint, #bar')].map(e => e.getBoundingClientRect());
    return { vp: [innerWidth, innerHeight], scrollH: col.scrollHeight, clientH: col.clientHeight, titleTop: Math.round(h1.top), titleLeft: Math.round(h1.left), titleRight: Math.round(h1.right),
      clipped: kids.filter(r => r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.left < -0.5).length };
  });
  await shot(pg, 'MENU' + suffix);
  if (want('LOADOUT')) {
    await pg.click('#menu .slots .slot >> nth=0'); await pg.waitForTimeout(500);
    await shot(pg, 'LOADOUT' + suffix);
    if (!suffix) { await pg.click('#gungrid .tabs button >> nth=2'); await pg.waitForTimeout(250); await shot(pg, 'LOADOUT-SR'); }
  }
  await ctx.close();
}
if (want('MENU') || want('LOADOUT')) {
  await menuShots({ width: 1280, height: 800 }, '');
  await menuShots({ width: 844, height: 390 }, '-PHONE', { deviceScaleFactor: 2, isMobile: true, hasTouch: true });
}

// ---- PC HUD at the gameplay camera, wheel, scoreboard
if (want('HUD')) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const pg = await ctx.newPage(); watch(pg); await medium(pg);
  await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' }); await ready(pg);
  await pg.evaluate(async () => {
    window.__qa.view(-26.4, 0.8, -Math.PI / 2 + 0.1, -0.03); await window.__qa.weapon(0);
    window.__qa.placeAhead(4, 14, 0.8); window.__qa.placeAhead(0, 6, -2.6); window.__qa.placeAhead(1, 9, 3.2);
    window.__qa.kill(2); window.__qa.kill(3);
    window.__qa.shoot?.(); window.__qa.shoot?.();
  });
  await pg.waitForTimeout(2200);
  await pg.evaluate(() => { const h = document.getElementById('hitm'); h.classList.add('on'); h.style.animationPlayState = 'paused'; h.style.animationDelay = '-0.07s'; });
  await shot(pg, 'HUD');
  out.hud = await pg.evaluate(() => ({ calls: window.__qa.state().calls, tris: window.__qa.state().frameTris, feedRows: document.querySelectorAll('#feed .kf').length }));
  await pg.evaluate(() => { const h = document.getElementById('hitm'); h.classList.remove('on'); h.style.animationPlayState = ''; h.style.animationDelay = ''; });
  await pg.evaluate(() => { window.__qa.wheel(true); window.__qa.wheelHover(60, -40); }); await pg.waitForTimeout(500); await shot(pg, 'WHEEL');
  await pg.evaluate(() => window.__qa.wheel(false));
  await pg.keyboard.down('Tab'); await pg.waitForTimeout(400); await shot(pg, 'SCORE'); await pg.keyboard.up('Tab');
  await ctx.close();
}

// ---- phone: touch HUD overlap audit, GUNS grid, pause (match + settings)
if (want('PHONE')) {
  for (const [vp, tag] of [[{ width: 844, height: 390 }, ''], [{ width: 667, height: 375 }, '-SMALL']]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage(); watch(pg); await medium(pg);
    await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' }); await ready(pg);
    await pg.evaluate(async () => {
      window.__qa.view(-26.4, 0.8, -Math.PI / 2 + 0.1, -0.03); await window.__qa.weapon(0);
      window.__qa.placeAhead(4, 14, 0.8); window.__qa.placeAhead(0, 6, -2.6); window.__qa.kill(2); window.__qa.kill(3); window.__qa.kill(1);
    });
    await pg.waitForTimeout(2200);
    out['phone' + tag] = await pg.evaluate(() => {
      const sel = ['#mm', '#score', '#feed', '#vitals', '#wpn', '#rld', '#t-fire', '#t-ads', '#t-jump', '#t-crouch', '#t-rld', '#t-joy', '#t-pause', '#t-swap', '#t-cyc'];
      const els = sel.map(s => [s, document.querySelector(s)]).filter(([, e]) => e && e.getBoundingClientRect().width > 0).map(([s, e]) => [s, e.getBoundingClientRect()]);
      const hit = [];
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
        const [a, ra] = els[i], [c, rc] = els[j];
        if (ra.left < rc.right - 0.5 && rc.left < ra.right - 0.5 && ra.top < rc.bottom - 0.5 && rc.top < ra.bottom - 0.5) hit.push(a + ' x ' + c);
      }
      const off = els.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(([s]) => s);
      return { vp: [innerWidth, innerHeight], overlaps: hit, offscreen: off, rects: Object.fromEntries(els.map(([s, r]) => [s, [r.left, r.top, r.right, r.bottom].map(Math.round)])) };
    });
    await shot(pg, 'PHONE' + tag);
    if (!tag) {
      await pg.tap('#t-cyc'); await pg.waitForTimeout(500); await shot(pg, 'PHONE-GRID');
      await pg.tap('#gungrid .gcard >> nth=1'); await pg.waitForTimeout(2500);
      out.phoneGrid = await pg.evaluate(() => ({ gun: window.__qa.state().weapon, open: document.getElementById('gungrid').classList.contains('open') }));
      await pg.tap('#t-pause'); await pg.waitForTimeout(500); await shot(pg, 'PHONE-PAUSE');
    }
    await ctx.close();
  }
}

// ---- top-down whole map + elevation diagram
if (want('TOP')) {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  const pg = await ctx.newPage(); watch(pg); await medium(pg);
  await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' }); await ready(pg);
  await pg.evaluate(() => { window.__qa.top(true); document.getElementById('hud').style.display = 'none'; }); await pg.waitForTimeout(2500);
  await shot(pg, 'TOP');
  const s = await pg.evaluate(() => window.__qa.state()); out.top = { calls: s.calls, tris: s.frameTris, mapTris: s.tris };
  await ctx.close();
}
if (want('HEIGHTS')) {
  // side elevation drawn from the same constants as src/world/map_dockyard.ts DIMS (m); scale 28 px/m, ground at y = G
  const S = 28, G = 400, items = [
    ['PLAYER', 1.8, 0.6, 'fig'], ['DRUM', 0.9, 0.6], ['CRATE', 1.1, 1.1], ['CRATE ×2', 2.2, 1.1], ['STAND WALL', 1.6, 2.8], ['BLAST WALL', 2.4, 3.0],
    ['CONTAINER', 2.591, 6.058], ['CONTAINER ×2', 5.182, 6.058], ['SPAWN HOUSE', 4.2, 8], ['WAREHOUSE', 7.2, 24, 'wh'],
  ];
  let x = 90, g = '';
  const lines = [[1.1, 'crouch cover 1.1'], [1.6, 'stand cover 1.6'], [1.8, 'player 1.8'], [2.4, 'full cover 2.4'], [2.591, 'container 2.59'], [5.182, 'stack 5.18'], [7.2, 'warehouse wall 7.2'], [8.3, 'parapet 8.3']];
  for (const [h, t] of lines) g += `<line x1="70" x2="1880" y1="${G - h * S}" y2="${G - h * S}" stroke="#3a4136" stroke-dasharray="4 5"/><text x="1884" y="${G - h * S + 4}" fill="#b6b2a1" font-size="12" font-family="Arial Narrow,Arial,sans-serif">${t}</text>`;
  for (const [n, h, w, k] of items) {
    const px = w * S, py = h * S;
    if (k === 'fig') g += `<circle cx="${x + px / 2}" cy="${G - py + 6}" r="6" fill="#ece8da"/><rect x="${x + px / 2 - 5}" y="${G - py + 13}" width="10" height="${py - 13}" fill="#ece8da"/>`;
    else g += `<rect x="${x}" y="${G - py}" width="${px}" height="${py}" fill="${k === 'wh' ? '#3a3e36' : '#2b3027'}" stroke="#7f8858" stroke-width="1.5"/>`;
    if (k === 'wh') g += `<rect x="${x}" y="${G - 8.3 * S}" width="${px}" height="${1.1 * S}" fill="#4a5038" stroke="#7f8858"/><rect x="${x + px / 2 - 1.2 * S}" y="${G - 3 * S}" width="${2.4 * S}" height="${3 * S}" fill="#0d0f0e" stroke="#f26a1b"/>
      <text x="${x + px / 2}" y="${G - 3 * S - 8}" text-anchor="middle" fill="#f26a1b" font-size="11" font-family="Arial Narrow,Arial,sans-serif">DOOR 2.4 × 3.0</text><line x1="${x}" x2="${x + px}" y1="${G - 3.4 * S}" y2="${G - 3.4 * S}" stroke="#cdbd92" stroke-dasharray="2 3"/><text x="${x + 6}" y="${G - 3.4 * S - 4}" fill="#cdbd92" font-size="10" font-family="Arial Narrow,Arial,sans-serif">gantry 3.4</text>`;
    g += `<text x="${x + px / 2}" y="${G + 20}" text-anchor="middle" fill="#ece8da" font-size="12" font-weight="700" font-family="Arial Narrow,Arial,sans-serif" letter-spacing="1">${n}</text>`;
    g += `<text x="${x + px / 2}" y="${G + 36}" text-anchor="middle" fill="#827f71" font-size="11" font-family="Arial Narrow,Arial,sans-serif">${h.toFixed(h % 1 ? 2 : 1)} m${w > 2 ? ' × ' + w + ' m' : ''}</text>`;
    x += px + 26;
  }
  const W = 2020, H = 470;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0d0f0e"/>
    <text x="70" y="34" fill="#ece8da" font-size="20" font-weight="800" letter-spacing="3" font-family="Arial Narrow,Arial,sans-serif">STRIKE PROTOCOL · HEIGHTS (side elevation, 28 px per metre, not to plan position)</text><rect x="70" y="44" width="64" height="2" fill="#f26a1b"/>
    ${g}<line x1="70" x2="1880" y1="${G}" y2="${G}" stroke="#ece8da" stroke-width="2"/></svg>`;
  await sharp(Buffer.from(svg)).png().toFile('docs/v7-HEIGHTS.png');
}
console.log(JSON.stringify(out, null, 1));
console.log('console errors:', errs.length); errs.slice(0, 10).forEach(e => console.log(' ', e.slice(0, 300)));
await b.close();
process.exit(errs.length ? 1 : 0);
