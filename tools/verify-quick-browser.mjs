// Real Chromium integration: two isolated browser profiles share one hosted Armada.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(fn,ms=30000){
 const end=Date.now()+ms;
 while(Date.now()<end){try{const value=await fn();if(value)return value}catch{}await sleep(150)}
 throw Error('Condition timed out');
}

async function openBrowser(label){
 const dir=await mkdtemp(join(tmpdir(),'ashen-'+label+'-'));
 const child=spawn(process.env.CHROME_BIN||'google-chrome',[
  '--headless=new','--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader',
  '--use-angle=swiftshader','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'
 ],{stdio:'ignore'});
 const port=(await wait(()=>readFile(join(dir,'DevToolsActivePort'),'utf8'))).split('\n')[0];
 const page=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 const socket=new WebSocket(page.webSocketDebuggerUrl),pending=new Map(),errors=[];
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})});
 let serial=0;
 socket.addEventListener('message',event=>{
  const message=JSON.parse(event.data);
  if(message.id){const callback=pending.get(message.id);if(callback){pending.delete(message.id);message.error?callback.reject(Error(message.error.message)):callback.resolve(message.result)}}
  else if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text);
 });
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
 const evaluate=async expression=>{const result=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.text);return result.result.value};
 await cdp('Runtime.enable');await cdp('Page.enable');
 return {dir,child,socket,errors,cdp,evaluate,wait:(fn,ms)=>wait(fn,ms),close:async()=>{socket.close();child.kill();await sleep(250);await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}};
}

let server,host,guest,state;
async function launchServer(port='0'){
 server=spawn(process.execPath,['server/local.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:port,ASHEN_MULTIPLAYER:'1',STATE_DIR:state},stdio:['ignore','pipe','inherit']});
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Server not ready')),10000);
  server.stdout.on('data',data=>{const match=String(data).match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0])}});
  server.once('exit',()=>{clearTimeout(timer);reject(Error('Server exited'))});
 });
}
try{
 state=await mkdtemp(join(tmpdir(),'ashen-quick-browser-'));
 const address=await launchServer();
 [host,guest]=await Promise.all([openBrowser('quick-host'),openBrowser('quick-guest')]);
 for(const [browser,width,height] of [[host,844,390],[guest,390,844]]){
  await browser.cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
  await browser.cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
  await browser.cdp('Page.navigate',{url:address+'/'});
  await browser.wait(()=>browser.evaluate("document.querySelector('.launch-row button')&&document.querySelector('#boot-screen').hidden"));
  await browser.evaluate("[...document.querySelectorAll('#choices button')].find(b=>b.textContent==='Armada · Fleet warfare').click()");
  await browser.wait(()=>browser.evaluate("document.readyState==='complete'&&document.querySelector('#quick')&&!document.querySelector('#quick').disabled"));
  await browser.evaluate("document.querySelector('#quick').scrollIntoView({block:'center'})");
  const touch=await browser.evaluate("(()=>{const b=document.querySelector('#quick'),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))}})()");
  assert.ok(touch.hit,'Quick Play is reachable by touch');
  await browser.cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touch.x,y:touch.y}]});
  await sleep(90);await browser.cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await browser.wait(()=>browser.evaluate("document.querySelector('#status').textContent.includes('ALT')&&document.querySelector('#ready-room').hidden"));
 }
 const room=await host.evaluate("document.querySelector('#connection').textContent");
 assert.equal(await guest.evaluate("document.querySelector('#connection').textContent"),room);
 for(const [browser,team] of [[host,'Lantern'],[guest,'Ember']]){
  await browser.wait(()=>browser.evaluate("document.querySelector('#status').textContent.includes('"+team+" fleet')&&document.querySelector('#sector').textContent.includes('2 human pilots / 24 combatants')"));
  const fire=await browser.evaluate("(()=>{const b=[...document.querySelectorAll('[data-key]')].find(b=>b.dataset.key===' '),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))}})()");
  assert.ok(fire.hit,'Fire reachable in quick battle');
  await browser.cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:fire.x,y:fire.y}]});
  await sleep(700);await browser.cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await browser.wait(()=>browser.evaluate("Number(document.querySelector('#fire-shots').textContent)>0"));
 }
 // Let the real combat clock and AI resolve the match. No score/time/damage setters.
 await Promise.all([host,guest].map(browser=>browser.wait(()=>browser.evaluate("!document.querySelector('#battle-debrief').hidden&&document.querySelector('#ready-title').textContent==='Battle complete'"),180000)));
 const score=await host.evaluate("document.querySelector('#end-score').textContent");
 assert.equal(await guest.evaluate("document.querySelector('#end-score').textContent"),score);
 for(const browser of [host,guest]){
  assert.ok(await browser.evaluate("document.querySelector('#end-result').textContent.includes('Practice result')&&document.querySelector('#end-relay').textContent.endsWith(' s')"));
  assert.ok(await browser.evaluate("(()=>{const r=document.querySelector('#ready-room').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})()"));
 }
 await mkdir('qa-output',{recursive:true});
 for(const [browser,label] of [[host,'landscape'],[guest,'portrait']]){
  const screenshot=await browser.cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});assert.ok(screenshot.data.length>20000);
  await writeFile('qa-output/quick-debrief-'+label+'.png',Buffer.from(screenshot.data,'base64'));
 }
 const next=await guest.evaluate("(()=>{const b=document.querySelector('#next-match');b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))}})()");
 assert.ok(next.hit,'Next match reachable after round');
 await guest.cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:next.x,y:next.y}]});
 await sleep(90);await guest.cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await guest.wait(()=>guest.evaluate("document.querySelector('#connection').textContent!=="+JSON.stringify(room)+"&&document.querySelector('#status').textContent.includes('ALT')&&document.querySelector('#ready-room').hidden"));
 assert.deepEqual(host.errors,[]);assert.deepEqual(guest.errors,[]);
 console.log('Normal hangar → Quick Play → same 24-vessel room on both mobile orientations → touch fire → actual round debrief '+score+' → next-match entry passed.');
}finally{
 server?.kill();
 await Promise.all([host?.close(),guest?.close()].filter(Boolean));
 if(state)await rm(state,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
