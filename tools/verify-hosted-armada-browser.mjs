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
 return {dir,child,socket,errors,cdp,evaluate,wait:fn=>wait(fn),close:async()=>{socket.close();child.kill();await sleep(250);await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})}};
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
 state=await mkdtemp(join(tmpdir(),'ashen-hosted-state-'));
 const address=await launchServer();
 [host,guest]=await Promise.all([openBrowser('host'),openBrowser('guest')]);
 for(const browser of [host,guest]){
  await browser.cdp('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  await browser.cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
 }
 // Host enters through the shipped game, not a test-only room endpoint.
 await host.cdp('Page.navigate',{url:address+'/'});
 await host.wait(()=>host.evaluate("document.querySelector('.launch-row button')&&document.querySelector('#boot-screen').hidden"));
 await host.evaluate("document.querySelector('.launch-row button').click()");
 await host.wait(()=>host.evaluate("!document.querySelector('.launch-row button')"));
 await host.evaluate("document.querySelector('#menu').click()");
 await host.wait(()=>host.evaluate("[...document.querySelectorAll('#choices button')].some(b=>b.textContent==='Armada · Fleet warfare')"));
 await host.evaluate("[...document.querySelectorAll('#choices button')].find(b=>b.textContent==='Armada · Fleet warfare').click()");
 await host.wait(()=>host.evaluate("document.readyState==='complete'&&!!document.querySelector('#create')"));
 await host.evaluate("document.querySelector('#theater').value='';document.querySelector('#faction').value='lantern';document.querySelector('#name').value='Lantern Host';document.querySelector('#fleet-size').value='24';document.querySelector('#front-size').value='4';document.querySelector('#create').click()");
 await host.wait(()=>host.evaluate("!document.querySelector('#match').hidden&&!document.querySelector('#start').hidden"));
 const room=(await host.evaluate("document.querySelector('#connection').textContent")).replace('Room ','');
 assert.match(room,/^[0-9a-f]{6}$/);
 const checkpointPath=join(state,'fleet-rooms',room+'.json');
 const readCheckpoint=async()=>JSON.parse(JSON.parse(await readFile(checkpointPath,'utf8')).payload);

 // A friend can join from the regular lobby with a pasted uppercase code.
 const invite=await host.evaluate("document.querySelector('#invite-url').value");
 assert.equal(invite,address+'/fleet.html?room='+room);
 assert.equal(await host.evaluate("document.querySelector('#ready-code').textContent"),room.toUpperCase());
 await guest.cdp('Page.navigate',{url:address+'/fleet.html'});
 await guest.wait(()=>guest.evaluate("document.readyState==='complete'&&!!document.querySelector('#join-code')"));
 await guest.evaluate("document.querySelector('#name').value='Lantern Friend';document.querySelector('#faction').value='lantern';document.querySelector('#room-code').value="+JSON.stringify(room.toUpperCase())+";document.querySelector('#join-code').click()");
 for(const browser of [host,guest]){
  await browser.wait(()=>browser.evaluate("!document.querySelector('#ready-room').hidden&&document.querySelector('#ready-pilots').textContent.includes('2 Lantern / 0 Ember')&&document.querySelector('#ready-faction').textContent==='You · Lantern'"));
  assert.ok(await browser.evaluate("(()=>{const r=document.querySelector('#ready-room').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})()"),'Ready room fits the mobile landscape viewport');
 }
 assert.ok(await guest.evaluate("document.querySelector('#start').hidden&&document.querySelector('#ready-status').textContent.includes('Waiting')"));
 await mkdir('qa-output',{recursive:true});
 const ready=await host.cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 assert.ok(ready.data.length>20000);
 await writeFile('qa-output/armada-friends-ready.png',Buffer.from(ready.data,'base64'));
 await host.evaluate("document.querySelector('#start').click()");
 for(const browser of [host,guest]){
  await browser.wait(()=>browser.evaluate("document.querySelector('#ready-room').hidden&&document.querySelector('#status').textContent.includes('Lantern fleet')&&document.querySelector('#status').textContent.includes('ALT')&&document.querySelector('#sector').textContent.includes('2 human pilots / 96 combatants')"));
  assert.ok(await browser.evaluate("document.querySelector('.viewport').getBoundingClientRect().height>=innerHeight*.95"));
  assert.ok(await browser.evaluate("(()=>{const g=document.querySelector('#shield-gauge');return g.getBoundingClientRect().width>0&&[30,42,50].includes(g.max)&&g.value>=0&&g.value<=g.max&&document.querySelector('#shield-status').textContent.includes('Shield ')})()"),'Both seats receive live shield telemetry');
 }
 await guest.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW'});
 await guest.wait(()=>guest.evaluate("Number(document.querySelector('#status').textContent.match(/SPD (\\d+)/)?.[1])>3"));
 // The approaching allied pilot must see the real projected lead cue.
 await guest.wait(()=>guest.evaluate("!document.querySelector('#lead-marker').hidden&&!document.querySelector('#fire-markers').hidden"));
 await guest.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW'});
 await guest.wait(()=>guest.evaluate("!document.querySelector('#fire-control').hidden&&document.querySelector('#fire-ready').dataset.ready==='true'"));
 const initialShots=await guest.evaluate("Number(document.querySelector('#fire-shots').textContent)");
 await guest.evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:' '}))");
 await guest.wait(()=>guest.evaluate("Number(document.querySelector('#fire-shots').textContent)>"+initialShots));
 await guest.evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{key:' '}))");
 console.log('Hosted allied pilot fired a server-owned projectile. Shield HUD: '+await guest.evaluate("document.querySelector('#shield-status').textContent"));

 await guest.evaluate("document.querySelector('#pause-menu').click();document.querySelector('#leave').click()");
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('1 human pilots')"));
 await guest.wait(()=>guest.evaluate("!document.querySelector('#lobby').hidden"));
 // The same public invitation supports a friend who wants the opposing fleet.
 await guest.cdp('Page.navigate',{url:invite});
 await guest.wait(()=>guest.evaluate("document.readyState==='complete'&&document.querySelector('#create').textContent.includes('Join invited')"));
 await guest.evaluate("document.querySelector('#name').value='Ember Wing';document.querySelector('#faction').value='ember';document.querySelector('#create').click()");
 await guest.wait(()=>guest.evaluate("document.querySelector('#status').textContent.includes('Ember fleet')&&document.querySelector('#status').textContent.includes('ALT')"));
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('2 human pilots')&&document.querySelector('#status').textContent.includes('Lantern fleet')"));
 console.log('Normal entry → hosted ready room → uppercase code join as allies → live co-op flight → leave → invite-link join as opposing pilot passed.');
 // A host order must cross the HTTP authority boundary and appear in the guest client.
 await host.evaluate("document.querySelector('#pause-menu').click();document.querySelector('[data-order=siege]').click()");
 await host.wait(()=>host.evaluate("document.querySelector('#order-status').textContent.includes('Lantern order: siege')"));
 await guest.wait(()=>guest.evaluate("document.querySelector('#order-status').textContent.includes('Lantern order: siege')"));
 await host.evaluate("document.querySelector('#close-menu').click()");

 // The first pilot on the opposing faction commands that AI wing independently.
 await guest.evaluate("document.querySelector('#pause-menu').click();document.querySelector('[data-order=escort]').click()");
 await guest.wait(()=>guest.evaluate("document.querySelector('#order-status').textContent.includes('Ember order: escort')"));
 await host.wait(()=>host.evaluate("document.querySelector('#order-status').textContent.includes('Ember order: escort')"));
 await guest.evaluate("document.querySelector('#close-menu').click()");

 // The guest flies their own server-owned vessel while both clients remain connected.
 await guest.evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'w'}))");
 await guest.wait(()=>guest.evaluate("Number(document.querySelector('#status').textContent.match(/SPD (\\d+)/)?.[1])>3"));
 await guest.evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{key:'w'}))");
 // The on-screen roster is a bounded nearby-ship view, not a global list.
 // At 96 combatants an opposing pilot may legitimately be out of range.
 const hostId=await host.evaluate("JSON.parse(sessionStorage.getItem('fleet-seat')).id");
 const guestId=await guest.evaluate("JSON.parse(sessionStorage.getItem('fleet-seat')).id");
 assert.match(await host.evaluate("document.querySelector('#roster').textContent"),/Lantern Host \[you\]/);
 assert.match(await guest.evaluate("document.querySelector('#roster').textContent"),/Ember Wing \[you\]/);
 await wait(async()=>{const c=await readCheckpoint();return c.game.ships[hostId].name==='Lantern Host'&&c.game.ships[guestId].name==='Ember Wing'&&!c.game.ships[hostId].bot&&!c.game.ships[guestId].bot});
 // Block only this browser's room transport, not the host or the renderer.
 // Verify relief on the authoritative reserved vessel, even if it leaves the
 // host's bounded rendering radius. The other browser must still see two seats.
 await guest.cdp('Network.enable');
 await guest.cdp('Network.setBlockedURLs',{urls:['*/api/fleet?*']});
 await wait(async()=>{const c=await readCheckpoint();const ship=c.game.ships[guestId];return ship.name==='Ember Wing'&&!ship.bot&&ship.relief===true});
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('2 human pilots')&&document.querySelector('#sector').textContent.includes('in AI relief')"));
 await guest.wait(()=>guest.evaluate("document.querySelector('#connection').textContent.includes('reconnecting')"));
 await guest.cdp('Network.setBlockedURLs',{urls:[]});
 await guest.wait(()=>guest.evaluate("document.querySelector('#connection').textContent.startsWith('Room ')&&!document.querySelector('#connection').textContent.includes('reconnecting')&&document.querySelector('#roster').textContent.includes('Ember Wing [you]')"));
 assert.equal(await guest.evaluate("JSON.parse(sessionStorage.getItem('fleet-seat')).id"),guestId);
 await wait(async()=>{const c=await readCheckpoint();const ship=c.game.ships[guestId];return ship.name==='Ember Wing'&&!ship.bot&&!ship.relief});
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('2 human pilots')"));

 // Kill the real authoritative host after a periodic checkpoint; reconnect the
 // same two live pages without refreshing, rejoining, or resetting the round.
 const before=await wait(async()=>{const c=await readCheckpoint();return c.game.stage==='battle'&&c.game.tickId>=20&&c.game.time<119?c:null});
 const exited=once(server,'exit');
 server.kill('SIGKILL');await exited;
 await Promise.all([host,guest].map(browser=>browser.wait(()=>browser.evaluate("document.querySelector('#connection').textContent.includes('reconnecting')"))));
 assert.equal(await launchServer(new URL(address).port),address);
 for(const [browser,id] of [[host,hostId],[guest,guestId]]){
  await browser.wait(()=>browser.evaluate("document.querySelector('#connection').textContent==='Room "+room+"'&&document.querySelector('#sector').textContent.includes('2 human pilots / 96 combatants')&&document.querySelector('#order-status').textContent.includes('Lantern order: siege')&&document.querySelector('#order-status').textContent.includes('Ember order: escort')&&Number(document.querySelector('#clock').textContent.match(/\\d+/)?.[0])<="+Math.ceil(before.game.time)));
  assert.equal(await browser.evaluate("JSON.parse(sessionStorage.getItem('fleet-seat')).id"),id);
 }
 const after=await readCheckpoint();
 assert.equal(after.roundId,before.roundId);
 assert.ok(after.game.tickId>=before.game.tickId);
 console.log('SIGKILL restart: both live browser pages reclaimed the same reserved ships and round; retained orders and advanced match clock.');
 await mkdir('qa-output',{recursive:true});
 for(const [label,browser] of [['host',host],['guest',guest]]){
  const capture=await browser.cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  assert.ok(capture.data.length>20000,'Hosted '+label+' screenshot unexpectedly small');
  await writeFile('qa-output/armada-hosted-'+label+'.png',Buffer.from(capture.data,'base64'));
 }
 await guest.evaluate("document.querySelector('#pause-menu').click();document.querySelector('#leave').click()");
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('1 human pilots')"));
 await guest.wait(()=>guest.evaluate("!document.querySelector('#lobby').hidden"));
 await guest.evaluate("document.querySelector('#deploy-sector').value='4';document.querySelector('#create').click()");
 await guest.wait(()=>guest.evaluate("document.querySelector('#sector').textContent.includes('Sector 4/4')&&document.querySelector('#sector').textContent.includes('2 human pilots / 96 combatants')"));
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('2 human pilots / 96 combatants')"));
 await guest.evaluate("document.querySelector('#pause-menu').click();document.querySelector('#leave').click()");
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('1 human pilots')"));
 // Navigate physically across a seam using the actual tactical-map controls.
 await host.evaluate("document.querySelector('#pause-menu').click();document.querySelector('#switch').click()");
 await host.wait(()=>host.evaluate("document.querySelector('#flight').hidden&&!document.querySelector('#front-command').hidden&&document.querySelector('#front-target').options.length===5&&document.querySelector('#front-summary').textContent.includes('Relays')"));
 await host.evaluate("document.querySelector('#front-target').value='1';document.querySelector('#front-target').dispatchEvent(new Event('change'));document.querySelector('#close-menu').click()");
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('Target S2')"));
 await host.evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'s'}))");
 await host.wait(()=>host.evaluate("document.querySelector('#sector').textContent.includes('Sector 2/4')"));
 await host.evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{key:'s'}))");
 const frontCapture=await host.cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 assert.ok(frontCapture.data.length>20000);
 await writeFile('qa-output/armada-front-crossing.png',Buffer.from(frontCapture.data,'base64'));
 assert.deepEqual(host.errors,[]);assert.deepEqual(guest.errors,[]);
 console.log('Two isolated Chromium clients joined a 96-combatant, four-sector Armada, synchronized orders, flew, entered AI relief, reclaimed the same seat and disconnected cleanly; guest rejoined in sector 4; host selected relay 2 and crossed the sector seam in continuous flight');
}finally{
 server?.kill();
 await Promise.all([host?.close(),guest?.close()].filter(Boolean));
 if(state)await rm(state,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
