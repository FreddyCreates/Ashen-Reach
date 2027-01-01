import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fleetService } from '../server/fleet-rooms.mjs';

test('invited pilot retains their seat, host command transfers on exit, remotes never receive tokens', async (t) => {
  const server = createServer(fleetService());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/fleet';
  async function command(action, room = '', token = '') {
    const r = await fetch(base + '?' + new URLSearchParams({ action, room }), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token }
    });
    return { status: r.status, data: await r.json() };
  }
  const owner = (await command('create')).data;
  const guest = (await command('join', owner.code)).data;
  assert.notEqual(owner.id, guest.id);
  assert.equal((await command('start', owner.code, guest.token)).status, 403);
  assert.equal((await command('start', owner.code, 'invalid')).status, 403);
  const round = (await command('start', owner.code, owner.token)).data;
  assert.equal(round.game.stage, 'battle');
  assert.equal(round.game.ships.filter((s) => s.bot).length, 4);
  assert.equal(JSON.stringify(round).includes(owner.token), false);
  await command('leave', owner.code, owner.token);
  const resumed = (await command('input', owner.code, guest.token)).data;
  assert.equal(resumed.host, guest.id);
  assert.ok(resumed.game.ships[owner.id].bot);
});

test('a late pilot takes the active ship and can refit only on a new launch', async (t) => {
  const server = createServer(fleetService());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/fleet?';
  async function post(action, seat = {}, values = {}) {
    const response = await fetch(url + new URLSearchParams({action, room: seat.code || '', ...values}), {
      method: 'POST', headers: {Authorization: 'Bearer ' + (seat.token || '')}
    });
    assert.equal(response.status, 200);
    return response.json();
  }
  const host = await post('create');
  await post('start', host);
  const guest = await post('join', {code: host.code}, {hull: 2});
  const current = (await post('input', guest)).game.ships[guest.id];
  assert.equal(current.hull, 1);
  assert.equal(current.hp, 150);
  assert.equal(current.nextHull, 2);
  await post('leave', guest);
  const returned = (await post('input', host)).game.ships[guest.id];
  assert.equal(returned.hull, 1);
  assert.equal(returned.nextHull, undefined);
});

test('host-selected armada is server simulated and survives battle launch',async t=>{
 const server=createServer(fleetService());await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/api/fleet?';
 async function post(action,seat={},values={}){const r=await fetch(url+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});assert.equal(r.status,200);return r.json()}
 const host=await post('create',{}, {fleetSize:24});const round=await post('start',host);assert.equal(round.game.fleetSize,24);assert.equal(round.game.combatants,24);assert.equal(round.game.ships.filter(s=>s.bot).length,23);
});

test('each faction commander issues orders and authority transfers within that faction',async t=>{
 const server=createServer(fleetService());await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/api/fleet?';
 async function post(action,seat={},values={},status=200){const r=await fetch(url+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});assert.equal(r.status,status);return r.json()}
 const lantern=await post('create',{}, {fleetSize:6,mode:'armada'});
 const ember=await post('join',{code:lantern.code});
 const lanternWing=await post('join',{code:lantern.code});
 await post('start',lantern);
 let state=await post('order',ember,{order:'siege'});
 assert.deepEqual(state.commanders,[lantern.id,ember.id]);
 assert.deepEqual(state.game.orders,['balanced','siege']);
 await post('order',lanternWing,{order:'escort'},403);
 await post('leave',lantern);
 state=await post('order',lanternWing,{order:'escort'});
 assert.deepEqual(state.commanders,[lanternWing.id,ember.id]);
 assert.deepEqual(state.game.orders,['escort','siege']);
});

for(const mode of ['classic','armada'])test(mode+' AI relief keeps a live vessel reserved, restores manual flight and expires its old token',async t=>{
 let now=1000;
 const server=createServer(fleetService({clock:()=>now}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/api/fleet?';
 async function post(action,seat={},values={},status=200){
  const r=await fetch(url+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
  assert.equal(r.status,status);
  return r.json();
 }
 const owner=await post('create',{}, {mode,name:'Relief Captain'});
 const enemy=await post('join',{code:owner.code});
 const wing=await post('join',{code:owner.code});
 await post('start',owner);
 const launch=await post('input',owner,{x:-1,thrust:-1});
 const original=launch.game.ships.find(s=>s.id===owner.id);
 async function refreshOthers(){
  await post('input',enemy);
  return post('input',wing);
 }
 now+=750;
 let state=await refreshOthers();
 assert.equal(state.game.reliefPilots,0,'750 ms is still inside the heartbeat');
 now+=1;
 state=await refreshOthers();
 let ship=state.game.ships.find(s=>s.id===owner.id);
 assert.equal(ship.relief,true);
 assert.equal(ship.bot,false,'relief does not expose the reserved vessel to join');
 assert.equal(ship.input,null,'AI must never reuse a departed player’s thrust or fire');
 assert.equal(state.game.pilots,3);
 assert.equal(state.game.reliefPilots,1);
 assert.deepEqual(state.commanders,[wing.id,enemy.id]);
 if(mode==='armada'){
  await post('order',owner,{order:'siege'},403);
  state=await post('order',wing,{order:'capture'});
  assert.equal(state.game.orders[0],'capture');
  assert.equal(state.game.reliefPilots,1,'orders cannot restore pilot control');
 }
 // Step the injected clock until a real tick demonstrates relief flight.
 // A pending pre-relief tick may first apply the captain's reverse thrust,
 // so one 250 ms window can exactly cancel it rather than move past launch.
 let moved=false;
 for(let i=0;i<12&&!moved;i++){
  now+=250;
  await new Promise(r=>setTimeout(r,65));
  state=await refreshOthers();
  ship=state.game.ships.find(s=>s.id===owner.id);
  moved=mode==='classic'?ship.x>original.x+0.1:ship.role==='capture'&&Math.hypot(ship.x-original.x,ship.y-original.y,(ship.z??0)-(original.z??0))>0.1;
 }
 assert.ok(moved,'server tick actually flies the reserved vessel under AI');
 if(mode==='armada')assert.equal(ship.role,'capture');
 const entrant=await post('join',{code:owner.code});
 assert.notEqual(entrant.id,owner.id);
 const resumed=await post('input',owner,{x:1,thrust:1,fire:1});
 const reclaimed=resumed.game.ships.find(s=>s.id===owner.id);
 assert.equal(reclaimed.name,'Relief Captain');
 assert.equal(reclaimed.bot,false);
 assert.equal(reclaimed.relief,undefined);
 assert.equal(reclaimed.role,undefined);
 assert.equal(reclaimed.input.x,1);
 assert.equal(reclaimed.input.fire,true);
 assert.deepEqual(resumed.commanders,[owner.id,enemy.id]);
 assert.equal(resumed.game.reliefPilots,0);
 assert.equal(reclaimed.hp,ship.hp);
 // The fixed-clock reaper may execute its pending simulation ticks between
 // the observation and reclaim HTTP requests. Bound any intervening travel
 // by the actual elapsed simulation time, and reject a reset to launch.
 const advanced=Math.max(0,state.game.time-resumed.game.time);
 assert.ok(Math.hypot(reclaimed.x-ship.x,reclaimed.y-ship.y,(reclaimed.z??0)-(ship.z??0))<=165*advanced+1e-6,'reclaim must not teleport');
 assert.ok(Math.hypot(reclaimed.x-original.x,reclaimed.y-original.y,(reclaimed.z??0)-(original.z??0))>.1,'reclaim must not respawn');
 if(mode==='armada'){
  now+=751;
  await refreshOthers();
  // A real menu action can reclaim and command atomically. Plain orders
  // cannot, and a subordinate cannot overrule a present commander.
  await post('order',owner,{order:'siege'},403);
  const commanded=await post('order',owner,{order:'siege',resume:1});
  assert.equal(commanded.game.orders[0],'siege');
  assert.equal(commanded.game.ships.find(s=>s.id===owner.id).relief,undefined);
  await post('order',wing,{order:'escort',resume:1},403);
  assert.equal((await refreshOthers()).game.orders[0],'siege');
 }
 // Authenticated polling maintains the room but not the abandoned seat. This
 // also checks expiry before authorization, even between server ticks.
 now+=44000;
 await refreshOthers();
 now+=1001;
 await post('input',owner,{},403);
 state=await refreshOthers();
 assert.equal(state.game.ships.find(s=>s.id===owner.id).bot,true);
 assert.equal(state.game.ships.find(s=>s.id===owner.id).relief,undefined);
 assert.equal(state.game.pilots,2);
 const replacement=await post('join',{code:owner.code});
 assert.equal(replacement.id,owner.id);
 await post('input',owner,{},403);
});

test('AI-filled multi-sector hosts share front overview and cannot be resized by a joiner',async t=>{
 const server=createServer(fleetService({clock:()=>1000}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/api/fleet';
 async function post(action,seat={},values={}){
  const r=await fetch(url+'?'+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
  assert.equal(r.status,200);return r.json();
 }
 const host=await post('create',{}, {fleetSize:24,mode:'armada',front:'4'});
 const guest=await post('join',{code:host.code},{fleetSize:6,front:'max'});
 const listed=await (await fetch(url)).json();
 assert.equal(listed[0].combatants,96);assert.equal(listed[0].sectors,4);
 const launched=await post('start',host);
 const observed=await post('input',guest);
 assert.equal(launched.game.combatants,96);assert.equal(launched.game.pilots,2);
 assert.equal(launched.game.front.length,4);assert.deepEqual(launched.game.front,observed.game.front);
 assert.equal(launched.game.front.reduce((n,r)=>n+r[3]+r[4],0),96);
 assert.ok(launched.game.ships.length<=48);
 assert.equal(launched.game.sectors,4);
 assert.equal(observed.game.capitals.length,2);
});

test('host allocation budget bounds both initial fronts and join-driven growth',async t=>{
 const server=createServer(fleetService({clock:()=>1000,combatantBudget:102}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/api/fleet';
 async function post(action,seat={},values={},status=200){
  const r=await fetch(url+'?'+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
  assert.equal(r.status,status);return r.json();
 }
 await post('create',{}, {fleetSize:24,front:'max'},503);
 const large=await post('create',{}, {fleetSize:24,front:'4'});
 const small=await post('create',{}, {fleetSize:6});
 const pilots=[small];
 for(let i=1;i<6;i++)pilots.push(await post('join',{code:small.code}));
 await post('join',{code:small.code},{},503);
 await post('create',{}, {fleetSize:6},503);
 assert.equal((await (await fetch(url)).json()).reduce((sum,r)=>sum+r.combatants,0),102);
 await post('leave',large);
 // Capacity returns when the empty room has been swept, not before.
 for(let i=0;i<25;i++){
  if((await (await fetch(url)).json()).length===1)break;
  await new Promise(r=>setTimeout(r,20));
 }
 const entrant=await post('join',{code:small.code});
 assert.equal(entrant.id,6);
 assert.equal((await post('input',small)).game.combatants,12);
});

test('grand front admits humans into distant live AI seats without teleport or new sectors',async t=>{
 const server=createServer(fleetService({clock:()=>1000}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port+'/api/fleet';
 async function post(action,seat={},values={},status=200){
  const r=await fetch(url+'?'+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
  assert.equal(r.status,status);return r.json();
 }
 await post('create',{}, {fleetSize:24,front:'max',deploySector:85},400);
 assert.equal((await (await fetch(url)).json()).length,0);
 const host=await post('create',{}, {fleetSize:24,mode:'armada',front:'max',deploySector:84});
 const started=await post('start',host);
 assert.equal(started.game.combatants,2000);
 assert.equal(started.game.sectors,84);
 assert.equal(started.game.sector,83);
 assert.equal(started.game.front.reduce((n,r)=>n+r[3]+r[4],0),2000);
 const pilot=started.game.ships.find(s=>s.id===host.id);
 assert.equal(pilot.homeSector,83);
 await post('join',{code:host.code},{deploySector:'1.5'},400);
 await post('join',{code:host.code},{deploySector:85},400);
 const guest=await post('join',{code:host.code},{deploySector:40});
 const view=await post('input',guest);
 assert.equal(view.game.sector,39);
 assert.equal(view.game.ships.find(s=>s.id===guest.id).homeSector,39);
 assert.equal(view.game.combatants,2000);
 assert.equal(view.game.pilots,2);
 assert.ok(view.game.ships.length<=48);
 assert.deepEqual(view.game.front,started.game.front);
});

test('friends can choose the same or opposing faction without silent reassignment',async t=>{
  const server=createServer(fleetService({clock:()=>100000}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+'/api/fleet';
  async function post(action,seat={},values={}){
    const r=await fetch(url+'?'+new URLSearchParams({action,room:seat.code||'',...values}),{
      method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}
    });
    return {status:r.status,data:await r.json()};
  }
  assert.equal((await post('create',{}, {faction:'bogus'})).status,400);
  assert.deepEqual(await (await fetch(url)).json(),[]);
  const leader=(await post('create',{}, {faction:'lantern',fleetSize:'6',mode:'armada'})).data;
  const ally=(await post('join',leader,{faction:'lantern'})).data;
  const enemy=(await post('join',leader,{faction:'ember',deploySector:'1'})).data;
  assert.equal(new Set([leader.id,ally.id,enemy.id]).size,3);
  assert.equal((await post('join',leader,{faction:'bogus'})).status,400);
  for(const [seat,team] of [[leader,0],[ally,0],[enemy,1]]){
    const {data:{game,host}}=await post('input',seat);
    assert.equal(host,leader.id);
    assert.deepEqual(game.factionPilots,[2,1]);
    assert.equal(game.ships.find(s=>s.id===seat.id).team,team);
    assert.equal(JSON.stringify(game).includes(seat.token),false);
  }
  const wing=(await post('join',leader,{faction:'lantern'})).data;
  const full=await post('join',leader,{faction:'lantern'});
  assert.equal(full.status,409);
  assert.match(full.data.error,/No Lantern AI vessel available/);
  assert.deepEqual((await post('input',leader)).data.game.factionPilots,[3,1]);
  const auto=(await post('join',leader)).data;
  assert.equal((await post('input',auto)).data.game.ships.find(s=>s.id===auto.id).team,1);
  assert.equal((await post('start',ally)).status,403);
  assert.equal((await post('start',leader)).data.game.stage,'battle');
  assert.equal((await post('leave',wing)).status,200);
  const late=(await post('join',leader,{faction:'lantern',deploySector:'1'})).data;
  assert.equal(late.id,wing.id);
  const round=(await post('input',late)).data.game;
  assert.equal(round.stage,'battle');
  assert.equal(round.ships.find(s=>s.id===late.id).team,0);
  assert.deepEqual(round.factionPilots,[3,2]);
});

test('room fire telemetry is emitted by the simulation and visible consistently to both seats',async t=>{
  const server=createServer(fleetService());
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+'/api/fleet?';
  async function post(action,seat={},values={}){
    const r=await fetch(url+new URLSearchParams({action,room:seat.code||'',...values}),{method:'POST',headers:{Authorization:'Bearer '+(seat.token||'')}});
    assert.equal(r.status,200);return r.json();
  }
  const owner=await post('create',{}, {mode:'armada',fleetSize:'6',faction:'lantern'});
  const guest=await post('join',owner,{faction:'ember'});
  const initial=await post('start',owner);
  const vessel=r=>r.game.ships.find(s=>s.id===owner.id);
  assert.equal(vessel(initial).weaponShots,0);
  assert.equal(vessel(initial).shield,30);assert.equal(vessel(initial).shieldDelay,0);
  let fired;
  // Untrusted telemetry/aim fields are ignored: only the existing fire input
  // can discharge the weapon when its server-owned cooldown permits.
  for(let i=0;i<30;i++){
    const r=await post('input',owner,{fire:'1',weaponShots:'999',weaponHits:'999',shield:'999',shieldDelay:'-99',shieldHitsTaken:'999',target:String(guest.id)});
    if(vessel(r).weaponShots>0){fired=r;break;}
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(fired,'authoritative input actually fired a bolt');
  assert.equal(vessel(fired).weaponShots,1);
  assert.equal(vessel(fired).weaponHits,0);
  await post('input',owner,{fire:'0'});
  const view=await post('input',guest);
  assert.equal(vessel(view).weaponShots,1);
  assert.equal(vessel(view).weaponHits,0);
  assert.equal(vessel(view).shield,30);assert.equal(vessel(view).shieldDelay,0);assert.equal(vessel(view).shieldHitsTaken,0);
});
