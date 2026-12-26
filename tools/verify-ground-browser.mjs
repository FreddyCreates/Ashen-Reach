// Actual mobile-emulated entry: land, disembark, fire/recharge, board and enter hosted faction combat.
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
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.bringToFront');
 server=spawn(process.execPath,['server/local.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',ASHEN_MULTIPLAYER:'1',STATE_DIR:join(dir,'state')},stdio:['ignore','pipe','inherit']});
 const address=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server not ready')),10000);server.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0])}});server.once('exit',()=>{clearTimeout(timer);reject(Error('Server exited'))})});
 await mkdir('qa-output',{recursive:true});
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
 await cdp('Page.navigate',{url:address+'/'});
 const click=async(label,selector='#choices button')=>{
  await wait(()=>evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].some(b=>b.textContent===${JSON.stringify(label)})`));
  await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(b=>b.textContent===${JSON.stringify(label)}).click()`);
 };
 const tap=async(selector)=>{
  await evaluate('window.__groundTouchEvents.length=0');
  const point=await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}),r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,viewport:{scale:visualViewport.scale,x:visualViewport.offsetLeft,y:visualViewport.offsetTop,width:visualViewport.width,height:visualViewport.height},visible:r.width>=44&&r.height>=44&&el===document.elementFromPoint(x,y)}})()`);
  assert.ok(point.visible,'touch target not reachable: '+selector);console.log('Touch target',JSON.stringify(point));
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y}]});
  await sleep(90);
  await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const events=await evaluate('window.__groundTouchEvents.slice(-8)');
  console.log('Touch trace',JSON.stringify(events));
  assert.ok(events.some(e=>e.type==='pointerdown'&&e.target==='world-fire'),'physical touch must reach FIRE, not a neighboring action');
 };
 try{
 await wait(()=>evaluate("document.querySelector('#boot-screen').hidden&&document.querySelector('.launch-row button')"));
 await evaluate(`(()=>{window.__groundTouchEvents=[];for(const type of ['pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','click'])document.addEventListener(type,e=>{window.__groundTouchEvents.push({type,target:e.target.id||e.target.textContent?.slice(0,40),pointer:e.pointerType||null});if(window.__groundTouchEvents.length>40)window.__groundTouchEvents.shift()},true)})()`);
 await click('Launch into open space');
 await wait(()=>evaluate("document.body.classList.contains('world-flight')"));
 const openTools=()=>evaluate("document.querySelector('#journey-tool-toggle').click()");
 await openTools();await click('Warfront','#actions button');await click('Use Relay Crown wormhole');
 await wait(()=>evaluate("document.body.classList.contains('world-flight')&&/\\b[0-8] m altitude · 0 m\\/s/.test(document.querySelector('#hud').textContent)&&!document.querySelector('#hud').textContent.includes('APPROACH')"),90000);
 await openTools();await click('Disembark','#actions button');
 await wait(()=>evaluate("document.body.classList.contains('ground-combat')&&document.querySelector('#hud').textContent.includes('12/12')"));
 assert.ok(await evaluate("getComputedStyle(document.querySelector('#world-steer')).display!=='none'"));
 await tap('#world-fire');await wait(()=>evaluate("document.querySelector('#hud').textContent.includes('11/12')"));
 await click('Reload','#actions button');await wait(()=>evaluate("document.querySelector('#hud').textContent.includes('RECHARGING')"));
 await wait(()=>evaluate("document.querySelector('#hud').textContent.includes('12/12')"));
 const solo=await cdp('Page.captureScreenshot',{format:'png'});await writeFile('qa-output/ground-solo-touch.png',Buffer.from(solo.data,'base64'));
 await click('Board vessel','#actions button');
 await wait(()=>evaluate("document.body.classList.contains('world-flight')"));
 await openTools();await click('Warfront','#actions button');await click('Enlist · Lantern Guild');
 await wait(()=>evaluate("document.body.classList.contains('ground-combat')&&document.querySelector('#hud').textContent.includes('Lantern Guild')&&document.querySelector('#hud').textContent.includes('12/12')"));
 await sleep(800);await tap('#world-fire');await wait(()=>evaluate("document.querySelector('#hud').textContent.includes('11/12')"));
 await click('Reload','#actions button');await wait(()=>evaluate("document.querySelector('#hud').textContent.includes('RECHARGING')"));
 await wait(()=>evaluate("document.querySelector('#hud').textContent.includes('12/12')"));
 const hosted=await cdp('Page.captureScreenshot',{format:'png'});await writeFile('qa-output/ground-hosted-touch.png',Buffer.from(hosted.data,'base64'));
 await click('Exit warfront','#actions button');await wait(()=>evaluate("document.body.classList.contains('world-flight')"));
 assert.deepEqual(errors,[]);
 console.log('Mobile ground path: orbital landing, disembark, touch discharge/recharge, board, enlist, authoritative discharge/recharge and return passed');
}catch(e){try{const image=await cdp('Page.captureScreenshot',{format:'png'});await writeFile('qa-output/ground-failure.png',Buffer.from(image.data,'base64'))}catch{}console.error('GROUND PLAY FAILURE',e.message,JSON.stringify(errors),JSON.stringify(await evaluate('window.__groundTouchEvents||[]')),await evaluate("document.body.innerText.slice(0,1800)"));throw e}
}finally{ws?.close();server?.kill();chrome.kill();await sleep(300);await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
