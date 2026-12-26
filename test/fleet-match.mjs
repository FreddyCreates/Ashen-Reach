import test from 'node:test';
import assert from 'node:assert/strict';
import { match, tick } from '../server/fleet-match.mjs';
test('AI fleets contest a moving relay, fight, and finish within the deadline', () => {
  const m = match();
  m.stage = 'battle';
  for (let i = 0; i < 2402; i++) tick(m, 0.05);
  assert.equal(m.stage, 'finished');
  assert.ok(m.ships.some((s) => s.kills));
  assert.ok(m.score.some((n) => n > 0));
  const end = JSON.stringify(m);
  tick(m, 0.05);
  assert.equal(JSON.stringify(m), end);
});

test('a queued refit preserves the full death timer and applies once on respawn', () => {
  const game = match();
  game.stage = 'battle';
  const ship = game.ships[1];
  Object.assign(ship, {bot: false, hp: 0, respawn: 4, nextHull: 2});
  tick(game, 0.05);
  assert.equal(ship.hp, 0);
  assert.equal(ship.hull, 1);
  for (let i = 0; i < 81; i++) tick(game, 0.05);
  assert.equal(ship.hull, 2);
  assert.equal(ship.hp, 105);
  assert.equal(ship.nextHull, undefined);
});

import { capacity, expand } from '../server/fleet-match.mjs';
test('one fleet front supports 2000 distinct launch slots and cross-sector combat', () => {
  const game = match();
  while (game.ships.length < capacity) expand(game);
  assert.equal(game.ships.length, 2000);
  assert.equal(new Set(game.ships.map(s => s.x + ',' + s.y)).size, 2000);
  game.stage = 'battle';
  const shooter = game.ships[0], rival = game.ships[7];
  Object.assign(shooter, {bot:false, x:400, y:530, input:{fire:true,y:1},cool:0});
  Object.assign(rival, {bot:false, x:400,y:560});
  tick(game,.05);
  assert.ok(rival.hp < 150);
  tick(game,.05);
  assert.ok(shooter.y > 540);
  assert.ok(game.ships.every(s => Number.isFinite(s.x + s.y)));
});

test('contesting the relay interrupts the capital ship charge', () => {
  const game = match();
  game.stage = 'battle';
  for (const ship of game.ships) ship.bot = false;
  Object.assign(game.ships[0], {x:480,y:270});
  for(let i=0;i<50;i++) tick(game,.05);
  game.ships[1].x=480;
  game.ships[1].y=270;
  tick(game,.05);
  assert.equal(game.relay.charge,0);
  game.ships[1].x=800;
  for(let i=0;i<61;i++) tick(game,.05);
  assert.ok(game.shots.some(b => b.capital && b.team === 0));
});

 test('dense fleet sectors have unique spawn slots and real combat',()=>{
  const game=match(24);assert.equal(game.ships.length,24);expand(game);
  assert.equal(game.ships.length,48);assert.equal(new Set(game.ships.map(s=>s.x+','+s.y)).size,48);
  assert.equal(game.ships.filter(s=>s.homeSector===1).length,24);
  game.stage='battle';for(let i=0;i<500;i++)tick(game,.05);
  assert.ok(game.ships.some(s=>s.kills>0));assert.ok(game.ships.every(s=>Number.isFinite(s.x+s.y+s.hp)));
 });

import {frontPlan,frontSummary,sectorOf} from '../server/fleet-match.mjs';
test('host can seed balanced AI fronts up to the exact 2,000-ship limit',()=>{
 for(const density of [6,12,24]){
  for(const front of [1,4,12,'max']){
   const g=match(density,'armada',front);
   const count=front==='max'?capacity:density*front;
   assert.equal(g.ships.length,count);
   assert.equal(g.relays.length,Math.ceil(count/density));
   assert.equal(g.capitals.length,g.relays.length*2);
   assert.equal(g.ships.filter(s=>s.team===0).length,count/2);
   assert.equal(new Set(g.ships.map(s=>s.x+','+s.y)).size,count);
   assert.ok(g.ships.every(s=>s.bot&&sectorOf(s)===s.homeSector));
   assert.equal(frontSummary(g).reduce((n,r)=>n+r[3]+r[4],0),count);
   if(front==='max'){
    const sectors=g.relays.length;expand(g);assert.equal(g.relays.length,sectors);
   }
  }
 }
 assert.deepEqual(frontPlan(999,'untrusted'),{density:6,combatants:6});
});
test('front overview counts living ships once, reports relay control and a distant controlled relay advances global score',()=>{
 const g=match(12,'armada',4);
 g.stage='battle';
 for(const s of g.ships){s.bot=false;s.input=null;}
 const far=g.ships.find(s=>s.homeSector===3&&s.team===0);
 Object.assign(far,{x:g.relays[3].x,y:g.relays[3].y});
 const moved=g.ships[0];moved.y=540;
 g.ships[1].hp=0;
 tick(g,.05);
 const front=frontSummary(g);
 assert.deepEqual(front[0].slice(3),[5,5]);
 assert.deepEqual(front[1].slice(3),[7,6]);
 assert.equal(front[3][2],0);
 assert.ok(g.score[0]>0,'distant relay contributes to the same battle score');
 assert.equal(front.reduce((sum,row)=>sum+row[3]+row[4],0),47);
});
