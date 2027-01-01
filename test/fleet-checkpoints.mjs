import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {roomCheckpoints,tokenDigest} from '../server/fleet-checkpoints.mjs';
import {battleLedger,battleReceipt} from '../server/battle-ledger.mjs';
import {fleetService} from '../server/fleet-rooms.mjs';
import {match,tick} from '../server/fleet-match.mjs';

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function launch(dir){
 const child=spawn(process.execPath,['server/online.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',STATE_DIR:dir},stdio:['ignore','pipe','pipe']});
 let output='';
 const address=await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{child.kill();reject(Error('Host startup timed out: '+output));},10000);
  child.stdout.on('data',data=>{output+=data;const m=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timeout);resolve(m[0]);}});
  child.stderr.on('data',data=>{output+=data;});
  child.once('exit',code=>{clearTimeout(timeout);reject(Error('Host exited '+code+': '+output));});
 });
 return {child,address};
}
async function kill(host){if(host?.child.exitCode===null&&host.child.signalCode===null){const exited=once(host.child,'exit');host.child.kill('SIGKILL');await exited;}}
async function command(host,action,seat={},values={},status=200){
 const res=await fetch(host.address+'/api/fleet?'+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
 const body=await res.json();assert.equal(res.status,status,JSON.stringify(body));return body;
}
test('two pilots recover an advanced authoritative battle after SIGKILL and an acknowledged exit stays revoked',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-checkpoint-'));
 let host;
 t.after(async()=>{await kill(host);await rm(dir,{recursive:true,force:true});});
 host=await launch(dir);
 const owner=await command(host,'create',{}, {name:'Lantern Captain',mode:'armada',front:'4',fleetSize:24});
 const guest=await command(host,'join',{code:owner.code},{name:'Ember Captain'});
 const path=join(dir,'fleet-rooms',owner.code+'.json');
 await command(host,'start',owner);
 await command(host,'order',owner,{order:'siege',resume:1});
 await command(host,'order',guest,{order:'escort',resume:1});
 // Run normal commands until a periodic checkpoint contains real movement.
 let state,checkpoint;
 for(let i=0;i<40;i++){
  state=await command(host,'input',owner,{thrust:1,local:1,fire:1});
  await command(host,'input',guest,{thrust:1,local:1});
  checkpoint=JSON.parse(JSON.parse(await readFile(path,'utf8')).payload);
  if(checkpoint.game.tickId>=15)break;
  await sleep(100);
 }
 assert.ok(checkpoint.game.tickId>=15);
 assert.ok(checkpoint.game.time<120);
 const saved=await readFile(path,'utf8');
 assert.ok(!saved.includes(owner.token)&&!saved.includes(guest.token),'raw bearer must not reach the disk');
 assert.equal(checkpoint.members[0][1].token,tokenDigest(owner.token));
 const roundId=checkpoint.roundId;
 await kill(host);host=await launch(dir);
 const resumed=await command(host,'input',owner);
 assert.equal(resumed.host,owner.id);
 assert.equal(resumed.game.stage,'battle');
 assert.equal(resumed.game.combatants,96);
 assert.equal(resumed.game.pilots,2);
 assert.deepEqual(resumed.game.orders,['siege','escort']);
 assert.ok(resumed.game.tickId>=checkpoint.game.tickId);
 assert.ok(resumed.game.time<=checkpoint.game.time);
 const absent=resumed.game.ships.find(s=>s.id===guest.id);
 assert.equal(absent.relief,true);assert.equal(absent.input,null);
 assert.equal(absent.name,'Ember Captain');
 const guestState=await command(host,'input',guest);
 assert.equal(guestState.game.ships.find(s=>s.id===guest.id).relief,undefined);
 assert.deepEqual(guestState.commanders,[owner.id,guest.id]);
 assert.ok(!JSON.stringify(guestState).includes(tokenDigest(owner.token)));
 await command(host,'leave',guest);
 await kill(host);host=await launch(dir);
 await command(host,'input',guest,{},403);
 state=await command(host,'input',owner);
 assert.equal(state.game.pilots,1);
 assert.equal(state.game.ships.find(s=>s.id===guest.id).bot,true);
 assert.equal(JSON.parse(JSON.parse(await readFile(path,'utf8')).payload).roundId,roundId);
 console.log('Killed/restarted hosted server twice; same round, orders, state and two reserved seats recovered; explicit exit remained revoked.');
});

test('checkpoint recovery rebinds classic relay, discards input, rejects corruption and enforces allocation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-checkpoint-unit-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const g=match(6,'classic','4');g.stage='battle';const s=g.ships[0];s.bot=false;s.input={x:1,fire:true};
 const room={roundId:randomUUID(),game:g,names:g.ships.map(s=>s.name),members:new Map([[0,{token:tokenDigest('example'),seen:1000,lastInput:1000}]])};
 const store=roomCheckpoints(dir);store.save('abcdef',room);
 const [[code,restored]]=store.restore();
 assert.equal(code,'abcdef');assert.equal(restored.game.relay,restored.game.relays[0]);
 assert.equal(restored.game.ships[0].input,null);assert.equal(restored.game.ships[0].relief,true);
 assert.deepEqual(restored.game.ships[0].x,s.x);tick(restored.game,.05);
 assert.throws(()=>fleetService({checkpointDir:dir,combatantBudget:6}),/budget/);
 const path=join(dir,'abcdef.json'),envelope=JSON.parse(await readFile(path,'utf8'));
 await writeFile(path,JSON.stringify({...envelope,payload:envelope.payload+' '}));
 assert.throws(()=>store.restore(),/checksum mismatch/);
});
test('finished checkpoint retains the exact immutable result across recovery',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-checkpoint-receipt-'));let host;
 t.after(async()=>{await kill(host);await rm(dir,{recursive:true,force:true});});
 const g=match(6,'armada');g.stage='finished';g.score=[25,12];const code='abcdef',roundId=randomUUID();
 const receipt=battleReceipt(code,g,roundId,1000);
 roomCheckpoints(join(dir,'fleet-rooms')).save(code,{game:g,roundId,names:g.ships.map(s=>s.name),members:new Map(),receipt});
 await battleLedger(join(dir,'fleet-history')).append(receipt);
 host=await launch(dir);
 let history;
 for(let i=0;i<40;i++){
  history=await (await fetch(host.address+'/api/fleet/history')).json();
  const rooms=await (await fetch(host.address+'/api/fleet')).json();
  if(!rooms.length)break;
  await sleep(50);
 }
 assert.deepEqual(history.rounds,[receipt]);
 assert.deepEqual(await (await fetch(host.address+'/api/fleet')).json(),[]);
});
test('a lease older than 45 seconds cannot be revived by process restart',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-checkpoint-lease-'));let host;
 t.after(async()=>{await kill(host);await rm(dir,{recursive:true,force:true});});
 const g=match(6,'classic');g.stage='battle';g.ships[0].bot=false;g.ships[1].bot=false;
 const code='abcdef',roundId=randomUUID(),now=Date.now();
 roomCheckpoints(join(dir,'fleet-rooms')).save(code,{game:g,roundId,names:g.ships.map(s=>s.name),members:new Map([
  [0,{token:tokenDigest('expired'),seen:now-46000,lastInput:now-46000}],
  [1,{token:tokenDigest('active'),seen:now,lastInput:now}]
 ])});
 host=await launch(dir);
 await command(host,'input',{code,token:'expired'}, {},403);
 const state=await command(host,'input',{code,token:'active'});
 assert.equal(state.host,1);assert.equal(state.game.pilots,1);assert.equal(state.game.ships[0].bot,true);
});

test('Armada shield charge, delay and observed absorption survive checkpoint; older saves migrate empty',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-shield-checkpoint-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const g=match(6,'armada');g.stage='battle';
 Object.assign(g.ships[0],{shield:13,shieldDelay:1.75,shieldHitsTaken:2});
 const legacy=g.ships[1];delete legacy.shield;delete legacy.shieldDelay;delete legacy.shieldHitsTaken;
 const store=roomCheckpoints(dir);
 store.save('abcdef',{game:g,roundId:randomUUID(),names:g.ships.map(s=>s.name),members:new Map()});
 const [[,room]]=store.restore();const [a,b]=room.game.ships;
 assert.equal(a.shield,13);assert.equal(a.shieldDelay,1.75);assert.equal(a.shieldHitsTaken,2);
 assert.equal(b.shield,0);assert.equal(b.shieldDelay,5);assert.equal(b.shieldHitsTaken,0);
});
