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
