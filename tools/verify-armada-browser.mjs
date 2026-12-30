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
 for(const [label,width,height,mobile] of [['desktop',1280,800,false],['mobile',844,390,true],['portrait',390,844,true]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
  await cdp('Page.navigate',{url:address+'/fleet.html'});
  await wait(()=>evaluate("document.readyState==='complete'&&!!document.querySelector('#create')"));
  await evaluate("sessionStorage.removeItem('fleet-seat');window.__solo="+(mobile?'true':'false'));
  await evaluate("document.querySelector('#'+(window.__solo?'solo':'create')).click()");
  await wait(()=>evaluate("!document.querySelector('#match').hidden&&!document.querySelector('#start').hidden"));
  await evaluate("document.querySelector('#start').click()");
  await wait(()=>evaluate("document.querySelector('#status').textContent.includes('ALT')"));
  await wait(()=>evaluate("!document.querySelector('#flight').hidden"));
  assert.ok(await evaluate("document.querySelector('.viewport').getBoundingClientRect().height>=innerHeight*.95"));
  // Actual flight HUD, keyboard/physical touch target selection and live
  // weapon emission. No calls to a damage or score setter.
  await wait(()=>evaluate("!document.querySelector('#fire-control').hidden&&!document.querySelector('#bore-marker').hidden&&document.querySelector('#fire-target').textContent!=='No hostile contact'"));
  assert.ok(await evaluate("(()=>{const g=document.querySelector('#shield-gauge');return g.getBoundingClientRect().width>0&&[30,42,50].includes(g.max)&&g.value>=0&&g.value<=g.max&&document.querySelector('#shield-status').textContent.includes('Shield ')})()"),'Shield HUD visible on '+label);
  const target=await evaluate("document.querySelector('#fire-target').textContent");
  const targetButton=await evaluate("(()=>{const b=document.querySelector('#target-next'),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,w:r.width,h:r.height,hit:b.contains(document.elementFromPoint(x,y))}})()");
  assert.ok(targetButton.hit&&targetButton.w>=44&&targetButton.h>=44,'Target control reachable on '+label);
  if(mobile){
   await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:targetButton.x,y:targetButton.y}]});
   await sleep(90);await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
   await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'t',code:'KeyT'});
   await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'t',code:'KeyT'});
  }
  await wait(()=>evaluate("document.querySelector('#fire-target').textContent!=="+JSON.stringify(target)));
  await wait(()=>evaluate("document.querySelector('#fire-ready').dataset.ready==='true'"));
  const initialShots=await evaluate("Number(document.querySelector('#fire-shots').textContent)");
  if(mobile){
   const f=await evaluate("(()=>{const b=[...document.querySelectorAll('[data-key]')].find(b=>b.dataset.key===' '),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))}})()");
   assert.ok(f.hit,'Fire is reachable after adding target HUD');
   await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:f.x,y:f.y}]});
   await sleep(160);await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:' '}))");
  await wait(()=>evaluate("Number(document.querySelector('#fire-shots').textContent)>"+initialShots));
  if(!mobile)await evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{key:' '}))");
  console.log('Fire control '+label+': '+await evaluate("document.querySelector('#fire-target').textContent+' · '+document.querySelector('#fire-guidance').textContent+' · shots '+document.querySelector('#fire-shots').textContent+' · hits '+document.querySelector('#fire-hits').textContent+' · '+document.querySelector('#shield-status').textContent"));

  if(mobile){const p=await evaluate("(()=>{const r=document.querySelector('#move-stick').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y-35}]});await wait(()=>evaluate("Number(document.querySelector('#status').textContent.match(/SPD (\\d+)/)?.[1])>3"));await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'r'}))");
  await wait(()=>evaluate("Number(document.querySelector('#status').textContent.match(/ALT (-?\\d+)/)?.[1])>3"));
  await evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{key:'r'}));document.querySelector('#pause-menu').click();document.querySelector('[data-order=siege]').click()");
  await wait(()=>evaluate("document.querySelector('#order-status').textContent.includes('siege')"));
  await evaluate("document.querySelector('#close-menu').click()");
  await sleep(400);
  const screenshot=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  assert.ok(screenshot.data.length>20000,'Screenshot unexpectedly small');
  await writeFile('qa-output/armada-'+label+'.png',Buffer.from(screenshot.data,'base64'));
  await evaluate("document.querySelector('#pause-menu').click();document.querySelector('#leave').click()");
  await wait(()=>evaluate("!document.querySelector('#lobby').hidden"));
 }
 assert.deepEqual(errors,[]);
 console.log('Chromium Armada desktop and mobile: host, flight, altitude, command, capture, leave passed');
}finally{ws?.close();server?.kill();chrome.kill();await sleep(300);await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}
