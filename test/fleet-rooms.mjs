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
