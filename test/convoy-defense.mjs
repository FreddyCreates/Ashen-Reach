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
