import test from 'node:test';
import assert from 'node:assert/strict';
import {launchConvoy, convoyRaiders, convoyTarget, hitConvoy, convoyOutcome} from '../dist/convoy-defense.mjs';

test('escort fields two waves and only a surviving convoy can secure the lane', () => {
  const convoy = launchConvoy();
  assert.equal(convoyRaiders(convoy.wave).length, 2);
  assert.equal(convoyOutcome(convoy, 10, 1), 'fighting');
  assert.equal(convoyOutcome(convoy, 10, 0), 'reinforcements');
  assert.equal(convoyRaiders(convoy.wave).length, 3);
  assert.equal(convoyOutcome(convoy, 10, 0), 'secured');
  assert.equal(convoyOutcome(convoy, 0, 0), 'lost');
});
test('raiders split fire and the transport takes only nearby hostile hits', () => {
  const convoy = launchConvoy(), captain = {};
  assert.deepEqual(Array.from({length:3}, () => convoyTarget(convoy, captain)), [convoy, convoy, captain]);
  assert.equal(hitConvoy(convoy, {...convoy, enemy:false}), false);
  assert.equal(hitConvoy(convoy, {x:8,z:4,enemy:true}), false);
  for(let i=0;i<12;i++) hitConvoy(convoy, {...convoy,enemy:true});
  assert.equal(convoy.shield, 0);
  assert.equal(convoyOutcome(convoy, 100, 0), 'lost');
});
test('second wave screens a bomber whose lock ends when the bomber is destroyed', async()=>{
 const {maneuverRaiders}=await import('../dist/convoy-defense.mjs');
 const convoy=launchConvoy(), ships=convoyRaiders(2), captain={x:4};
 for(let i=0;i<99;i++)assert.equal(maneuverRaiders(convoy,ships,captain,.05,i*.05),null);
 const shot=maneuverRaiders(convoy,ships,captain,.06,5);
 assert.ok(shot.torpedo);
 assert.ok(hitConvoy(convoy,{...shot,x:convoy.x,z:convoy.z}));
 assert.equal(convoy.shield,65);
 ships.shift();
 for(let i=0;i<200;i++)assert.equal(maneuverRaiders(convoy,ships,captain,.05,i*.05),null);
});

test('spirit relay needs a live damaged transport, nearby pilot and ready charge', async () => {
  const {relaySpirit} = await import('../dist/convoy-defense.mjs');
  const convoy = launchConvoy();
  const pilot = {x: 3, z: convoy.z};
  assert.equal(relaySpirit(convoy,pilot,0).restored,0);
  convoy.shield = 40;
  assert.equal(relaySpirit(convoy,{...pilot,x:3.01},0).restored,0);
  assert.equal(relaySpirit(convoy,pilot,1).restored,0);
  assert.equal(convoy.shield,40);
  assert.equal(relaySpirit(convoy,pilot,0).restored,35);
  assert.equal(convoy.shield,75);
  assert.equal(relaySpirit(convoy,pilot,0).restored,25);
  assert.equal(convoy.shield,100);
  convoy.shield=0;
  assert.equal(relaySpirit(convoy,pilot,0).restored,0);
  assert.equal(convoy.shield,0);
});

test('escort guidance matches the transfer boundary and available shield', async () => {
  const {relayGuidance,relayRadius} = await import('../dist/convoy-defense.mjs');
  const convoy = launchConvoy(), captain = {x: relayRadius, z: convoy.z};
  assert.match(relayGuidance(convoy,captain,0),/Shield full/);
  convoy.shield = 88;
  assert.equal(relayGuidance(convoy,captain,0),'Relay ready · Restore 12 shield');
  assert.match(relayGuidance(convoy,captain,0.01),/charging 1s/);
  captain.x += 0.01;
  assert.match(relayGuidance(convoy,captain,0),/Close 0.1 units/);
});
