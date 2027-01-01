// Normal mobile UI: physically steer, land on carrier, walk and reboard.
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

 const capture=async name=>{const im=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile('qa-output/'+name+'.png',Buffer.from(im.data,'base64'))};
 async function tap(sel){
  const p=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  assert.ok(p,sel);await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 // Buttons in the hangar include nested hull/launch rows; use text-based hit-test.
 async function choice(text){
  const p=await evaluate(`(()=>{const e=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.includes(${JSON.stringify(text)}));if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  assert.ok(p,text);await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 async function action(text){
  const p=await evaluate(`(()=>{const e=[...document.querySelectorAll('#actions button')].find(b=>b.textContent.includes(${JSON.stringify(text)}));if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  assert.ok(p,text);await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 async function boot(width,height){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:3,mobile:true});await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
  await cdp('Page.navigate',{url:address+'/'});
  await wait(()=>evaluate("document.querySelector('#boot-screen').hidden&&[...document.querySelectorAll('#choices button')].some(b=>b.textContent==='Launch into open space')"),30000);
  await choice('Launch into open space');await wait(()=>evaluate("document.body.classList.contains('world-flight')&&!!document.querySelector('.world-orbit:not([hidden])')"),60000);
 }
 async function holdStick(dx,dy,ms,selector='#stick'){
  const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,r:Math.min(r.width,r.height)*.36}})()`);
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});
  await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+p.r*dx,y:p.y+p.r*dy}]});
  await sleep(ms);await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 async function holdKey(key,ms){
  const upper=key.toUpperCase();
  await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code:'Key'+upper,windowsVirtualKeyCode:upper.charCodeAt(0),nativeVirtualKeyCode:upper.charCodeAt(0)});
  await sleep(ms);
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',key,code:'Key'+upper,windowsVirtualKeyCode:upper.charCodeAt(0),nativeVirtualKeyCode:upper.charCodeAt(0)});
 }
 async function holdStickRepeated(dx,dy,ms,selector='#stick'){
  const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,r:Math.min(r.width,r.height)*.36}})()`);
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});
  const end=Date.now()+ms;
  while(Date.now()<end){
   await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+p.r*dx,y:p.y+p.r*dy}]});
   await sleep(100);
  }
  await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 await boot(390,844);
 const before=await evaluate("Number(document.querySelector('#flight-alt').textContent.replace(/[^0-9]/g,''))");
 // Test the direct hold UI first (finger never drags away from its button).
 const thrust=await evaluate("(()=>{const r=document.querySelector('#world-thrust').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
 await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[thrust]});
 await wait(()=>evaluate("document.querySelector('#flight-throttle').textContent==='THRUST 100%'&&document.querySelector('#flight-speed').textContent!=='0 m/s'"),20000);
 await sleep(1400);await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await wait(()=>evaluate("document.querySelector('#flight-throttle').textContent==='NEUTRAL'"));
 const direct=await evaluate("Number(document.querySelector('#flight-alt').textContent.replace(/[^0-9]/g,''))");assert.ok(direct<before-1,'hold THRUST physically travels '+before+' -> '+direct);console.log('Direct hold thrust changed clearance:',before,'->',direct);
 await holdStick(0,-1.2,6500);
 const after=await evaluate("Number(document.querySelector('#flight-alt').textContent.replace(/[^0-9]/g,''))");
 assert.ok(after<before-100,'actual radial travel '+before+' -> '+after+' km');
 await capture('mobile-transit-portrait');console.log('Touch transit changed clearance:',before,'->',after);
 // Exercise native touch on the normal page even if pointer capture is
 // unavailable or the embedded browser omits pointer events on joysticks.
 await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`Element.prototype.setPointerCapture=function(){throw new DOMException('capture denied','InvalidStateError')};window.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&e.target.closest('#stick,#world-steer,#world-thrust,#world-brake'))e.stopImmediatePropagation()},true)`});
 await boot(390,844);
 const noCapture=await evaluate("Number(document.querySelector('#flight-alt').textContent.replace(/[^0-9]/g,''))");
 await holdStick(0,-1.2,3500);
 const noCaptureAfter=await evaluate("Number(document.querySelector('#flight-alt').textContent.replace(/[^0-9]/g,''))");
 assert.ok(noCaptureAfter<noCapture-5,'native touch thrust with pointer capture disabled');
 console.log('Touch-only/capture-denied change:',noCapture,'->',noCaptureAfter);
 await capture('mobile-touch-without-capture');
 // Fresh entry from the normal hangar preserves no stale flight input.
 await boot(844,390);
 await tap('#world-carrier');await wait(()=>evaluate("document.querySelector('#heading').textContent.includes('Dawn Harbor')"));await choice('Request carrier landing');
 // The display distance becomes metres as the assisted trajectory closes.
 await wait(()=>evaluate("document.querySelector('#panel').hidden&&document.querySelector('#flight-distance').textContent.match(/^([0-7]) m$/)&&document.querySelector('#flight-speed').textContent==='0 m/s'"),150000);
 await tap('#world-carrier');await wait(()=>evaluate("[...document.querySelectorAll('#choices button')].some(b=>b.textContent.startsWith('Board Lantern'))"));await choice('Board Lantern');
 await wait(()=>evaluate("document.body.classList.contains('carrier-walk')"));await capture('mobile-carrier-board');
 // Walk to the aft hatch, enter the enclosed carrier corridor, use the bridge
 // console, and return through the same hatch without teleporting.
 // The parked hull occupies the center of the deck. Strafe around its 4 m
 // collision radius before walking aft, then re-center at the hatch.
 await holdStickRepeated(1.2,0,1800);
 // 18.7 s reaches the -104 m hatch from the z=6 boarding mark without
 // overshooting the range-gated interaction envelope.
 await holdStickRepeated(0,-1.2,18700);
 await holdStickRepeated(-1.2,0,1800);
 console.log('Deck aft walk HUD:',await evaluate("document.querySelector('#hud').textContent"));
 await wait(()=>evaluate("Number(document.querySelector('#hud').textContent.match(/([0-9]+) m to parked ship/)?.[1])>100"),20000);
 await tap('#journey-tool-toggle');await action('Enter carrier interior');
 await wait(()=>evaluate("document.body.classList.contains('carrier-interior')"));await capture('mobile-carrier-interior');
 // Interior forward is negative Z: walk from the aft hatch to the bridge.
 await holdStick(0,-1.2,5200);await tap('#journey-tool-toggle');await action('Bridge console');
 await wait(()=>evaluate("document.querySelector('#feedback').textContent.includes('Bridge console online')"));
 await holdStick(0,1.2,5200);await tap('#journey-tool-toggle');await action('Exit to flight deck');
 await wait(()=>evaluate("document.body.classList.contains('carrier-walk')"));await capture('mobile-carrier-interior-return');
 console.log('Carrier interior hatch, bridge console, and return path passed.');
 await holdStick(1.2,0,4500);console.log('Deck walk outward:',await evaluate("document.querySelector('#hud').textContent"));await capture('mobile-carrier-walk');
 await wait(()=>evaluate("Number(document.querySelector('#hud').textContent.match(/([0-9]+) m to parked ship/)?.[1])>9"),20000);
 await tap('#world-carrier');assert.ok(await evaluate("document.body.classList.contains('carrier-walk')"));
 await holdStick(-1.2,0,4500);
 // Reboarding requires walking from the aft hatch all the way back to the
 // parked hull; returning sideways alone must not count as a boarding action.
 await holdStick(0,1.2,18200);console.log('Deck walk return:',await evaluate("document.querySelector('#hud').textContent"));
 await wait(()=>evaluate("Number(document.querySelector('#hud').textContent.match(/([0-9]+) m to parked ship/)?.[1])<=9"),20000);
 await tap('#world-carrier');await wait(()=>evaluate("!document.body.classList.contains('carrier-walk')&&document.body.classList.contains('world-flight')"));
 await capture('mobile-carrier-return');assert.deepEqual(errors,[]);console.log('Carrier approach, physical deck walk, range-gated reboarding passed.');
}finally{ws?.close();server?.kill();chrome.kill();await sleep(300);await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
