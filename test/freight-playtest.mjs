import test from 'node:test';
import assert from 'node:assert/strict';
import {freightPlaytest} from '../dist/freight-playtest.mjs';
test('report measures frame intervals and discards interrupted approaches', () => {
  const run = freightPlaytest();
  run.start();
  for (const t of [0,10,30,60,100]) run.frame(t,true);
  run.landed();
  assert.deepEqual(run.approach,{samples:4,p50Ms:20,p95Ms:40,p99Ms:40});
  run.start();
  run.frame(10,true);
  run.frame(30,false);
  run.frame(10000,true);
  run.landed();
  assert.equal(run.approach,null);
});

test('report records touch layout, reachability and canceled input', () => {
  const run = freightPlaytest();
  run.control('Board Peregrine', 112.44, 44, true, 'touch');
  run.control('Climb', 43.5, 48, true, 'touch');
  run.control('Climb', 43.5, 48, false, 'touch');
  run.pointerCanceled();
  assert.deepEqual(run.controlAudit, {
    samples: 2,
    pointerTypes: ['touch'],
    minimumWidth: 43.5,
    minimumHeight: 44,
    below44px: ['Climb'],
    unreachable: ['Climb'],
    canceledPointers: 1,
    controls: [
      {label:'Board Peregrine',width:112.4,height:44,reachable:true},
      {label:'Climb',width:43.5,height:48,reachable:false}
    ]
  });
});
