import test from 'node:test';
import assert from 'node:assert/strict';
import {localArmada} from '../dist/local-armada.mjs';
test('solo uses actual Armada simulation and pilot commands',()=>{const a=localArmada();let r=a.command('start',{},0);assert.equal(r.game.combatants,24);assert.equal(r.game.stage,'battle');for(let t=50;t<=1000;t+=50)r=a.command('input',{lift:1},t);assert.ok(r.game.ships[0].z>3);r=a.command('order',{order:'siege'},1000);assert.equal(r.game.orders[0],'siege');assert.equal(r.game.capitals.length,2);});

test('solo captain can actually fly from one AI-populated sector into another',()=>{
 const a=localArmada({fleetSize:24,front:'4'});
 let r=a.command('start',{},0);
 const initialY=r.game.ships.find(s=>s.id===0).y;
 assert.equal(r.game.sectors,4);
 assert.equal(r.game.combatants,96);
 assert.equal(r.game.front.length,4);
 assert.equal(r.game.front.reduce((count,sector)=>count+sector[3]+sector[4],0),96);
 for(let t=50;t<=4000;t+=50){
  const previousY=r.game.ships.find(s=>s.id===0).y;
  r=a.command('input',{y:1},t);
  const current=r.game.ships.find(s=>s.id===0);
  assert.ok(current.y-previousY<=165*.05+1e-8,'crossing is continuous flight, not teleportation');
  if(r.game.sector===1)break;
 }
 assert.equal(r.game.sector,1);
 assert.ok(r.game.ships.find(s=>s.id===0).y>initialY);
 assert.ok(r.game.capitals.every(c=>c.sector===1));
 assert.throws(()=>localArmada({front:'max'}),/online host/);
});
