// Hero 4-angle renders via tools/viewer.html (needs `npx vite --port 5191`).
// Usage: node scripts/shot_hero.mjs <src> <kind> <out.png> [fit]
import { chromium } from 'playwright-core';
const exe = process.env.CHROME_EXE || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const [src, kind, out, fit = '1.15'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errs = [];
pg.on('pageerror', e => errs.push('pageerror ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await pg.goto(`${process.env.URL || 'http://127.0.0.1:5191'}/tools/viewer.html?src=${encodeURIComponent(src)}&kind=${kind}&fit=${fit}`);
await pg.waitForFunction(() => window.__viewer?.ready, null, { timeout: 240000, polling: 500 });
await pg.waitForTimeout(800);
await pg.screenshot({ path: out });
console.log(out, 'tris', await pg.evaluate(() => window.__viewer.tris), 'errors', errs.length); errs.slice(0, 5).forEach(e => console.log(' ', e.slice(0, 300)));
await b.close();
