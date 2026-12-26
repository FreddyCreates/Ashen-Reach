// Real Chromium integration: host a room, launch, steer, command and capture.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dir=await mkdtemp(join(tmpdir(),'ashen-chrome-'));
const chrome=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
let server,ws;
async function wait(fn,ms=30000){const end=Date.now()+ms;while(Date.now()<end){try{const x=await fn();if(x)return x}catch{}await sleep(150)}throw Error('Condition timed out')}
try {
 const port=(await wait(()=>readFile(join(dir,'DevToolsActivePort'),'utf8'))).split('\n')[0];
 const page=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let serial=0;const pending=new Map(),errors=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const cb=pending.get(m.id);if(cb){pending.delete(m.id);m.error?cb.reject(Error(m.error.message)):cb.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)});
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');
 server=spawn(process.execPath,['server/local.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',ASHEN_MULTIPLAYER:'1',STATE_DIR:join(dir,'state')},stdio:['ignore','pipe','inherit']});
 const address=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server not ready')),10000);server.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0])}});server.once('exit',()=>{clearTimeout(timer);reject(Error('Server exited'))})});
 await mkdir('qa-output',{recursive:true});
 for(const [label,width,height,mobile] of [['desktop',1280,800,false],['portrait',390,844,true],['landscape',844,390,true],['compatibility',390,844,true]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
  await cdp('Page.navigate',{url:(process.env.QA_URL||address)+'/'+(label==='compatibility'?'?renderer=software':'')});
  try{
   await wait(()=>evaluate("document.readyState==='complete'&&document.querySelector('#heading')?.textContent&&document.querySelector('.launch-row button')"),20000);
   await wait(()=>evaluate("document.querySelector('#location')?.textContent&&document.querySelector('#boot-screen').hidden"),10000);
   if(label==='compatibility')assert.equal(await evaluate("document.documentElement.dataset.renderer"),'canvas2d');
   const image=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   await writeFile('qa-output/world-'+label+'.png',Buffer.from(image.data,'base64'));
   await evaluate("document.querySelector('.launch-row button').click()");
   await wait(()=>evaluate("document.querySelector('#heading')?.textContent&&!document.querySelector('.launch-row button')"),10000);
   await evaluate("document.querySelector('#menu').click()");
   await wait(()=>evaluate("[...document.querySelectorAll('#choices button')].some(b=>b.textContent==='Free flight')"));
   await evaluate("[...document.querySelectorAll('#choices button')].find(b=>b.textContent==='Free flight').click()");
   await wait(()=>evaluate("!document.querySelector('#controls').hidden&&document.querySelector('#panel').hidden"));
   assert.ok(await evaluate("document.body.classList.contains('world-flight')&&getComputedStyle(document.querySelector('#actions')).display==='none'"));
   if(label!=='compatibility')await wait(()=>evaluate("!!document.querySelector('.world-orbit:not([hidden])')"));
   const p=await evaluate("(()=>{const r=document.querySelector('#stick').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
   if(mobile){await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y-30}]});await sleep(600);await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   await sleep(500);
   const flight=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile('qa-output/world-flight-'+label+'.png',Buffer.from(flight.data,'base64'));
   assert.deepEqual(errors,[]);
  }catch(e){console.error('WORLD BOOT FAILURE',label,JSON.stringify(errors),await evaluate("document.body.innerText.slice(0,1500)"));throw e}
 }
 console.log('World boot, board ship, free flight and touch controls passed');
 // Complete the normal captain-to-war-to-universe loop on the real hosted service.
 await cdp('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
 await cdp('Page.navigate',{url:address+'/'});
 await wait(()=>evaluate("document.querySelector('.hull-list button')&&document.querySelector('#boot-screen').hidden"));
 await evaluate("[...document.querySelectorAll('.hull-list button')].find(b=>b.textContent==='Bastion').click()");
 await evaluate("document.querySelector('.launch-row button').click()");
 await wait(()=>evaluate("!document.querySelector('.launch-row button')"));
 await evaluate("document.querySelector('#menu').click()");
 await wait(()=>evaluate("[...document.querySelectorAll('#choices button')].some(b=>b.textContent==='Armada · Fleet warfare')"));
 await evaluate("[...document.querySelectorAll('#choices button')].find(b=>b.textContent==='Armada · Fleet warfare').click()");
 await wait(()=>evaluate("location.pathname.endsWith('/fleet.html')&&document.querySelector('#campaign-status')?.textContent.includes('Aurelia orbit · unclaimed')"));
 assert.equal(await evaluate("document.querySelector('#hull').selectedIndex"),1);
 assert.equal(await evaluate("document.querySelector('#theater').value"),'0');
 await evaluate("document.querySelector('#fleet-size').value='6';document.querySelector('#create').click()");
 await wait(()=>evaluate("document.querySelector('#status').textContent.includes('Ready room')"));
 const credential=await evaluate("JSON.parse(sessionStorage.getItem('fleet-seat'))");
 await evaluate("document.querySelector('#start').click()");
 await wait(()=>evaluate("document.querySelector('#status').textContent.includes('Bastion')&&document.querySelector('#status').textContent.includes('SPD')"));
 await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'w'}))");
 await wait(()=>evaluate("Number(document.querySelector('#status').textContent.match(/SPD (\\d+)/)?.[1])>3"));
 await evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{key:'w'}))");
 const sortie=await cdp('Page.captureScreenshot',{format:'png'});
 await writeFile('qa-output/world-campaign-sortie.png',Buffer.from(sortie.data,'base64'));
 await wait(()=>evaluate("document.querySelector('#status').textContent.includes('Campaign result recorded')"),180000);
 const result=await evaluate("document.querySelector('#status').textContent");
 const world=(await(await fetch(address+'/api/campaign')).json()).worlds[0];
 assert.ok(world.lastBattle);
 assert.equal(world.wins.reduce((a,b)=>a+b,0)+world.draws,1);
 const end=await cdp('Page.captureScreenshot',{format:'png'});
 await writeFile('qa-output/world-campaign-result.png',Buffer.from(end.data,'base64'));
 await evaluate("document.querySelector('#return-after-battle').click()");
 await wait(()=>evaluate("location.pathname==='/'&&document.querySelector('.hull-list button')&&document.querySelector('#boot-screen').hidden"));
 assert.equal(await evaluate("document.querySelector('.hull-list [aria-pressed=true]').textContent"),'Bastion');
 const save=await evaluate("JSON.parse(localStorage.getItem('ashen-reach.captain.v1'))");
 assert.equal(save.sector,0);assert.equal(save.ship,1);
 assert.equal(await evaluate("sessionStorage.getItem('fleet-seat')"),null);
 const expired=await fetch(address+'/api/fleet?'+new URLSearchParams({action:'input',room:credential.code}),{method:'POST',headers:{Authorization:'Bearer '+credential.token}});
 assert.ok([403,404].includes(expired.status));
 assert.deepEqual(errors,[]);
 console.log('Captain sortie completed:',result,'; Aurelia control:',world.control,'; saved hull restored, seat released');

}finally{ws?.close();server?.kill();chrome.kill();await sleep(300);await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
