import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSize} from '../dist/render-budget.mjs';

test('render budget preserves mobile aspect while bounding raster work',()=>{
 for(const [w,h] of [[390,844],[844,390],[1280,800],[2160,3840]]){
  for(const budget of [{software:true},{lowPower:true},{}]){
   const size=renderSize(w,h,3,budget);
   assert.ok(size.width*size.height<=size.maxPixels);
   assert.ok(Math.abs(size.width/w-size.height/h)<.004);
   const swapped=renderSize(h,w,3,budget);
   assert.equal(size.width,swapped.height);
   assert.equal(size.height,swapped.width);
  }
 }
 assert.deepEqual([renderSize(0,0,0).width,renderSize(0,0,0).height],[1,1]);
});
