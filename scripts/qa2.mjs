import {chromium} from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const b=await chromium.launch({executablePath:exe,args:['--no-sandbox','--use-angle=swiftshader']});
const errors=[];
for(const [name,url] of [['menu','http://127.0.0.1:8952/'],['industrial','http://127.0.0.1:8952/?qa=1'],['suburb','http://127.0.0.1:8952/?map=suburb&qa=2']]){
 const pg=await b.newPage({viewport:{width:1280,height:720}});
 pg.on('console',m=>{if(m.type()==='error')errors.push(name+': '+m.text())});
 pg.on('pageerror',e=>errors.push(name+': '+e));
 await pg.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
 await pg.waitForTimeout(4500);
 if(name!=='menu'){await pg.keyboard.down('KeyW');await pg.waitForTimeout(1800);await pg.keyboard.up('KeyW');
   await pg.evaluate(()=>window.__qa.shoot());await pg.waitForTimeout(600);}
 await pg.screenshot({path:`docs/shot-${name}.png`,timeout:90000});
 console.log(name,await pg.evaluate(()=>window.__qa.state()));
 await pg.close();
}
await b.close();console.log('errors',errors);process.exit(errors.length?1:0);
