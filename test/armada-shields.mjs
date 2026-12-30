import test from 'node:test';
import assert from 'node:assert/strict';
import {match,tick,hulls} from '../server/fleet-match.mjs';
import {ARMADA_SHIELDS,resetShield,ensureShield,advanceShield,shieldOverflow} from '../dist/armada-shields.mjs';
import {localArmada} from '../dist/local-armada.mjs';
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' != '+expected);

test('each hull has distinct charge, delay and refill rate; recharge respects fractional delay and cap',()=>{
 for(const [hull,p] of ARMADA_SHIELDS.entries()){
  const ship={hull,hp:hulls[hull].hp};resetShield(ship);
  assert.equal(ship.shield,p.capacity);assert.equal(ship.shieldDelay,0);
  assert.equal(shieldOverflow(ship,p.capacity+7),7);
  assert.equal(ship.shieldHitsTaken,1);assert.equal(ship.shield,0);
  advanceShield(ship,p.delay-.25);assert.equal(ship.shield,0);
  advanceShield(ship,.5);near(ship.shield,p.recharge*.25);
  assert.equal(ship.shieldDelay,0);
  advanceShield(ship,100);assert.equal(ship.shield,p.capacity);
  shieldOverflow(ship,2);advanceShield(ship,p.delay/2);
  shieldOverflow(ship,2);assert.equal(ship.shieldDelay,p.delay);
  ship.hp=0;const saved=ship.shield;
  advanceShield(ship,100);assert.equal(ship.shield,saved);
 }
});

test('actual bolts drain shield first, spill to hull, reset delay and never credit a kill before destruction',()=>{
 const g=match(6,'armada');g.stage='battle';
 for(const s of g.ships){s.bot=false;s.input=null;if(s.id>1)s.hp=0;}
 const pilot=g.ships[0],foe=g.ships[1];
 Object.assign(pilot,{x:150,y:155,z:0,angle:0,cool:0,input:{fire:true}});
 Object.assign(foe,{x:350,y:155,z:0,shield:25,shieldDelay:5});
 const hp=foe.hp;
 for(let i=0;i<10;i++)tick(g,.05);
 assert.equal(pilot.weaponHits,1);assert.equal(foe.shield,8);assert.equal(foe.hp,hp);
 assert.equal(foe.shieldHitsTaken,1);assert.equal(pilot.kills,0);
 for(let i=0;i<12;i++)tick(g,.05);
 assert.equal(pilot.weaponHits,2);assert.equal(foe.shield,0);assert.equal(foe.hp,hp-9);
 assert.equal(foe.shieldHitsTaken,2);assert.equal(pilot.kills,0);
 pilot.input=null;const delay=foe.shieldDelay;
 for(let i=0;i<Math.floor(delay/.05)-1;i++)tick(g,.05);
 near(foe.shield,0);
 for(let i=0;i<25;i++)tick(g,.05);
 assert.ok(foe.shield>0&&foe.shield<ARMADA_SHIELDS[foe.hull].capacity);
 assert.equal(foe.hp,hp-9,'shield recovery does not repair hull');
});

test('unshielded hits restart delay; death, queued hull refit and rematch restore new-hull charge',()=>{
 const g=match(6,'armada');g.stage='battle';
 for(const s of g.ships){s.bot=false;s.input=null;if(s.id>1)s.hp=0;}
 const pilot=g.ships[0],foe=g.ships[1];
 Object.assign(pilot,{x:150,y:155,z:0,angle:0,cool:0,input:{fire:true}});
 Object.assign(foe,{x:350,y:155,z:0,shield:0,shieldDelay:1,hp:20,nextHull:2});
 for(let i=0;i<10;i++)tick(g,.05);
 assert.equal(foe.hp,3);assert.equal(foe.shield,0);assert.ok(foe.shieldDelay>4);
 for(let i=0;i<12;i++)tick(g,.05);
 assert.equal(foe.hp,0);assert.equal(pilot.kills,1);
 pilot.input=null;
 for(let i=0;i<81;i++)tick(g,.05);
 assert.equal(foe.hull,2);assert.equal(foe.hp,hulls[2].hp);
 assert.equal(foe.shield,42);assert.equal(foe.shieldDelay,0);assert.equal(foe.shieldHitsTaken,0);
 const local=localArmada({fleetSize:6,hull:2});
 let state=local.command('start',{},0);
 assert.equal(state.game.ships[0].shield,42);
 for(let t=250;t<=122000&&state.game.stage==='battle';t+=250)state=local.command('input',{},t);
 assert.equal(state.game.stage,'finished');
 state=local.command('start',{},123000);
 assert.equal(state.game.ships[0].shield,42);assert.equal(state.game.ships[0].shieldHitsTaken,0);
});

test('legacy in-flight vessels migrate empty; checked state remains bounded; classic has no shield fields',()=>{
 const legacy={hull:0,hp:20};
 ensureShield(legacy);assert.equal(legacy.shield,0);assert.equal(legacy.shieldDelay,4);
 advanceShield(legacy,4.5);near(legacy.shield,5);
 legacy.shield=100;legacy.shieldDelay=-4;ensureShield(legacy);
 assert.equal(legacy.shield,30);assert.equal(legacy.shieldDelay,0);
 const classic=match(6,'classic');classic.stage='battle';tick(classic,.05);
 assert.ok(classic.ships.every(s=>!('shield' in s)));
});
