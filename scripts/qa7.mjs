// v7 map QA: reachability, bot routes, sightlines. Usage: npx vite preview --port 8951 &  node scripts/qa7.mjs
import { chromium } from 'playwright-core';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const url = process.env.URL || 'http://localhost:8951/';
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('pageerror', e => errs.push('pageerror ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await pg.goto(url + '?qa=1', { waitUntil: 'domcontentloaded' });
await pg.waitForFunction(() => window.__qa?.state().mode === 'play', null, { timeout: 300000, polling: 500 });
const r = await pg.evaluate(() => ({ reach: window.__qa.reach(), routes: window.__qa.routes(), sight16: window.__qa.sight(1.6), sight10: window.__qa.sight(1.0), st: window.__qa.state() }));
const { st, ...rest } = r;
console.log(JSON.stringify({ ...rest, calls: st.calls, tris: st.frameTris, mapTris: st.tris, errs }));
await b.close();
