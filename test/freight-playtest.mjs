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
