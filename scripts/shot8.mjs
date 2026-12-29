// v7 asset gate. Usage: npx vite preview --port 8951 &  node scripts/shot8.mjs [GAME|SHEET]
// GAME  → docs/v7-A-spawn.png, v7-B-centre.png, v7-C-lane.png (gameplay camera, same 3 angles every chunk) + draw-call / tri report
// SHEET → docs/v7-ASSETS-4ANGLE.png: warehouse, container, crate stack, sandbags + drums, spawn house, blast wall / barrier, 4 orbit angles each
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const url = process.env.URL || 'http://localhost:8951/';
const only = process.argv[2];
const want = k => !only || only === k;
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errs.push('pageerror ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await pg.addInitScript(() => localStorage.setItem('sp.prefs.v1', JSON.stringify({ quality: 'med' })));
await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' });
await pg.waitForFunction(() => window.__qa?.state().mode === 'play', null, { timeout: 300000, polling: 500 });
const out = {};

if (want('GAME')) {
  const shots = {
    'A-spawn': { view: [-35.8, 5.8, -1.35, -0.04], weapon: 0, bots: [] },
    'B-centre': { view: [-12.6, 0.4, -Math.PI / 2 + 0.12, -0.02], weapon: 0, bots: [[9, 1.5]] },
    'C-lane': { view: [-30, 22, -2.2, 0.02], weapon: 5, bots: [[10, 1.2]] },
  };
  for (const [name, a] of Object.entries(shots)) {
    await pg.evaluate(async a => { window.__qa.live(); window.__qa.view(...a.view); await window.__qa.weapon(a.weapon); a.bots.forEach((q, i) => window.__qa.placeAhead(q[2] ?? i, q[0], q[1])); }, a);
    await pg.waitForTimeout(2500);
    await pg.screenshot({ path: `docs/v7-${name}.png`, timeout: 120000 });
    const s = await pg.evaluate(() => window.__qa.state());
    out[name] = { calls: s.calls, tris: s.frameTris };
  }
}

if (want('SHEET')) {
  // subject: [label, target x, y, z, radius, eye height]; four orbit angles (S, W, N, E of the subject) look at it from outside
  const subjects = [
    ['WAREHOUSE (4 faces)', 0, 3.4, 0, 27, 1.7, 62],
    ['CONTAINER 40ft (sides + ends)', -21, 1.3, -18.2, 10.5, 1.6, 55],
    ['CRATES 2-high', -10.5, 1.1, -10.9, 4.2, 1.6, 55],
    ['SANDBAGS + DRUMS', -8.0, 0.55, 14.2, 4.0, 1.5, 55],
    ['SPAWN HOUSE', -33.5, 2.1, 0, 17, 1.7, 60],
    ['BLAST WALL + BARRIER', -27.15, 1.2, 0, 5.2, 1.6, 55],
  ];
  const dirs = [['SOUTH', 0, 1], ['WEST', -1, 0], ['NORTH', 0, -1], ['EAST', 1, 0]];
  const W = 640, H = 400, tiles = [];
  for (const [label, tx, ty, tz, r, eye, fov] of subjects) {
    for (const [dn, dx, dz] of dirs) {
      const fx = tx + dx * r, fz = tz + dz * r;
      const yaw = Math.atan2(-(tx - fx), -(tz - fz)), pitch = Math.atan2(ty - eye, r);
      await pg.evaluate(a => window.__qa.cam(...a), [fx, eye, fz, yaw, pitch, fov]);
      await pg.waitForTimeout(1600);
      const buf = await pg.screenshot({ timeout: 120000 });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="30"><rect width="${W}" height="30" fill="#0d0f0e"/><text x="8" y="20" fill="#ece8da" font-size="14" font-family="Arial,sans-serif" font-weight="700">${label} · camera ${dn} of subject</text></svg>`;
      tiles.push(await sharp(buf).resize(W, H).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer());
    }
  }
  const rows = subjects.length, sheet = sharp({ create: { width: W * 4, height: H * rows, channels: 3, background: '#0d0f0e' } });
  await sheet.composite(tiles.map((input, i) => ({ input, left: (i % 4) * W, top: Math.floor(i / 4) * H }))).png().toFile('docs/v7-ASSETS-4ANGLE.png');
}
console.log(JSON.stringify(out));
console.log('console errors:', errs.length); errs.slice(0, 10).forEach(e => console.log(' ', e.slice(0, 300)));
await b.close();
process.exit(errs.length ? 1 : 0);
