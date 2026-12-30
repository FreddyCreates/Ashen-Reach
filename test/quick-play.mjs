import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fleetService} from '../server/fleet-rooms.mjs';
import {roomCheckpoints} from '../server/fleet-checkpoints.mjs';
import {match,tick} from '../server/fleet-match.mjs';
import {localArmada} from '../dist/local-armada.mjs';

const setup=async(t,options={})=>{
 const server=createServer(fleetService(options));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/api/fleet';
 return {
  list:()=>fetch(url).then(r=>r.json()),
  async post(action,seat={},values={},status=200){
   const res=await fetch(url+'?'+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
   const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));return data;
  }
 };
};

test('Quick Play immediately launches a separate balanced public AI match and joins the same simulation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-quick-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const api=await setup(t,{checkpointDir:dir,clock:()=>1000});
 const manual=await api.post('create',{},{mode:'armada',fleetSize:24});await api.post('start',manual);
 const a=await api.post('quick',{},{hull:2,name:'Flight A',mode:'classic',front:'max',theater:2,faction:'ember'});
 const [b,c]=await Promise.all([api.post('quick',{},{name:'Flight B'}),api.post('quick',{},{name:'Flight C'})]);
 assert.equal(a.code,b.code);assert.equal(b.code,c.code);assert.notEqual(a.code,manual.code);
 assert.equal(new Set([a.id,b.id,c.id]).size,3);
 const game=(await api.post('input',a,{deaths:999,relaySeconds:999,weaponHits:999})).game;
 assert.equal(game.stage,'battle');assert.equal(game.mode,'armada');assert.equal(game.queue,'quick');
 assert.equal(game.combatants,24);assert.equal(game.theater,null);assert.equal(game.sectors,1);
 assert.deepEqual(game.factionPilots,[2,1]);assert.equal(game.ships.find(s=>s.id===a.id).hull,2);
 const ship=game.ships.find(s=>s.id===a.id);
 assert.equal(ship.deaths,0);assert.equal(ship.relaySeconds,0);assert.equal(ship.weaponHits,0);
 const list=await api.list();assert.equal(list.find(r=>r.code===a.code).capacity,24);assert.equal(list.find(r=>r.code===manual.code).queue,'custom');
 const restores=roomCheckpoints(dir).restore();assert.equal(restores.find(([id])=>id===a.code)[1].queue,'quick');
 // Explicit invited joins preserve their selected faction; quick never expands its room.
 for(let i=3;i<24;i++)assert.equal((await api.post('quick')).code,a.code);
 const another=await api.post('quick');assert.notEqual(another.code,a.code);
 assert.equal((await api.post('join',{code:a.code},{},409)).error,'Room full');
});

test('relay scoreboard records only real uncontested occupation and hostile fighter loss',()=>{
 const game=match(6,'armada');game.stage='battle';const [pilot,foe]=game.ships;
 for(const s of game.ships){s.bot=false;s.input=null;if(s.id>1)s.hp=0;}
 Object.assign(pilot,{x:480,y:270,z:0});Object.assign(foe,{x:760,y:270,z:0});
 for(let i=0;i<10;i++)tick(game,.05);
 assert.deepEqual(game.relay.occupants,[1,0]);assert.ok(Math.abs(pilot.relaySeconds-.5)<1e-8);
 Object.assign(foe,{x:481,y:270,z:0});
 tick(game,.05);assert.deepEqual(game.relay.occupants,[1,1]);assert.ok(Math.abs(pilot.relaySeconds-.5)<1e-8);
 assert.equal(foe.relaySeconds,0);
 // Use the actual manual fire path to destroy a depleted hostile ship.
 Object.assign(pilot,{x:150,y:155,z:0,angle:0,cool:0,input:{fire:true}});
 Object.assign(foe,{x:350,y:155,z:0,hp:10,shield:0,shieldDelay:5});
 for(let i=0;i<10;i++)tick(game,.05);
 assert.equal(foe.hp,0);assert.equal(foe.deaths,1);assert.equal(pilot.kills,1);
 pilot.input=null;for(let i=0;i<81;i++)tick(game,.05);
 assert.equal(foe.deaths,1);assert.ok(foe.hp>0);
});

test('normal local solo round completes and rematch resets round statistics',()=>{
 const local=localArmada({fleetSize:24,hull:1});let r=local.command('start',{},0);
 for(let t=50;t<=122000&&r.game.stage==='battle';t+=50)r=local.command('input',{local:1,thrust:1,fire:true},t);
 assert.equal(r.game.stage,'finished');const me=r.game.ships[0];assert.ok(me.weaponShots>0);assert.ok(me.relaySeconds>=0&&me.deaths>=0);
 r=local.command('start',{},123000);assert.equal(r.game.stage,'battle');
 assert.equal(r.game.ships[0].deaths,0);assert.equal(r.game.ships[0].relaySeconds,0);assert.equal(r.game.ships[0].weaponShots,0);
});

test('deployment entry serves /play and declares persistent mode from actual online process',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ashen-online-entry-'));
 const child=spawn(process.execPath,['server/online.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',STATE_DIR:dir,FLEET_COMBATANT_BUDGET:'288'},stdio:['ignore','pipe','pipe']});
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}await rm(dir,{recursive:true,force:true});});
 const base=await new Promise((resolve,reject)=>{let output='';const timeout=setTimeout(()=>reject(Error('Online entry failed: '+output)),10000);child.stdout.on('data',b=>{output+=b;const m=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timeout);resolve(m[0]);}});child.stderr.on('data',b=>{output+=b});child.once('exit',code=>{clearTimeout(timeout);reject(Error('Online process exit '+code+': '+output));});});
 const health=await (await fetch(base+'/api/health')).json();assert.deepEqual(health,{game:'Ashen Reach',mode:'persistent',campaign:true,combatantBudget:288});
 const page=await fetch(base+'/play');assert.equal(page.status,200);assert.match(await page.text(),/id="quick"/);
 const response=await fetch(base+'/api/fleet?action=quick',{method:'POST'});assert.equal(response.status,200);
 const seat=await response.json();assert.equal((await (await fetch(base+'/api/fleet')).json())[0].code,seat.code);
});
