// v3 screenshot QA: fixed camera set + console error capture. Usage: node scripts/shot3.mjs [prefix]
// Expects `npx vite preview --port 8951` running.
import {chromium} from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const pre=process.argv[2]||'v3';
const b=await chromium.launch({executablePath:exe,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pg=await b.newPage({viewport:{width:1280,height:720}});
const errs=[];
pg.on('pageerror',e=>errs.push('pageerror '+e));
pg.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+' '+m.text());});
await pg.goto('http://127.0.0.1:8951/?qa=1',{waitUntil:'domcontentloaded'});
await pg.waitForFunction(()=>window.__qa?.state().mode==='play',null,{timeout:240000,polling:500});
const views={spawn:[-42.6,28,-1.25,-0.04],lane:[-38,2,-Math.PI/2,-0.02],warehouse:[-8,-6,0,0.06],tanks:[22,-10,-0.67,0.08],container:[-30,11.4,0,0.02],interior:[-20,-17,-2.1,-0.05],south:[2,13,2.7,-0.06],gantry:[2,4.5,-1.2,0.12]};
for(const [k,v] of Object.entries(views)){
  if(process.argv[3]&&!process.argv[3].split(',').includes(k))continue;
  await pg.evaluate(v=>window.__qa.view(...v),v);
  await pg.waitForTimeout(2500);
  await pg.screenshot({path:`/tmp/v3shots/${pre}-${k}.png`,timeout:120000});
}
console.log(JSON.stringify(await pg.evaluate(()=>({...window.__qa.state(),sun:window.__qa.sun()}))));
console.log('console errors/warnings:',errs.length);errs.slice(0,10).forEach(e=>console.log(' ',e.slice(0,300)));
await b.close();
