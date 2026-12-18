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
 // The clock remains fixed while the simulation catches up; no real-time lease race.
 now+=250;
 let moved=false;
 for(let i=0;i<30&&!moved;i++){
  await new Promise(r=>setTimeout(r,30));
  state=await refreshOthers();
  ship=state.game.ships.find(s=>s.id===owner.id);
  moved=mode==='classic'?ship.x>original.x+0.1:Math.hypot(ship.x-original.x,ship.y-original.y,(ship.z??0)-(original.z??0))>0.1;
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
 assert.deepEqual([reclaimed.x,reclaimed.y,reclaimed.z],[ship.x,ship.y,ship.z],'reclaim must not respawn or teleport');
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
